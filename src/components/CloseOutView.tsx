import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileBarChart2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import {
  formatDateShort,
  formatNgn,
  formatPct,
  PORT_LABELS,
} from '../lib/format.ts';
import type {
  CalibrationStats,
  DocumentExtractResponse,
  Shipment,
  VarianceLine,
  VarianceReport,
} from '../lib/types.ts';

interface CloseOutViewProps {
  shipments: Shipment[];
  selectedShipmentId: string | null;
  calibrationStats: CalibrationStats | null;
  onSelectShipment: (id: string) => void;
  onShipmentUpdated: (shipment: Shipment) => void;
  onCalibrationUpdated: (stats: CalibrationStats) => void;
}

const PLAIN_LINE_LABELS: Record<VarianceLine['key'], string> = {
  customs: 'Customs & Duties',
  port_trucking: 'Port & Trucking',
  demurrage: 'Late Port Fees',
  total_clearing: 'Total Clearing & Port Costs',
};

export function CloseOutView({
  shipments,
  selectedShipmentId,
  calibrationStats,
  onSelectShipment,
  onShipmentUpdated,
  onCalibrationUpdated,
}: CloseOutViewProps) {
  const closedFirst = [...shipments].sort((a, b) => {
    if (a.status === 'CLOSED' && b.status !== 'CLOSED') return -1;
    if (b.status === 'CLOSED' && a.status !== 'CLOSED') return 1;
    return 0;
  });

  const activeShipment =
    shipments.find((s) => s.id === selectedShipmentId) ?? closedFirst[0] ?? null;

  const [actualCustoms, setActualCustoms] = useState('');
  const [actualPortTrucking, setActualPortTrucking] = useState('');
  const [actualDemurrage, setActualDemurrage] = useState('');
  const [actualClearingDays, setActualClearingDays] = useState('');
  const [consentToAnonymize, setConsentToAnonymize] = useState(false);
  const [notes, setNotes] = useState('');
  const [report, setReport] = useState<VarianceReport | null>(null);
  const [billExtract, setBillExtract] = useState<DocumentExtractResponse | null>(null);
  const [isExtractingBill, setIsExtractingBill] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeShipment) return;
    const ac = activeShipment.actualCost;
    const normal = activeShipment.scenariosJson.scenarios.normal;

    if (ac) {
      setActualCustoms(String(ac.actualCustomsNgn));
      setActualPortTrucking(String(ac.actualPortTruckingNgn));
      setActualDemurrage(String(ac.actualDemurrageNgn));
      setActualClearingDays(ac.actualClearingDays !== null ? String(ac.actualClearingDays) : '');
      setConsentToAnonymize(ac.consentToAnonymize);
      setNotes(ac.notes ?? '');
      setReport(activeShipment.varianceReport ?? null);
    } else {
      setActualCustoms(String(Math.round(normal.customs.totalCustomsNgn)));
      setActualPortTrucking(String(Math.round(normal.portAndTruckingNgn)));
      setActualDemurrage(String(Math.round(normal.demurrageTotalNgn)));
      setActualClearingDays('6');
      setConsentToAnonymize(false);
      setNotes('');
      setReport(null);
    }
    setBillExtract(null);
    setMessage(null);
    setError(null);
  }, [activeShipment?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!activeShipment) {
    return (
      <div className="surface-card p-10 text-center space-y-2">
        <h2 className="text-lg font-bold text-[#0F172A]">No orders yet</h2>
        <p className="text-sm text-[#64748B]">
          Create an order in Enter Order first, then come back here to compare your real bills.
        </p>
      </div>
    );
  }

  const normalEst = activeShipment.scenariosJson.scenarios.normal;

  async function handleBillUpload(file: File | undefined) {
    if (!activeShipment || !file) return;
    setIsExtractingBill(true);
    setError(null);
    setMessage(null);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            const idx = reader.result.indexOf(',');
            resolve(idx >= 0 ? reader.result.slice(idx + 1) : reader.result);
          } else {
            reject(new Error('Could not read that bill.'));
          }
        };
        reader.onerror = () => reject(new Error('Could not read that bill.'));
        reader.readAsDataURL(file);
      });

      const lower = file.name.toLowerCase();
      const mimeType =
        file.type ||
        (lower.endsWith('.csv')
          ? 'text/csv'
          : lower.endsWith('.txt')
            ? 'text/plain'
            : lower.endsWith('.pdf')
              ? 'application/pdf'
              : lower.endsWith('.png')
                ? 'image/png'
                : lower.endsWith('.webp')
                  ? 'image/webp'
                  : 'image/jpeg');

      const res = await api.extractCloseOutBill(activeShipment.id, {
        fileName: file.name,
        mimeType,
        base64Data,
      });
      setBillExtract(res);

      const fields = res.closeOutBillFields;
      if (fields) {
        if (fields.actualCustomsNgn !== null) setActualCustoms(String(fields.actualCustomsNgn));
        if (fields.actualPortTruckingNgn !== null) {
          setActualPortTrucking(String(fields.actualPortTruckingNgn));
        }
        if (fields.actualDemurrageNgn !== null) setActualDemurrage(String(fields.actualDemurrageNgn));
        if (fields.actualClearingDays !== null) setActualClearingDays(String(fields.actualClearingDays));
        if (fields.notes) setNotes(fields.notes);
      }
      setMessage(`We read ${file.name}. Double-check the amounts below before saving.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that bill.');
    } finally {
      setIsExtractingBill(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeShipment) return;
    setIsSaving(true);
    setError(null);
    setMessage(null);

    try {
      const result = await api.closeOutShipment(activeShipment.id, {
        actualCustomsNgn: Math.max(0, Number(actualCustoms) || 0),
        actualPortTruckingNgn: Math.max(0, Number(actualPortTrucking) || 0),
        actualDemurrageNgn: Math.max(0, Number(actualDemurrage) || 0),
        actualClearingDays: actualClearingDays.trim()
          ? Math.max(0, Math.round(Number(actualClearingDays)))
          : null,
        consentToAnonymize,
        notes: notes.trim() || null,
      });

      setReport(result.varianceReport);
      onShipmentUpdated(result.shipment);
      onCalibrationUpdated(result.calibrationStats);
      setMessage('Final bills saved. Here is how your real cost compares.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your final bills.');
    } finally {
      setIsSaving(false);
    }
  }

  const unitDiff = report ? report.actualCostPerUnitNgn - report.estimatedCostPerUnitNgn : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0F172A]">
            Final Bills
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Save your real bills to see where money leaked and make your next estimate even sharper.
          </p>
        </div>

        <div className="w-full sm:w-80">
          <label htmlFor="select-closeout-shipment" className="sr-only">
            Choose order
          </label>
          <select
            id="select-closeout-shipment"
            value={activeShipment.id}
            onChange={(e) => onSelectShipment(e.target.value)}
            className="field-input text-sm font-semibold truncate"
          >
            {shipments.map((s) => (
              <option key={s.id} value={s.id}>
                {s.status === 'CLOSED' ? 'Done' : 'Open'} · {s.title}
              </option>
            ))}
          </select>
        </div>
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
      {message && (
        <div className="flex items-center gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-sm font-medium text-[#047857]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Enter Final Paid Bills */}
        <form
          onSubmit={handleSubmit}
          className={`lg:col-span-5 surface-card p-4 sm:p-6 space-y-4 ${
            report ? 'order-2 lg:order-1' : 'order-1'
          }`}
        >
          <div className="space-y-0.5">
            <h2 className="text-base sm:text-lg font-bold text-[#0F172A]">
              What you actually paid
            </h2>
            <p className="text-xs text-[#64748B]">
              {activeShipment.title} · {PORT_LABELS[activeShipment.portName]}
            </p>
          </div>

          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#0F172A]">
                Upload a bill to auto-fill (optional)
              </span>
              <label className="btn-secondary py-1.5 px-2.5 text-xs cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                {isExtractingBill ? 'Reading…' : 'Choose File'}
                <input
                  id="input-closeout-bill-upload"
                  type="file"
                  accept=".pdf,image/png,image/jpeg,image/webp,.txt,.csv"
                  className="sr-only"
                  disabled={isExtractingBill}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    void handleBillUpload(file);
                  }}
                />
              </label>
            </div>
            {billExtract && billExtract.warnings.length > 0 && (
              <ul className="list-disc pl-4 text-xs text-[#B45309] space-y-0.5">
                {billExtract.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <label
              htmlFor="actual-customs"
              className="block text-sm font-medium text-[#0F172A] mb-1"
            >
              Customs &amp; duties paid (₦)
            </label>
            <input
              id="actual-customs"
              type="number"
              min={0}
              step="any"
              value={actualCustoms}
              onChange={(e) => setActualCustoms(e.target.value)}
              className="field-input font-semibold tabular-nums"
              required
            />
            <p className="mt-1 text-xs text-[#64748B] tabular-nums">
              We estimated {formatNgn(normalEst.customs.totalCustomsNgn)}
            </p>
          </div>

          <div>
            <label
              htmlFor="actual-port"
              className="block text-sm font-medium text-[#0F172A] mb-1"
            >
              Port &amp; trucking paid (₦)
            </label>
            <input
              id="actual-port"
              type="number"
              min={0}
              step="any"
              value={actualPortTrucking}
              onChange={(e) => setActualPortTrucking(e.target.value)}
              className="field-input font-semibold tabular-nums"
              required
            />
            <p className="mt-1 text-xs text-[#64748B] tabular-nums">
              We estimated {formatNgn(normalEst.portAndTruckingNgn)}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="actual-demurrage"
                className="block text-sm font-medium text-[#0F172A] mb-1"
              >
                Late port fees (₦)
              </label>
              <input
                id="actual-demurrage"
                type="number"
                min={0}
                step="any"
                value={actualDemurrage}
                onChange={(e) => setActualDemurrage(e.target.value)}
                className="field-input font-semibold tabular-nums"
                required
              />
            </div>
            <div>
              <label
                htmlFor="actual-days"
                className="block text-sm font-medium text-[#0F172A] mb-1"
              >
                Days to clear
              </label>
              <input
                id="actual-days"
                type="number"
                min={0}
                max={365}
                value={actualClearingDays}
                onChange={(e) => setActualClearingDays(e.target.value)}
                className="field-input font-semibold tabular-nums"
                placeholder="e.g. 7"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="actual-notes"
              className="block text-sm font-medium text-[#0F172A] mb-1"
            >
              Notes (optional)
            </label>
            <textarea
              id="actual-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Extra 2 days waiting for truck…"
              className="field-input text-sm"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#475569] cursor-pointer">
            <input
              id="checkbox-consent-anonymize"
              type="checkbox"
              checked={consentToAnonymize}
              onChange={(e) => setConsentToAnonymize(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] accent-[#059669]"
            />
            <span className="leading-relaxed">
              Share anonymized totals (no names or business details) to help sharpen future Lagos port estimates.
            </span>
          </label>

          <button
            id="btn-submit-closeout"
            type="submit"
            disabled={isSaving}
            className="btn-primary w-full py-3"
          >
            <FileBarChart2 className="h-4 w-4" />
            {isSaving ? 'Saving…' : 'Save Bills & Compare'}
          </button>
        </form>

        {/* Right: Side-by-Side Comparison Table */}
        <div
          className={`lg:col-span-7 space-y-5 ${
            report ? 'order-1 lg:order-2' : 'order-2'
          }`}
        >
          {report ? (
            <section className="surface-card overflow-hidden">
              <div className="p-4 sm:p-6 border-b border-[#F1F5F9] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-[#0F172A]">
                    Estimate vs. Real Cost
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {activeShipment.actualCost
                      ? `Saved ${formatDateShort(activeShipment.actualCost.recordedAt)}`
                      : 'Just calculated'}
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold tabular-nums border ${
                    report.totalVarianceNgn <= 0
                      ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]'
                      : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
                  }`}
                >
                  {report.totalVarianceNgn <= 0
                    ? `Saved ${formatNgn(Math.abs(report.totalVarianceNgn))}`
                    : `${formatNgn(report.totalVarianceNgn)} over estimate`}
                </span>
              </div>

              {/* Mobile Stacked Comparison Cards (zero horizontal scroll) */}
              <div className="sm:hidden divide-y divide-[#F1F5F9]">
                {report.lines.map((line) => {
                  const isMore = line.varianceNgn > 0.5;
                  const isSaved = line.varianceNgn < -0.5;
                  const isTotal = line.key === 'total_clearing';

                  return (
                    <div
                      key={line.key}
                      className={`p-4 space-y-1.5 ${isTotal ? 'bg-[#F8FAFC] font-semibold' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm text-[#0F172A]">
                          {PLAIN_LINE_LABELS[line.key]}
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                            isMore
                              ? 'bg-[#FEF2F2] text-[#DC2626]'
                              : isSaved
                                ? 'bg-[#ECFDF5] text-[#059669]'
                                : 'bg-[#F1F5F9] text-[#475569]'
                          }`}
                        >
                          {isMore
                            ? `+${formatNgn(line.varianceNgn)}`
                            : isSaved
                              ? `Saved ${formatNgn(Math.abs(line.varianceNgn))}`
                              : 'Exact'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="text-[#64748B]">
                          Est. {formatNgn(line.estimatedNgn)}
                        </span>
                        <span className="text-sm font-bold text-[#0F172A]">
                          Paid {formatNgn(line.actualNgn)}
                        </span>
                      </div>
                    </div>
                  );
                })}

                <div className="p-4 space-y-1.5 bg-[#F1F5F9]/75 border-t border-[#E2E8F0]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#0F172A]">Total Cost Per Item</span>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                        unitDiff > 0.5
                          ? 'bg-[#FEF2F2] text-[#DC2626]'
                          : unitDiff < -0.5
                            ? 'bg-[#ECFDF5] text-[#059669]'
                            : 'bg-white text-[#475569]'
                      }`}
                    >
                      {unitDiff > 0.5
                        ? `+${formatNgn(unitDiff)}`
                        : unitDiff < -0.5
                          ? `Saved ${formatNgn(Math.abs(unitDiff))}`
                          : 'Exact'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-[#475569]">
                      Est. {formatNgn(report.estimatedCostPerUnitNgn)}
                    </span>
                    <span className="text-base font-extrabold text-[#0F172A]">
                      Paid {formatNgn(report.actualCostPerUnitNgn)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Desktop Comparison Table */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-left text-xs font-semibold text-[#475569]">
                      <th className="px-5 py-3">Cost Item</th>
                      <th className="px-3 py-3 text-right">What We Estimated</th>
                      <th className="px-3 py-3 text-right">What You Actually Paid</th>
                      <th className="px-5 py-3 text-right">Difference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {report.lines.map((line) => {
                      const isMore = line.varianceNgn > 0.5;
                      const isSaved = line.varianceNgn < -0.5;
                      const isTotal = line.key === 'total_clearing';

                      return (
                        <tr key={line.key} className={isTotal ? 'bg-[#F8FAFC] font-semibold' : ''}>
                          <td className="px-5 py-3.5 text-[#0F172A]">
                            {PLAIN_LINE_LABELS[line.key]}
                          </td>
                          <td className="px-3 py-3.5 text-right text-[#64748B] tabular-nums">
                            {formatNgn(line.estimatedNgn)}
                          </td>
                          <td className="px-3 py-3.5 text-right font-semibold text-[#0F172A] tabular-nums">
                            {formatNgn(line.actualNgn)}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                                isMore
                                  ? 'bg-[#FEF2F2] text-[#DC2626]'
                                  : isSaved
                                    ? 'bg-[#ECFDF5] text-[#059669]'
                                    : 'bg-[#F1F5F9] text-[#475569]'
                              }`}
                            >
                              {isMore
                                ? `+${formatNgn(line.varianceNgn)}`
                                : isSaved
                                  ? `Saved ${formatNgn(Math.abs(line.varianceNgn))}`
                                  : 'Exact'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}

                    {/* Total Cost Per Item Row */}
                    <tr className="bg-[#F1F5F9]/70 font-bold border-t border-[#E2E8F0]">
                      <td className="px-5 py-4 text-[#0F172A]">Total Cost Per Item</td>
                      <td className="px-3 py-4 text-right text-[#475569] tabular-nums">
                        {formatNgn(report.estimatedCostPerUnitNgn)}
                      </td>
                      <td className="px-3 py-4 text-right text-[#0F172A] tabular-nums text-base">
                        {formatNgn(report.actualCostPerUnitNgn)}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                            unitDiff > 0.5
                              ? 'bg-[#FEF2F2] text-[#DC2626]'
                              : unitDiff < -0.5
                                ? 'bg-[#ECFDF5] text-[#059669]'
                                : 'bg-white text-[#475569]'
                          }`}
                        >
                          {unitDiff > 0.5
                            ? `+${formatNgn(unitDiff)}`
                            : unitDiff < -0.5
                              ? `Saved ${formatNgn(Math.abs(unitDiff))}`
                              : 'Exact'}
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Real Profit Summary */}
              <div className="grid grid-cols-2 gap-4 p-5 sm:p-6 border-t border-[#E2E8F0] bg-[#F8FAFC]">
                <div>
                  <p className="text-xs font-medium text-[#64748B]">Real Profit</p>
                  <p
                    className={`mt-1 text-2xl font-extrabold tabular-nums ${
                      report.actualProfitNgn >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                    }`}
                  >
                    {formatNgn(report.actualProfitNgn)}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-[#64748B]">Real Profit Margin</p>
                  <p className="mt-1 text-2xl font-extrabold text-[#0F172A] tabular-nums">
                    {formatPct(report.actualMarginPct)}
                  </p>
                </div>
              </div>
            </section>
          ) : (
            <section className="surface-card p-8 sm:p-10 text-center space-y-2">
              <FileBarChart2 className="h-8 w-8 text-[#64748B] mx-auto" />
              <h3 className="text-base font-bold text-[#0F172A]">
                Ready to see your real profit?
              </h3>
              <p className="text-sm text-[#64748B] max-w-sm mx-auto">
                Enter what you paid on the left and tap &ldquo;Save Bills &amp; Compare&rdquo; to see exactly where your money went.
              </p>
            </section>
          )}

          {/* Community Port Averages */}
          {calibrationStats && calibrationStats.byPort.length > 0 && (
            <section className="surface-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#0F172A]">Lagos Port Averages</h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-xs font-semibold text-[#059669] tabular-nums">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  From {calibrationStats.totalConsentedRecords} completed order
                  {calibrationStats.totalConsentedRecords === 1 ? '' : 's'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {calibrationStats.byPort.map((stat) => (
                  <div key={stat.portName} className="surface-subtle p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#0F172A]">
                        {PORT_LABELS[stat.portName]}
                      </span>
                      <span className="text-[#64748B] tabular-nums">
                        {stat.sampleCount} order{stat.sampleCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#475569]">
                      <span>Avg port diff</span>
                      <span className="font-semibold text-[#0F172A] tabular-nums">
                        {stat.avgPortTruckingVariancePct > 0 ? '+' : ''}
                        {formatPct(stat.avgPortTruckingVariancePct)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#475569]">
                      <span>Avg late fees</span>
                      <span className="font-semibold text-[#0F172A] tabular-nums">
                        {formatNgn(stat.avgDemurrageNgn)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#475569]">
                      <span>Avg clear time</span>
                      <span className="font-semibold text-[#0F172A] tabular-nums">
                        {stat.avgClearingDays !== null ? `${stat.avgClearingDays.toFixed(1)} days` : '—'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
