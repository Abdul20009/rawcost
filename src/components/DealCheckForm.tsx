import { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Search,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Info,
  ShieldAlert,
  Anchor,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import {
  CATEGORY_LABELS,
  formatDateShort,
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

interface DealCheckFormProps {
  rates: RatesLatestResponse;
  tariffs: TariffRate[];
  onCreated: (shipment: Shipment) => void;
}

const CATEGORIES: Array<{ id: TariffCategory | 'ALL'; label: string }> = [
  { id: 'ALL', label: 'All Categories' },
  { id: 'PHONE_ACCESSORIES', label: 'Phone Accessories' },
  { id: 'COMPUTER_PARTS', label: 'Computer Parts' },
  { id: 'SOLAR', label: 'Solar Equipment' },
];

export function DealCheckForm({ rates, tariffs, onCreated }: DealCheckFormProps) {
  const [title, setTitle] = useState('65W USB-C GaN Chargers');
  const [categoryFilter, setCategoryFilter] = useState<TariffCategory | 'ALL'>('ALL');
  const [suggestions, setSuggestions] = useState<TariffSuggestion[]>([]);
  const [rankingEngine, setRankingEngine] = useState<'GEMINI_ASSIST' | 'DETERMINISTIC'>('DETERMINISTIC');
  const [autoReviewFlag, setAutoReviewFlag] = useState(false);
  const [needsAgentReview, setNeedsAgentReview] = useState(false);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [selectedHsCode, setSelectedHsCode] = useState(tariffs[0]?.hsCode ?? '8504.40.90.00');
  const [showFullCatalog, setShowFullCatalog] = useState(false);

  // Deal Economics
  const [quantity, setQuantity] = useState('1000');
  const [sellingPriceNgn, setSellingPriceNgn] = useState('35000');
  const [fobUsd, setFobUsd] = useState('10000');
  const [freightUsd, setFreightUsd] = useState('1750');
  const [insuranceUsd, setInsuranceUsd] = useState('250');

  // Payment Terms Split
  const [paymentMode, setPaymentMode] = useState<'PERCENT' | 'USD'>('PERCENT');
  const [paidPercent, setPaidPercent] = useState('30');
  const [paidUsdInput, setPaidUsdInput] = useState('3600');
  const [paidFxRate, setPaidFxRate] = useState(String(Math.round(rates.parallelNgn.rate - 35)));

  // Customs & Port Settings
  const [customsFxRate, setCustomsFxRate] = useState(String(rates.cbnCustoms.rate));
  const [parallelFxRate, setParallelFxRate] = useState(String(rates.parallelNgn.rate));
  const [fobLevyType, setFobLevyType] = useState<FobLevyType>('FCS_4');
  const [targetMarginPct, setTargetMarginPct] = useState('15');
  const [portName, setPortName] = useState<PortName>('TINCAN');
  const [shipmentMode, setShipmentMode] = useState<ShipmentMode>('FCL_20FT');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedTariff = useMemo(
    () => tariffs.find((t) => t.hsCode === selectedHsCode) ?? tariffs[0],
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
      ) ?? rates.portBenchmarks[0],
    [rates.portBenchmarks, portName, shipmentMode],
  );

  const fobNum = Math.max(0, Number(fobUsd) || 0);
  const freightNum = Math.max(0, Number(freightUsd) || 0);
  const insuranceNum = Math.max(0, Number(insuranceUsd) || 0);
  const cifUsd = fobNum + freightNum + insuranceNum;

  const paidUsdComputed = useMemo(() => {
    if (paymentMode === 'PERCENT') {
      const pct = Math.max(0, Math.min(100, Number(paidPercent) || 0));
      return (cifUsd * pct) / 100;
    }
    return Math.max(0, Math.min(cifUsd, Number(paidUsdInput) || 0));
  }, [paymentMode, paidPercent, paidUsdInput, cifUsd]);

  const unpaidUsdComputed = Math.max(0, cifUsd - paidUsdComputed);

  useEffect(() => {
    if (selectedTariff && !selectedHsCode) {
      setSelectedHsCode(selectedTariff.hsCode);
    }
  }, [selectedTariff, selectedHsCode]);

  async function handleSuggest(queryOverride?: string, categoryOverride?: TariffCategory | 'ALL') {
    const q = queryOverride ?? title;
    const cat = categoryOverride ?? categoryFilter;
    setIsSuggesting(true);
    setError(null);
    try {
      const res = await api.suggestTariffs(q, cat === 'ALL' ? undefined : cat);
      setSuggestions(res.suggestions);
      setRankingEngine(res.rankingEngine);
      setAutoReviewFlag(res.needsAgentReview);
      if (res.suggestions.length > 0) {
        setSelectedHsCode(res.suggestions[0].hsCode);
        setNeedsAgentReview(res.needsAgentReview);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to suggest HS codes.');
    } finally {
      setIsSuggesting(false);
    }
  }

  function loadWorkedExample() {
    setTitle('65W GaN Fast Wall Chargers (Worked Example)');
    setCategoryFilter('PHONE_ACCESSORIES');
    setSelectedHsCode('8504.40.90.00');
    setNeedsAgentReview(false);
    setAutoReviewFlag(false);
    setQuantity('1000');
    setSellingPriceNgn('36000');
    setFobUsd('10000');
    setFreightUsd('1750');
    setInsuranceUsd('250');
    setPaymentMode('PERCENT');
    setPaidPercent('30');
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
      setError('Enter a product description or deal title.');
      return;
    }
    if (!Number.isFinite(qty) || qty < 1) {
      setError('Quantity must be at least 1 unit.');
      return;
    }
    if (!Number.isFinite(sellPrice) || sellPrice <= 0) {
      setError('Planned selling price per unit must be greater than 0.');
      return;
    }
    if (fobNum <= 0) {
      setError('Supplier FOB price (USD) must be greater than 0.');
      return;
    }
    if (!Number.isFinite(cFx) || cFx <= 0 || !Number.isFinite(pFx) || pFx <= 0) {
      setError('Customs and Parallel FX rates must be greater than 0.');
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
        fobUsd: fobNum,
        freightUsd: freightNum,
        insuranceUsd: insuranceNum,
        paidUsd: Number(paidUsdComputed.toFixed(2)),
        paidFxRate: pdFx,
        customsFxRate: cFx,
        fobLevyType,
        targetMarginPct: Number(targetMarginPct) || 15,
        portName,
        shipmentMode,
        parallelFxRate: pFx,
      });
      onCreated(shipment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to calculate Deal Check.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Intro */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171A17]">
            New Deal Check
          </h1>
          <p className="mt-1 text-sm text-[#4E5650] max-w-2xl">
            Model your China-to-Lagos landed cost, Good/Normal/Bad scenarios, and exact Break-Even Dollar Rate before wiring supplier funds.
          </p>
        </div>
        <button
          id="btn-load-worked-example"
          type="button"
          onClick={loadWorkedExample}
          className="btn-secondary shrink-0 text-xs"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#0D4A3A]" />
          Load Worked Example ($10k FOB)
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#F1B7B7] bg-[#FDEAEA] px-4 py-3 text-sm text-[#B91C1C]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Main Form */}
        <div className="lg:col-span-8 space-y-5">
          {/* Section 1: Product & HS Code Suggestion */}
          <section className="ledger-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#171A17]">
                1. Product & HS Classification
              </h2>
              <span className="text-[11px] font-medium text-[#6C746D]">
                30 ECOWAS CET items seeded
              </span>
            </div>

            {/* Category filter chips */}
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  id={`cat-filter-${cat.id}`}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    categoryFilter === cat.id
                      ? 'bg-[#0D4A3A] text-white'
                      : 'bg-[#F0EEE7] text-[#4E5650] hover:bg-[#E5E2D9]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="flex-1">
                <label htmlFor="input-product-title" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Product Description / Deal Title
                </label>
                <input
                  id="input-product-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. 65W fast USB-C charger, 550W solar panel, 1TB NVMe SSD..."
                  className="ledger-input"
                  required
                />
              </div>
              <div className="sm:self-end">
                <button
                  id="btn-suggest-hs"
                  type="button"
                  onClick={() => handleSuggest()}
                  disabled={isSuggesting}
                  className="btn-secondary w-full sm:w-auto h-[42px]"
                >
                  <Search className="h-4 w-4 text-[#0D4A3A]" />
                  {isSuggesting ? 'Matching…' : 'Suggest HS Code'}
                </button>
              </div>
            </div>

            {/* Suggestions Results */}
            {suggestions.length > 0 && (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#4E5650]">
                    Top 3 Matches ({rankingEngine === 'GEMINI_ASSIST' ? 'Gemini HS Assist + DB rates' : 'Keyword & Synonym Ranking'})
                  </span>
                  {autoReviewFlag && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[#FEF3DC] px-2 py-0.5 font-semibold text-[#B45309]">
                      <AlertTriangle className="h-3 w-3" />
                      Low confidence — Agent Review recommended
                    </span>
                  )}
                </div>
                <div className="space-y-2">
                  {suggestions.map((sug) => {
                    const isSelected = selectedHsCode === sug.hsCode;
                    return (
                      <button
                        key={sug.hsCode}
                        type="button"
                        onClick={() => setSelectedHsCode(sug.hsCode)}
                        className={`w-full text-left rounded-xl border p-3 transition-all cursor-pointer ${
                          isSelected
                            ? 'border-[#0D4A3A] bg-[#EBF3F0]/60'
                            : 'border-[#E5E2D9] bg-[#FAF9F5] hover:border-[#C2BCAD]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold text-[#0D4A3A] tabular-nums">
                                {sug.hsCode}
                              </span>
                              <span className="rounded bg-white border border-[#E5E2D9] px-1.5 py-0.5 text-[10px] font-bold text-[#171A17] tabular-nums">
                                {(sug.dutyRate * 100).toFixed(0)}% Duty
                              </span>
                              {sug.isVatExempt && (
                                <span className="rounded bg-[#E7F6EF] px-1.5 py-0.5 text-[10px] font-bold text-[#0F7A52]">
                                  VAT Exempt
                                </span>
                              )}
                              {sug.requiresPermit && (
                                <span className="inline-flex items-center gap-1 rounded bg-[#FEF3DC] px-1.5 py-0.5 text-[10px] font-bold text-[#B45309]">
                                  <ShieldAlert className="h-3 w-3" />
                                  {sug.requiresPermit}
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs font-medium text-[#171A17]">
                              {sug.description}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#6C746D]">
                              {sug.matchReason}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <span className="font-mono text-xs font-bold text-[#4E5650] tabular-nums">
                              {sug.confidence}%
                            </span>
                            {isSelected && (
                              <div className="mt-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#0D4A3A] text-white ml-auto">
                                <Check className="h-3 w-3" />
                              </div>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Selected HS Code Summary + Full Catalog Toggle */}
            {selectedTariff && (
              <div className="ledger-card-subtle p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6C746D]">
                      Active HS Code
                    </span>
                    <span className="font-mono text-xs font-bold text-[#0D4A3A] tabular-nums">
                      {selectedTariff.hsCode}
                    </span>
                    <span className="text-xs font-semibold text-[#171A17] tabular-nums">
                      {formatPct(selectedTariff.dutyRate * 100, 0)} Import Duty
                    </span>
                    {selectedTariff.isVatExempt && (
                      <span className="rounded bg-[#E7F6EF] px-1.5 py-0.5 text-[10px] font-bold text-[#0F7A52]">
                        VAT Exempt
                      </span>
                    )}
                    {selectedTariff.requiresPermit && (
                      <span className="rounded bg-[#FEF3DC] px-1.5 py-0.5 text-[10px] font-bold text-[#B45309]">
                        Requires {selectedTariff.requiresPermit}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[#4E5650] truncate">
                    {selectedTariff.description}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#6C746D]">
                    Source: {selectedTariff.source} · Effective {formatDateShort(selectedTariff.effectiveDate)}
                  </p>
                </div>
                <button
                  id="btn-toggle-catalog"
                  type="button"
                  onClick={() => setShowFullCatalog((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0D4A3A] hover:underline shrink-0 cursor-pointer"
                >
                  {showFullCatalog ? 'Hide Catalog' : 'Browse Catalog'}
                  {showFullCatalog ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>
              </div>
            )}

            {showFullCatalog && (
              <div className="max-h-56 overflow-y-auto rounded-xl border border-[#E5E2D9] divide-y divide-[#F0EEE7]">
                {filteredCatalog.map((item) => (
                  <button
                    key={item.hsCode}
                    type="button"
                    onClick={() => {
                      setSelectedHsCode(item.hsCode);
                      setShowFullCatalog(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-[#FAF9F5] cursor-pointer ${
                      selectedHsCode === item.hsCode ? 'bg-[#EBF3F0]/60' : 'bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-[#0D4A3A] mr-2 tabular-nums">{item.hsCode}</span>
                      <span className="text-[#171A17]">{item.description}</span>
                      <span className="ml-2 text-[10px] text-[#6C746D]">
                        {CATEGORY_LABELS[item.category]}
                      </span>
                    </div>
                    <span className="font-mono font-semibold text-[#4E5650] shrink-0 tabular-nums">
                      {(item.dutyRate * 100).toFixed(0)}%{item.isVatExempt ? ' · No VAT' : ''}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-[#4E5650] cursor-pointer">
              <input
                id="checkbox-agent-review"
                type="checkbox"
                checked={needsAgentReview}
                onChange={(e) => setNeedsAgentReview(e.target.checked)}
                className="h-4 w-4 rounded border-[#D5D0C4] accent-[#0D4A3A]"
              />
              Flag this HS code for licensed clearing agent review before Form M submission
            </label>
          </section>

          {/* Section 2: Quantities, Pricing & Invoice Costs */}
          <section className="ledger-card p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-bold text-[#171A17]">
              2. Units, Selling Price & USD Invoice (CIF)
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="input-quantity" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Quantity (Units)
                </label>
                <input
                  id="input-quantity"
                  type="number"
                  min={1}
                  step={1}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="ledger-input font-mono tabular-nums"
                  required
                />
              </div>
              <div>
                <label htmlFor="input-selling-price" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Planned Selling Price / Unit (NGN)
                </label>
                <input
                  id="input-selling-price"
                  type="number"
                  min={1}
                  step="any"
                  value={sellingPriceNgn}
                  onChange={(e) => setSellingPriceNgn(e.target.value)}
                  className="ledger-input font-mono tabular-nums"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="input-fob-usd" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Supplier FOB (USD)
                </label>
                <input
                  id="input-fob-usd"
                  type="number"
                  min={0.01}
                  step="any"
                  value={fobUsd}
                  onChange={(e) => setFobUsd(e.target.value)}
                  className="ledger-input font-mono tabular-nums"
                  required
                />
              </div>
              <div>
                <label htmlFor="input-freight-usd" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Ocean / Air Freight (USD)
                </label>
                <input
                  id="input-freight-usd"
                  type="number"
                  min={0}
                  step="any"
                  value={freightUsd}
                  onChange={(e) => setFreightUsd(e.target.value)}
                  className="ledger-input font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="input-insurance-usd" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Marine Insurance (USD)
                </label>
                <input
                  id="input-insurance-usd"
                  type="number"
                  min={0}
                  step="any"
                  value={insuranceUsd}
                  onChange={(e) => setInsuranceUsd(e.target.value)}
                  className="ledger-input font-mono tabular-nums"
                />
              </div>
            </div>
          </section>

          {/* Section 3: Payment Split & FX Terms */}
          <section className="ledger-card p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#171A17]">
                3. Payment Split & FX Rates
              </h2>
              <div className="inline-flex rounded-lg border border-[#E5E2D9] bg-[#FAF9F5] p-0.5">
                <button
                  type="button"
                  onClick={() => setPaymentMode('PERCENT')}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    paymentMode === 'PERCENT' ? 'bg-white text-[#0D4A3A] shadow-xs' : 'text-[#6C746D]'
                  }`}
                >
                  % Paid
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMode('USD')}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    paymentMode === 'USD' ? 'bg-white text-[#0D4A3A] shadow-xs' : 'text-[#6C746D]'
                  }`}
                >
                  USD Paid
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {paymentMode === 'PERCENT' ? (
                <div>
                  <label htmlFor="input-paid-pct" className="block text-xs font-semibold text-[#4E5650] mb-1">
                    Deposit Already Paid (% of CIF)
                  </label>
                  <input
                    id="input-paid-pct"
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={paidPercent}
                    onChange={(e) => setPaidPercent(e.target.value)}
                    className="ledger-input font-mono tabular-nums"
                  />
                  <p className="mt-1 text-[11px] text-[#6C746D] font-mono tabular-nums">
                    = {formatUsd(paidUsdComputed)} paid · {formatUsd(unpaidUsdComputed)} exposed to FX
                  </p>
                </div>
              ) : (
                <div>
                  <label htmlFor="input-paid-usd" className="block text-xs font-semibold text-[#4E5650] mb-1">
                    Amount Already Paid (USD)
                  </label>
                  <input
                    id="input-paid-usd"
                    type="number"
                    min={0}
                    max={cifUsd}
                    step="any"
                    value={paidUsdInput}
                    onChange={(e) => setPaidUsdInput(e.target.value)}
                    className="ledger-input font-mono tabular-nums"
                  />
                  <p className="mt-1 text-[11px] text-[#6C746D] font-mono tabular-nums">
                    = {formatUsd(unpaidUsdComputed)} unpaid balance exposed to FX
                  </p>
                </div>
              )}

              <div>
                <label htmlFor="input-paid-fx" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Fixed FX Rate on Already-Paid Portion (NGN/$)
                </label>
                <input
                  id="input-paid-fx"
                  type="number"
                  min={1}
                  step="any"
                  value={paidFxRate}
                  onChange={(e) => setPaidFxRate(e.target.value)}
                  className="ledger-input font-mono tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="input-customs-fx" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Customs Duty FX Rate — Form M Lock (NGN/$)
                </label>
                <input
                  id="input-customs-fx"
                  type="number"
                  min={1}
                  step="any"
                  value={customsFxRate}
                  onChange={(e) => setCustomsFxRate(e.target.value)}
                  className="ledger-input font-mono tabular-nums"
                  required
                />
                <p className="mt-1 text-[11px] text-[#6C746D]">
                  Pre-filled from {rates.cbnCustoms.source} ({formatDateShort(rates.cbnCustoms.effectiveDate)})
                </p>
              </div>

              <div>
                <label htmlFor="input-parallel-fx" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Current Parallel FX Rate (NGN/$)
                </label>
                <input
                  id="input-parallel-fx"
                  type="number"
                  min={1}
                  step="any"
                  value={parallelFxRate}
                  onChange={(e) => setParallelFxRate(e.target.value)}
                  className="ledger-input font-mono tabular-nums"
                  required
                />
                <p className="mt-1 text-[11px] text-[#6C746D]">
                  Baseline for Good (+0%), Normal (+5%), Bad (+15%) scenarios
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-1">
              <div>
                <span className="block text-xs font-semibold text-[#4E5650] mb-1.5">
                  FOB Statutory Levy
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFobLevyType('FCS_4')}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold text-left cursor-pointer transition-colors ${
                      fobLevyType === 'FCS_4'
                        ? 'border-[#0D4A3A] bg-[#EBF3F0] text-[#0D4A3A]'
                        : 'border-[#E5E2D9] bg-white text-[#4E5650]'
                    }`}
                  >
                    <div>4% FCS Levy</div>
                    <div className="text-[10px] font-normal opacity-80">Default Nigeria charge</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFobLevyType('CISS_1')}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold text-left cursor-pointer transition-colors ${
                      fobLevyType === 'CISS_1'
                        ? 'border-[#0D4A3A] bg-[#EBF3F0] text-[#0D4A3A]'
                        : 'border-[#E5E2D9] bg-white text-[#4E5650]'
                    }`}
                  >
                    <div>1% CISS Levy</div>
                    <div className="text-[10px] font-normal opacity-80">Legacy / toggle option</div>
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="input-target-margin" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Target Net Profit Margin (%)
                </label>
                <input
                  id="input-target-margin"
                  type="number"
                  min={0}
                  max={90}
                  step="any"
                  value={targetMarginPct}
                  onChange={(e) => setTargetMarginPct(e.target.value)}
                  className="ledger-input font-mono tabular-nums"
                />
                <p className="mt-1 text-[11px] text-[#6C746D]">
                  Used to trigger BUY vs RENEGOTIATE vs SKIP signal
                </p>
              </div>
            </div>
          </section>

          {/* Section 4: Lagos Port & Shipment Mode */}
          <section className="ledger-card p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-bold text-[#171A17]">
              4. Lagos Port & Shipment Mode
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="select-port" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Destination Port (Lagos)
                </label>
                <select
                  id="select-port"
                  value={portName}
                  onChange={(e) => setPortName(e.target.value as PortName)}
                  className="ledger-input"
                >
                  {(Object.keys(PORT_LABELS) as PortName[]).map((p) => (
                    <option key={p} value={p}>
                      {PORT_LABELS[p]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="select-mode" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Container Mode
                </label>
                <select
                  id="select-mode"
                  value={shipmentMode}
                  onChange={(e) => setShipmentMode(e.target.value as ShipmentMode)}
                  className="ledger-input"
                >
                  {(Object.keys(MODE_LABELS) as ShipmentMode[]).map((m) => (
                    <option key={m} value={m}>
                      {MODE_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>
        </div>

        {/* Right Sticky Summary Sidebar */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="ledger-card p-5 sm:p-6 lg:sticky lg:top-32 space-y-5">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#0D4A3A]">
                Live Deal Snapshot
              </span>
              <h3 className="mt-1 text-lg font-extrabold text-[#171A17] leading-snug">
                {title || 'Untitled Import Deal'}
              </h3>
            </div>

            <dl className="space-y-2.5 text-sm border-y border-[#E5E2D9] py-4">
              <div className="flex items-center justify-between">
                <dt className="text-[#4E5650]">Total CIF Value</dt>
                <dd className="font-mono font-bold text-[#171A17] tabular-nums">
                  {formatUsd(cifUsd)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#4E5650]">Already Paid (Fixed FX)</dt>
                <dd className="font-mono font-semibold text-[#0F7A52] tabular-nums">
                  {formatUsd(paidUsdComputed)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#4E5650]">Unpaid Exposure (USD)</dt>
                <dd className="font-mono font-semibold text-[#B45309] tabular-nums">
                  {formatUsd(unpaidUsdComputed)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#4E5650]">Projected Revenue</dt>
                <dd className="font-mono font-bold text-[#171A17] tabular-nums">
                  {formatNgn((Number(quantity) || 0) * (Number(sellingPriceNgn) || 0))}
                </dd>
              </div>
            </dl>

            {/* Selected Port Benchmark */}
            {selectedBenchmark && (
              <div className="ledger-card-subtle p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#171A17]">
                  <Anchor className="h-3.5 w-3.5 text-[#0D4A3A]" />
                  {PORT_LABELS[selectedBenchmark.portName]} · {MODE_LABELS[selectedBenchmark.shipmentMode]}
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <div className="text-[#6C746D]">Port & Trucking</div>
                    <div className="font-mono font-bold text-[#171A17] tabular-nums">
                      {formatNgn(selectedBenchmark.portAndTruckingNgn)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6C746D]">Daily Demurrage</div>
                    <div className="font-mono font-bold text-[#B91C1C] tabular-nums">
                      {formatNgn(selectedBenchmark.dailyDemurrageNgn)}/day
                    </div>
                  </div>
                </div>
                <div className="text-[11px] text-[#6C746D]">
                  Default free days: <strong className="text-[#171A17]">{selectedBenchmark.freeDaysDefault} days</strong> · {selectedBenchmark.source}
                </div>
              </div>
            )}

            <div className="flex items-start gap-2 rounded-lg bg-[#EBF3F0] p-3 text-xs text-[#0D4A3A]">
              <Info className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                All math is 100% deterministic TypeScript against DB-backed rates ({formatFx(Number(customsFxRate) || rates.cbnCustoms.rate, 0)} CBN Customs FX).
              </span>
            </div>

            <button
              id="btn-run-deal-check"
              type="submit"
              disabled={isSubmitting}
              className="btn-primary w-full py-3 text-sm"
            >
              {isSubmitting ? 'Calculating Scenarios…' : 'Run 3-Scenario Deal Check'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </aside>
      </form>
    </div>
  );
}
