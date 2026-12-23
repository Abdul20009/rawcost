import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  FileDown,
  RotateCcw,
  Save,
  ShieldCheck,
  X,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import { calculateDealCheck } from '../lib/calculator.ts';
import {
  formatFx,
  formatNgn,
  formatPct,
  MODE_LABELS,
  PORT_LABELS,
} from '../lib/format.ts';
import type { ScenarioInput, ScenarioKey, ScenarioSet, Shipment } from '../lib/types.ts';
import { DecisionBadge } from './DecisionBadge.tsx';
import { GLOSSARY, InfoTooltip } from './InfoTooltip.tsx';

interface DealCheckResultProps {
  shipments: Shipment[];
  selectedShipment: Shipment | null;
  onSelectShipment: (id: string) => void;
  onShipmentUpdated: (shipment: Shipment) => void;
  onGoToDesk: (id: string) => void;
  onGoToAgent: (id: string) => void;
}

function toScenarioSet(shipment: Shipment): ScenarioSet {
  const s = shipment.scenariosJson.scenarios;
  const pick = (item: ScenarioInput): ScenarioInput => ({
    label: item.label,
    fxScenario: item.fxScenario,
    valuationUplift: item.valuationUplift,
    portAndTruckingNgn: item.portAndTruckingNgn,
    demurrageDays: item.demurrageDays,
    dailyDemurrageNgn: item.dailyDemurrageNgn,
  });
  return { good: pick(s.good), normal: pick(s.normal), bad: pick(s.bad) };
}

function getPlainVerdictSummary(
  decision: 'BUY' | 'RENEGOTIATE' | 'SKIP',
  normalMarginPct: number,
  targetMarginPct: number,
  badProfitNgn: number,
): string {
  if (decision === 'BUY') {
    return `You clear your ${targetMarginPct.toFixed(0)}% profit goal and still make money even if the Dollar jumps or port clearing slows down.`;
  }
  if (decision === 'SKIP') {
    return `At this selling price you would lose money even in a normal shipment (${normalMarginPct.toFixed(1)}% profit) — re-price or skip this order.`;
  }
  if (badProfitNgn <= 0) {
    return 'You make money in a normal shipment, but a bad week with a higher Dollar or port delays wipes out your profit.';
  }
  return `Your expected profit (${normalMarginPct.toFixed(1)}%) is below your ${targetMarginPct.toFixed(0)}% goal — negotiate a lower supplier price or sell for more.`;
}

const SCENARIO_STYLE: Record<
  ScenarioKey,
  {
    title: string;
    subtitle: string;
    cardClass: string;
    badge?: string;
    sliderClass: string;
  }
> = {
  good: {
    title: 'Good Case',
    subtitle: 'Today’s rate and fast port release',
    cardClass: 'surface-card',
    sliderClass: 'fintech-slider',
  },
  normal: {
    title: 'Normal Case',
    subtitle: 'What most Lagos shipments look like',
    cardClass: 'bg-white rounded-2xl border-2 border-[#059669]',
    badge: 'Most Likely',
    sliderClass: 'fintech-slider',
  },
  bad: {
    title: 'Bad Case',
    subtitle: 'Higher Dollar, extra Customs charge & delays',
    cardClass: 'surface-card',
    sliderClass: 'fintech-slider fintech-slider-risk',
  },
};

export function DealCheckResult({
  shipments,
  selectedShipment,
  onSelectShipment,
  onShipmentUpdated,
  onGoToDesk,
  onGoToAgent,
}: DealCheckResultProps) {
  const activeShipment = selectedShipment ?? shipments[0] ?? null;

  const [draftScenarios, setDraftScenarios] = useState<ScenarioSet | null>(
    activeShipment ? toScenarioSet(activeShipment) : null,
  );
  const [sliderAnchors, setSliderAnchors] = useState<Record<ScenarioKey, { min: number; max: number }> | null>(null);
  const [expandedCardAdjust, setExpandedCardAdjust] = useState<Record<ScenarioKey, boolean>>({
    good: false,
    normal: false,
    bad: false,
  });
  const [showFullBreakdown, setShowFullBreakdown] = useState(false);
  const [mobileScenario, setMobileScenario] = useState<ScenarioKey>('normal');
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Track shipment modal state
  const [showPromoteModal, setShowPromoteModal] = useState(false);
  const [promoteStatus, setPromoteStatus] = useState<'IN_TRANSIT' | 'AT_PORT'>('AT_PORT');
  const [promoteArrivalDate, setPromoteArrivalDate] = useState(new Date().toISOString().slice(0, 10));
  const [promoteFreeDays, setPromoteFreeDays] = useState('5');
  const [promoteWhatsapp, setPromoteWhatsapp] = useState('');
  const [promoteEmail, setPromoteEmail] = useState('');
  const [isPromoting, setIsPromoting] = useState(false);

  useEffect(() => {
    if (activeShipment) {
      const initial = toScenarioSet(activeShipment);
      setDraftScenarios(initial);
      setSliderAnchors({
        good: {
          min: Math.max(500, Math.round(initial.good.fxScenario * 0.75 / 10) * 10),
          max: Math.round(initial.good.fxScenario * 1.45 / 10) * 10,
        },
        normal: {
          min: Math.max(500, Math.round(initial.normal.fxScenario * 0.75 / 10) * 10),
          max: Math.round(initial.normal.fxScenario * 1.45 / 10) * 10,
        },
        bad: {
          min: Math.max(500, Math.round(initial.bad.fxScenario * 0.75 / 10) * 10),
          max: Math.round(initial.bad.fxScenario * 1.45 / 10) * 10,
        },
      });
      setIsDirty(false);
      setSaveMessage(null);
      setError(null);
      setPromoteFreeDays(String(activeShipment.freeDays));
      setPromoteWhatsapp(activeShipment.whatsappPhone ?? activeShipment.clientPhone ?? '');
      setPromoteEmail(activeShipment.contactEmail ?? '');
    }
  }, [activeShipment?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const liveCalc = useMemo(() => {
    if (!activeShipment || !draftScenarios) return null;
    const dutyRate = activeShipment.tariff?.dutyRate ?? 0.1;
    const isVatExempt = activeShipment.tariff?.isVatExempt ?? false;
    return calculateDealCheck(
      {
        quantity: activeShipment.quantity,
        sellingPriceNgn: activeShipment.sellingPriceNgn,
        fobUsd: activeShipment.fobUsd,
        freightUsd: activeShipment.freightUsd,
        insuranceUsd: activeShipment.insuranceUsd,
        paidUsd: activeShipment.paidUsd,
        paidFxRate: activeShipment.paidFxRate ?? draftScenarios.normal.fxScenario,
        customsFxRate: activeShipment.customsFxRate,
        dutyRate,
        isVatExempt,
        fobLevyType: activeShipment.fobLevyType,
        targetMarginPct: activeShipment.targetMarginPct,
        provenance: activeShipment.scenariosJson.provenance,
      },
      draftScenarios,
    );
  }, [activeShipment, draftScenarios]);

  if (!activeShipment || !draftScenarios || !liveCalc || !sliderAnchors) {
    return (
      <div className="surface-card p-10 text-center space-y-2">
        <h2 className="text-lg font-bold text-[#0F172A]">No orders yet</h2>
        <p className="text-sm text-[#475569]">
          Go to Enter Order to check your first shipment&apos;s profit and break-even Dollar rate.
        </p>
      </div>
    );
  }

  const good = liveCalc.scenarios.good;
  const normal = liveCalc.scenarios.normal;
  const bad = liveCalc.scenarios.bad;
  const profitPerUnitNgn = activeShipment.sellingPriceNgn - normal.costPerUnitNgn;
  const costRatioPct =
    activeShipment.sellingPriceNgn > 0
      ? Math.max(0, Math.min(100, (normal.costPerUnitNgn / activeShipment.sellingPriceNgn) * 100))
      : 100;

  const verdictSentence = getPlainVerdictSummary(
    liveCalc.decision,
    normal.marginPct,
    activeShipment.targetMarginPct,
    bad.profitNgn,
  );

  function renderScenarioCard(key: ScenarioKey) {
    const style = SCENARIO_STYLE[key];
    const res = key === 'good' ? good : key === 'normal' ? normal : bad;
    const input = draftScenarios![key];
    const anchor = sliderAnchors![key];
    const showExtra = expandedCardAdjust[key];

    return (
      <article
        key={key}
        id={`scenario-card-${key}`}
        className={`${style.cardClass} p-4 sm:p-5 flex flex-col gap-5`}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-[#0F172A]">{style.title}</h3>
              {style.badge && (
                <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-bold text-[#059669]">
                  {style.badge}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[#64748B]">{style.subtitle}</p>
          </div>
        </div>

        <div className="space-y-3 border-y border-[#F1F5F9] py-4">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm text-[#475569]">Cost Per Item</span>
            <span className="text-xl font-extrabold text-[#0F172A] tabular-nums">
              {formatNgn(res.costPerUnitNgn)}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm text-[#475569]">Estimated Profit</span>
            <div className="text-right">
              <span
                className={`block text-xl font-extrabold tabular-nums ${
                  res.profitNgn >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                }`}
              >
                {formatNgn(res.profitNgn)}
              </span>
              <span className="text-xs font-medium text-[#64748B] tabular-nums">
                {formatPct(res.marginPct)} margin
              </span>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm text-[#475569]">
              Late Port Penalty
              <InfoTooltip
                term="Late Port Penalty"
                text={GLOSSARY.latePortPenalty}
                align="left"
              />
            </span>
            <span
              className={`text-sm font-bold tabular-nums ${
                res.demurrageTotalNgn > 0 ? 'text-[#D97706]' : 'text-[#64748B]'
              }`}
            >
              {formatNgn(res.demurrageTotalNgn)}
            </span>
          </div>
        </div>

        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <label htmlFor={`sc-${key}-fx`} className="font-semibold text-[#475569]">
                What if the Dollar hits…
              </label>
              <div className="flex items-center gap-1">
                <span className="text-[#64748B]">₦</span>
                <input
                  id={`sc-${key}-fx`}
                  type="number"
                  min={1}
                  step={10}
                  value={input.fxScenario}
                  onChange={(e) => updateField(key, 'fxScenario', e.target.value)}
                  className="w-24 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-right text-sm sm:text-xs font-bold text-[#0F172A] tabular-nums"
                />
              </div>
            </div>
            <input
              type="range"
              aria-label={`${style.title} Dollar rate slider`}
              min={anchor.min}
              max={Math.max(anchor.max, input.fxScenario)}
              step={10}
              value={input.fxScenario}
              onChange={(e) => updateField(key, 'fxScenario', e.target.value)}
              className={style.sliderClass}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <label htmlFor={`sc-${key}-days`} className="font-semibold text-[#475569]">
                Late port days
              </label>
              <div className="flex items-center gap-1">
                <input
                  id={`sc-${key}-days`}
                  type="number"
                  min={0}
                  max={60}
                  step={1}
                  value={input.demurrageDays}
                  onChange={(e) => updateField(key, 'demurrageDays', e.target.value)}
                  className="w-16 rounded-lg border border-[#CBD5E1] bg-white px-2 py-1.5 text-right text-sm sm:text-xs font-bold text-[#0F172A] tabular-nums"
                />
                <span className="text-[#64748B]">days</span>
              </div>
            </div>
            <input
              type="range"
              aria-label={`${style.title} late port days slider`}
              min={0}
              max={Math.max(30, input.demurrageDays)}
              step={1}
              value={input.demurrageDays}
              onChange={(e) => updateField(key, 'demurrageDays', e.target.value)}
              className={style.sliderClass}
            />
          </div>

          <button
            type="button"
            onClick={() =>
              setExpandedCardAdjust((prev) => ({ ...prev, [key]: !prev[key] }))
            }
            className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-[#64748B] hover:text-[#0F172A] cursor-pointer"
          >
            {showExtra ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            Adjust port fees &amp; Customs value
          </button>

          {showExtra && (
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div>
                <label
                  htmlFor={`sc-${key}-uplift`}
                  className="block text-[11px] font-medium text-[#64748B] mb-1"
                >
                  Customs value jump (%)
                </label>
                <input
                  id={`sc-${key}-uplift`}
                  type="number"
                  min={0}
                  max={200}
                  step={5}
                  value={Math.round((input.valuationUplift - 1) * 100)}
                  onChange={(e) =>
                    updateField(
                      key,
                      'valuationUplift',
                      String(1 + (Number(e.target.value) || 0) / 100),
                    )
                  }
                  className="field-input py-1.5 text-sm sm:text-xs font-semibold tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor={`sc-${key}-port`}
                  className="block text-[11px] font-medium text-[#64748B] mb-1"
                >
                  Port &amp; trucking (₦)
                </label>
                <input
                  id={`sc-${key}-port`}
                  type="number"
                  min={0}
                  step={25000}
                  value={input.portAndTruckingNgn}
                  onChange={(e) => updateField(key, 'portAndTruckingNgn', e.target.value)}
                  className="field-input py-1.5 text-sm sm:text-xs font-semibold tabular-nums"
                />
              </div>
            </div>
          )}
        </div>
      </article>
    );
  }

  function updateField(
    key: ScenarioKey,
    field: keyof Omit<ScenarioInput, 'label'>,
    rawValue: string,
  ) {
    const val = Number(rawValue);
    if (!Number.isFinite(val)) return;
    setDraftScenarios((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        [key]: {
          ...prev[key],
          [field]: field === 'valuationUplift' ? Math.max(1, val) : Math.max(0, val),
        },
      };
    });
    setIsDirty(true);
    setSaveMessage(null);
  }

  async function handleSaveScenarios() {
    if (!activeShipment || !draftScenarios) return;
    setIsSaving(true);
    setError(null);
    setSaveMessage(null);
    try {
      const updated = await api.updateScenarios(activeShipment.id, {
        scenarios: draftScenarios,
      });
      onShipmentUpdated(updated);
      setIsDirty(false);
      setSaveMessage('Your updated scenario numbers have been saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your changes.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handlePromote(e: React.FormEvent) {
    e.preventDefault();
    if (!activeShipment) return;
    setIsPromoting(true);
    setError(null);
    try {
      const updated = await api.updateShipmentStatus(activeShipment.id, {
        status: promoteStatus,
        arrivalDate: promoteArrivalDate || null,
        freeDays: Math.max(0, Math.round(Number(promoteFreeDays) || 5)),
        whatsappPhone: promoteWhatsapp.trim() || null,
        contactEmail: promoteEmail.trim() || null,
      });
      onShipmentUpdated(updated);
      setShowPromoteModal(false);
      onGoToDesk(updated.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start tracking this shipment.');
    } finally {
      setIsPromoting(false);
    }
  }

  const heroTint =
    liveCalc.decision === 'BUY'
      ? 'border-[#A7F3D0] bg-[#ECFDF5]/55'
      : liveCalc.decision === 'RENEGOTIATE'
        ? 'border-[#FDE68A] bg-[#FFFBEB]/65'
        : 'border-[#FECACA] bg-[#FEF2F2]/65';

  return (
    <div className="space-y-6">
      {/* Header + Order Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0F172A]">
            Profit &amp; Risk
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            See whether this order makes sense and test what happens if the Dollar jumps.
          </p>
        </div>

        {shipments.length > 0 && (
          <div className="w-full sm:w-80">
            <label htmlFor="select-deal-result" className="sr-only">
              Choose order
            </label>
            <select
              id="select-deal-result"
              value={activeShipment.id}
              onChange={(e) => onSelectShipment(e.target.value)}
              className="field-input text-sm font-semibold truncate"
            >
              {shipments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.scenariosJson.decision} · {s.title}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {saveMessage && (
        <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-sm font-medium text-[#047857]">
          {saveMessage}
        </div>
      )}

      {/* Hero Verdict Banner */}
      <section className={`rounded-2xl border p-5 sm:p-6 ${heroTint}`}>
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-2.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-3">
              <DecisionBadge decision={liveCalc.decision} size="lg" />
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A]">
                {activeShipment.title}
              </h2>
            </div>
            <p className="text-sm sm:text-[15px] font-medium text-[#0F172A]/85 leading-relaxed">
              {verdictSentence}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#475569]">
              <span className="tabular-nums">
                {activeShipment.quantity.toLocaleString('en-US')} units
              </span>
              <span>·</span>
              <span>{PORT_LABELS[activeShipment.portName]}</span>
              <span>·</span>
              <span>{MODE_LABELS[activeShipment.shipmentMode]}</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                Product code {activeShipment.hsCode}
                <InfoTooltip term="HS Code" text={GLOSSARY.hsCode} align="left" />
              </span>
              {activeShipment.agentVerifiedHs && (
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-[#059669] border border-[#A7F3D0]">
                  <ShieldCheck className="h-3 w-3" />
                  Code checked
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* The 2 Killer Numbers */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Killer Number 1: Real Cost Per Item vs Selling Price */}
        <div className="surface-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-[#64748B]">
                Real Cost Per Item (Normal Case)
              </p>
              <p
                id="killer-cost-per-item"
                className="mt-1 text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] tabular-nums"
              >
                {formatNgn(normal.costPerUnitNgn)}
              </p>
            </div>

            <div className="text-left sm:text-right">
              <p className="text-sm font-medium text-[#64748B]">Your Selling Price</p>
              <p className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A] tabular-nums">
                {formatNgn(activeShipment.sellingPriceNgn)}
              </p>
            </div>
          </div>

          {/* Cost vs Profit proportion bar */}
          <div className="space-y-2">
            <div className="h-3 w-full rounded-full bg-[#F1F5F9] overflow-hidden flex">
              <div
                className={`h-full transition-all duration-300 ${
                  profitPerUnitNgn >= 0 ? 'bg-[#0F172A]/80' : 'bg-[#DC2626]'
                }`}
                style={{ width: `${costRatioPct}%` }}
              />
              {profitPerUnitNgn > 0 && (
                <div
                  className="h-full bg-[#059669] transition-all duration-300"
                  style={{ width: `${100 - costRatioPct}%` }}
                />
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#475569]">
                Your profit per item:{' '}
                <strong
                  className={`tabular-nums ${
                    profitPerUnitNgn >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                  }`}
                >
                  {profitPerUnitNgn > 0 ? '+' : ''}
                  {formatNgn(profitPerUnitNgn)}
                </strong>
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 font-bold tabular-nums ${
                  normal.marginPct >= activeShipment.targetMarginPct
                    ? 'bg-[#ECFDF5] text-[#059669]'
                    : normal.profitNgn > 0
                      ? 'bg-[#FFFBEB] text-[#D97706]'
                      : 'bg-[#FEF2F2] text-[#DC2626]'
                }`}
              >
                {formatPct(normal.marginPct)} profit margin
              </span>
            </div>
          </div>
        </div>

        {/* Killer Number 2: Break-Even Dollar Rate */}
        <div className="surface-card p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[#64748B]">Break-Even Dollar Rate</p>
            <p
              id="callout-breakeven-fx"
              className="mt-1 text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] tabular-nums"
            >
              {normal.breakEvenFxRate !== null
                ? formatFx(normal.breakEvenFxRate, 0)
                : 'No Dollar Risk'}
            </p>
          </div>

          <p className="text-sm text-[#475569] leading-relaxed">
            {normal.breakEvenFxRate !== null ? (
              <>
                You stop making profit if the Dollar hits{' '}
                <strong className="text-[#0F172A] tabular-nums">
                  {formatNgn(normal.breakEvenFxRate)}
                </strong>
                {normal.breakEvenDelayDays !== null ? (
                  <>
                    {' '}
                    or if your goods are delayed by{' '}
                    <strong className="text-[#0F172A] tabular-nums">
                      {normal.breakEvenDelayDays}+ days
                    </strong>{' '}
                    at the port{' '}
                    <InfoTooltip
                      term="Late Port Penalty"
                      text={GLOSSARY.latePortPenalty}
                      align="right"
                    />
                    .
                  </>
                ) : (
                  '.'
                )}
              </>
            ) : (
              'You already paid 100% of this order, so Dollar rate jumps will not affect your goods cost.'
            )}
          </p>
        </div>
      </section>

      {/* 3-Scenario Comparison Cards */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#0F172A]">
              Compare 3 scenarios
            </h2>
            <p className="text-sm text-[#64748B]">
              Slide the Dollar rate or late port days to see your profit change in real time.
            </p>
          </div>

          {isDirty && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraftScenarios(toScenarioSet(activeShipment));
                  setIsDirty(false);
                }}
                className="btn-secondary py-2 px-3 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
              <button
                id="btn-save-scenarios"
                type="button"
                onClick={() => void handleSaveScenarios()}
                disabled={isSaving}
                className="btn-primary py-2 px-3 text-xs"
              >
                <Save className="h-3.5 w-3.5" />
                {isSaving ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          )}
        </div>

        {/* Mobile 3-Scenario Tabbed Comparison */}
        <div className="lg:hidden space-y-3">
          <div className="grid grid-cols-3 gap-2">
            {(['good', 'normal', 'bad'] as ScenarioKey[]).map((key) => {
              const res = key === 'good' ? good : key === 'normal' ? normal : bad;
              const isSelected = mobileScenario === key;
              const shortLabel = key === 'good' ? 'Good' : key === 'normal' ? 'Normal' : 'Bad';
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMobileScenario(key)}
                  className={`rounded-xl border px-2 py-2.5 text-center transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#059669] bg-[#ECFDF5] text-[#047857]'
                      : 'border-[#E2E8F0] bg-white text-[#475569]'
                  }`}
                >
                  <div className="text-xs font-bold">{shortLabel}</div>
                  <div className="mt-0.5 text-[11px] font-extrabold text-[#0F172A] tabular-nums truncate">
                    {formatNgn(res.costPerUnitNgn)}
                  </div>
                  <div
                    className={`text-[10px] font-semibold tabular-nums ${
                      res.profitNgn >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                    }`}
                  >
                    {formatPct(res.marginPct)}
                  </div>
                </button>
              );
            })}
          </div>
          {renderScenarioCard(mobileScenario)}
        </div>

        {/* Desktop 3-Column Scenario Grid */}
        <div className="hidden lg:grid lg:grid-cols-3 gap-4">
          {(['good', 'normal', 'bad'] as ScenarioKey[]).map((key) => renderScenarioCard(key))}
        </div>
      </section>

      {/* Collapsible Full Cost Breakdown */}
      <section className="surface-card overflow-hidden">
        <button
          type="button"
          onClick={() => setShowFullBreakdown((v) => !v)}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer"
        >
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0F172A]">
              See full Customs &amp; cost breakdown
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Total estimated Customs &amp; taxes (Normal Case):{' '}
              <span className="font-semibold text-[#0F172A] tabular-nums">
                {formatNgn(normal.customs.totalCustomsNgn)}
              </span>
            </p>
          </div>
          {showFullBreakdown ? (
            <ChevronUp className="h-5 w-5 text-[#64748B] shrink-0" />
          ) : (
            <ChevronDown className="h-5 w-5 text-[#64748B] shrink-0" />
          )}
        </button>

        {showFullBreakdown && (
          <div className="border-t border-[#E2E8F0]">
            {/* Mobile Stacked Breakdown */}
            <div className="sm:hidden divide-y divide-[#F1F5F9]">
              {[
                { label: 'Goods & shipping cost', n: normal.goodsCostNgn, b: bad.goodsCostNgn },
                {
                  label: `Import duty (${formatPct((activeShipment.tariff?.dutyRate ?? 0) * 100, 0)})`,
                  n: normal.customs.importDutyNgn,
                  b: bad.customs.importDutyNgn,
                },
                { label: 'Port surcharge (7% of duty)', n: normal.customs.surchargeNgn, b: bad.customs.surchargeNgn },
                {
                  label: `Import levies (${formatPct(normal.customs.fobLevyRate * 100, 0)} + 0.5%)`,
                  n: normal.customs.fobLevyNgn + normal.customs.etlsNgn,
                  b: bad.customs.fobLevyNgn + bad.customs.etlsNgn,
                },
                {
                  label: `VAT ${normal.customs.isVatExempt ? '(Exempt)' : '(7.5%)'}`,
                  n: normal.customs.vatNgn,
                  b: bad.customs.vatNgn,
                },
                { label: 'Port, trucking & late fees', n: normal.portTotalNgn, b: bad.portTotalNgn },
                { label: 'Total Landed Cost', n: normal.totalLandedCostNgn, b: bad.totalLandedCostNgn, total: true },
              ].map((row) => (
                <div key={row.label} className={`px-4 py-3 space-y-1 ${row.total ? 'bg-[#F8FAFC] font-bold' : ''}`}>
                  <div className="text-xs font-medium text-[#475569]">{row.label}</div>
                  <div className="flex items-center justify-between text-sm tabular-nums">
                    <span className="text-[#0F172A]">Normal: <strong>{formatNgn(row.n)}</strong></span>
                    <span className={row.total ? 'text-[#DC2626]' : 'text-[#64748B]'}>Bad: {formatNgn(row.b)}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table Breakdown */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-left text-xs font-semibold text-[#475569]">
                    <th className="px-5 py-3">Cost Item</th>
                    <th className="px-4 py-3 text-right">Normal Case</th>
                    <th className="px-5 py-3 text-right">Bad Case</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] text-sm">
                  <tr>
                    <td className="px-5 py-3 text-[#475569]">Goods &amp; shipping cost</td>
                    <td className="px-4 py-3 text-right font-medium text-[#0F172A] tabular-nums">
                      {formatNgn(normal.goodsCostNgn)}
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-[#0F172A] tabular-nums">
                      {formatNgn(bad.goodsCostNgn)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 text-[#475569]">
                      Import duty ({formatPct((activeShipment.tariff?.dutyRate ?? 0) * 100, 0)})
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-[#0F172A] tabular-nums">
                      {formatNgn(normal.customs.importDutyNgn)}
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-[#0F172A] tabular-nums">
                      {formatNgn(bad.customs.importDutyNgn)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 text-[#475569]">Port surcharge (7% of duty)</td>
                    <td className="px-4 py-3 text-right font-medium text-[#0F172A] tabular-nums">
                      {formatNgn(normal.customs.surchargeNgn)}
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-[#0F172A] tabular-nums">
                      {formatNgn(bad.customs.surchargeNgn)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 text-[#475569]">
                      Import levies ({formatPct(normal.customs.fobLevyRate * 100, 0)} + 0.5%)
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-[#0F172A] tabular-nums">
                      {formatNgn(normal.customs.fobLevyNgn + normal.customs.etlsNgn)}
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-[#0F172A] tabular-nums">
                      {formatNgn(bad.customs.fobLevyNgn + bad.customs.etlsNgn)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 text-[#475569]">
                      VAT {normal.customs.isVatExempt ? '(Exempt)' : '(7.5%)'}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-[#0F172A] tabular-nums">
                      {formatNgn(normal.customs.vatNgn)}
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-[#0F172A] tabular-nums">
                      {formatNgn(bad.customs.vatNgn)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 text-[#475569]">Port, trucking &amp; late fees</td>
                    <td className="px-4 py-3 text-right font-medium text-[#0F172A] tabular-nums">
                      {formatNgn(normal.portTotalNgn)}
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-[#0F172A] tabular-nums">
                      {formatNgn(bad.portTotalNgn)}
                    </td>
                  </tr>
                  <tr className="bg-[#F8FAFC] font-bold">
                    <td className="px-5 py-3.5 text-[#0F172A]">Total Landed Cost</td>
                    <td className="px-4 py-3.5 text-right text-[#0F172A] tabular-nums">
                      {formatNgn(normal.totalLandedCostNgn)}
                    </td>
                    <td className="px-5 py-3.5 text-right text-[#DC2626] tabular-nums">
                      {formatNgn(bad.totalLandedCostNgn)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Bottom Action Buttons */}
      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-2">
        <button
          id="btn-open-pdf-quote"
          type="button"
          onClick={() => onGoToAgent(activeShipment.id)}
          className="btn-secondary py-3 px-5"
        >
          <FileDown className="h-4 w-4 text-[#059669]" />
          Download PDF Quote
        </button>
        <button
          id="btn-track-this-shipment"
          type="button"
          onClick={() => {
            if (activeShipment.status === 'IN_TRANSIT' || activeShipment.status === 'AT_PORT') {
              onGoToDesk(activeShipment.id);
            } else {
              setShowPromoteModal(true);
            }
          }}
          className="btn-primary py-3 px-6 text-[15px]"
        >
          Track This Shipment
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {/* Start Tracking Bottom Sheet (Mobile) / Modal (Desktop) */}
      {showPromoteModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F172A]/45 sm:p-4 backdrop-blur-[2px]">
          <div className="bg-white w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-[#E2E8F0] p-5 sm:p-6 max-h-[90dvh] overflow-y-auto space-y-5 shadow-xl pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-[#0F172A]">Start tracking this shipment</h3>
                <p className="mt-1 text-sm text-[#64748B]">
                  We&apos;ll set up your document checklist and free port days countdown.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPromoteModal(false)}
                aria-label="Close"
                className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F5F9] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handlePromote} className="space-y-4">
              <div>
                <span className="block text-sm font-medium text-[#0F172A] mb-1.5">
                  Where is your shipment?
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPromoteStatus('IN_TRANSIT')}
                    className={`rounded-xl border px-3 py-2.5 text-sm font-semibold cursor-pointer ${
                      promoteStatus === 'IN_TRANSIT'
                        ? 'border-[#059669] bg-[#ECFDF5] text-[#047857]'
                        : 'border-[#E2E8F0] text-[#475569]'
                    }`}
                  >
                    On the sea
                  </button>
                  <button
                    type="button"
                    onClick={() => setPromoteStatus('AT_PORT')}
                    className={`rounded-xl border px-3 py-2.5 text-sm font-semibold cursor-pointer ${
                      promoteStatus === 'AT_PORT'
                        ? 'border-[#059669] bg-[#ECFDF5] text-[#047857]'
                        : 'border-[#E2E8F0] text-[#475569]'
                    }`}
                  >
                    At Lagos port
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="promote-arrival"
                    className="block text-xs font-semibold text-[#475569] mb-1"
                  >
                    {promoteStatus === 'AT_PORT' ? 'Arrival date' : 'Expected arrival'}
                  </label>
                  <input
                    id="promote-arrival"
                    type="date"
                    value={promoteArrivalDate}
                    onChange={(e) => setPromoteArrivalDate(e.target.value)}
                    className="field-input text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="promote-free-days"
                    className="block text-xs font-semibold text-[#475569] mb-1"
                  >
                    Free port days
                  </label>
                  <input
                    id="promote-free-days"
                    type="number"
                    min={0}
                    max={60}
                    value={promoteFreeDays}
                    onChange={(e) => setPromoteFreeDays(e.target.value)}
                    className="field-input text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="promote-whatsapp"
                  className="block text-xs font-semibold text-[#475569] mb-1"
                >
                  WhatsApp number for reminders (optional)
                </label>
                <input
                  id="promote-whatsapp"
                  type="tel"
                  placeholder="+234 803 000 0000"
                  value={promoteWhatsapp}
                  onChange={(e) => setPromoteWhatsapp(e.target.value)}
                  className="field-input text-sm tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="promote-email"
                  className="block text-xs font-semibold text-[#475569] mb-1"
                >
                  Email address (optional)
                </label>
                <input
                  id="promote-email"
                  type="email"
                  placeholder="you@yourbusiness.ng"
                  value={promoteEmail}
                  onChange={(e) => setPromoteEmail(e.target.value)}
                  className="field-input text-sm"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPromoteModal(false)}
                  className="btn-secondary min-h-[46px] sm:min-h-0"
                >
                  Cancel
                </button>
                <button
                  id="btn-confirm-promote"
                  type="submit"
                  disabled={isPromoting}
                  className="btn-primary min-h-[48px] sm:min-h-0"
                >
                  {isPromoting ? 'Starting…' : 'Start Tracking'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
