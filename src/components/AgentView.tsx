import { useEffect, useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  Download,
  Upload,
  CheckCircle2,
  Building2,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import {
  formatFx,
  formatNgn,
  formatPct,
  MODE_LABELS,
  PORT_LABELS,
} from '../lib/format.ts';
import { exportBrandedQuotePdf, QUOTE_DISCLAIMER } from '../lib/pdfQuote.ts';
import type { AgentBranding, Shipment, TariffRate } from '../lib/types.ts';
import { DecisionBadge } from './DecisionBadge.tsx';

interface AgentViewProps {
  shipments: Shipment[];
  tariffs: TariffRate[];
  selectedShipmentId: string | null;
  onSelectShipment: (id: string) => void;
  onShipmentUpdated: (shipment: Shipment) => void;
}

export function AgentView({
  shipments,
  tariffs,
  selectedShipmentId,
  onSelectShipment,
  onShipmentUpdated,
}: AgentViewProps) {
  const reviewQueue = shipments.filter((s) => s.needsAgentReview && !s.agentVerifiedHs);
  const activeShipment =
    shipments.find((s) => s.id === selectedShipmentId) ?? reviewQueue[0] ?? shipments[0] ?? null;

  const [hsCode, setHsCode] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [agentNotes, setAgentNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Branded Quote Studio State
  const [branding, setBranding] = useState<AgentBranding>({
    agencyName: 'Marina Maritime Clearing Ltd',
    licenseNumber: 'NCS-LIC-2026-0418',
    phone: '+234 803 555 0144',
    email: 'quotes@marinamaritime.ng',
    address: '14 Creek Road, Apapa, Lagos',
    logoDataUrl: null,
  });

  useEffect(() => {
    if (!activeShipment) return;
    setHsCode(activeShipment.hsCode);
    setClientName(activeShipment.clientName ?? '');
    setClientPhone(activeShipment.clientPhone ?? '');
    setAgentNotes(activeShipment.agentNotes ?? '');
    setFeedback(null);
    setError(null);
  }, [activeShipment?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setBranding((prev) => ({ ...prev, logoDataUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleVerifyHs(e: React.FormEvent) {
    e.preventDefault();
    if (!activeShipment) return;
    setIsSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await api.saveAgentReview(activeShipment.id, {
        hsCode,
        clientName: clientName.trim() || null,
        clientPhone: clientPhone.trim() || null,
        agentNotes: agentNotes.trim() || null,
        agentVerifiedHs: true,
      });
      onShipmentUpdated(updated);
      setFeedback(`HS code ${updated.hsCode} verified and client quote recalculated.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save agent verification.');
    } finally {
      setIsSaving(false);
    }
  }

  function handleExportPdf() {
    if (!activeShipment) return;
    exportBrandedQuotePdf(
      {
        ...activeShipment,
        clientName: clientName.trim() || activeShipment.clientName,
        clientPhone: clientPhone.trim() || activeShipment.clientPhone,
        agentNotes: agentNotes.trim() || activeShipment.agentNotes,
      },
      branding,
    );
    setFeedback('Branded PDF quote generated and downloaded.');
  }

  if (!activeShipment) {
    return (
      <div className="ledger-card p-10 text-center text-sm text-[#4E5650]">
        No shipments available for Agent Review yet.
      </div>
    );
  }

  const calc = activeShipment.scenariosJson;
  const normal = calc.scenarios.normal;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171A17]">
            Agent View & Branded PDF Quote
          </h1>
          <p className="mt-1 text-sm text-[#4E5650]">
            Verify flagged HS codes for clients and export a white-labeled planning quote PDF.
          </p>
        </div>

        <div className="w-full sm:w-80">
          <select
            id="select-agent-shipment"
            value={activeShipment.id}
            onChange={(e) => onSelectShipment(e.target.value)}
            className="ledger-input font-semibold"
          >
            {shipments.map((s) => (
              <option key={s.id} value={s.id}>
                {s.needsAgentReview && !s.agentVerifiedHs ? '[REVIEW] ' : '[OK] '}
                {s.title}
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
      {feedback && (
        <div className="flex items-center gap-2 rounded-xl border border-[#B6E2CC] bg-[#E7F6EF] px-4 py-2.5 text-sm font-medium text-[#0F7A52]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {feedback}
        </div>
      )}

      {/* Pending HS Code Review Queue */}
      {reviewQueue.length > 0 && (
        <section className="rounded-xl border border-[#F2D194] bg-[#FEF3DC]/70 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-[#B45309]">
            <AlertTriangle className="h-4 w-4" />
            {reviewQueue.length} shipment{reviewQueue.length === 1 ? '' : 's'} flagged for HS Code Review
          </div>
          <div className="flex flex-wrap gap-2">
            {reviewQueue.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectShipment(item.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                  activeShipment.id === item.id
                    ? 'border-[#B45309] bg-white text-[#B45309]'
                    : 'border-[#F2D194] bg-white/70 text-[#78350F] hover:bg-white'
                }`}
              >
                {item.title} (HS {item.hsCode})
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Agent Verification + Agency Branding Form */}
        <div className="lg:col-span-5 space-y-5">
          <form onSubmit={handleVerifyHs} className="ledger-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#171A17]">1. Client & HS Code Approval</h2>
              {activeShipment.agentVerifiedHs && (
                <span className="inline-flex items-center gap-1 rounded bg-[#E7F6EF] px-2 py-0.5 text-[10px] font-bold text-[#0F7A52]">
                  <ShieldCheck className="h-3 w-3" />
                  Verified
                </span>
              )}
            </div>

            <div>
              <label htmlFor="agent-hs-select" className="block text-xs font-semibold text-[#4E5650] mb-1">
                HS Code Assignment (ECOWAS CET)
              </label>
              <select
                id="agent-hs-select"
                value={hsCode}
                onChange={(e) => setHsCode(e.target.value)}
                className="ledger-input text-xs font-mono"
              >
                {tariffs.map((t) => (
                  <option key={t.hsCode} value={t.hsCode}>
                    {t.hsCode} — {(t.dutyRate * 100).toFixed(0)}% Duty{t.isVatExempt ? ' (VAT Exempt)' : ''} — {t.description.slice(0, 42)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="agent-client-name" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Client / Importer Name
                </label>
                <input
                  id="agent-client-name"
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className="ledger-input text-xs"
                />
              </div>
              <div>
                <label htmlFor="agent-client-phone" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Client Phone
                </label>
                <input
                  id="agent-client-phone"
                  type="tel"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  className="ledger-input text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label htmlFor="agent-notes" className="block text-xs font-semibold text-[#4E5650] mb-1">
                Agent Review Notes (shown on PDF)
              </label>
              <textarea
                id="agent-notes"
                rows={2}
                value={agentNotes}
                onChange={(e) => setAgentNotes(e.target.value)}
                className="ledger-input text-xs"
              />
            </div>

            <button
              id="btn-verify-hs"
              type="submit"
              disabled={isSaving}
              className="btn-primary w-full text-xs py-2.5"
            >
              <ShieldCheck className="h-4 w-4" />
              {isSaving ? 'Saving Verification…' : 'Verify & Approve HS Code'}
            </button>
          </form>

          {/* Agency Branding Settings */}
          <section className="ledger-card p-5 space-y-3.5">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#0D4A3A]" />
              <h2 className="text-base font-bold text-[#171A17]">2. Agency Branding for PDF</h2>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="brand-name" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Agency Name
                </label>
                <input
                  id="brand-name"
                  type="text"
                  value={branding.agencyName}
                  onChange={(e) => setBranding((b) => ({ ...b, agencyName: e.target.value }))}
                  className="ledger-input text-xs"
                />
              </div>
              <div>
                <label htmlFor="brand-license" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  NCS License / RC No.
                </label>
                <input
                  id="brand-license"
                  type="text"
                  value={branding.licenseNumber}
                  onChange={(e) => setBranding((b) => ({ ...b, licenseNumber: e.target.value }))}
                  className="ledger-input text-xs font-mono"
                />
              </div>
              <div>
                <label htmlFor="brand-phone" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Phone / WhatsApp
                </label>
                <input
                  id="brand-phone"
                  type="tel"
                  value={branding.phone}
                  onChange={(e) => setBranding((b) => ({ ...b, phone: e.target.value }))}
                  className="ledger-input text-xs font-mono"
                />
              </div>
              <div>
                <label htmlFor="brand-email" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Email
                </label>
                <input
                  id="brand-email"
                  type="email"
                  value={branding.email}
                  onChange={(e) => setBranding((b) => ({ ...b, email: e.target.value }))}
                  className="ledger-input text-xs"
                />
              </div>
              <div>
                <label htmlFor="brand-logo" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Agency Logo (PNG/JPG)
                </label>
                <label className="btn-secondary w-full py-1.5 text-xs cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  {branding.logoDataUrl ? 'Change Logo' : 'Upload Logo'}
                  <input
                    id="brand-logo"
                    type="file"
                    accept="image/png,image/jpeg"
                    onChange={handleLogoUpload}
                    className="sr-only"
                  />
                </label>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="brand-address" className="block text-xs font-semibold text-[#4E5650] mb-1">
                  Office Address
                </label>
                <input
                  id="brand-address"
                  type="text"
                  value={branding.address}
                  onChange={(e) => setBranding((b) => ({ ...b, address: e.target.value }))}
                  className="ledger-input text-xs"
                />
              </div>
            </div>
          </section>
        </div>

        {/* Right: Live Quote Preview + Export */}
        <section className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#171A17]">Live Quote Preview</h2>
            <button
              id="btn-export-pdf-quote"
              type="button"
              onClick={handleExportPdf}
              className="btn-primary text-xs py-2"
            >
              <Download className="h-4 w-4" />
              Export Branded PDF Quote
            </button>
          </div>

          <div className="ledger-card overflow-hidden">
            {/* Quote Header Band */}
            <div className="bg-[#0D4A3A] p-5 text-white flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {branding.logoDataUrl ? (
                  <img
                    src={branding.logoDataUrl}
                    alt="Agency logo"
                    className="h-12 w-12 rounded-lg bg-white object-contain p-1"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-white/15 font-extrabold text-lg">
                    {(branding.agencyName || 'AG').slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="text-lg font-extrabold leading-tight">
                    {branding.agencyName || 'Licensed Clearing Agency'}
                  </div>
                  <div className="text-xs text-white/80 mt-0.5">
                    {branding.licenseNumber} · {branding.phone} · {branding.email}
                  </div>
                  <div className="text-[11px] text-white/70">{branding.address}</div>
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-bold uppercase tracking-widest text-white/75">
                  Landed Cost Quote
                </div>
                <div className="font-mono text-xs font-semibold mt-0.5">
                  REF: {activeShipment.id.slice(0, 8).toUpperCase()}
                </div>
              </div>
            </div>

            <div className="p-5 space-y-5">
              {/* Summary Strip */}
              <div className="ledger-card-subtle p-4 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 text-xs">
                  <div className="text-sm font-extrabold text-[#171A17]">{activeShipment.title}</div>
                  <div className="text-[#4E5650]">
                    Client: <strong className="text-[#171A17]">{clientName || 'Valued Importer'}</strong>{' '}
                    {clientPhone && `(${clientPhone})`}
                  </div>
                  <div className="text-[#4E5650]">
                    HS Code: <strong className="font-mono text-[#0D4A3A]">{activeShipment.hsCode}</strong>{' '}
                    · {activeShipment.agentVerifiedHs ? 'Agent Verified' : 'Pending Review'}
                  </div>
                  <div className="text-[#6C746D]">
                    {PORT_LABELS[activeShipment.portName]} · {MODE_LABELS[activeShipment.shipmentMode]} ·{' '}
                    {activeShipment.quantity.toLocaleString('en-US')} units
                  </div>
                </div>
                <DecisionBadge decision={calc.decision} size="sm" />
              </div>

              {/* Scenario Table */}
              <div className="overflow-x-auto rounded-lg border border-[#E5E2D9]">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#FAF9F5] border-b border-[#E5E2D9] text-left font-semibold text-[#4E5650]">
                      <th className="px-3 py-2">Scenario Metric</th>
                      <th className="px-3 py-2 text-right">Good</th>
                      <th className="px-3 py-2 text-right">Normal</th>
                      <th className="px-3 py-2 text-right">Bad</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EEE7] font-mono tabular-nums">
                    <tr>
                      <td className="px-3 py-2 font-sans text-[#4E5650]">Customs Payable</td>
                      <td className="px-3 py-2 text-right">{formatNgn(calc.scenarios.good.customs.totalCustomsNgn)}</td>
                      <td className="px-3 py-2 text-right font-semibold">{formatNgn(normal.customs.totalCustomsNgn)}</td>
                      <td className="px-3 py-2 text-right">{formatNgn(calc.scenarios.bad.customs.totalCustomsNgn)}</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-[#4E5650]">Landed Cost / Unit</td>
                      <td className="px-3 py-2 text-right">{formatNgn(calc.scenarios.good.costPerUnitNgn)}</td>
                      <td className="px-3 py-2 text-right font-semibold">{formatNgn(normal.costPerUnitNgn)}</td>
                      <td className="px-3 py-2 text-right">{formatNgn(calc.scenarios.bad.costPerUnitNgn)}</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-[#4E5650]">Expected Profit (Margin)</td>
                      <td className="px-3 py-2 text-right text-[#0F7A52]">
                        {formatPct(calc.scenarios.good.marginPct)}
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-[#0D4A3A]">
                        {formatNgn(normal.profitNgn)} ({formatPct(normal.marginPct)})
                      </td>
                      <td
                        className={`px-3 py-2 text-right ${
                          calc.scenarios.bad.profitNgn >= 0 ? 'text-[#0F7A52]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {formatPct(calc.scenarios.bad.marginPct)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-[#4E5650]">Break-Even FX / Delay</td>
                      <td className="px-3 py-2 text-right">
                        {calc.scenarios.good.breakEvenFxRate !== null ? formatFx(calc.scenarios.good.breakEvenFxRate, 0) : 'Paid'}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold">
                        {normal.breakEvenFxRate !== null ? formatFx(normal.breakEvenFxRate, 0) : 'Paid'} ·{' '}
                        {normal.breakEvenDelayDays ?? '—'}d
                      </td>
                      <td className="px-3 py-2 text-right">
                        {calc.scenarios.bad.breakEvenFxRate !== null ? formatFx(calc.scenarios.bad.breakEvenFxRate, 0) : 'Paid'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {agentNotes && (
                <div className="text-xs text-[#4E5650]">
                  <strong className="text-[#171A17]">Agent Note:</strong> {agentNotes}
                </div>
              )}

              {/* Exact Mandatory Spec Disclaimer */}
              <div className="rounded-lg border border-[#F2D194] bg-[#FEF3DC] px-4 py-2.5 text-center text-xs font-semibold text-[#78350F]">
                {QUOTE_DISCLAIMER}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
