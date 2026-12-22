import { daysSinceDate, formatNgn, PORT_LABELS } from '../../src/lib/format.ts';
import type { AlertChannel, PortName, ShipmentDocument } from '../../src/lib/types.ts';
import { db } from '../db/index.ts';
import { alertLogs } from '../db/schema.ts';

interface QueueAlertParams {
  shipmentId: string;
  shipmentTitle: string;
  whatsappPhone: string | null;
  contactEmail: string | null;
  alertType: string;
  message: string;
}

export async function dispatchAlert(params: QueueAlertParams) {
  const { shipmentId, whatsappPhone, contactEmail, alertType, message, shipmentTitle } = params;

  const hasWhatsapp = Boolean(whatsappPhone && whatsappPhone.trim().length > 0);
  const channel: AlertChannel = hasWhatsapp ? 'WHATSAPP' : 'EMAIL';
  const recipient = hasWhatsapp
    ? whatsappPhone!.trim()
    : contactEmail?.trim() || 'unassigned-contact@example.ng';

  let status: 'QUEUED' | 'SENT' | 'FAILED' = 'QUEUED';
  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim();

  if (channel === 'WHATSAPP' && webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shipmentId,
          shipmentTitle,
          channel,
          recipient,
          alertType,
          message,
          timestamp: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(5000),
      });
      status = res.ok ? 'SENT' : 'FAILED';
    } catch {
      status = 'FAILED';
    }
  }

  const [created] = await db
    .insert(alertLogs)
    .values({
      shipmentId,
      channel,
      recipient,
      alertType,
      message,
      status,
    })
    .returning();

  return {
    id: created.id,
    shipmentId: created.shipmentId,
    channel: created.channel as AlertChannel,
    recipient: created.recipient,
    alertType: created.alertType,
    message: created.message,
    status: created.status as 'QUEUED' | 'SENT' | 'FAILED',
    createdAt: created.createdAt.toISOString(),
  };
}

export function buildShipmentDeskAlertMessage(params: {
  title: string;
  portName: PortName;
  arrivalDate: string | null;
  freeDays: number;
  dailyDemurrageNgn: number;
  documents: Pick<ShipmentDocument, 'docType' | 'status'>[];
}): { alertType: string; message: string } {
  const { title, portName, arrivalDate, freeDays, dailyDemurrageNgn, documents } = params;
  const mismatched = documents.filter((d) => d.status === 'MISMATCH').map((d) => d.docType);
  const missing = documents.filter((d) => d.status === 'MISSING').map((d) => d.docType);

  const daysElapsed = daysSinceDate(arrivalDate);
  const remaining = freeDays - daysElapsed;

  const parts: string[] = [];
  let alertType = 'STATUS_DIGEST';

  if (arrivalDate && remaining <= 0) {
    const overdue = Math.abs(remaining);
    alertType = 'DEMURRAGE_ACTIVE';
    parts.push(
      `DEMURRAGE ACTIVE at ${PORT_LABELS[portName]}: ${overdue} day${overdue === 1 ? '' : 's'} past free period (${formatNgn(overdue * dailyDemurrageNgn)} accrued at ${formatNgn(dailyDemurrageNgn)}/day).`,
    );
  } else if (arrivalDate && remaining <= 2) {
    alertType = 'FREE_DAY_WARNING';
    parts.push(
      `FREE-DAY WARNING at ${PORT_LABELS[portName]}: ${remaining} free day${remaining === 1 ? '' : 's'} remaining before ${formatNgn(dailyDemurrageNgn)}/day demurrage starts.`,
    );
  }

  if (mismatched.length > 0) {
    if (alertType === 'STATUS_DIGEST') alertType = 'DOC_MISMATCH';
    parts.push(`Document mismatch flagged: ${mismatched.join(', ')}.`);
  }

  if (missing.length > 0) {
    if (alertType === 'STATUS_DIGEST') alertType = 'DOC_MISSING';
    parts.push(`Missing documents: ${missing.join(', ')}.`);
  }

  if (parts.length === 0) {
    parts.push(`All documents verified and shipment tracking healthy at ${PORT_LABELS[portName]}.`);
  }

  return {
    alertType,
    message: `[${title}] ${parts.join(' ')}`,
  };
}
