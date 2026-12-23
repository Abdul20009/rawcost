import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import {
  CATEGORY_LABELS,
  formatFx,
  formatNgn,
  formatPct,
  formatUsd,
  MODE_LABELS,
  PORT_LABELS,
} from '../lib/format.ts';
import type {
  FobLevyType,
  PortName,
  RatesLatestResponse,
  Shipment,
  ShipmentMode,
  TariffCategory,
  TariffRate,
  TariffSuggestion,
} from '../lib/types.ts';
import { GLOSSARY, InfoTooltip } from './InfoTooltip.tsx';

interface DealCheckFormProps {
  rates: RatesLatestResponse;
  tariffs: TariffRate[];
  onCreated: (shipment: Shipment) => void;
}

const CHARGER_HS_CODE = '8504.40.90.00';
const SMARTPHONE_HS_CODE = '8517.13.00.00';
const DEFAULT_MMIA_ESTIMATE_NGN = 350000;

const CATEGORIES: Array<{ id: TariffCategory | 'ALL'; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'MOBILE_DEVICES', label: 'Phones & Tablets' },
  { id: 'PHONE_ACCESSORIES', label: 'Phone Accessories' },
  { id: 'COMPUTER_PARTS', label: 'Computer Parts' },
  { id: 'SOLAR', label: 'Solar Equipment' },
];

const SHORT_PORT_LABELS: Record<PortName, string> = {
  APAPA: 'Apapa',
  TINCAN: 'Tin Can',
  LEKKI: 'Lekki',
  MMIA_AIR: 'Air (MMIA)',
};

const SHORT_MODE_LABELS: Record<Exclude<ShipmentMode, 'AIR_CARGO'>, string> = {
  FCL_20FT: '20ft Full',
  FCL_40FT: '40ft Full',
  LCL: 'Shared (LCL)',
};

function formatPermitBadge(permit: string): string {
  const lower = permit.toLowerCase();
  if (lower.includes('approval') || lower.includes('registration')) {
    return `Needs ${permit}`;
  }
  return `Needs ${permit} permit`;
}

function resolveDefaultChargerHs(tariffs: TariffRate[]): string {
  return tariffs.find((t) => t.hsCode === CHARGER_HS_CODE)?.hsCode ?? tariffs[0]?.hsCode ?? CHARGER_HS_CODE;
}

export function DealCheckForm({ rates, tariffs, onCreated }: DealCheckFormProps) {
  const [title, setTitle] = useState('65W USB-C GaN Chargers');
  const [categoryFilter, setCategoryFilter] = useState<TariffCategory | 'ALL'>('PHONE_ACCESSORIES');
  const [suggestions, setSuggestions] = useState<TariffSuggestion[]>([]);
  const [noExactMatch, setNoExactMatch] = useState(false);
  const [lastMatchedQuery, setLastMatchedQuery] = useState('');
  const [needsAgentReview, setNeedsAgentReview] = useState(false);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [selectedHsCode, setSelectedHsCode] = useState(() => resolveDefaultChargerHs(tariffs));
  const [showFullCatalog, setShowFullCatalog] = useState(false);
  const [showMoreRates, setShowMoreRates] = useState(false);

  // Quantity & Prices
  const [quantity, setQuantity] = useState('1000');
  const [sellingPriceNgn, setSellingPriceNgn] = useState('36000');
  const [fobUsd, setFobUsd] = useState('10000');
  const [freightUsd, setFreightUsd] = useState('1750');
  const [insuranceUsd, setInsuranceUsd] = useState('250');

  // Payment & Port
  const [paymentMode, setPaymentMode] = useState<'PERCENT' | 'USD'>('PERCENT');
  const [paidPercent, setPaidPercent] = useState('30');
  const [paidUsdInput, setPaidUsdInput] = useState('3600');
  const [paidFxRate, setPaidFxRate] = useState('1600');

  // Rate options (tucked neatly under "More cost & rate options")
  const [customsFxRate, setCustomsFxRate] = useState(String(rates.cbnCustoms.rate));
  const [parallelFxRate, setParallelFxRate] = useState(String(rates.parallelNgn.rate));
  const [fobLevyType, setFobLevyType] = useState<FobLevyType>('FCS_4');
  const [targetMarginPct, setTargetMarginPct] = useState('15');
  const [portName, setPortName] = useState<PortName>('TINCAN');
  const [shipmentMode, setShipmentMode] = useState<ShipmentMode>('FCL_20FT');
  const [airFreightEstimateNgn, setAirFreightEstimateNgn] = useState(() => {
    const mmia = rates.portBenchmarks.find(
      (b) => b.portName === 'MMIA_AIR' && b.shipmentMode === 'AIR_CARGO',
    );
    return String(mmia?.portAndTruckingNgn ?? DEFAULT_MMIA_ESTIMATE_NGN);
  });
  const [applyCalibration, setApplyCalibration] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Prevent auto-match from firing until the user edits the product name directly
  const userEditedTitleRef = useRef(false);

  useEffect(() => {
    if (
      selectedHsCode &&
      tariffs.length > 0 &&
      !tariffs.some((t) => t.hsCode === selectedHsCode)
    ) {
      setSelectedHsCode(resolveDefaultChargerHs(tariffs));
    }
  }, [tariffs, selectedHsCode]);

  const selectedTariff = useMemo(
    () => (selectedHsCode ? tariffs.find((t) => t.hsCode === selectedHsCode) ?? null : null),
    [tariffs, selectedHsCode],
  );

  const filteredCatalog = useMemo(
    () =>
      categoryFilter === 'ALL'
        ? tariffs
        : tariffs.filter((t) => t.category === categoryFilter),
    [tariffs, categoryFilter],
  );

  const selectedBenchmark = useMemo(
    () =>
      rates.portBenchmarks.find(
        (b) => b.portName === portName && b.shipmentMode === shipmentMode,
      ) ??
      rates.portBenchmarks.find((b) => b.portName === portName) ??
      rates.portBenchmarks[0],
    [rates.portBenchmarks, portName, shipmentMode],
  );

  const airEstimateNum = Math.max(0, Number(airFreightEstimateNgn) || 0);

  const portCalibration = useMemo(
    () => rates.calibrationByPort?.find((c) => c.portName === portName) ?? null,
    [rates.calibrationByPort, portName],
  );

  const supplierCostNum = Math.max(0, Number(fobUsd) || 0);
  const shippingCostNum = Math.max(0, Number(freightUsd) || 0);
  const insuranceNum = Math.max(0, Number(insuranceUsd) || 0);
  const goodsAndShippingUsd = supplierCostNum + shippingCostNum + insuranceNum;
  const expectedSalesNgn = Math.max(0, Number(quantity) || 0) * Math.max(0, Number(sellingPriceNgn) || 0);

  const paidUsdComputed = useMemo(() => {
    if (paymentMode === 'PERCENT') {
      const pct = Math.max(0, Math.min(100, Number(paidPercent) || 0));
      return (goodsAndShippingUsd * pct) / 100;
    }
    return Math.max(0, Math.min(goodsAndShippingUsd, Number(paidUsdInput) || 0));
  }, [paymentMode, paidPercent, paidUsdInput, goodsAndShippingUsd]);

  const balanceLeftUsd = Math.max(0, goodsAndShippingUsd - paidUsdComputed);

  async function runMatch(queryText: string, cat: TariffCategory | 'ALL') {
    const trimmed = queryText.trim();
    setIsSuggesting(true);
    setError(null);
    try {
      const res = await api.suggestTariffs(trimmed, cat === 'ALL' ? undefined : cat);
      setSuggestions(res.suggestions);
      setLastMatchedQuery(trimmed);

      const topConfidence = res.suggestions[0]?.confidence ?? 0;
      const isLowConfidence =
        Boolean(res.noExactMatch) || res.suggestions.length === 0 || topConfidence < 65;

      if (isLowConfidence) {
        // Safe fallback: never silently auto-select a wrong HS code
        setNoExactMatch(true);
        setSelectedHsCode('');
        setNeedsAgentReview(true);
      } else {
        const best = res.suggestions[0];
        setNoExactMatch(false);
        setSelectedHsCode(best.hsCode);
        setNeedsAgentReview(res.needsAgentReview || best.hsCode === SMARTPHONE_HS_CODE);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not match a product code right now. You can pick one from the list below.',
      );
    } finally {
      setIsSuggesting(false);
    }
  }

  // Gentle debounced auto-match after the user types a product name
  useEffect(() => {
    if (!userEditedTitleRef.current) return;
    const trimmed = title.trim();
    if (trimmed.length < 3) return;
    const handle = window.setTimeout(() => {
      void runMatch(trimmed, categoryFilter);
    }, 450);
    return () => window.clearTimeout(handle);
  }, [title, categoryFilter]);

  function loadSampleOrder() {
    userEditedTitleRef.current = false;
    setTitle('65W USB-C GaN Chargers');
    setCategoryFilter('PHONE_ACCESSORIES');
    setSelectedHsCode(resolveDefaultChargerHs(tariffs));
    setSuggestions([]);
    setNoExactMatch(false);
    setLastMatchedQuery('');
    setNeedsAgentReview(false);
    setQuantity('1000');
    setSellingPriceNgn('36000');
    setFobUsd('10000');
    setFreightUsd('1750');
    setInsuranceUsd('250');
    setPaymentMode('PERCENT');
    setPaidPercent('30');
    setPaidUsdInput('3600');
    setPaidFxRate('1600');
    setCustomsFxRate(String(rates.cbnCustoms.rate));
    setParallelFxRate(String(rates.parallelNgn.rate));
    setFobLevyType('FCS_4');
    setTargetMarginPct('15');
    setPortName('TINCAN');
    setShipmentMode('FCL_20FT');
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const qty = Math.round(Number(quantity));
    const sellPrice = Number(sellingPriceNgn);
    const cFx = Number(customsFxRate);
    const pFx = Number(parallelFxRate);
    const pdFx = Number(paidFxRate) || pFx;

    if (!title.trim() || title.trim().length < 2) {
      setError('Please enter what product you are buying.');
      return;
    }
    if (!selectedHsCode) {
      setError('Please pick the closest product code below before checking your profit.');
      return;
    }
    if (!Number.isFinite(qty) || qty < 1) {
      setError('Please enter at least 1 unit.');
      return;
    }
    if (!Number.isFinite(sellPrice) || sellPrice <= 0) {
      setError('Please enter your planned selling price per item in Naira.');
      return;
    }
    if (supplierCostNum <= 0) {
      setError('Please enter your total supplier cost in Dollars.');
      return;
    }
    if (!Number.isFinite(cFx) || cFx <= 0 || !Number.isFinite(pFx) || pFx <= 0) {
      setError('Exchange rates must be greater than zero.');
      return;
    }

    setIsSubmitting(true);
    try {
      const shipment = await api.createDealCheck({
        title: title.trim(),
        hsCode: selectedHsCode,
        needsAgentReview,
        quantity: qty,
        sellingPriceNgn: sellPrice,
        fobUsd: supplierCostNum,
        freightUsd: shippingCostNum,
        insuranceUsd: insuranceNum,
        paidUsd: Number(paidUsdComputed.toFixed(2)),
        paidFxRate: pdFx,
        customsFxRate: cFx,
        fobLevyType,
        targetMarginPct: Number(targetMarginPct) || 15,
        portName,
        shipmentMode: portName === 'MMIA_AIR' ? 'AIR_CARGO' : shipmentMode,
        customPortAndTruckingNgn: portName === 'MMIA_AIR' ? airEstimateNum : undefined,
        parallelFxRate: pFx,
        applyCalibration: Boolean(portCalibration && portCalibration.sampleCount > 0 && applyCalibration),
      });
      onCreated(shipment);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not calculate your profit right now. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Clean Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0F172A]">
            Enter your order
          </h1>
          <p className="mt-1 text-sm sm:text-[15px] text-[#475569]">
            Check your real cost per item and profit before you pay your supplier.
          </p>
        </div>
        <button
          id="btn-load-sample-order"
          type="button"
          onClick={loadSampleOrder}
          className="btn-secondary shrink-0 self-start sm:self-auto"
        >
          <Sparkles className="h-4 w-4 text-[#059669]" />
          Try Sample Order
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-12 items-start">
        {/* Mobile Top Live Summary Strip */}
        <div className="lg:hidden surface-card p-3.5 grid grid-cols-3 gap-2 divide-x divide-[#F1F5F9] text-center">
          <div className="px-1">
            <div className="text-[10px] font-medium text-[#64748B]">Goods + Ship</div>
            <div className="mt-0.5 text-sm font-extrabold text-[#0F172A] tabular-nums">
              {formatUsd(goodsAndShippingUsd, 0)}
            </div>
          </div>
          <div className="px-1">
            <div className="text-[10px] font-medium text-[#64748B]">Balance Left</div>
            <div className="mt-0.5 text-sm font-extrabold text-[#D97706] tabular-nums">
              {formatUsd(balanceLeftUsd, 0)}
            </div>
          </div>
          <div className="px-1">
            <div className="text-[10px] font-medium text-[#64748B]">Est. Sales</div>
            <div className="mt-0.5 text-sm font-extrabold text-[#059669] tabular-nums truncate">
              {formatNgn(expectedSalesNgn)}
            </div>
          </div>
        </div>

        {/* Left: 3 Bite-Sized Cards */}
        <div className="lg:col-span-8 space-y-5">
          {/* Card 1: What are you buying? */}
          <section className="surface-card p-4 sm:p-6 space-y-4 sm:space-y-5">
            <h2 className="text-base sm:text-lg font-bold text-[#0F172A]">
              What are you buying?
            </h2>

            {/* Category pills — single-row scrollable on phones */}
            <div className="flex flex-nowrap overflow-x-auto no-scrollbar -mx-1 px-1 pb-0.5 sm:flex-wrap sm:overflow-visible gap-2">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  id={`cat-filter-${cat.id}`}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`shrink-0 min-h-[36px] rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    categoryFilter === cat.id
                      ? 'border-[#059669] bg-[#ECFDF5] text-[#047857]'
                      : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Product Name + Match Button */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="flex-1">
                <label
                  htmlFor="input-product-title"
                  className="block text-sm font-medium text-[#0F172A] mb-1.5"
                >
                  Product name
                </label>
                <input
                  id="input-product-title"
                  type="text"
                  value={title}
                  onChange={(e) => {
                    userEditedTitleRef.current = true;
                    setTitle(e.target.value);
                  }}
                  placeholder="e.g. 65W USB-C GaN Chargers, 550W Solar Panels, 1TB SSD"
                  className="field-input"
                  required
                />
              </div>
              <div className="sm:self-end">
                <button
                  id="btn-match-product"
                  type="button"
                  onClick={() => void runMatch(title, categoryFilter)}
                  disabled={isSuggesting}
                  className="btn-secondary w-full sm:w-auto h-[44px]"
                >
                  <Search className="h-4 w-4 text-[#059669]" />
                  {isSuggesting ? 'Matching…' : 'Match Code'}
                </button>
              </div>
            </div>

            {/* No exact match amber warning */}
            {noExactMatch && (
              <div
                id="no-exact-match-warning"
                role="alert"
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-4 py-3.5 text-sm text-[#92400E]"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#D97706]" />
                  <span>
                    No exact product match found for &lsquo;{lastMatchedQuery || title}&rsquo;. Pick
                    the closest item below or confirm the code with a clearing agent before paying
                    your supplier.
                  </span>
                </div>
                <button
                  id="btn-toggle-catalog"
                  type="button"
                  onClick={() => setShowFullCatalog((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#B45309] hover:text-[#92400E] shrink-0 self-start sm:self-center cursor-pointer"
                >
                  {showFullCatalog ? 'Close list' : 'Browse full list'}
                  {showFullCatalog ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            )}

            {/* Auto-matched product code */}
            {selectedTariff && (
              <div className="surface-subtle p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B]">
                      Matched code
                      <InfoTooltip term="HS Code" text={GLOSSARY.hsCode} align="left" />
                    </span>
                    <span className="rounded-md bg-white border border-[#E2E8F0] px-2 py-0.5 text-xs font-bold text-[#0F172A] tabular-nums">
                      {selectedTariff.hsCode}
                    </span>
                    <span className="rounded-md bg-[#ECFDF5] px-2 py-0.5 text-xs font-semibold text-[#047857] tabular-nums">
                      {formatPct(selectedTariff.dutyRate * 100, 0)} import duty
                    </span>
                    {selectedTariff.isVatExempt && (
                      <span className="rounded-md bg-[#ECFDF5] px-2 py-0.5 text-xs font-semibold text-[#047857]">
                        No VAT
                      </span>
                    )}
                    {selectedTariff.requiresPermit && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-xs font-semibold text-[#B45309]">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                        {formatPermitBadge(selectedTariff.requiresPermit)}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-medium text-[#0F172A]">
                    {selectedTariff.description}
                  </p>
                  {selectedTariff.hsCode === SMARTPHONE_HS_CODE && (
                    <p
                      id="smartphone-duty-note"
                      className="text-xs font-medium text-[#B45309]"
                    >
                      Confirm exact duty &amp; any levy with a licensed clearing agent — published
                      rates vary between 5% and 20%.
                    </p>
                  )}
                </div>

                <button
                  id="btn-toggle-catalog"
                  type="button"
                  onClick={() => setShowFullCatalog((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#059669] hover:text-[#047857] shrink-0 self-start sm:self-center cursor-pointer"
                >
                  {showFullCatalog ? 'Close list' : 'Change product'}
                  {showFullCatalog ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            )}

            {/* Top 3 suggestions when user searches */}
            {suggestions.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#64748B]">Closest matches — tap to pick one:</p>
                <div className="grid grid-cols-1 gap-2">
                  {suggestions.map((sug) => {
                    const isSelected = selectedHsCode === sug.hsCode;
                    return (
                      <button
                        key={sug.hsCode}
                        type="button"
                        onClick={() => {
                          userEditedTitleRef.current = false;
                          setSelectedHsCode(sug.hsCode);
                          setNoExactMatch(false);
                          if (sug.hsCode === SMARTPHONE_HS_CODE) {
                            setNeedsAgentReview(true);
                          }
                        }}
                        className={`w-full text-left rounded-xl border px-3.5 py-3 transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-[#059669] bg-[#ECFDF5]/60'
                            : 'border-[#E2E8F0] bg-white hover:border-[#CBD5E1]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#0F172A] truncate">
                              {sug.description}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                              <span className="tabular-nums font-medium">{sug.hsCode}</span>
                              <span className="tabular-nums">{(sug.dutyRate * 100).toFixed(0)}% duty</span>
                              {sug.requiresPermit && (
                                <span className="font-semibold text-[#B45309]">
                                  Needs {sug.requiresPermit}
                                </span>
                              )}
                            </div>
                          </div>
                          {isSelected && (
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#059669] text-white">
                              <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Full product picker */}
            {showFullCatalog && (
              <div className="max-h-60 overflow-y-auto rounded-xl border border-[#E2E8F0] divide-y divide-[#F1F5F9]">
                {filteredCatalog.map((item) => {
                  const active = selectedHsCode === item.hsCode;
                  return (
                    <button
                      key={item.hsCode}
                      type="button"
                      onClick={() => {
                        userEditedTitleRef.current = false;
                        setSelectedHsCode(item.hsCode);
                        setNoExactMatch(false);
                        setShowFullCatalog(false);
                        if (item.hsCode === SMARTPHONE_HS_CODE) {
                          setNeedsAgentReview(true);
                        }
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm transition-colors cursor-pointer ${
                        active ? 'bg-[#ECFDF5] text-[#047857]' : 'bg-white hover:bg-[#F8FAFC] text-[#0F172A]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">{item.description}</div>
                        <div className="text-xs text-[#64748B] tabular-nums">
                          {item.hsCode} · {CATEGORY_LABELS[item.category]}
                        </div>
                      </div>
                      <span className="text-xs font-bold tabular-nums shrink-0 text-[#475569]">
                        {(item.dutyRate * 100).toFixed(0)}%{item.isVatExempt ? ' · No VAT' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <label className="flex items-center gap-2.5 text-sm text-[#475569] cursor-pointer">
              <input
                id="checkbox-agent-review"
                type="checkbox"
                checked={needsAgentReview}
                onChange={(e) => setNeedsAgentReview(e.target.checked)}
                className="h-4 w-4 rounded border-[#CBD5E1] accent-[#059669]"
              />
              Ask a clearing agent to double-check this product code before shipping
            </label>
          </section>

          {/* Card 2: Quantity & Prices */}
          <section className="surface-card p-5 sm:p-6 space-y-5">
            <h2 className="text-base sm:text-lg font-bold text-[#0F172A]">
              Quantity &amp; Prices
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="input-quantity"
                  className="block text-sm font-medium text-[#0F172A] mb-1.5"
                >
                  How many units?
                </label>
                <input
                  id="input-quantity"
                  type="number"
                  min={1}
                  step={1}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="field-input font-semibold tabular-nums"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="input-selling-price"
                  className="block text-sm font-medium text-[#0F172A] mb-1.5"
                >
                  Planned selling price per item (₦)
                </label>
                <input
                  id="input-selling-price"
                  type="number"
                  min={1}
                  step="any"
                  value={sellingPriceNgn}
                  onChange={(e) => setSellingPriceNgn(e.target.value)}
                  className="field-input font-semibold tabular-nums"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="input-supplier-cost"
                  className="block text-sm font-medium text-[#0F172A] mb-1.5"
                >
                  Total supplier cost ($)
                </label>
                <input
                  id="input-supplier-cost"
                  type="number"
                  min={0.01}
                  step="any"
                  value={fobUsd}
                  onChange={(e) => setFobUsd(e.target.value)}
                  className="field-input font-semibold tabular-nums"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="input-shipping-cost"
                  className="block text-sm font-medium text-[#0F172A] mb-1.5"
                >
                  Shipping cost ($)
                </label>
                <input
                  id="input-shipping-cost"
                  type="number"
                  min={0}
                  step="any"
                  value={freightUsd}
                  onChange={(e) => setFreightUsd(e.target.value)}
                  className="field-input font-semibold tabular-nums"
                />
              </div>
            </div>

            {/* Optional Advanced Rates Drawer */}
            <div className="border-t border-[#F1F5F9] pt-4">
              <button
                type="button"
                onClick={() => setShowMoreRates((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A] cursor-pointer"
              >
                {showMoreRates ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                More cost &amp; rate options (insurance, profit goal, exchange rates)
              </button>

              {showMoreRates && (
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="input-insurance-usd"
                      className="block text-xs font-semibold text-[#475569] mb-1"
                    >
                      Cargo insurance ($)
                    </label>
                    <input
                      id="input-insurance-usd"
                      type="number"
                      min={0}
                      step="any"
                      value={insuranceUsd}
                      onChange={(e) => setInsuranceUsd(e.target.value)}
                      className="field-input text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="input-target-margin"
                      className="block text-xs font-semibold text-[#475569] mb-1"
                    >
                      Target profit margin (%)
                    </label>
                    <input
                      id="input-target-margin"
                      type="number"
                      min={0}
                      max={90}
                      step="any"
                      value={targetMarginPct}
                      onChange={(e) => setTargetMarginPct(e.target.value)}
                      className="field-input text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="input-customs-fx"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#475569] mb-1"
                    >
                      Official Customs Rate (₦/$)
                      <InfoTooltip
                        term="Official Customs Rate"
                        text={GLOSSARY.officialCustomsRate}
                        align="left"
                      />
                    </label>
                    <input
                      id="input-customs-fx"
                      type="number"
                      min={1}
                      step="any"
                      value={customsFxRate}
                      onChange={(e) => setCustomsFxRate(e.target.value)}
                      className="field-input text-sm tabular-nums"
                      required
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="input-parallel-fx"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#475569] mb-1"
                    >
                      Market Rate (₦/$)
                      <InfoTooltip term="Market Rate" text={GLOSSARY.marketRate} align="left" />
                    </label>
                    <input
                      id="input-parallel-fx"
                      type="number"
                      min={1}
                      step="any"
                      value={parallelFxRate}
                      onChange={(e) => setParallelFxRate(e.target.value)}
                      className="field-input text-sm tabular-nums"
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <span className="block text-xs font-semibold text-[#475569] mb-1.5">
                      Nigeria import levy rate
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setFobLevyType('FCS_4')}
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold text-left cursor-pointer transition-colors ${
                          fobLevyType === 'FCS_4'
                            ? 'border-[#059669] bg-[#ECFDF5] text-[#047857]'
                            : 'border-[#E2E8F0] bg-white text-[#475569]'
                        }`}
                      >
                        4% Standard Levy
                      </button>
                      <button
                        type="button"
                        onClick={() => setFobLevyType('CISS_1')}
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold text-left cursor-pointer transition-colors ${
                          fobLevyType === 'CISS_1'
                            ? 'border-[#059669] bg-[#ECFDF5] text-[#047857]'
                            : 'border-[#E2E8F0] bg-white text-[#475569]'
                        }`}
                      >
                        1% Alternative Levy
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Card 3: Payment & Port */}
          <section className="surface-card p-5 sm:p-6 space-y-5">
            <h2 className="text-base sm:text-lg font-bold text-[#0F172A]">
              Payment &amp; Port
            </h2>

            {/* Payment Split */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor={paymentMode === 'PERCENT' ? 'input-paid-pct' : 'input-paid-usd'}
                  className="text-sm font-medium text-[#0F172A]"
                >
                  How much have you already paid?
                </label>
                <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (paymentMode !== 'PERCENT') {
                        setPaidPercent(
                          goodsAndShippingUsd > 0
                            ? ((paidUsdComputed / goodsAndShippingUsd) * 100).toFixed(1)
                            : '0',
                        );
                        setPaymentMode('PERCENT');
                      }
                    }}
                    className={`rounded-md px-3 py-1 text-xs font-semibold cursor-pointer ${
                      paymentMode === 'PERCENT'
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#64748B]'
                    }`}
                  >
                    % Paid
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (paymentMode !== 'USD') {
                        setPaidUsdInput(paidUsdComputed.toFixed(2));
                        setPaymentMode('USD');
                      }
                    }}
                    className={`rounded-md px-3 py-1 text-xs font-semibold cursor-pointer ${
                      paymentMode === 'USD'
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#64748B]'
                    }`}
                  >
                    $ Paid
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {paymentMode === 'PERCENT' ? (
                  <div>
                    <input
                      id="input-paid-pct"
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      value={paidPercent}
                      onChange={(e) => setPaidPercent(e.target.value)}
                      className="field-input font-semibold tabular-nums"
                    />
                    <p className="mt-1.5 text-xs text-[#64748B] tabular-nums">
                      {formatUsd(paidUsdComputed, 0)} paid now ·{' '}
                      <strong className="text-[#0F172A]">
                        {formatUsd(balanceLeftUsd, 0)} balance left to pay
                      </strong>
                    </p>
                  </div>
                ) : (
                  <div>
                    <input
                      id="input-paid-usd"
                      type="number"
                      min={0}
                      max={goodsAndShippingUsd}
                      step="any"
                      value={paidUsdInput}
                      onChange={(e) => setPaidUsdInput(e.target.value)}
                      className="field-input font-semibold tabular-nums"
                    />
                    <p className="mt-1.5 text-xs text-[#64748B] tabular-nums">
                      <strong className="text-[#0F172A]">
                        {formatUsd(balanceLeftUsd, 0)} balance left to pay
                      </strong>{' '}
                      (affected if the Dollar moves)
                    </p>
                  </div>
                )}

                {paidUsdComputed > 0 && (
                  <div>
                    <label
                      htmlFor="input-paid-fx"
                      className="block text-xs font-medium text-[#64748B] mb-1"
                    >
                      Dollar rate you paid for that deposit (₦/$)
                    </label>
                    <input
                      id="input-paid-fx"
                      type="number"
                      min={1}
                      step="any"
                      value={paidFxRate}
                      onChange={(e) => setPaidFxRate(e.target.value)}
                      className="field-input font-semibold tabular-nums"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Lagos Port / Airport Picker */}
            <div className="space-y-2.5 pt-2 border-t border-[#F1F5F9]">
              <span className="block text-sm font-medium text-[#0F172A]">
                Which Lagos port or airport?
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
                {(['APAPA', 'TINCAN', 'LEKKI', 'MMIA_AIR'] as PortName[]).map((p) => {
                  const active = portName === p;
                  return (
                    <button
                      key={p}
                      id={`port-btn-${p}`}
                      type="button"
                      onClick={() => {
                        setPortName(p);
                        if (p === 'MMIA_AIR') {
                          setShipmentMode('AIR_CARGO');
                        } else if (shipmentMode === 'AIR_CARGO') {
                          setShipmentMode('FCL_20FT');
                        }
                      }}
                      className={`min-h-[44px] rounded-xl border px-2 py-2.5 text-center text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'border-[#059669] bg-[#ECFDF5] text-[#047857]'
                          : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1]'
                      }`}
                    >
                      {SHORT_PORT_LABELS[p]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Container Mode Picker or Editable Air Freight Estimate */}
            {portName === 'MMIA_AIR' ? (
              <div className="space-y-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <label
                  htmlFor="input-air-estimate"
                  className="block text-sm font-medium text-[#0F172A]"
                >
                  Air Freight clearing &amp; handling estimate (₦) — editable
                </label>
                <input
                  id="input-air-estimate"
                  type="number"
                  min={0}
                  step="any"
                  value={airFreightEstimateNgn}
                  onChange={(e) => setAirFreightEstimateNgn(e.target.value)}
                  className="field-input font-semibold tabular-nums bg-white"
                />
                <p className="text-xs text-[#64748B]">
                  Editable placeholder estimate for MMIA / Lagos Airport cargo handling and local
                  delivery (phones and laptops typically ship by air, not sea container).
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <span className="block text-sm font-medium text-[#0F172A]">
                  Container type
                </span>
                <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
                  {(['FCL_20FT', 'FCL_40FT', 'LCL'] as Array<Exclude<ShipmentMode, 'AIR_CARGO'>>).map(
                    (m) => {
                      const active = shipmentMode === m;
                      return (
                        <button
                          key={m}
                          id={`mode-btn-${m}`}
                          type="button"
                          onClick={() => setShipmentMode(m)}
                          className={`min-h-[44px] rounded-xl border px-1.5 sm:px-2.5 py-2.5 text-center text-xs sm:text-sm font-semibold transition-colors cursor-pointer leading-tight ${
                            active
                              ? 'border-[#059669] bg-[#ECFDF5] text-[#047857]'
                              : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1]'
                          }`}
                        >
                          {SHORT_MODE_LABELS[m]}
                        </button>
                      );
                    },
                  )}
                </div>
              </div>
            )}

            {/* Past bills calibration toggle */}
            {portCalibration && portCalibration.sampleCount > 0 && (
              <label className="flex items-start gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs text-[#475569] cursor-pointer">
                <input
                  id="checkbox-apply-calibration"
                  type="checkbox"
                  checked={applyCalibration}
                  onChange={(e) => setApplyCalibration(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] accent-[#059669]"
                />
                <span>
                  <strong className="text-[#0F172A]">
                    Adjust estimate using {portCalibration.sampleCount} past{' '}
                    {SHORT_PORT_LABELS[portName]} bill
                    {portCalibration.sampleCount === 1 ? '' : 's'}
                  </strong>{' '}
                  (average port difference:{' '}
                  <span className="tabular-nums font-semibold">
                    {portCalibration.avgPortTruckingVariancePct > 0 ? '+' : ''}
                    {formatPct(portCalibration.avgPortTruckingVariancePct)}
                  </span>
                  {portCalibration.avgClearingDays !== null
                    ? `, typical clearance: ${portCalibration.avgClearingDays.toFixed(1)} days`
                    : ''}
                  ).
                </span>
              </label>
            )}
          </section>
        </div>

        {/* Right Sticky Order Summary Card */}
        <aside className="lg:col-span-4 lg:sticky lg:top-36 space-y-4">
          <div className="surface-card p-5 sm:p-6 space-y-5">
            <div>
              <h3 className="text-base font-bold text-[#0F172A]">Order Summary</h3>
              <p className="mt-0.5 text-sm text-[#64748B] truncate">
                {title || 'Untitled order'}
              </p>
            </div>

            <dl className="space-y-3.5 border-y border-[#F1F5F9] py-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#475569]">Goods + Shipping ($)</dt>
                <dd className="text-base font-bold text-[#0F172A] tabular-nums">
                  {formatUsd(goodsAndShippingUsd, 0)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#475569]">Already Paid ($)</dt>
                <dd className="text-sm font-semibold text-[#059669] tabular-nums">
                  {formatUsd(paidUsdComputed, 0)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#475569]">Balance Left to Pay ($)</dt>
                <dd className="text-base font-bold text-[#D97706] tabular-nums">
                  {formatUsd(balanceLeftUsd, 0)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F1F5F9]">
                <dt className="font-medium text-[#0F172A]">Expected Total Sales (₦)</dt>
                <dd className="text-lg font-extrabold text-[#0F172A] tabular-nums">
                  {formatNgn(expectedSalesNgn)}
                </dd>
              </div>
            </dl>

            {selectedBenchmark && (
              <div className="flex items-start gap-2.5 text-xs text-[#475569]">
                <Anchor className="h-4 w-4 text-[#059669] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-semibold text-[#0F172A]">
                    {PORT_LABELS[portName]} ·{' '}
                    {MODE_LABELS[portName === 'MMIA_AIR' ? 'AIR_CARGO' : shipmentMode]}
                  </div>
                  <div className="tabular-nums">
                    {portName === 'MMIA_AIR' ? 'Editable clearing estimate' : 'Typical port & trucking'}
                    :{' '}
                    {formatNgn(
                      portName === 'MMIA_AIR' ? airEstimateNum : selectedBenchmark.portAndTruckingNgn,
                    )}{' '}
                    · {selectedBenchmark.freeDaysDefault} free days
                  </div>
                  <div className="text-[#64748B] tabular-nums">
                    Customs rate locked at {formatFx(Number(customsFxRate) || rates.cbnCustoms.rate, 0)}
                  </div>
                </div>
              </div>
            )}

            <button
              id="btn-check-my-profit"
              type="submit"
              disabled={isSubmitting}
              className="btn-primary w-full min-h-[48px] py-3.5 text-[15px]"
            >
              {isSubmitting ? 'Calculating your profit…' : 'Check My Profit'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </aside>
      </form>
    </div>
  );
}
