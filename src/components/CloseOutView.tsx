import { useEffect, useState } from 'react';
import {
  FileBarChart2,
  Database,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import {
  formatDateShort,
  formatNgn,
  formatPct,
  PORT_LABELS,
} from '../lib/format.ts';
import type { CalibrationStats, Shipment, VarianceReport } from '../lib/types.ts';

interface CloseOutViewProps {
  shipments: Shipment[];
  selectedShipmentId: string | null;
  calibrationStats: CalibrationStats | null;
  onSelectShipment: (id: string) => void;
  onShipmentUpdated: (shipment: Shipment) => void;
  onCalibrationUpdated: (stats: CalibrationStats) => void;
}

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
    setMessage(null);
    setError(null);
  }, [activeShipment?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!activeShipment) {
    return (
      <div className="ledger-card p-10 text-center text-sm text-[#4E5650]">
        No shipments found yet. Create a Deal Check first to record actual close-out costs.
      </div>
    );
  }

  const normalEst = activeShipment.scenariosJson.scenarios.normal;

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
      setMessage('Close-out bills recorded and Estimate vs. Actual report generated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save close-out bills.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171A17]">
            Close-Out: Estimate vs. Actual
          </h1>
          <p className="mt-1 text-sm text-[#4E5650]">
            Capture final paid clearing bills to measure true profit and calibrate Lagos port benchmarks over time.
          </p>
        </div>

        <div className="w-full sm:w-80">
          <select
            id="select-closeout-shipment"
            value={activeShipment.id}
            onChange={(e) => onSelectShipment(e.target.value)}
            className="ledger-input font-semibold"
          >
            {shipments.map((s) => (
              <option key={s.id} value={s.id}>
                [{s.status}] {s.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-[#F1B7B7] bg-[#FDEAEA] px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}
      {message && (
        <div className="flex items-center gap-2 rounded-xl border border-[#B6E2CC] bg-[#E7F6EF] px-4 py-2.5 text-sm font-medium text-[#0F7A52]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Input Form */}
        <form onSubmit={handleSubmit} className="lg:col-span-5 ledger-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#171A17]">Final Paid Bills (NGN)</h2>
            <span className="rounded-md bg-[#F0EEE7] px-2 py-0.5 text-[10px] font-bold uppercase text-[#4E5650]">
              {PORT_LABELS[activeShipment.portName]}
            </span>
          </div>
          <p className="text-xs text-[#6C746D]">
            {activeShipment.title} · {activeShipment.quantity.toLocaleString('en-US')} units
          </p>

          <div>
            <label htmlFor="actual-customs" className="block text-xs font-semibold text-[#4E5650] mb-1">
              Actual Customs Duty & Levies Paid (NGN)
            </label>
            <input
              id="actual-customs"
              type="number"
              min={0}
              step="any"
              value={actualCustoms}
              onChange={(e) => setActualCustoms(e.target.value)}
              className="ledger-input font-mono tabular-nums"
              required
            />
            <p className="mt-1 text-[11px] text-[#6C746D] font-mono tabular-nums">
              Normal estimate: {formatNgn(normalEst.customs.totalCustomsNgn)}
            </p>
          </div>

          <div>
            <label htmlFor="actual-port" className="block text-xs font-semibold text-[#4E5650] mb-1">
              Actual Shipping Line, Terminal & Trucking (NGN)
            </label>
            <input
              id="actual-port"
              type="number"
              min={0}
              step="any"
              value={actualPortTrucking}
              onChange={(e) => setActualPortTrucking(e.target.value)}
              className="ledger-input font-mono tabular-nums"
              required
            />
            <p className="mt-1 text-[11px] text-[#6C746D] font-mono tabular-nums">
              Normal estimate: {formatNgn(normalEst.portAndTruckingNgn)}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="actual-demurrage" className="block text-xs font-semibold text-[#4E5650] mb-1">
                Actual Demurrage (NGN)
              </label>
              <input
                id="actual-demurrage"
                type="number"
                min={0}
                step="any"
                value={actualDemurrage}
                onChange={(e) => setActualDemurrage(e.target.value)}
                className="ledger-input font-mono tabular-nums"
                required
              />
            </div>
            <div>
              <label htmlFor="actual-days" className="block text-xs font-semibold text-[#4E5650] mb-1">
                Total Clearing Days
              </label>
              <input
                id="actual-days"
                type="number"
                min={0}
                max={365}
                value={actualClearingDays}
                onChange={(e) => setActualClearingDays(e.target.value)}
                className="ledger-input font-mono tabular-nums"
                placeholder="e.g. 8"
              />
            </div>
          </div>

          <div>
            <label htmlFor="actual-notes" className="block text-xs font-semibold text-[#4E5650] mb-1">
              Close-Out Notes (Delays, Uplift, Receipts)
            </label>
            <textarea
              id="actual-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. PAAR held 2 days; extra trucking charge..."
              className="ledger-input text-xs"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-[#E5E2D9] bg-[#FAF9F5] p-3 cursor-pointer">
            <input
              id="checkbox-consent-anonymize"
              type="checkbox"
              checked={consentToAnonymize}
              onChange={(e) => setConsentToAnonymize(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-[#D5D0C4] accent-[#0D4A3A]"
            />
            <span className="text-xs text-[#4E5650] leading-relaxed">
              <strong className="text-[#171A17]">Consent to anonymize actual costs:</strong> Allow my anonymized Customs, port, and clearing-day totals (no company or client names) to improve Lagos benchmark accuracy.
            </span>
          </label>

          <button
            id="btn-submit-closeout"
            type="submit"
            disabled={isSaving}
            className="btn-primary w-full py-2.5"
          >
            <FileBarChart2 className="h-4 w-4" />
            {isSaving ? 'Saving Close-Out…' : activeShipment.actualCost ? 'Update Close-Out Report' : 'Save & Generate Variance Report'}
          </button>
        </form>

        {/* Right: Variance Report + Calibration Stats */}
        <div className="lg:col-span-7 space-y-5">
          {report ? (
            <section className="ledger-card overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E5E2D9] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#171A17]">
                    Line-by-Line Variance Report
                  </h2>
                  <p className="text-xs text-[#6C746D]">
                    {activeShipment.actualCost
                      ? `Recorded ${formatDateShort(activeShipment.actualCost.recordedAt)}`
                      : 'Fresh close-out calculation'}
                  </p>
                </div>
                <span
                  className={`rounded-lg px-2.5 py-1 font-mono text-xs font-bold tabular-nums ${
                    report.totalVarianceNgn <= 0
                      ? 'bg-[#E7F6EF] text-[#0F7A52]'
                      : 'bg-[#FDEAEA] text-[#B91C1C]'
                  }`}
                >
                  {report.totalVarianceNgn <= 0 ? 'Savings: ' : 'Overrun: '}
                  {report.totalVarianceNgn > 0 ? '+' : ''}
                  {formatNgn(report.totalVarianceNgn)} ({report.totalVariancePct > 0 ? '+' : ''}
                  {formatPct(report.totalVariancePct)})
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[#FAF9F5] border-b border-[#E5E2D9] text-left text-xs font-semibold text-[#4E5650]">
                      <th className="px-5 py-3">Cost Line</th>
                      <th className="px-3 py-3 text-right">Estimate</th>
                      <th className="px-3 py-3 text-right">Actual</th>
                      <th className="px-3 py-3 text-right">Variance</th>
                      <th className="px-4 py-3 text-right">% Error</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EEE7] text-xs sm:text-sm">
                    {report.lines.map((line) => {
                      const isOver = line.varianceNgn > 0.5;
                      const isTotal = line.key === 'total_clearing';
                      return (
                        <tr key={line.key} className={isTotal ? 'bg-[#FAF9F5] font-bold' : ''}>
                          <td className="px-5 py-3 text-[#171A17]">{line.label}</td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-[#4E5650]">
                            {formatNgn(line.estimatedNgn)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-[#171A17]">
                            {formatNgn(line.actualNgn)}
                          </td>
                          <td
                            className={`px-3 py-3 text-right font-mono tabular-nums font-semibold ${
                              isOver ? 'text-[#B91C1C]' : 'text-[#0F7A52]'
                            }`}
                          >
                            {line.varianceNgn > 0 ? '+' : ''}
                            {formatNgn(line.varianceNgn)}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-mono tabular-nums font-semibold ${
                              isOver ? 'text-[#B91C1C]' : 'text-[#0F7A52]'
                            }`}
                          >
                            {line.variancePct > 0 ? '+' : ''}
                            {formatPct(line.variancePct)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Actual vs Estimated Economics */}
              <div className="grid grid-cols-2 gap-3 p-5 border-t border-[#E5E2D9] bg-[#FAF9F5] sm:grid-cols-4">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6C746D]">
                    Est. Cost / Unit
                  </div>
                  <div className="font-mono text-sm font-bold text-[#4E5650] tabular-nums mt-0.5">
                    {formatNgn(report.estimatedCostPerUnitNgn)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6C746D]">
                    Actual Cost / Unit
                  </div>
                  <div className="font-mono text-sm font-extrabold text-[#171A17] tabular-nums mt-0.5">
                    {formatNgn(report.actualCostPerUnitNgn)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6C746D]">
                    Actual Profit
                  </div>
                  <div
                    className={`font-mono text-sm font-extrabold tabular-nums mt-0.5 ${
                      report.actualProfitNgn >= 0 ? 'text-[#0F7A52]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {formatNgn(report.actualProfitNgn)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6C746D]">
                    Actual Margin
                  </div>
                  <div className="font-mono text-sm font-extrabold text-[#171A17] tabular-nums mt-0.5">
                    {formatPct(report.actualMarginPct)}
                  </div>
                </div>
              </div>
            </section>
          ) : (
            <section className="ledger-card p-8 text-center space-y-2">
              <AlertTriangle className="h-7 w-7 text-[#B45309] mx-auto" />
              <h3 className="text-sm font-bold text-[#171A17]">No Close-Out Recorded for This Shipment</h3>
              <p className="text-xs text-[#6C746D]">
                Enter the final paid Customs, terminal, trucking, and demurrage amounts on the left to generate the variance report.
              </p>
            </section>
          )}

          {/* Anonymized Calibration Dataset Summary (The Moat) */}
          <section className="ledger-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-[#0D4A3A]" />
                <h2 className="text-base font-bold text-[#171A17]">
                  Anonymized Port Calibration Dataset
                </h2>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#EBF3F0] px-2.5 py-0.5 text-[11px] font-bold text-[#0D4A3A] tabular-nums">
                <ShieldCheck className="h-3 w-3" />
                {calibrationStats?.totalConsentedRecords ?? 0} consented record
                {(calibrationStats?.totalConsentedRecords ?? 0) === 1 ? '' : 's'}
              </span>
            </div>

            {!calibrationStats || calibrationStats.byPort.length === 0 ? (
              <p className="text-xs text-[#6C746D]">
                Opt in on close-out submissions to grow Lagos port actual-cost benchmarks.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {calibrationStats.byPort.map((stat) => (
                  <div key={stat.portName} className="ledger-card-subtle p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#171A17]">
                        {PORT_LABELS[stat.portName]}
                      </span>
                      <span className="font-mono text-[10px] font-semibold text-[#6C746D]">
                        n={stat.sampleCount}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#4E5650] flex justify-between">
                      <span>Customs err:</span>
                      <span className="font-mono font-bold tabular-nums">
                        {stat.avgCustomsVariancePct > 0 ? '+' : ''}
                        {formatPct(stat.avgCustomsVariancePct)}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#4E5650] flex justify-between">
                      <span>Port/Truck err:</span>
                      <span className="font-mono font-bold tabular-nums">
                        {stat.avgPortTruckingVariancePct > 0 ? '+' : ''}
                        {formatPct(stat.avgPortTruckingVariancePct)}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#4E5650] flex justify-between">
                      <span>Avg demurrage:</span>
                      <span className="font-mono font-bold tabular-nums">
                        {formatNgn(stat.avgDemurrageNgn)}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#4E5650] flex justify-between">
                      <span>Avg clear days:</span>
                      <span className="font-mono font-bold tabular-nums">
                        {stat.avgClearingDays !== null ? `${stat.avgClearingDays.toFixed(1)}d` : '—'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
