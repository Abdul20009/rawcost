import { useEffect, useMemo, useState } from 'react';
import {
  TrendingUp,
  Clock,
  ShieldCheck,
  Ship,
  Save,
  RotateCcw,
  AlertTriangle,
  Info,
  X,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import { calculateDealCheck } from '../lib/calculator.ts';
import {
  formatDateShort,
  formatFx,
  formatNgn,
  formatPct,
  formatUsd,
  MODE_LABELS,
  PORT_LABELS,
} from '../lib/format.ts';
import type { ScenarioInput, ScenarioKey, ScenarioSet, Shipment } from '../lib/types.ts';
import { DecisionBadge } from './DecisionBadge.tsx';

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

const SCENARIO_META: Record<
  ScenarioKey,
  { title: string; subtitle: string; ring: string; headerBg: string; headerText: string }
> = {
  good: {
    title: 'Good Case',
    subtitle: 'Spot parallel FX · 0% uplift · No delay',
    ring: 'border-[#B6E2CC]',
    headerBg: 'bg-[#E7F6EF]',
    headerText: 'text-[#0F7A52]',
  },
  normal: {
    title: 'Normal Case',
    subtitle: 'Moderate buffer · Standard port fees',
    ring: 'border-[#0D4A3A]',
    headerBg: 'bg-[#EBF3F0]',
    headerText: 'text-[#0D4A3A]',
  },
  bad: {
    title: 'Bad Case',
    subtitle: 'Stressed FX · 20% uplift · Demurrage delay',
    ring: 'border-[#F1B7B7]',
    headerBg: 'bg-[#FDEAEA]',
    headerText: 'text-[#B91C1C]',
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
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Promote to Shipment Desk modal state
  const [showPromoteModal, setShowPromoteModal] = useState(false);
  const [promoteStatus, setPromoteStatus] = useState<'IN_TRANSIT' | 'AT_PORT'>('AT_PORT');
  const [promoteArrivalDate, setPromoteArrivalDate] = useState(new Date().toISOString().slice(0, 10));
  const [promoteFreeDays, setPromoteFreeDays] = useState('5');
  const [promoteWhatsapp, setPromoteWhatsapp] = useState('');
  const [promoteEmail, setPromoteEmail] = useState('');
  const [isPromoting, setIsPromoting] = useState(false);

  useEffect(() => {
    if (activeShipment) {
      setDraftScenarios(toScenarioSet(activeShipment));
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

  if (!activeShipment || !draftScenarios || !liveCalc) {
    return (
      <div className="ledger-card p-10 text-center">
        <p className="text-sm text-[#4E5650]">No deals yet. Run a New Deal Check to see scenario results.</p>
      </div>
    );
  }

  const normal = liveCalc.scenarios.normal;
  const good = liveCalc.scenarios.good;
  const bad = liveCalc.scenarios.bad;
  const fxBufferNgn =
    normal.breakEvenFxRate !== null ? normal.breakEvenFxRate - normal.fxScenario : null;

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
      setSaveMessage('Scenario adjustments saved to PostgreSQL.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save scenarios.');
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
        arrivalDate: promoteStatus === 'AT_PORT' ? promoteArrivalDate : promoteArrivalDate || null,
        freeDays: Math.max(0, Math.round(Number(promoteFreeDays) || 5)),
        whatsappPhone: promoteWhatsapp.trim() || null,
        contactEmail: promoteEmail.trim() || null,
      });
      onShipmentUpdated(updated);
      setShowPromoteModal(false);
      onGoToDesk(updated.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to promote shipment.');
    } finally {
      setIsPromoting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header + Deal Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171A17]">
            Deal Check Result
          </h1>
          <p className="mt-1 text-sm text-[#4E5650]">
            Adjust FX, uplift, port fees, or delay days below to stress-test your profit before committing.
          </p>
        </div>

        <div className="w-full sm:w-80">
          <label htmlFor="select-deal-result" className="sr-only">Select Deal</label>
          <select
            id="select-deal-result"
            value={activeShipment.id}
            onChange={(e) => onSelectShipment(e.target.value)}
            className="ledger-input pr-8 text-xs sm:text-sm font-semibold truncate"
          >
            {shipments.map((s) => (
              <option key={s.id} value={s.id}>
                [{s.scenariosJson.decision}] {s.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-[#F1B7B7] bg-[#FDEAEA] px-4 py-3 text-sm text-[#B91C1C]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {saveMessage && (
        <div className="rounded-xl border border-[#B6E2CC] bg-[#E7F6EF] px-4 py-2.5 text-sm font-medium text-[#0F7A52]">
          {saveMessage}
        </div>
      )}

      {/* Hero Decision Verdict */}
      <section className="ledger-card p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <DecisionBadge decision={liveCalc.decision} size="lg" />
              <span className="rounded-md bg-[#F0EEE7] px-2.5 py-1 font-mono text-xs font-semibold text-[#4E5650] tabular-nums">
                HS {activeShipment.hsCode}
              </span>
              {activeShipment.needsAgentReview && !activeShipment.agentVerifiedHs && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#FEF3DC] px-2.5 py-1 text-xs font-bold text-[#B45309]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Agent Review Flagged
                </span>
              )}
              {activeShipment.agentVerifiedHs && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#E7F6EF] px-2.5 py-1 text-xs font-bold text-[#0F7A52]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  HS Verified
                </span>
              )}
            </div>
            <h2 className="text-xl font-extrabold text-[#171A17]">{activeShipment.title}</h2>
            <p className="text-sm text-[#4E5650]">{liveCalc.decisionReason}</p>
            <p className="text-xs text-[#6C746D]">
              {activeShipment.quantity.toLocaleString('en-US')} units · Selling @ {formatNgn(activeShipment.sellingPriceNgn)}/unit · {PORT_LABELS[activeShipment.portName]} ({MODE_LABELS[activeShipment.shipmentMode]})
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              id="btn-open-promote-modal"
              type="button"
              onClick={() => setShowPromoteModal(true)}
              className="btn-primary"
            >
              <Ship className="h-4 w-4" />
              {activeShipment.status === 'DEAL_CHECK' ? 'Proceed to Shipment Desk' : 'Open Shipment Desk'}
            </button>
            <button
              id="btn-open-agent-view"
              type="button"
              onClick={() => onGoToAgent(activeShipment.id)}
              className="btn-secondary"
            >
              <ShieldCheck className="h-4 w-4 text-[#0D4A3A]" />
              Agent Quote & PDF
            </button>
          </div>
        </div>

        {/* Normal Case KPIs */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 border-t border-[#E5E2D9] pt-5">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6C746D]">
              Landed Cost / Unit
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold text-[#171A17] tabular-nums">
              {formatNgn(normal.costPerUnitNgn)}
            </div>
            <div className="text-[11px] text-[#6C746D]">Normal case</div>
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6C746D]">
              Expected Total Profit
            </div>
            <div
              className={`mt-1 font-mono text-xl font-extrabold tabular-nums ${
                normal.profitNgn >= 0 ? 'text-[#0F7A52]' : 'text-[#B91C1C]'
              }`}
            >
              {formatNgn(normal.profitNgn)}
            </div>
            <div className="text-[11px] text-[#6C746D]">Target ≥ {formatPct(activeShipment.targetMarginPct)}</div>
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6C746D]">
              Net Profit Margin
            </div>
            <div
              className={`mt-1 font-mono text-xl font-extrabold tabular-nums ${
                normal.marginPct >= activeShipment.targetMarginPct
                  ? 'text-[#0F7A52]'
                  : normal.profitNgn > 0
                    ? 'text-[#B45309]'
                    : 'text-[#B91C1C]'
              }`}
            >
              {formatPct(normal.marginPct)}
            </div>
            <div className="text-[11px] text-[#6C746D]">Bad case: {formatPct(bad.marginPct)}</div>
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6C746D]">
              Customs Payable
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold text-[#171A17] tabular-nums">
              {formatNgn(normal.customs.totalCustomsNgn)}
            </div>
            <div className="text-[11px] text-[#6C746D]">
              Locked @ {formatFx(activeShipment.customsFxRate, 0)}
            </div>
          </div>
        </div>
      </section>

      {/* Break-Even Differentiator Callout Cards */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="ledger-card p-5 sm:p-6 bg-[#FAF9F5]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0D4A3A]">
                <TrendingUp className="h-4 w-4" />
                Break-Even Dollar Rate
              </div>
              <div
                id="callout-breakeven-fx"
                className="mt-2 font-mono text-3xl font-extrabold text-[#171A17] tabular-nums"
              >
                {normal.breakEvenFxRate !== null ? formatFx(normal.breakEvenFxRate, 0) : 'Fully Paid'}
              </div>
            </div>
            {fxBufferNgn !== null && (
              <span
                className={`rounded-lg px-2.5 py-1 font-mono text-xs font-bold tabular-nums ${
                  fxBufferNgn >= 0
                    ? 'bg-[#E7F6EF] text-[#0F7A52]'
                    : 'bg-[#FDEAEA] text-[#B91C1C]'
                }`}
              >
                {fxBufferNgn >= 0 ? `+₦${Math.round(fxBufferNgn)} buffer` : `-₦${Math.abs(Math.round(fxBufferNgn))} underwater`}
              </span>
            )}
          </div>
          <p className="mt-2.5 text-xs text-[#4E5650] leading-relaxed">
            {normal.breakEvenFxRate !== null
              ? `Exact exchange rate on your unpaid ${formatUsd(normal.unpaidUsd)} balance at which net profit hits ₦0 (Normal case).`
              : 'You have paid 100% of CIF already, so this shipment has zero open FX exposure on the goods balance.'}
          </p>
        </div>

        <div className="ledger-card p-5 sm:p-6 bg-[#FAF9F5]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0D4A3A]">
                <Clock className="h-4 w-4" />
                Break-Even Delay Days
              </div>
              <div
                id="callout-breakeven-days"
                className="mt-2 font-mono text-3xl font-extrabold text-[#171A17] tabular-nums"
              >
                {normal.breakEvenDelayDays !== null
                  ? `${normal.breakEvenDelayDays} days`
                  : 'N/A'}
              </div>
            </div>
            <span className="rounded-lg bg-[#F0EEE7] px-2.5 py-1 font-mono text-xs font-bold text-[#4E5650] tabular-nums">
              {formatNgn(normal.dailyDemurrageNgn)}/day
            </span>
          </div>
          <p className="mt-2.5 text-xs text-[#4E5650] leading-relaxed">
            Maximum demurrage days past the port free period before your Normal-case profit ({formatNgn(normal.profitAtZeroDemurrageNgn)} at 0 delay days) drops below ₦0.
          </p>
        </div>
      </section>

      {/* 3 Editable Scenario Cards */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold text-[#171A17]">
            Editable Scenarios (Good / Normal / Bad)
          </h2>
          <div className="flex items-center gap-2">
            {isDirty && (
              <button
                type="button"
                onClick={() => {
                  setDraftScenarios(toScenarioSet(activeShipment));
                  setIsDirty(false);
                }}
                className="btn-secondary py-1.5 px-3 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
            <button
              id="btn-save-scenarios"
              type="button"
              onClick={handleSaveScenarios}
              disabled={!isDirty || isSaving}
              className="btn-primary py-1.5 px-3 text-xs"
            >
              <Save className="h-3.5 w-3.5" />
              {isSaving ? 'Saving…' : 'Save Scenario Edits'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {(['good', 'normal', 'bad'] as ScenarioKey[]).map((key) => {
            const meta = SCENARIO_META[key];
            const res = key === 'good' ? good : key === 'normal' ? normal : bad;
            const input = draftScenarios[key];

            return (
              <article
                key={key}
                id={`scenario-card-${key}`}
                className={`ledger-card overflow-hidden border-2 ${meta.ring}`}
              >
                <div className={`px-4 py-3 ${meta.headerBg} flex items-center justify-between`}>
                  <div>
                    <h3 className={`text-sm font-extrabold ${meta.headerText}`}>{meta.title}</h3>
                    <p className="text-[11px] text-[#4E5650]">{meta.subtitle}</p>
                  </div>
                  <span
                    className={`font-mono text-sm font-extrabold tabular-nums ${
                      res.profitNgn >= 0 ? 'text-[#0F7A52]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {formatPct(res.marginPct)}
                  </span>
                </div>

                <div className="p-4 space-y-3">
                  {/* Editable Parameters */}
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <label htmlFor={`sc-${key}-fx`} className="block font-semibold text-[#4E5650] mb-1">
                        Unpaid FX (₦/$)
                      </label>
                      <input
                        id={`sc-${key}-fx`}
                        type="number"
                        min={1}
                        step={10}
                        value={input.fxScenario}
                        onChange={(e) => updateField(key, 'fxScenario', e.target.value)}
                        className="ledger-input py-1.5 text-xs font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label htmlFor={`sc-${key}-uplift`} className="block font-semibold text-[#4E5650] mb-1">
                        Uplift (%)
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
                        className="ledger-input py-1.5 text-xs font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label htmlFor={`sc-${key}-port`} className="block font-semibold text-[#4E5650] mb-1">
                        Port & Truck (₦)
                      </label>
                      <input
                        id={`sc-${key}-port`}
                        type="number"
                        min={0}
                        step={25000}
                        value={input.portAndTruckingNgn}
                        onChange={(e) => updateField(key, 'portAndTruckingNgn', e.target.value)}
                        className="ledger-input py-1.5 text-xs font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label htmlFor={`sc-${key}-days`} className="block font-semibold text-[#4E5650] mb-1">
                        Demurrage Days
                      </label>
                      <input
                        id={`sc-${key}-days`}
                        type="number"
                        min={0}
                        max={120}
                        step={1}
                        value={input.demurrageDays}
                        onChange={(e) => updateField(key, 'demurrageDays', e.target.value)}
                        className="ledger-input py-1.5 text-xs font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Outputs */}
                  <dl className="border-t border-[#E5E2D9] pt-3 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-[#6C746D]">Goods & Freight</dt>
                      <dd className="font-mono font-medium text-[#171A17] tabular-nums">
                        {formatNgn(res.goodsCostNgn)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#6C746D]">Customs Total</dt>
                      <dd className="font-mono font-medium text-[#171A17] tabular-nums">
                        {formatNgn(res.customs.totalCustomsNgn)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#6C746D]">Port + Demurrage</dt>
                      <dd className="font-mono font-medium text-[#171A17] tabular-nums">
                        {formatNgn(res.portTotalNgn)}
                      </dd>
                    </div>
                    <div className="flex justify-between border-t border-[#F0EEE7] pt-1.5">
                      <dt className="font-semibold text-[#171A17]">Landed Cost / Unit</dt>
                      <dd className="font-mono font-bold text-[#171A17] tabular-nums">
                        {formatNgn(res.costPerUnitNgn)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="font-semibold text-[#171A17]">Total Profit</dt>
                      <dd
                        className={`font-mono font-extrabold tabular-nums ${
                          res.profitNgn >= 0 ? 'text-[#0F7A52]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {formatNgn(res.profitNgn)}
                      </dd>
                    </div>
                    <div className="flex justify-between text-[11px] text-[#6C746D]">
                      <dt>Break-Even FX / Delay</dt>
                      <dd className="font-mono tabular-nums">
                        {res.breakEvenFxRate !== null ? formatFx(res.breakEvenFxRate, 0) : 'Paid'} ·{' '}
                        {res.breakEvenDelayDays !== null ? `${res.breakEvenDelayDays}d` : '—'}
                      </dd>
                    </div>
                  </dl>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Detailed Customs Breakdown & Rate Provenance Table */}
      <section className="ledger-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5E2D9] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#171A17]">
              Nigeria Customs Charge Breakdown (Normal vs. Bad)
            </h2>
            <p className="text-xs text-[#6C746D]">
              Every rate is traceable to PostgreSQL tariff, FX, and port benchmark records.
            </p>
          </div>
          {activeShipment.tariff?.requiresPermit && (
            <span className="rounded-md bg-[#FEF3DC] px-2.5 py-1 text-xs font-bold text-[#B45309]">
              Permit Required: {activeShipment.tariff.requiresPermit}
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF9F5] border-b border-[#E5E2D9] text-left text-xs font-semibold text-[#4E5650]">
                <th className="px-5 py-3">Line Item</th>
                <th className="px-4 py-3">Basis</th>
                <th className="px-4 py-3 text-right">Normal (NGN)</th>
                <th className="px-4 py-3 text-right">Bad (+Uplift)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EEE7] text-xs sm:text-sm">
              <tr>
                <td className="px-5 py-2.5 font-medium">Assessed CIF Value</td>
                <td className="px-4 py-2.5 text-[#6C746D] font-mono tabular-nums">
                  {formatUsd(normal.customs.cifUsd)} @ {formatFx(activeShipment.customsFxRate, 0)}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatNgn(normal.customs.cifNgn)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatNgn(bad.customs.cifNgn)}</td>
              </tr>
              <tr>
                <td className="px-5 py-2.5 font-medium">Import Duty (ID)</td>
                <td className="px-4 py-2.5 text-[#6C746D]">
                  {formatPct((activeShipment.tariff?.dutyRate ?? 0) * 100, 1)} of CIF
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatNgn(normal.customs.importDutyNgn)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatNgn(bad.customs.importDutyNgn)}</td>
              </tr>
              <tr>
                <td className="px-5 py-2.5 font-medium">Surcharge</td>
                <td className="px-4 py-2.5 text-[#6C746D]">7.0% of Import Duty</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatNgn(normal.customs.surchargeNgn)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatNgn(bad.customs.surchargeNgn)}</td>
              </tr>
              <tr>
                <td className="px-5 py-2.5 font-medium">
                  {normal.customs.fobLevyType === 'CISS_1' ? 'CISS Levy' : 'FCS Levy'}
                </td>
                <td className="px-4 py-2.5 text-[#6C746D]">
                  {formatPct(normal.customs.fobLevyRate * 100, 0)} of FOB ({formatUsd(activeShipment.fobUsd)})
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatNgn(normal.customs.fobLevyNgn)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatNgn(bad.customs.fobLevyNgn)}</td>
              </tr>
              <tr>
                <td className="px-5 py-2.5 font-medium">ETLS Levy</td>
                <td className="px-4 py-2.5 text-[#6C746D]">0.5% of CIF</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatNgn(normal.customs.etlsNgn)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatNgn(bad.customs.etlsNgn)}</td>
              </tr>
              <tr>
                <td className="px-5 py-2.5 font-medium">Value Added Tax (VAT)</td>
                <td className="px-4 py-2.5 text-[#6C746D]">
                  {normal.customs.isVatExempt ? (
                    <span className="rounded bg-[#E7F6EF] px-1.5 py-0.5 text-[11px] font-bold text-[#0F7A52]">
                      VAT Exempt (0%)
                    </span>
                  ) : (
                    '7.5% of (CIF + Duty + Levies)'
                  )}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatNgn(normal.customs.vatNgn)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatNgn(bad.customs.vatNgn)}</td>
              </tr>
              <tr className="bg-[#FAF9F5] font-bold">
                <td className="px-5 py-3 text-[#0D4A3A]">Total Customs Payable</td>
                <td className="px-4 py-3 text-xs font-normal text-[#6C746D]">Sum of duties & levies</td>
                <td className="px-4 py-3 text-right font-mono text-[#0D4A3A] tabular-nums">
                  {formatNgn(normal.customs.totalCustomsNgn)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-[#B91C1C] tabular-nums">
                  {formatNgn(bad.customs.totalCustomsNgn)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Provenance Strip */}
        <div className="bg-[#FAF9F5] border-t border-[#E5E2D9] px-5 py-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[11px] text-[#6C746D]">
          <span className="inline-flex items-center gap-1 font-semibold text-[#4E5650]">
            <Info className="h-3.5 w-3.5 text-[#0D4A3A]" />
            Rate Sources:
          </span>
          <span>Tariff: {liveCalc.provenance.dutySource} ({formatDateShort(liveCalc.provenance.dutyEffectiveDate)})</span>
          <span>CBN FX: {liveCalc.provenance.cbnSource} ({formatDateShort(liveCalc.provenance.cbnEffectiveDate)})</span>
          <span>Parallel: {liveCalc.provenance.parallelSource} ({formatDateShort(liveCalc.provenance.parallelEffectiveDate)})</span>
          <span>Port: {liveCalc.provenance.portSource} ({formatDateShort(liveCalc.provenance.portEffectiveDate)})</span>
        </div>
      </section>

      {/* Promote to Shipment Desk Modal */}
      {showPromoteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
          <div className="ledger-card w-full max-w-md p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-extrabold text-[#171A17]">
                  Move to Shipment Desk
                </h3>
                <p className="text-xs text-[#6C746D] mt-0.5">
                  Initializes the 6-document checklist & WhatsApp reminder queue.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPromoteModal(false)}
                className="rounded-lg p-1 text-[#6C746D] hover:bg-[#F0EEE7] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handlePromote} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#4E5650] mb-1">Shipment Status</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPromoteStatus('IN_TRANSIT')}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer ${
                      promoteStatus === 'IN_TRANSIT'
                        ? 'border-[#0D4A3A] bg-[#EBF3F0] text-[#0D4A3A]'
                        : 'border-[#E5E2D9] text-[#4E5650]'
                    }`}
                  >
                    In Transit (At Sea)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPromoteStatus('AT_PORT')}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer ${
                      promoteStatus === 'AT_PORT'
                        ? 'border-[#0D4A3A] bg-[#EBF3F0] text-[#0D4A3A]'
                        : 'border-[#E5E2D9] text-[#4E5650]'
                    }`}
                  >
                    At Lagos Port
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="promote-arrival" className="block text-xs font-semibold text-[#4E5650] mb-1">
                    {promoteStatus === 'AT_PORT' ? 'Arrival Date' : 'ETA Date'}
                  </label>
                  <input
                    id="promote-arrival"
                    type="date"
                    value={promoteArrivalDate}
                    onChange={(e) => setPromoteArrivalDate(e.target.value)}
                    className="ledger-input text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="promote-free-days" className="block text-xs font-semibold text-[#4E5650] mb-1">
                    Port Free Days
                  </label>
                  <input
                    id="promote-free-days"
                    type="number"
                    min={0}
                    max={60}
                    value={promoteFreeDays}
                    onChange={(e) => setPromoteFreeDays(e.target.value)}
                    className="ledger-input text-xs font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="promote-whatsapp" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  WhatsApp Number (Primary Alerts)
                </label>
                <input
                  id="promote-whatsapp"
                  type="tel"
                  placeholder="+234803..."
                  value={promoteWhatsapp}
                  onChange={(e) => setPromoteWhatsapp(e.target.value)}
                  className="ledger-input text-xs font-mono"
                />
              </div>

              <div>
                <label htmlFor="promote-email" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Email Fallback (Optional)
                </label>
                <input
                  id="promote-email"
                  type="email"
                  placeholder="ops@company.ng"
                  value={promoteEmail}
                  onChange={(e) => setPromoteEmail(e.target.value)}
                  className="ledger-input text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPromoteModal(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button
                  id="btn-confirm-promote"
                  type="submit"
                  disabled={isPromoting}
                  className="btn-primary"
                >
                  {isPromoting ? 'Promoting…' : 'Start Tracking'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
