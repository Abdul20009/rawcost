import { formatNgn, PORT_LABELS } from '../../src/lib/format.ts';
import type {
  AlertChannel,
  AlertLog,
  PortName,
  ShipmentDocument,
  ShipmentStatus,
} from '../../src/lib/types.ts';

import { today, trackingTerms, type Order } from '../../src/lib/order.ts';
import type { Env } from '../env.ts';
interface WebhookConfig {
  WHATSAPP_WEBHOOK_URL?: string;
  EMAIL_WEBHOOK_URL?: string;
}

interface QueueAlertParams {
  shipmentId: string;
  shipmentTitle: string;
  whatsappPhone: string | null;
  contactEmail: string | null;
  alertType: string;
  message: string;
}

interface AlertLogRow {
  id: number;
  shipment_id: string;
  channel: string;
  recipient: string;
  alert_type: string;
  message: string;
  status: string;
  created_at: string;
}

const DAY_MS = 86_400_000;

function toIsoTimestamp(value: string): string {
  if (!value) return new Date().toISOString();
  if (value.includes('T')) return value.endsWith('Z') ? value : `${value}Z`;
  return `${value.replace(' ', 'T')}Z`;
}

export function hasAlertRecipient(
  whatsappPhone: string | null | undefined,
  contactEmail: string | null | undefined,
): boolean {
  return Boolean(
    (whatsappPhone && whatsappPhone.trim().length > 0) ||
    (contactEmail && contactEmail.trim().length > 0),
  );
}

function diffDaysFromUtcDate(dateStr: string | null | undefined, now: Date): number | null {
  if (!dateStr) return null;
  const datePart = dateStr.slice(0, 10);
  const target = new Date(`${datePart}T00:00:00Z`);
  if (Number.isNaN(target.getTime())) return null;
  const todayUtc = Date.parse(today(now.getTime()));
  return Math.floor((todayUtc - target.getTime()) / DAY_MS);
}

export async function dispatchAlert(
  db: D1Database,
  webhookEnv: WebhookConfig,
  params: QueueAlertParams,
): Promise<AlertLog> {
  const { shipmentId, whatsappPhone, contactEmail, alertType, message, shipmentTitle } = params;

  if (!hasAlertRecipient(whatsappPhone, contactEmail)) {
    throw new Error('At least one alert recipient (WhatsApp phone or email) is required.');
  }

  const hasWhatsapp = Boolean(whatsappPhone && whatsappPhone.trim().length > 0);
  const channel: AlertChannel = hasWhatsapp ? 'WHATSAPP' : 'EMAIL';
  const recipient = hasWhatsapp ? whatsappPhone!.trim() : contactEmail!.trim();

  let status: 'QUEUED' | 'SENT' | 'FAILED' = 'FAILED';
  const webhookUrl =
    channel === 'WHATSAPP'
      ? webhookEnv.WHATSAPP_WEBHOOK_URL?.trim()
      : webhookEnv.EMAIL_WEBHOOK_URL?.trim();

  if (webhookUrl?.startsWith('https://')) {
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

  const created = await db
    .prepare(
      `INSERT INTO reminders (shipment_id, channel, recipient, alert_type, message, status)
       VALUES (?, ?, ?, ?, ?, ?)
       RETURNING id, shipment_id, channel, recipient, alert_type, message, status, created_at`,
    )
    .bind(shipmentId, channel, recipient, alertType, message, status)
    .first<AlertLogRow>();

  if (!created) {
    throw new Error('Failed to insert alert log.');
  }

  return {
    id: created.id,
    shipmentId: created.shipment_id,
    channel: created.channel as AlertChannel,
    recipient: created.recipient,
    alertType: created.alert_type,
    message: created.message,
    status: created.status as 'QUEUED' | 'SENT' | 'FAILED',
    createdAt: toIsoTimestamp(created.created_at),
  };
}

export function buildShipmentDeskAlertMessage(
  params: {
    title: string;
    portName: PortName;
    arrivalDate: string | null;
    freeDays: number;
    dailyDemurrageNgn: number;
    documents: Pick<ShipmentDocument, 'docType' | 'status'>[];
  },
  now: Date = new Date(),
): { alertType: string; message: string } {
  const { title, portName, arrivalDate, freeDays, dailyDemurrageNgn, documents } = params;
  const mismatched = documents.filter((d) => d.status === 'MISMATCH').map((d) => d.docType);
  const missing = documents.filter((d) => d.status === 'MISSING').map((d) => d.docType);

  const rawElapsed = diffDaysFromUtcDate(arrivalDate, now);
  const daysElapsed = rawElapsed !== null ? Math.max(0, rawElapsed) : 0;
  const remaining = freeDays - daysElapsed;

  const parts: string[] = [];
  let alertType = 'STATUS_DIGEST';

  if (arrivalDate && rawElapsed !== null && rawElapsed >= 0 && remaining < 0) {
    const overdue = Math.abs(remaining);
    alertType = 'DEMURRAGE_ACTIVE';
    parts.push(
      `DEMURRAGE ACTIVE at ${PORT_LABELS[portName]}: ${overdue} day${overdue === 1 ? '' : 's'} past free period (${formatNgn(overdue * dailyDemurrageNgn)} estimated at ${formatNgn(dailyDemurrageNgn)}/day).`,
    );
  } else if (arrivalDate && rawElapsed !== null && rawElapsed >= 0 && remaining <= 2) {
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
    parts.push(`No checklist warnings at ${PORT_LABELS[portName]}.`);
  }

  return {
    alertType,
    message: `[${title}] ${parts.join(' ')}`,
  };
}

export function evaluateAutomatedAlertCandidate(
  params: {
    shipmentId: string;
    title: string;
    status: ShipmentStatus;
    portName: PortName;
    arrivalDate: string | null;
    freeDays: number;
    dailyDemurrageNgn: number;
    whatsappPhone: string | null;
    contactEmail: string | null;
    documents: Pick<ShipmentDocument, 'docType' | 'status'>[];
    recentAlerts: Array<{ alertType: string; createdAt: Date | string }>;
  },
  now: Date = new Date(),
): { alertType: string; message: string } | null {
  if (!hasAlertRecipient(params.whatsappPhone, params.contactEmail)) return null;
  if (params.status !== 'IN_TRANSIT' && params.status !== 'AT_PORT') return null;

  const rawElapsed = diffDaysFromUtcDate(params.arrivalDate, now);
  const hasMismatch = params.documents.some((d) => d.status === 'MISMATCH');
  const hasMissing = params.documents.some((d) => d.status === 'MISSING');
  const arrivalWithin3Days = rawElapsed !== null && rawElapsed >= -3;

  let candidateType: string | null = null;
  if (params.status === 'AT_PORT' && rawElapsed !== null && rawElapsed >= 0) {
    const remaining = params.freeDays - rawElapsed;
    if (remaining < 0) {
      candidateType = 'DEMURRAGE_ACTIVE';
    } else if (remaining <= 2) {
      candidateType = 'FREE_DAY_WARNING';
    }
  }

  if (!candidateType && hasMismatch) {
    candidateType = 'DOC_MISMATCH';
  }
  if (!candidateType && hasMissing && (params.status === 'AT_PORT' || arrivalWithin3Days)) {
    candidateType = 'DOC_MISSING';
  }

  if (!candidateType) return null;

  const alreadySentRecently = params.recentAlerts.some((alert) => {
    if (alert.alertType !== candidateType) return false;
    const createdMs =
      alert.createdAt instanceof Date
        ? alert.createdAt.getTime()
        : new Date(alert.createdAt).getTime();
    if (Number.isNaN(createdMs)) return false;
    return now.getTime() - createdMs < DAY_MS;
  });

  if (alreadySentRecently) return null;

  const built = buildShipmentDeskAlertMessage(
    {
      title: params.title,
      portName: params.portName,
      arrivalDate: params.status === 'AT_PORT' ? params.arrivalDate : null,
      freeDays: params.freeDays,
      dailyDemurrageNgn: params.dailyDemurrageNgn,
      documents: params.documents,
    },
    now,
  );

  return {
    alertType: candidateType,
    message: built.message,
  };
}

export function canRemind(env: Env, o: Order, owner: string) {
  const url = o.reminder === 'EMAIL' ? env.EMAIL_WEBHOOK_URL : env.WHATSAPP_WEBHOOK_URL;
  return !!(
    (o.status === 'At port' || o.status === 'In transit') &&
    o.reminder &&
    url?.startsWith('https://') &&
    env.REMINDER_RECIPIENTS?.split(',')
      .map((s) => s.trim())
      .includes(owner + '=' + o.recipient)
  );
}
function tracking(o: Order, id: string) {
  const kinds = ['INVOICE', 'PACKING_LIST', 'BOL', 'FORM_M', 'PAAR', 'PERMIT'] as const;
  const status: ShipmentStatus =
    o.status === 'At port'
      ? 'AT_PORT'
      : o.status === 'In transit'
        ? 'IN_TRANSIT'
        : o.status === 'Closed'
          ? 'CLOSED'
          : 'DEAL_CHECK';
  return {
    shipmentId: id,
    title: o.products
      .map((p) => p.name)
      .join(', ')
      .slice(0, 160),
    status,
    portName: o.port,
    arrivalDate: o.arrival || null,
    freeDays: +trackingTerms(o).free,
    dailyDemurrageNgn: +trackingTerms(o).daily,
    whatsappPhone: o.reminder === 'WHATSAPP' ? o.recipient : null,
    contactEmail: o.reminder === 'EMAIL' ? o.recipient : null,
    documents: o.docs.map((doc, i): Pick<ShipmentDocument, 'docType' | 'status'> => ({
      docType: kinds[i],
      status:
        doc.state === 'Missing'
          ? 'MISSING'
          : doc.state === 'Mismatch'
            ? 'MISMATCH'
            : doc.state === 'Received'
              ? 'UPLOADED'
              : 'VERIFIED',
    })),
  };
}
export function alertParams(o: Order, id: string) {
  const t = tracking(o, id);
  return {
    ...t,
    shipmentTitle: t.title,
    ...buildShipmentDeskAlertMessage({
      ...t,
      arrivalDate: t.status === 'AT_PORT' ? t.arrivalDate : null,
    }),
  };
}
export async function runAutomatedAlertSweep(db: D1Database, env: Env, now = new Date()) {
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires<=?').bind(now.getTime()),
    db.prepare('DELETE FROM limits WHERE expires<=?').bind(now.getTime()),
    db.prepare("DELETE FROM feedback WHERE created < datetime('now','-90 days')"),
  ]);
  if (!env.REMINDER_RECIPIENTS) return;
  const active = await db
    .prepare(
      `SELECT id,owner,payload FROM orders WHERE json_extract(payload,'$.status') IN ('At port','In transit') AND json_extract(payload,'$.reminder') != ''`,
    )
    .all<{ id: string; owner: string; payload: string }>();
  for (const { id, owner, payload } of active.results) {
    const order = JSON.parse(payload) as Order;
    if (!canRemind(env, order, owner)) continue;
    const recent = await db
      .prepare(
        "SELECT alert_type as alertType,created_at as createdAt FROM reminders WHERE shipment_id=? AND created_at>=datetime('now','-1 day')",
      )
      .bind(id)
      .all<{ alertType: string; createdAt: string }>();
    const candidate = evaluateAutomatedAlertCandidate(
      {
        ...tracking(order, id),
        recentAlerts: recent.results.map((a) => ({ ...a, createdAt: toIsoTimestamp(a.createdAt) })),
      },
      now,
    );
    if (candidate) await dispatchAlert(db, env, { ...alertParams(order, id), ...candidate });
  }
}
