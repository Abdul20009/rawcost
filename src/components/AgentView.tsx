import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ShieldCheck,
  Upload,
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
  onBackToResults?: () => void;
}

const BRANDING_STORAGE_KEY = 'landedng_agent_branding_v1';

const DEFAULT_BRANDING: AgentBranding = {
  agencyName: 'Marina Maritime Clearing Ltd',
  licenseNumber: 'NCS-LIC-2026-0418',
  phone: '+234 803 555 0144',
  email: 'quotes@marinamaritime.ng',
  address: '14 Creek Road, Apapa, Lagos',
  logoDataUrl: null,
};

function loadSavedBranding(): AgentBranding {
  try {
    const raw = localStorage.getItem(BRANDING_STORAGE_KEY);
    if (!raw) return DEFAULT_BRANDING;
    const parsed = JSON.parse(raw) as Partial<AgentBranding>;
    return {
      agencyName:
        typeof parsed.agencyName === 'string' ? parsed.agencyName : DEFAULT_BRANDING.agencyName,
      licenseNumber:
        typeof parsed.licenseNumber === 'string'
          ? parsed.licenseNumber
          : DEFAULT_BRANDING.licenseNumber,
      phone: typeof parsed.phone === 'string' ? parsed.phone : DEFAULT_BRANDING.phone,
      email: typeof parsed.email === 'string' ? parsed.email : DEFAULT_BRANDING.email,
      address: typeof parsed.address === 'string' ? parsed.address : DEFAULT_BRANDING.address,
      logoDataUrl: typeof parsed.logoDataUrl === 'string' ? parsed.logoDataUrl : null,
    };
  } catch {
    return DEFAULT_BRANDING;
  }
}

export function AgentView({
  shipments,
  tariffs,
  selectedShipmentId,
  onSelectShipment,
  onShipmentUpdated,
  onBackToResults,
}: AgentViewProps) {
  const reviewQueue = shipments.filter((s) => s.needsAgentReview && !s.agentVerifiedHs);
  const activeShipment =
    shipments.find((s) => s.id === selectedShipmentId) ?? reviewQueue[0] ?? shipments[0] ?? null;

  const [hsCode, setHsCode] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [agentNotes, setAgentNotes] = useState('');
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [mobileTab, setMobileTab] = useState<'edit' | 'preview'>('edit');
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [branding, setBranding] = useState<AgentBranding>(loadSavedBranding);

  useEffect(() => {
    try {
      localStorage.setItem(BRANDING_STORAGE_KEY, JSON.stringify(branding));
    } catch {
      // ignore storage quota errors
    }
  }, [branding]);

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
      setFeedback(`Product code ${updated.hsCode} confirmed and quote updated.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save quote details.');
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
    setFeedback('Your branded PDF quote has been downloaded.');
  }

  if (!activeShipment) {
    return (
      <div className="surface-card p-10 text-center text-sm text-[#64748B]">
        Create an order first to generate a shareable PDF quote.
      </div>
    );
  }

  const calc = activeShipment.scenariosJson;
  const good = calc.scenarios.good;
  const normal = calc.scenarios.normal;
  const bad = calc.scenarios.bad;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          {onBackToResults && (
            <button
              type="button"
              onClick={onBackToResults}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#64748B] hover:text-[#0F172A] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Profit &amp; Risk
            </button>
          )}
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0F172A]">
            Share PDF Quote
          </h1>
          <p className="text-sm text-[#475569]">
            Add your business details and download a clean quote to send your client on WhatsApp or email.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 w-full sm:w-auto">
          <div className="w-full sm:w-72">
            <label htmlFor="select-agent-shipment" className="sr-only">
              Choose order
            </label>
            <select
              id="select-agent-shipment"
              value={activeShipment.id}
              onChange={(e) => onSelectShipment(e.target.value)}
              className="field-input text-sm font-semibold truncate"
            >
              {shipments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.needsAgentReview && !s.agentVerifiedHs ? 'Needs check · ' : ''}
                  {s.title}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={handleExportPdf}
            className="btn-primary lg:hidden min-h-[44px] w-full sm:w-auto shrink-0"
          >
            <Download className="h-4 w-4" />
            Download PDF
          </button>
        </div>
      </div>

      {/* Mobile Edit / Preview Switcher */}
      <div className="lg:hidden grid grid-cols-2 rounded-xl border border-[#E2E8F0] bg-[#F1F5F9] p-1">
        <button
          type="button"
          onClick={() => setMobileTab('edit')}
          className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
            mobileTab === 'edit' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B]'
          }`}
        >
          Edit Details
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('preview')}
          className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
            mobileTab === 'preview' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B]'
          }`}
        >
          Live Preview
        </button>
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
      {feedback && (
        <div className="flex items-center gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-sm font-medium text-[#047857]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {feedback}
        </div>
      )}

      {reviewQueue.length > 0 && (
        <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 flex flex-wrap items-center gap-2 text-xs text-[#B45309]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span className="font-semibold">
            {reviewQueue.length} order{reviewQueue.length === 1 ? '' : 's'} waiting for product code check:
          </span>
          {reviewQueue.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectShipment(item.id)}
              className={`rounded-full border px-2.5 py-1 font-semibold cursor-pointer ${
                activeShipment.id === item.id
                  ? 'border-[#D97706] bg-white text-[#B45309]'
                  : 'border-[#FDE68A] bg-white/70 text-[#B45309]'
              }`}
            >
              {item.title}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Minimal Quote Form */}
        <form
          onSubmit={handleVerifyHs}
          className={`lg:col-span-5 surface-card p-4 sm:p-6 space-y-4 ${
            mobileTab === 'edit' ? 'block' : 'hidden lg:block'
          }`}
        >
          <h2 className="text-base sm:text-lg font-bold text-[#0F172A]">Quote Details</h2>

          <div>
            <label htmlFor="brand-name" className="block text-sm font-medium text-[#0F172A] mb-1">
              Your business name
            </label>
            <input
              id="brand-name"
              type="text"
              value={branding.agencyName}
              onChange={(e) => setBranding((b) => ({ ...b, agencyName: e.target.value }))}
              className="field-input"
              placeholder="e.g. Marina Maritime Clearing Ltd"
            />
          </div>

          <div>
            <label htmlFor="brand-phone" className="block text-sm font-medium text-[#0F172A] mb-1">
              Your phone / WhatsApp
            </label>
            <input
              id="brand-phone"
              type="tel"
              value={branding.phone}
              onChange={(e) => setBranding((b) => ({ ...b, phone: e.target.value }))}
              className="field-input tabular-nums"
              placeholder="+234 803 555 0144"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="agent-client-name"
                className="block text-sm font-medium text-[#0F172A] mb-1"
              >
                Client name
              </label>
              <input
                id="agent-client-name"
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="field-input text-sm"
                placeholder="e.g. Ikeja Gadget Hub"
              />
            </div>
            <div>
              <label
                htmlFor="agent-client-phone"
                className="block text-sm font-medium text-[#0F172A] mb-1"
              >
                Client phone
              </label>
              <input
                id="agent-client-phone"
                type="tel"
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                className="field-input text-sm tabular-nums"
                placeholder="+234 803 000 0000"
              />
            </div>
          </div>

          <div>
            <label className="btn-secondary w-full py-2.5 text-xs cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              {branding.logoDataUrl ? 'Change Business Logo' : 'Add Business Logo (PNG / JPG)'}
              <input
                id="brand-logo"
                type="file"
                accept="image/png,image/jpeg"
                onChange={handleLogoUpload}
                className="sr-only"
              />
            </label>
          </div>

          {/* Collapsible Extra Details & Code Approval */}
          <div className="border-t border-[#F1F5F9] pt-3">
            <button
              type="button"
              onClick={() => setShowMoreDetails((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A] cursor-pointer"
            >
              {showMoreDetails ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
              More quote details &amp; product code check
            </button>

            {showMoreDetails && (
              <div className="mt-3 space-y-3">
                <div>
                  <label
                    htmlFor="agent-hs-select"
                    className="block text-xs font-semibold text-[#475569] mb-1"
                  >
                    Product code
                  </label>
                  <select
                    id="agent-hs-select"
                    value={hsCode}
                    onChange={(e) => setHsCode(e.target.value)}
                    className="field-input text-xs"
                  >
                    {tariffs.map((t) => (
                      <option key={t.hsCode} value={t.hsCode}>
                        {t.hsCode} — {(t.dutyRate * 100).toFixed(0)}% duty
                        {t.isVatExempt ? ' (No VAT)' : ''} — {t.description.slice(0, 42)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="brand-license"
                      className="block text-xs font-semibold text-[#475569] mb-1"
                    >
                      License / RC number
                    </label>
                    <input
                      id="brand-license"
                      type="text"
                      value={branding.licenseNumber}
                      onChange={(e) => setBranding((b) => ({ ...b, licenseNumber: e.target.value }))}
                      className="field-input text-xs"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="brand-email"
                      className="block text-xs font-semibold text-[#475569] mb-1"
                    >
                      Email
                    </label>
                    <input
                      id="brand-email"
                      type="email"
                      value={branding.email}
                      onChange={(e) => setBranding((b) => ({ ...b, email: e.target.value }))}
                      className="field-input text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="brand-address"
                    className="block text-xs font-semibold text-[#475569] mb-1"
                  >
                    Office address
                  </label>
                  <input
                    id="brand-address"
                    type="text"
                    value={branding.address}
                    onChange={(e) => setBranding((b) => ({ ...b, address: e.target.value }))}
                    className="field-input text-xs"
                  />
                </div>

                <div>
                  <label
                    htmlFor="agent-notes"
                    className="block text-xs font-semibold text-[#475569] mb-1"
                  >
                    Note shown on the PDF
                  </label>
                  <textarea
                    id="agent-notes"
                    rows={2}
                    value={agentNotes}
                    onChange={(e) => setAgentNotes(e.target.value)}
                    className="field-input text-xs"
                  />
                </div>

                <button
                  id="btn-verify-hs"
                  type="submit"
                  disabled={isSaving}
                  className="btn-secondary w-full py-2 text-xs"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
                  {isSaving ? 'Saving…' : 'Save & Confirm Product Code'}
                </button>
              </div>
            )}
          </div>
        </form>

        {/* Right: Live Branded PDF Quote Preview */}
        <section
          className={`lg:col-span-7 space-y-4 ${
            mobileTab === 'preview' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="hidden lg:flex items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[#0F172A]">Live Preview</h2>
            <button
              id="btn-export-pdf-quote"
              type="button"
              onClick={handleExportPdf}
              className="btn-primary py-2.5 px-5"
            >
              <Download className="h-4 w-4" />
              Download PDF
            </button>
          </div>

          <div className="surface-card overflow-hidden">
            {/* Branded Emerald Header Band */}
            <div className="bg-[#059669] p-5 sm:p-6 text-white flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                {branding.logoDataUrl ? (
                  <img
                    src={branding.logoDataUrl}
                    alt="Business logo"
                    className="h-12 w-12 rounded-xl bg-white object-contain p-1"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/20 text-base font-extrabold">
                    {(branding.agencyName || 'LN').slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="text-lg font-extrabold leading-tight">
                    {branding.agencyName || 'Your Business Name'}
                  </div>
                  <div className="text-xs text-white/90 mt-0.5 tabular-nums">
                    {branding.phone}
                    {branding.email ? ` · ${branding.email}` : ''}
                  </div>
                  {branding.address && (
                    <div className="text-[11px] text-white/80">{branding.address}</div>
                  )}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs font-bold text-white/90">Import Cost Quote</div>
                <div className="text-xs text-white/80 tabular-nums mt-0.5">
                  Ref {activeShipment.id.slice(0, 8).toUpperCase()}
                </div>
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              {/* Order Summary Box */}
              <div className="surface-subtle p-4 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 text-xs">
                  <div className="text-sm font-bold text-[#0F172A]">{activeShipment.title}</div>
                  <div className="text-[#475569]">
                    Prepared for:{' '}
                    <strong className="text-[#0F172A]">{clientName || 'Valued Client'}</strong>
                    {clientPhone ? ` (${clientPhone})` : ''}
                  </div>
                  <div className="text-[#64748B] tabular-nums">
                    {PORT_LABELS[activeShipment.portName]} · {MODE_LABELS[activeShipment.shipmentMode]} ·{' '}
                    {activeShipment.quantity.toLocaleString('en-US')} units · Code {activeShipment.hsCode}
                  </div>
                </div>
                <DecisionBadge decision={calc.decision} size="sm" />
              </div>

              {/* Mobile Stacked Preview Rows (zero cramped horizontal scroll) */}
              <div className="sm:hidden space-y-2.5">
                {[
                  { label: 'Good Case', data: good, highlight: false },
                  { label: 'Normal Case (Most Likely)', data: normal, highlight: true },
                  { label: 'Bad Case', data: bad, highlight: false },
                ].map((item) => (
                  <div
                    key={item.label}
                    className={`rounded-xl border p-3.5 space-y-1.5 text-xs ${
                      item.highlight
                        ? 'border-[#059669] bg-[#ECFDF5]/40'
                        : 'border-[#E2E8F0] bg-white'
                    }`}
                  >
                    <div className="font-bold text-[#0F172A]">{item.label}</div>
                    <div className="flex justify-between tabular-nums">
                      <span className="text-[#64748B]">Cost / Item</span>
                      <span className="font-bold text-[#0F172A]">
                        {formatNgn(item.data.costPerUnitNgn)}
                      </span>
                    </div>
                    <div className="flex justify-between tabular-nums">
                      <span className="text-[#64748B]">Est. Profit</span>
                      <span
                        className={`font-bold ${
                          item.data.profitNgn >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                        }`}
                      >
                        {formatNgn(item.data.profitNgn)} ({formatPct(item.data.marginPct)})
                      </span>
                    </div>
                    <div className="flex justify-between tabular-nums">
                      <span className="text-[#64748B]">Break-Even Dollar</span>
                      <span className="font-semibold text-[#0F172A]">
                        {item.data.breakEvenFxRate !== null
                          ? formatFx(item.data.breakEvenFxRate, 0)
                          : 'Paid'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Comparison Table */}
              <div className="hidden sm:block overflow-x-auto rounded-xl border border-[#E2E8F0]">
                <table className="w-full text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-left text-xs font-semibold text-[#475569]">
                      <th className="px-4 py-2.5">Summary</th>
                      <th className="px-3 py-2.5 text-right">Good</th>
                      <th className="px-3 py-2.5 text-right">Normal</th>
                      <th className="px-4 py-2.5 text-right">Bad</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9] tabular-nums">
                    <tr>
                      <td className="px-4 py-2.5 text-[#475569]">Cost Per Item</td>
                      <td className="px-3 py-2.5 text-right">{formatNgn(good.costPerUnitNgn)}</td>
                      <td className="px-3 py-2.5 text-right font-bold text-[#0F172A]">
                        {formatNgn(normal.costPerUnitNgn)}
                      </td>
                      <td className="px-4 py-2.5 text-right">{formatNgn(bad.costPerUnitNgn)}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 text-[#475569]">Estimated Profit</td>
                      <td className="px-3 py-2.5 text-right text-[#059669]">
                        {formatPct(good.marginPct)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-[#059669]">
                        {formatNgn(normal.profitNgn)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-semibold ${
                          bad.profitNgn >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                        }`}
                      >
                        {formatPct(bad.marginPct)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 text-[#475569]">Late Port Penalty</td>
                      <td className="px-3 py-2.5 text-right">{formatNgn(good.demurrageTotalNgn)}</td>
                      <td className="px-3 py-2.5 text-right">{formatNgn(normal.demurrageTotalNgn)}</td>
                      <td className="px-4 py-2.5 text-right">{formatNgn(bad.demurrageTotalNgn)}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 text-[#475569]">Break-Even Dollar</td>
                      <td className="px-3 py-2.5 text-right">
                        {good.breakEvenFxRate !== null ? formatFx(good.breakEvenFxRate, 0) : 'Paid'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-[#0F172A]">
                        {normal.breakEvenFxRate !== null ? formatFx(normal.breakEvenFxRate, 0) : 'Paid'}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {bad.breakEvenFxRate !== null ? formatFx(bad.breakEvenFxRate, 0) : 'Paid'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {agentNotes && (
                <p className="text-xs text-[#475569]">
                  <strong className="text-[#0F172A]">Note:</strong> {agentNotes}
                </p>
              )}

              <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-center text-xs font-medium text-[#B45309]">
                {QUOTE_DISCLAIMER}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
