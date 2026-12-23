import { formatNgn, PORT_LABELS } from '../../src/lib/format.ts';
import type {
  AlertChannel,
  AlertLog,
  DealCalculationResult,
  PortName,
  ShipmentDocument,
  ShipmentStatus,
} from '../../src/lib/types.ts';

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

interface ActiveShipmentRow {
  id: string;
  title: string;
  status: string;
  port_name: string;
  arrival_date: string | null;
  free_days: number;
  whatsapp_phone: string | null;
  contact_email: string | null;
  scenarios_json: string;
}

interface DocStatusRow {
  shipment_id: string;
  doc_type: string;
  status: string;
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
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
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

  let status: 'QUEUED' | 'SENT' | 'FAILED' = 'QUEUED';
  const webhookUrl =
    channel === 'WHATSAPP'
      ? webhookEnv.WHATSAPP_WEBHOOK_URL?.trim()
      : webhookEnv.EMAIL_WEBHOOK_URL?.trim();

  if (webhookUrl) {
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
      `INSERT INTO alert_logs (shipment_id, channel, recipient, alert_type, message, status)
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

  if (arrivalDate && rawElapsed !== null && rawElapsed >= 0 && remaining <= 0) {
    const overdue = Math.abs(remaining);
    alertType = 'DEMURRAGE_ACTIVE';
    parts.push(
      `DEMURRAGE ACTIVE at ${PORT_LABELS[portName]}: ${overdue} day${overdue === 1 ? '' : 's'} past free period (${formatNgn(overdue * dailyDemurrageNgn)} accrued at ${formatNgn(dailyDemurrageNgn)}/day).`,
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
    parts.push(`All documents verified and shipment tracking healthy at ${PORT_LABELS[portName]}.`);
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
    if (remaining <= 0) {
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
      arrivalDate: params.arrivalDate,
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

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export async function runAutomatedAlertSweep(
  db: D1Database,
  webhookEnv: WebhookConfig,
  now: Date = new Date(),
): Promise<{
  checked: number;
  alertsQueued: number;
  alerts: AlertLog[];
}> {
  const activeRes = await db
    .prepare(
      `SELECT id, title, status, port_name, arrival_date, free_days, whatsapp_phone, contact_email, scenarios_json
       FROM shipments
       WHERE status IN ('IN_TRANSIT', 'AT_PORT')`,
    )
    .all<ActiveShipmentRow>();

  const activeShipments = activeRes.results ?? [];
  if (activeShipments.length === 0) {
    return { checked: 0, alertsQueued: 0, alerts: [] };
  }

  const docsByShipment = new Map<string, Pick<ShipmentDocument, 'docType' | 'status'>[]>();
  const alertsByShipment = new Map<string, Array<{ alertType: string; createdAt: string }>>();

  for (const idBatch of chunk(
    activeShipments.map((s) => s.id),
    50,
  )) {
    const placeholders = idBatch.map(() => '?').join(',');
    const [docRes, alertRes] = await Promise.all([
      db
        .prepare(
          `SELECT shipment_id, doc_type, status FROM shipment_documents WHERE shipment_id IN (${placeholders})`,
        )
        .bind(...idBatch)
        .all<DocStatusRow>(),
      db
        .prepare(
          `SELECT shipment_id, alert_type, created_at FROM alert_logs WHERE shipment_id IN (${placeholders})`,
        )
        .bind(...idBatch)
        .all<{ shipment_id: string; alert_type: string; created_at: string }>(),
    ]);

    for (const doc of docRes.results ?? []) {
      const list = docsByShipment.get(doc.shipment_id) ?? [];
      list.push({
        docType: doc.doc_type as ShipmentDocument['docType'],
        status: doc.status as ShipmentDocument['status'],
      });
      docsByShipment.set(doc.shipment_id, list);
    }

    for (const row of alertRes.results ?? []) {
      const list = alertsByShipment.get(row.shipment_id) ?? [];
      list.push({
        alertType: row.alert_type,
        createdAt: toIsoTimestamp(row.created_at),
      });
      alertsByShipment.set(row.shipment_id, list);
    }
  }

  const queued: AlertLog[] = [];
  for (const shipment of activeShipments) {
    const calc = JSON.parse(shipment.scenarios_json) as DealCalculationResult;
    const candidate = evaluateAutomatedAlertCandidate(
      {
        shipmentId: shipment.id,
        title: shipment.title,
        status: shipment.status as ShipmentStatus,
        portName: shipment.port_name as PortName,
        arrivalDate: shipment.arrival_date,
        freeDays: shipment.free_days,
        dailyDemurrageNgn: calc.scenarios.normal.dailyDemurrageNgn,
        whatsappPhone: shipment.whatsapp_phone,
        contactEmail: shipment.contact_email,
        documents: docsByShipment.get(shipment.id) ?? [],
        recentAlerts: alertsByShipment.get(shipment.id) ?? [],
      },
      now,
    );

    if (!candidate) continue;

    const created = await dispatchAlert(db, webhookEnv, {
      shipmentId: shipment.id,
      shipmentTitle: shipment.title,
      whatsappPhone: shipment.whatsapp_phone,
      contactEmail: shipment.contact_email,
      alertType: candidate.alertType,
      message: candidate.message,
    });
    queued.push(created);
  }

  return {
    checked: activeShipments.length,
    alertsQueued: queued.length,
    alerts: queued,
  };
}
