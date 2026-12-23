import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Mail,
  MessageSquare,
  Send,
  Ship,
  Upload,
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
import type {
  DocumentExtractResponse,
  DocumentStatus,
  Shipment,
  ShipmentDocument,
} from '../lib/types.ts';
import { GLOSSARY, InfoTooltip } from './InfoTooltip.tsx';

interface ShipmentDeskProps {
  shipments: Shipment[];
  selectedShipmentId: string | null;
  onSelectShipment: (id: string) => void;
  onShipmentUpdated: (shipment: Shipment) => void;
  onGoToCloseOut: (id: string) => void;
}

const DOC_STATUS_LABELS: Record<DocumentStatus, string> = {
  MISSING: 'Missing',
  UPLOADED: 'Uploaded',
  VERIFIED: 'Ready',
  MISMATCH: 'Issue Found',
};

const DOC_STATUS_STYLES: Record<DocumentStatus, string> = {
  VERIFIED: 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]',
  UPLOADED: 'bg-[#F1F5F9] text-[#0F172A] border-[#CBD5E1]',
  MISSING: 'bg-white text-[#64748B] border-[#CBD5E1]',
  MISMATCH: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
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
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [showTrackingEdit, setShowTrackingEdit] = useState(false);
  const [trackStatus, setTrackStatus] = useState<'IN_TRANSIT' | 'AT_PORT'>('AT_PORT');
  const [trackArrivalDate, setTrackArrivalDate] = useState('');
  const [trackFreeDays, setTrackFreeDays] = useState('5');
  const [isSavingTracking, setIsSavingTracking] = useState(false);
  const [docNoteDrafts, setDocNoteDrafts] = useState<Record<number, string>>({});
  const [openNoteDocId, setOpenNoteDocId] = useState<number | null>(null);
  const [docExtracts, setDocExtracts] = useState<Record<number, DocumentExtractResponse>>({});
  const [extractingDocId, setExtractingDocId] = useState<number | null>(null);
  const [busyDocId, setBusyDocId] = useState<number | null>(null);
  const [isTriggeringAlert, setIsTriggeringAlert] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (currentShipment) {
      const hasContact = Boolean(
        currentShipment.whatsappPhone ||
          currentShipment.clientPhone ||
          currentShipment.contactEmail,
      );
      setWhatsappPhone(currentShipment.whatsappPhone ?? currentShipment.clientPhone ?? '');
      setContactEmail(currentShipment.contactEmail ?? '');
      setRemindersEnabled(hasContact || true);
      setTrackStatus(currentShipment.status === 'IN_TRANSIT' ? 'IN_TRANSIT' : 'AT_PORT');
      setTrackArrivalDate(currentShipment.arrivalDate ?? '');
      setTrackFreeDays(String(currentShipment.freeDays));
      const notesMap: Record<number, string> = {};
      for (const d of currentShipment.documents ?? []) {
        notesMap[d.id] = d.notes ?? '';
      }
      setDocNoteDrafts(notesMap);
      setDocExtracts({});
      setOpenNoteDocId(null);
      setFeedback(null);
      setError(null);
    }
  }, [currentShipment?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function refreshShipment(id: string) {
    const fresh = await api.getShipment(id);
    onShipmentUpdated(fresh);
  }

  async function handleDocUpdate(
    doc: ShipmentDocument,
    status: DocumentStatus,
    notesOverride?: string,
  ) {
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
          ? `${DOC_TYPE_LABELS[doc.docType]} marked as Issue Found.`
          : `${DOC_TYPE_LABELS[doc.docType]} updated to ${DOC_STATUS_LABELS[status]}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this document.');
    } finally {
      setBusyDocId(null);
    }
  }

  async function handleSaveTracking() {
    if (!currentShipment) return;
    setIsSavingTracking(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await api.updateShipmentStatus(currentShipment.id, {
        status: trackStatus,
        arrivalDate: trackArrivalDate || null,
        freeDays: Math.max(0, Math.round(Number(trackFreeDays) || 0)),
      });
      onShipmentUpdated(updated);
      setShowTrackingEdit(false);
      setFeedback('Arrival details saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save arrival details.');
    } finally {
      setIsSavingTracking(false);
    }
  }

  function readFileAsBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          const idx = reader.result.indexOf(',');
          resolve(idx >= 0 ? reader.result.slice(idx + 1) : reader.result);
        } else {
          reject(new Error('Could not read that file.'));
        }
      };
      reader.onerror = () => reject(new Error('Could not read that file.'));
      reader.readAsDataURL(file);
    });
  }

  function inferMimeType(file: File): string {
    if (file.type) return file.type;
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.csv')) return 'text/csv';
    if (lower.endsWith('.txt')) return 'text/plain';
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    return 'image/jpeg';
  }

  async function handleDocFileUpload(doc: ShipmentDocument, file: File | undefined) {
    if (!currentShipment || !file) return;
    setExtractingDocId(doc.id);
    setError(null);
    setFeedback(null);
    try {
      const base64Data = await readFileAsBase64(file);
      const result = await api.extractShipmentDocument(currentShipment.id, doc.id, {
        fileName: file.name,
        mimeType: inferMimeType(file),
        base64Data,
      });
      setDocExtracts((prev) => ({ ...prev, [doc.id]: result }));
      setFeedback(`We read ${file.name}. Check the details below before applying.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that file.');
    } finally {
      setExtractingDocId(null);
    }
  }

  async function handleTriggerAlert() {
    if (!currentShipment) return;
    if (!whatsappPhone.trim() && !contactEmail.trim()) {
      setError('Enter your WhatsApp number or email address first.');
      return;
    }
    setIsTriggeringAlert(true);
    setError(null);
    setFeedback(null);
    try {
      const { alert } = await api.triggerAlert(currentShipment.id, {
        whatsappPhone: whatsappPhone.trim() || null,
        contactEmail: contactEmail.trim() || null,
      });
      await refreshShipment(currentShipment.id);
      setFeedback(
        `Reminder scheduled via ${alert.channel === 'WHATSAPP' ? 'WhatsApp' : 'email'} for ${alert.recipient}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reminder right now.');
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
      setError(err instanceof Error ? err.message : 'Could not start tracking this shipment.');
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

  const docs = currentShipment?.documents ?? [];
  const verifiedCount = docs.filter((d) => d.status === 'VERIFIED').length;
  const docProgressPct = docs.length > 0 ? Math.round((verifiedCount / docs.length) * 100) : 0;

  const countdownTheme =
    remainingFreeDays <= 0
      ? {
          box: 'border-[#FECACA] bg-[#FEF2F2]',
          text: 'text-[#DC2626]',
          bar: 'bg-[#DC2626]',
          label: `${demurrageDaysActive} day${demurrageDaysActive === 1 ? '' : 's'} past free period`,
        }
      : remainingFreeDays <= 2
        ? {
            box: 'border-[#FDE68A] bg-[#FFFBEB]',
            text: 'text-[#D97706]',
            bar: 'bg-[#D97706]',
            label: `${remainingFreeDays} free day${remainingFreeDays === 1 ? '' : 's'} remaining — act soon`,
          }
        : {
            box: 'border-[#A7F3D0] bg-[#ECFDF5]',
            text: 'text-[#059669]',
            bar: 'bg-[#059669]',
            label: `${remainingFreeDays} free days remaining`,
          };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0F172A]">
            Track Shipment
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Watch your free port days, get your papers ready early, and avoid daily late penalties.
          </p>
        </div>

        {activeDeskShipments.length > 0 && (
          <div className="w-full sm:w-80">
            <label htmlFor="select-desk-shipment" className="sr-only">
              Select tracked shipment
            </label>
            <select
              id="select-desk-shipment"
              value={currentShipment?.id ?? ''}
              onChange={(e) => onSelectShipment(e.target.value)}
              className="field-input text-sm font-semibold truncate"
            >
              {activeDeskShipments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.status === 'AT_PORT' ? 'At Port' : 'On Sea'} · {s.title}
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
      {feedback && (
        <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-sm font-medium text-[#047857]">
          {feedback}
        </div>
      )}

      {!currentShipment ? (
        <div className="surface-card p-8 sm:p-10 text-center space-y-5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#059669]">
            <Ship className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-[#0F172A]">No active shipments yet</h2>
            <p className="text-sm text-[#64748B] max-w-md mx-auto">
              Once you decide to buy an order, start tracking it here to monitor free port days and documents.
            </p>
          </div>
          {dealChecks.length > 0 && (
            <div className="max-w-lg mx-auto space-y-2.5 text-left">
              {dealChecks.map((dc) => (
                <div
                  key={dc.id}
                  className="surface-subtle p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#0F172A] truncate">{dc.title}</div>
                    <div className="text-xs text-[#64748B]">{PORT_LABELS[dc.portName]}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleQuickPromote(dc)}
                    className="btn-primary py-2 px-3.5 text-xs shrink-0"
                  >
                    Start Tracking
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Big Visual Free Days Countdown Card */}
          <section className="surface-card p-5 sm:p-6 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <h2 className="text-xl font-extrabold text-[#0F172A]">{currentShipment.title}</h2>
                <p className="text-sm text-[#64748B]">
                  {currentShipment.status === 'AT_PORT' ? 'At Lagos port' : 'On the sea'} ·{' '}
                  {PORT_LABELS[currentShipment.portName]} · {MODE_LABELS[currentShipment.shipmentMode]} · Arrived{' '}
                  <strong className="text-[#0F172A]">{formatDateShort(currentShipment.arrivalDate)}</strong>
                </p>
              </div>
              <button
                id="btn-desk-to-closeout"
                type="button"
                onClick={() => onGoToCloseOut(currentShipment.id)}
                className="btn-primary w-full sm:w-auto min-h-[46px] shrink-0"
              >
                Enter Final Bills
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-stretch">
              {/* Countdown hero box */}
              <div className={`lg:col-span-6 rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-4 ${countdownTheme.box}`}>
                <div>
                  <p className="text-sm font-medium text-[#475569]">Free Days Countdown</p>
                  <p className={`mt-1 text-3xl sm:text-5xl font-extrabold tracking-tight tabular-nums ${countdownTheme.text}`}>
                    {remainingFreeDays > 0 ? `${remainingFreeDays} days` : `${demurrageDaysActive}d late`}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#0F172A]/80">
                    {countdownTheme.label}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <div className="h-3 w-full rounded-full bg-white/80 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${countdownTheme.bar}`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-[#475569] tabular-nums">
                    <span>Day {daysElapsed}</span>
                    <span>{freeDaysTotal} free days total</span>
                  </div>
                </div>
              </div>

              {/* Penalty stat strip */}
              <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="surface-subtle p-3.5 sm:p-4 flex flex-col justify-center">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B]">
                    Daily Late Penalty
                    <InfoTooltip
                      term="Late Port Penalty"
                      text={GLOSSARY.latePortPenalty}
                      align="left"
                    />
                  </span>
                  <span className="mt-1.5 text-lg sm:text-xl font-extrabold text-[#0F172A] tabular-nums">
                    {formatNgn(dailyRate)}
                  </span>
                  <span className="text-[11px] sm:text-xs text-[#64748B]">per late day</span>
                </div>

                <div className="surface-subtle p-3.5 sm:p-4 flex flex-col justify-center">
                  <span className="text-xs font-medium text-[#64748B]">Late Fees So Far</span>
                  <span
                    className={`mt-1.5 text-lg sm:text-xl font-extrabold tabular-nums ${
                      accruedDemurrageNgn > 0 ? 'text-[#DC2626]' : 'text-[#059669]'
                    }`}
                  >
                    {formatNgn(accruedDemurrageNgn)}
                  </span>
                  <span className="text-[11px] sm:text-xs text-[#64748B]">
                    {accruedDemurrageNgn > 0 ? 'Accruing daily' : 'No penalty yet'}
                  </span>
                </div>

                <div className="col-span-2 sm:col-span-1 surface-subtle p-3.5 sm:p-4 flex flex-col justify-center">
                  <span className="text-xs font-medium text-[#64748B]">Profit Runway</span>
                  <span className="mt-1.5 text-lg sm:text-xl font-extrabold text-[#0F172A] tabular-nums">
                    {breakEvenDays !== null
                      ? `${Math.max(0, breakEvenDays - demurrageDaysActive)} days`
                      : '—'}
                  </span>
                  <span className="text-[11px] sm:text-xs text-[#64748B]">before profit hits ₦0</span>
                </div>
              </div>
            </div>

            {/* Collapsible arrival update */}
            <div className="border-t border-[#F1F5F9] pt-3">
              <button
                type="button"
                onClick={() => setShowTrackingEdit((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A] cursor-pointer"
              >
                {showTrackingEdit ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                Update arrival date &amp; free days
              </button>

              {showTrackingEdit && (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4 sm:items-end rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4">
                  <div>
                    <label
                      htmlFor="desk-track-status"
                      className="block text-xs font-semibold text-[#475569] mb-1"
                    >
                      Shipment status
                    </label>
                    <select
                      id="desk-track-status"
                      value={trackStatus}
                      onChange={(e) => setTrackStatus(e.target.value as 'IN_TRANSIT' | 'AT_PORT')}
                      className="field-input py-2 text-sm font-medium"
                    >
                      <option value="IN_TRANSIT">On the sea</option>
                      <option value="AT_PORT">At Lagos port</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="desk-track-arrival"
                      className="block text-xs font-semibold text-[#475569] mb-1"
                    >
                      Arrival date
                    </label>
                    <input
                      id="desk-track-arrival"
                      type="date"
                      value={trackArrivalDate}
                      onChange={(e) => setTrackArrivalDate(e.target.value)}
                      className="field-input py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="desk-track-freedays"
                      className="block text-xs font-semibold text-[#475569] mb-1"
                    >
                      Free port days
                    </label>
                    <input
                      id="desk-track-freedays"
                      type="number"
                      min={0}
                      max={60}
                      value={trackFreeDays}
                      onChange={(e) => setTrackFreeDays(e.target.value)}
                      className="field-input py-2 text-sm tabular-nums"
                    />
                  </div>
                  <button
                    id="btn-save-tracking"
                    type="button"
                    disabled={isSavingTracking}
                    onClick={() => void handleSaveTracking()}
                    className="btn-primary py-2.5 text-sm"
                  >
                    {isSavingTracking ? 'Saving…' : 'Save Dates'}
                  </button>
                </div>
              )}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            {/* Document Checklist Card */}
            <section className="lg:col-span-7 surface-card overflow-hidden">
              <div className="p-5 sm:p-6 border-b border-[#F1F5F9] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-[#0F172A]">
                      Document Checklist
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      Tick off each paper as soon as you receive it so nothing delays clearing.
                    </p>
                  </div>
                  <span className="text-sm font-bold text-[#059669] tabular-nums shrink-0">
                    {verifiedCount} of {docs.length} ready
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#F1F5F9] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#059669] transition-all duration-300"
                    style={{ width: `${docProgressPct}%` }}
                  />
                </div>
              </div>

              <div className="divide-y divide-[#F1F5F9]">
                {docs.map((doc) => {
                  const isReady = doc.status === 'VERIFIED';
                  const isNoteOpen = openNoteDocId === doc.id;
                  const ext = docExtracts[doc.id];

                  return (
                    <div key={doc.id} className="p-4 sm:px-6 space-y-2.5">
                      {/* Row 1: Checkbox + Name + Status Pill */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1 min-w-0 flex-1">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={isReady}
                            aria-label={`Mark ${DOC_TYPE_LABELS[doc.docType]} ready`}
                            disabled={busyDocId === doc.id}
                            onClick={() =>
                              void handleDocUpdate(doc, isReady ? 'MISSING' : 'VERIFIED')
                            }
                            className="flex h-10 w-10 -ml-2 shrink-0 items-center justify-center rounded-xl cursor-pointer"
                          >
                            <span
                              className={`flex h-6 w-6 items-center justify-center rounded-md border-2 transition-colors ${
                                isReady
                                  ? 'border-[#059669] bg-[#059669] text-white'
                                  : 'border-[#CBD5E1] bg-white hover:border-[#059669]'
                              }`}
                            >
                              {isReady && <Check className="h-4 w-4 stroke-[2.5]" />}
                            </span>
                          </button>

                          <div className="min-w-0">
                            <span
                              className={`inline-flex items-center gap-1.5 text-sm font-semibold ${
                                isReady ? 'text-[#64748B] line-through' : 'text-[#0F172A]'
                              }`}
                            >
                              {DOC_TYPE_LABELS[doc.docType]}
                              {doc.docType === 'FORM_M' && (
                                <InfoTooltip term="Form M" text={GLOSSARY.formM} align="left" />
                              )}
                            </span>
                            {doc.notes && !isNoteOpen && (
                              <p className="text-xs text-[#64748B] truncate max-w-[230px] sm:max-w-sm mt-0.5">
                                {doc.notes}
                              </p>
                            )}
                          </div>
                        </div>

                        <span
                          className={`sm:hidden shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${DOC_STATUS_STYLES[doc.status]}`}
                        >
                          {DOC_STATUS_LABELS[doc.status]}
                        </span>
                      </div>

                      {/* Row 2: Clean thumb-friendly action strip */}
                      <div className="pl-9 flex flex-wrap items-center gap-2">
                        <select
                          id={`doc-status-${doc.id}`}
                          aria-label={`Status for ${DOC_TYPE_LABELS[doc.docType]}`}
                          value={doc.status}
                          disabled={busyDocId === doc.id}
                          onChange={(e) =>
                            void handleDocUpdate(doc, e.target.value as DocumentStatus)
                          }
                          className={`min-h-[36px] rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${DOC_STATUS_STYLES[doc.status]}`}
                        >
                          <option value="MISSING">Missing</option>
                          <option value="UPLOADED">Uploaded</option>
                          <option value="VERIFIED">Ready</option>
                          <option value="MISMATCH">Issue Found</option>
                        </select>

                        <label className="btn-secondary min-h-[36px] py-1.5 px-3 text-xs cursor-pointer">
                          <Upload className="h-3.5 w-3.5" />
                          {extractingDocId === doc.id ? 'Reading…' : 'Upload'}
                          <input
                            type="file"
                            accept=".pdf,image/png,image/jpeg,image/webp,.txt,.csv"
                            className="sr-only"
                            disabled={extractingDocId === doc.id}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              void handleDocFileUpload(doc, file);
                            }}
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() =>
                            setOpenNoteDocId(isNoteOpen ? null : doc.id)
                          }
                          className="min-h-[36px] px-2 text-xs font-medium text-[#64748B] hover:text-[#059669] cursor-pointer"
                        >
                          {doc.notes ? 'Edit note' : '+ Note'}
                        </button>
                      </div>

                      {/* Extracted file preview */}
                      {ext && (() => {
                        const fields = ext.shipmentDocFields;
                        const mismatches = fields?.detectedMismatches ?? [];
                        const applyNote = [fields?.summaryNote || '', ...mismatches]
                          .filter(Boolean)
                          .join(' | ');
                        return (
                          <div
                            className={`rounded-xl border p-3.5 text-xs space-y-2 ${
                              mismatches.length > 0
                                ? 'border-[#FECACA] bg-[#FEF2F2]'
                                : 'border-[#A7F3D0] bg-[#ECFDF5]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[#0F172A]">
                                Auto-read from {ext.fileName}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDocExtracts((prev) => {
                                    const copy = { ...prev };
                                    delete copy[doc.id];
                                    return copy;
                                  })
                                }
                                className="text-[#475569] hover:text-[#0F172A] font-semibold cursor-pointer"
                              >
                                Close
                              </button>
                            </div>
                            {fields && (
                              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[#475569] tabular-nums">
                                {fields.referenceNumber && <span>Ref: {fields.referenceNumber}</span>}
                                {fields.hsCode && <span>Code: {fields.hsCode}</span>}
                                {fields.fobUsd !== null && (
                                  <span>Goods: ${fields.fobUsd.toLocaleString('en-US')}</span>
                                )}
                                {fields.freightUsd !== null && (
                                  <span>Shipping: ${fields.freightUsd.toLocaleString('en-US')}</span>
                                )}
                                {fields.quantity !== null && (
                                  <span>Qty: {fields.quantity.toLocaleString('en-US')}</span>
                                )}
                              </div>
                            )}
                            {mismatches.length > 0 && (
                              <ul className="list-disc pl-4 space-y-0.5 font-semibold text-[#B91C1C]">
                                {mismatches.map((m, idx) => (
                                  <li key={idx}>{m}</li>
                                ))}
                              </ul>
                            )}
                            {ext.warnings.length > 0 && (
                              <ul className="list-disc pl-4 space-y-0.5 text-[#B45309]">
                                {ext.warnings.map((w, idx) => (
                                  <li key={idx}>{w}</li>
                                ))}
                              </ul>
                            )}
                            <button
                              type="button"
                              disabled={busyDocId === doc.id}
                              onClick={async () => {
                                const nextStatus: DocumentStatus =
                                  mismatches.length > 0 ? 'MISMATCH' : 'UPLOADED';
                                const note = applyNote || docNoteDrafts[doc.id] || '';
                                setDocNoteDrafts((prev) => ({ ...prev, [doc.id]: note }));
                                await handleDocUpdate(doc, nextStatus, note);
                                setDocExtracts((prev) => {
                                  const copy = { ...prev };
                                  delete copy[doc.id];
                                  return copy;
                                });
                              }}
                              className="btn-primary py-1.5 px-3 text-xs"
                            >
                              Apply ({mismatches.length > 0 ? 'Flag Issue' : 'Mark Uploaded'})
                            </button>
                          </div>
                        );
                      })()}

                      {/* Expandable note editor */}
                      {isNoteOpen && (
                        <div className="pl-9 flex gap-2">
                          <input
                            type="text"
                            value={docNoteDrafts[doc.id] ?? ''}
                            onChange={(e) =>
                              setDocNoteDrafts((prev) => ({ ...prev, [doc.id]: e.target.value }))
                            }
                            placeholder="Add reference number or note…"
                            className="field-input py-2 text-sm sm:text-xs"
                          />
                          <button
                            type="button"
                            disabled={busyDocId === doc.id}
                            onClick={async () => {
                              await handleDocUpdate(doc, doc.status, docNoteDrafts[doc.id] ?? '');
                              setOpenNoteDocId(null);
                            }}
                            className="btn-secondary py-2 px-3.5 text-xs shrink-0"
                          >
                            Save
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* WhatsApp & Email Reminders Card */}
            <section className="lg:col-span-5 surface-card p-5 sm:p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#059669]">
                    <Bell className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-[#0F172A]">Free-Day Reminders</h2>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Get a heads-up before free port days expire or if a document has an issue.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={remindersEnabled}
                  aria-label="Toggle free-day reminders"
                  onClick={() => setRemindersEnabled((v) => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                    remindersEnabled ? 'bg-[#059669]' : 'bg-[#CBD5E1]'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                      remindersEnabled ? 'translate-x-5.5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              {remindersEnabled && (
                <div className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="alert-whatsapp"
                      className="block text-xs font-semibold text-[#475569] mb-1"
                    >
                      WhatsApp number
                    </label>
                    <input
                      id="alert-whatsapp"
                      type="tel"
                      value={whatsappPhone}
                      onChange={(e) => setWhatsappPhone(e.target.value)}
                      placeholder="+234 803 555 0192"
                      className="field-input text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="alert-email"
                      className="block text-xs font-semibold text-[#475569] mb-1"
                    >
                      Email address (backup)
                    </label>
                    <input
                      id="alert-email"
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="you@yourbusiness.ng"
                      className="field-input text-sm"
                    />
                  </div>
                  <button
                    id="btn-send-reminder"
                    type="button"
                    onClick={() => void handleTriggerAlert()}
                    disabled={isTriggeringAlert}
                    className="btn-primary w-full py-2.5"
                  >
                    <Send className="h-4 w-4" />
                    {isTriggeringAlert ? 'Sending…' : 'Send Reminder Now'}
                  </button>
                </div>
              )}

              <div className="border-t border-[#F1F5F9] pt-4 space-y-2.5">
                <h3 className="text-xs font-semibold text-[#64748B]">
                  Recent reminders ({(currentShipment.alerts ?? []).length})
                </h3>
                {(currentShipment.alerts ?? []).length === 0 ? (
                  <p className="text-xs text-[#64748B]">No reminders sent yet.</p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {(currentShipment.alerts ?? []).map((alert) => (
                      <div key={alert.id} className="surface-subtle p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-white border border-[#E2E8F0] px-2 py-0.5 text-[11px] font-semibold text-[#0F172A]">
                            {alert.channel === 'WHATSAPP' ? (
                              <MessageSquare className="h-3 w-3 text-[#059669]" />
                            ) : (
                              <Mail className="h-3 w-3 text-[#475569]" />
                            )}
                            {alert.channel === 'WHATSAPP' ? 'WhatsApp' : 'Email'}
                          </span>
                          <span className="text-[11px] font-medium text-[#64748B]">
                            {alert.status === 'SENT' ? 'Sent' : alert.status === 'FAILED' ? 'Could not send' : 'Scheduled'}
                          </span>
                        </div>
                        <p className="text-xs text-[#0F172A] leading-relaxed">{alert.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
