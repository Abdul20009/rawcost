import { useEffect, useState } from 'react';
import {
  Clock,
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  MessageSquare,
  Mail,
  Send,
  ArrowRight,
  Ship,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import {
  daysSinceDate,
  DOC_TYPE_LABELS,
  formatDateShort,
  formatNgn,
  MODE_LABELS,
  PORT_LABELS,
} from '../lib/format.ts';
import type { DocumentStatus, Shipment, ShipmentDocument } from '../lib/types.ts';

interface ShipmentDeskProps {
  shipments: Shipment[];
  selectedShipmentId: string | null;
  onSelectShipment: (id: string) => void;
  onShipmentUpdated: (shipment: Shipment) => void;
  onGoToCloseOut: (id: string) => void;
}

const DOC_STATUS_STYLES: Record<DocumentStatus, string> = {
  VERIFIED: 'bg-[#E7F6EF] text-[#0F7A52] border-[#B6E2CC]',
  UPLOADED: 'bg-[#EBF3F0] text-[#0D4A3A] border-[#BFD7CE]',
  MISSING: 'bg-[#F0EEE7] text-[#4E5650] border-[#D5D0C4]',
  MISMATCH: 'bg-[#FDEAEA] text-[#B91C1C] border-[#F1B7B7]',
};

export function ShipmentDesk({
  shipments,
  selectedShipmentId,
  onSelectShipment,
  onShipmentUpdated,
  onGoToCloseOut,
}: ShipmentDeskProps) {
  const activeDeskShipments = shipments.filter(
    (s) => s.status === 'IN_TRANSIT' || s.status === 'AT_PORT',
  );
  const dealChecks = shipments.filter((s) => s.status === 'DEAL_CHECK');

  const currentShipment =
    activeDeskShipments.find((s) => s.id === selectedShipmentId) ??
    shipments.find((s) => s.id === selectedShipmentId && s.status !== 'DEAL_CHECK') ??
    activeDeskShipments[0] ??
    null;

  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [docNoteDrafts, setDocNoteDrafts] = useState<Record<number, string>>({});
  const [busyDocId, setBusyDocId] = useState<number | null>(null);
  const [isTriggeringAlert, setIsTriggeringAlert] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (currentShipment) {
      setWhatsappPhone(currentShipment.whatsappPhone ?? currentShipment.clientPhone ?? '');
      setContactEmail(currentShipment.contactEmail ?? '');
      const notesMap: Record<number, string> = {};
      for (const d of currentShipment.documents ?? []) {
        notesMap[d.id] = d.notes ?? '';
      }
      setDocNoteDrafts(notesMap);
      setFeedback(null);
      setError(null);
    }
  }, [currentShipment?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function refreshShipment(id: string) {
    const fresh = await api.getShipment(id);
    onShipmentUpdated(fresh);
  }

  async function handleDocUpdate(doc: ShipmentDocument, status: DocumentStatus, notesOverride?: string) {
    if (!currentShipment) return;
    setBusyDocId(doc.id);
    setError(null);
    setFeedback(null);
    try {
      await api.updateDocument(currentShipment.id, doc.id, {
        status,
        notes: notesOverride !== undefined ? notesOverride : docNoteDrafts[doc.id] ?? doc.notes,
      });
      await refreshShipment(currentShipment.id);
      setFeedback(
        status === 'MISMATCH'
          ? `${DOC_TYPE_LABELS[doc.docType]} flagged as MISMATCH — alert queued automatically.`
          : `${DOC_TYPE_LABELS[doc.docType]} updated to ${status}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update document.');
    } finally {
      setBusyDocId(null);
    }
  }

  async function handleTriggerAlert() {
    if (!currentShipment) return;
    setIsTriggeringAlert(true);
    setError(null);
    setFeedback(null);
    try {
      const { alert } = await api.triggerAlert(currentShipment.id, {
        whatsappPhone: whatsappPhone.trim() || null,
        contactEmail: contactEmail.trim() || null,
      });
      await refreshShipment(currentShipment.id);
      setFeedback(`Alert ${alert.status} via ${alert.channel} to ${alert.recipient}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to queue WhatsApp reminder.');
    } finally {
      setIsTriggeringAlert(false);
    }
  }

  async function handleQuickPromote(s: Shipment) {
    setError(null);
    try {
      const updated = await api.updateShipmentStatus(s.id, {
        status: 'AT_PORT',
        arrivalDate: new Date().toISOString().slice(0, 10),
        freeDays: s.freeDays || 5,
        whatsappPhone: s.whatsappPhone ?? s.clientPhone ?? null,
        contactEmail: s.contactEmail ?? null,
      });
      onShipmentUpdated(updated);
      onSelectShipment(updated.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to activate shipment.');
    }
  }

  // Countdown metrics
  const daysElapsed = currentShipment?.arrivalDate
    ? daysSinceDate(currentShipment.arrivalDate)
    : 0;
  const freeDaysTotal = currentShipment?.freeDays ?? 5;
  const remainingFreeDays = currentShipment?.arrivalDate
    ? freeDaysTotal - daysElapsed
    : freeDaysTotal;
  const demurrageDaysActive = currentShipment?.arrivalDate
    ? Math.max(0, daysElapsed - freeDaysTotal)
    : 0;
  const dailyRate = currentShipment?.scenariosJson.scenarios.normal.dailyDemurrageNgn ?? 0;
  const accruedDemurrageNgn = demurrageDaysActive * dailyRate;
  const breakEvenDays = currentShipment?.scenariosJson.scenarios.normal.breakEvenDelayDays ?? null;
  const progressPct =
    freeDaysTotal > 0 ? Math.min(100, Math.round((daysElapsed / freeDaysTotal) * 100)) : 100;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171A17]">
            Shipment Desk
          </h1>
          <p className="mt-1 text-sm text-[#4E5650]">
            Protect your margin at Lagos ports: catch document mismatches early and stop free-day demurrage bleed.
          </p>
        </div>

        {activeDeskShipments.length > 0 && (
          <div className="w-full sm:w-80">
            <select
              id="select-desk-shipment"
              value={currentShipment?.id ?? ''}
              onChange={(e) => onSelectShipment(e.target.value)}
              className="ledger-input font-semibold"
            >
              {activeDeskShipments.map((s) => (
                <option key={s.id} value={s.id}>
                  [{s.status === 'AT_PORT' ? 'AT PORT' : 'IN TRANSIT'}] {s.title}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-[#F1B7B7] bg-[#FDEAEA] px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-[#B6E2CC] bg-[#E7F6EF] px-4 py-2.5 text-sm font-medium text-[#0F7A52]">
          {feedback}
        </div>
      )}

      {!currentShipment ? (
        <div className="ledger-card p-8 text-center space-y-4">
          <Ship className="h-8 w-8 text-[#0D4A3A] mx-auto" />
          <h2 className="text-base font-bold text-[#171A17]">No Active Shipments in Transit or at Port</h2>
          <p className="text-sm text-[#4E5650] max-w-md mx-auto">
            Promote a Deal Check to start tracking its 6-document checklist, free-day countdown, and WhatsApp alerts.
          </p>
          {dealChecks.length > 0 && (
            <div className="max-w-lg mx-auto space-y-2 pt-2 text-left">
              {dealChecks.map((dc) => (
                <div key={dc.id} className="ledger-card-subtle p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#171A17] truncate">{dc.title}</div>
                    <div className="text-xs text-[#6C746D]">{PORT_LABELS[dc.portName]}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleQuickPromote(dc)}
                    className="btn-primary py-1.5 px-3 text-xs shrink-0"
                  >
                    Track at Port
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Free-Day Countdown & Daily Cost Meter */}
          <section className="ledger-card p-5 sm:p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-[#EBF3F0] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#0D4A3A]">
                    {currentShipment.status.replace('_', ' ')}
                  </span>
                  <span className="text-xs font-medium text-[#6C746D]">
                    {PORT_LABELS[currentShipment.portName]} · {MODE_LABELS[currentShipment.shipmentMode]}
                  </span>
                </div>
                <h2 className="text-xl font-extrabold text-[#171A17]">{currentShipment.title}</h2>
                <p className="text-xs text-[#6C746D]">
                  Arrival Date: <strong className="text-[#171A17]">{formatDateShort(currentShipment.arrivalDate)}</strong> · Free Period: <strong className="text-[#171A17]">{freeDaysTotal} days</strong>
                </p>
              </div>

              <button
                id="btn-desk-to-closeout"
                type="button"
                onClick={() => onGoToCloseOut(currentShipment.id)}
                className="btn-primary shrink-0"
              >
                Enter Final Bills (Close-Out)
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div
                className={`rounded-xl border p-4 ${
                  remainingFreeDays <= 0
                    ? 'border-[#F1B7B7] bg-[#FDEAEA]'
                    : remainingFreeDays <= 2
                      ? 'border-[#F2D194] bg-[#FEF3DC]'
                      : 'border-[#B6E2CC] bg-[#E7F6EF]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#4E5650]">
                  <Clock className="h-3.5 w-3.5" />
                  Free-Day Countdown
                </div>
                <div
                  className={`mt-1.5 font-mono text-3xl font-extrabold tabular-nums ${
                    remainingFreeDays <= 0
                      ? 'text-[#B91C1C]'
                      : remainingFreeDays <= 2
                        ? 'text-[#B45309]'
                        : 'text-[#0F7A52]'
                  }`}
                >
                  {remainingFreeDays > 0
                    ? `${remainingFreeDays}d left`
                    : `${demurrageDaysActive}d overdue`}
                </div>
                <div className="mt-2 h-2 w-full rounded-full bg-white/80 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      remainingFreeDays <= 0
                        ? 'bg-[#B91C1C]'
                        : remainingFreeDays <= 2
                          ? 'bg-[#B45309]'
                          : 'bg-[#0F7A52]'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-[#E5E2D9] bg-[#FAF9F5] p-4">
                <div className="text-xs font-bold uppercase tracking-wider text-[#6C746D]">
                  Accrued Demurrage Cost
                </div>
                <div className="mt-1.5 font-mono text-3xl font-extrabold text-[#171A17] tabular-nums">
                  {formatNgn(accruedDemurrageNgn)}
                </div>
                <p className="mt-1 text-xs text-[#6C746D] font-mono tabular-nums">
                  Burn rate: {formatNgn(dailyRate)}/day
                </p>
              </div>

              <div className="rounded-xl border border-[#E5E2D9] bg-[#FAF9F5] p-4">
                <div className="text-xs font-bold uppercase tracking-wider text-[#6C746D]">
                  Runway to Break-Even
                </div>
                <div className="mt-1.5 font-mono text-3xl font-extrabold text-[#0D4A3A] tabular-nums">
                  {breakEvenDays !== null
                    ? `${Math.max(0, breakEvenDays - demurrageDaysActive)}d`
                    : '—'}
                </div>
                <p className="mt-1 text-xs text-[#6C746D]">
                  Before profit drops below ₦0 ({breakEvenDays ?? 0}d total buffer)
                </p>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* 6-Document Checklist */}
            <section className="lg:col-span-7 ledger-card overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E5E2D9] flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#171A17]">
                    6-Document Compliance Checklist
                  </h2>
                  <p className="text-xs text-[#6C746D]">
                    Flag mismatches early before container arrival to avoid PAAR delays.
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-[#0D4A3A] tabular-nums">
                  {(currentShipment.documents ?? []).filter((d) => d.status === 'VERIFIED').length}/
                  {(currentShipment.documents ?? []).length} verified
                </span>
              </div>

              <div className="divide-y divide-[#F0EEE7]">
                {(currentShipment.documents ?? []).map((doc) => {
                  const Icon =
                    doc.status === 'VERIFIED'
                      ? CheckCircle2
                      : doc.status === 'MISMATCH'
                        ? AlertTriangle
                        : FileWarning;

                  return (
                    <div key={doc.id} className="p-4 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              doc.status === 'VERIFIED'
                                ? 'text-[#0F7A52]'
                                : doc.status === 'MISMATCH'
                                  ? 'text-[#B91C1C]'
                                  : 'text-[#6C746D]'
                            }`}
                          />
                          <span className="text-sm font-bold text-[#171A17] truncate">
                            {DOC_TYPE_LABELS[doc.docType]}
                          </span>
                        </div>

                        <select
                          id={`doc-status-${doc.id}`}
                          aria-label={`Status for ${DOC_TYPE_LABELS[doc.docType]}`}
                          value={doc.status}
                          disabled={busyDocId === doc.id}
                          onChange={(e) => handleDocUpdate(doc, e.target.value as DocumentStatus)}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer ${DOC_STATUS_STYLES[doc.status]}`}
                        >
                          <option value="MISSING">MISSING</option>
                          <option value="UPLOADED">UPLOADED</option>
                          <option value="VERIFIED">VERIFIED</option>
                          <option value="MISMATCH">MISMATCH</option>
                        </select>
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={docNoteDrafts[doc.id] ?? ''}
                          onChange={(e) =>
                            setDocNoteDrafts((prev) => ({ ...prev, [doc.id]: e.target.value }))
                          }
                          placeholder="Add reference number or mismatch note…"
                          className="ledger-input py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={busyDocId === doc.id}
                          onClick={() => handleDocUpdate(doc, doc.status, docNoteDrafts[doc.id] ?? '')}
                          className="btn-secondary py-1.5 px-3 text-xs shrink-0"
                        >
                          Save Note
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* WhatsApp Alert Queue */}
            <section className="lg:col-span-5 ledger-card p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#171A17]">
                  WhatsApp-First Alert Queue
                </h2>
                <p className="text-xs text-[#6C746D]">
                  Sends via WhatsApp Cloud API / Twilio webhook when configured, with email fallback.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label htmlFor="alert-whatsapp" className="block text-xs font-semibold text-[#4E5650] mb-1">
                    WhatsApp Number
                  </label>
                  <input
                    id="alert-whatsapp"
                    type="tel"
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    placeholder="+2348035550192"
                    className="ledger-input text-xs font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="alert-email" className="block text-xs font-semibold text-[#4E5650] mb-1">
                    Email Fallback
                  </label>
                  <input
                    id="alert-email"
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="ops@importer.ng"
                    className="ledger-input text-xs"
                  />
                </div>
                <button
                  id="btn-trigger-whatsapp-alert"
                  type="button"
                  onClick={handleTriggerAlert}
                  disabled={isTriggeringAlert}
                  className="btn-primary w-full text-xs py-2.5"
                >
                  <Send className="h-3.5 w-3.5" />
                  {isTriggeringAlert ? 'Queuing Alert…' : 'Trigger WhatsApp Reminder'}
                </button>
              </div>

              <div className="border-t border-[#E5E2D9] pt-4 space-y-2.5 max-h-72 overflow-y-auto">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#6C746D]">
                  Recent Alerts ({(currentShipment.alerts ?? []).length})
                </h3>
                {(currentShipment.alerts ?? []).length === 0 ? (
                  <p className="text-xs text-[#6C746D]">No reminders queued yet.</p>
                ) : (
                  (currentShipment.alerts ?? []).map((alert) => (
                    <div key={alert.id} className="ledger-card-subtle p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 rounded bg-[#EBF3F0] px-1.5 py-0.5 text-[10px] font-bold text-[#0D4A3A]">
                          {alert.channel === 'WHATSAPP' ? (
                            <MessageSquare className="h-3 w-3" />
                          ) : (
                            <Mail className="h-3 w-3" />
                          )}
                          {alert.channel}
                        </span>
                        <span className="text-[10px] font-mono font-semibold text-[#6C746D]">
                          {alert.status} · {alert.alertType}
                        </span>
                      </div>
                      <p className="text-xs text-[#171A17] leading-relaxed">{alert.message}</p>
                      <p className="text-[10px] text-[#6C746D] font-mono">To: {alert.recipient}</p>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
