import { inArray } from 'drizzle-orm';
import { formatNgn, PORT_LABELS } from '../../src/lib/format.ts';
import type {
  AlertChannel,
  AlertLog,
  PortName,
  ShipmentDocument,
  ShipmentStatus,
} from '../../src/lib/types.ts';
import { db } from '../db/index.ts';
import { alertLogs, shipmentDocuments, shipments } from '../db/schema.ts';

interface QueueAlertParams {
  shipmentId: string;
  shipmentTitle: string;
  whatsappPhone: string | null;
  contactEmail: string | null;
  alertType: string;
  message: string;
}

const DAY_MS = 86_400_000;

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

export async function dispatchAlert(params: QueueAlertParams): Promise<AlertLog> {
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
      ? process.env.WHATSAPP_WEBHOOK_URL?.trim()
      : process.env.EMAIL_WEBHOOK_URL?.trim();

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

export async function runAutomatedAlertSweep(now: Date = new Date()): Promise<{
  checked: number;
  alertsQueued: number;
  alerts: AlertLog[];
}> {
  const activeShipments = await db
    .select()
    .from(shipments)
    .where(inArray(shipments.status, ['IN_TRANSIT', 'AT_PORT']));

  if (activeShipments.length === 0) {
    return { checked: 0, alertsQueued: 0, alerts: [] };
  }

  const ids = activeShipments.map((s) => s.id);
  const [docRows, alertRows] = await Promise.all([
    db.select().from(shipmentDocuments).where(inArray(shipmentDocuments.shipmentId, ids)),
    db.select().from(alertLogs).where(inArray(alertLogs.shipmentId, ids)),
  ]);

  const docsByShipment = new Map<string, Pick<ShipmentDocument, 'docType' | 'status'>[]>();
  for (const doc of docRows) {
    const list = docsByShipment.get(doc.shipmentId) ?? [];
    list.push({
      docType: doc.docType as ShipmentDocument['docType'],
      status: doc.status as ShipmentDocument['status'],
    });
    docsByShipment.set(doc.shipmentId, list);
  }

  const alertsByShipment = new Map<string, Array<{ alertType: string; createdAt: Date }>>();
  for (const row of alertRows) {
    const list = alertsByShipment.get(row.shipmentId) ?? [];
    list.push({ alertType: row.alertType, createdAt: row.createdAt });
    alertsByShipment.set(row.shipmentId, list);
  }

  const queued: AlertLog[] = [];
  for (const shipment of activeShipments) {
    const candidate = evaluateAutomatedAlertCandidate(
      {
        shipmentId: shipment.id,
        title: shipment.title,
        status: shipment.status as ShipmentStatus,
        portName: shipment.portName as PortName,
        arrivalDate: shipment.arrivalDate,
        freeDays: shipment.freeDays,
        dailyDemurrageNgn: shipment.scenariosJson.scenarios.normal.dailyDemurrageNgn,
        whatsappPhone: shipment.whatsappPhone,
        contactEmail: shipment.contactEmail,
        documents: docsByShipment.get(shipment.id) ?? [],
        recentAlerts: alertsByShipment.get(shipment.id) ?? [],
      },
      now,
    );

    if (!candidate) continue;

    const created = await dispatchAlert({
      shipmentId: shipment.id,
      shipmentTitle: shipment.title,
      whatsappPhone: shipment.whatsappPhone,
      contactEmail: shipment.contactEmail,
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

export function startAlertScheduler(intervalMs?: number): NodeJS.Timeout | null {
  const envVal = process.env.ALERT_SWEEP_INTERVAL_MS?.trim();
  const resolved =
    intervalMs !== undefined
      ? intervalMs
      : envVal !== undefined && envVal !== ''
        ? Number(envVal)
        : 3_600_000;

  if (!Number.isFinite(resolved) || resolved <= 0) {
    return null;
  }

  const timer = setInterval(() => {
    void runAutomatedAlertSweep().catch((err) => {
      console.error('Automated alert sweep failed:', err);
    });
  }, resolved);
  timer.unref();
  return timer;
}
