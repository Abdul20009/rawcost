import { Hono } from 'hono';
import { z } from 'zod';
import {
  buildDefaultScenarios,
  calculateDealCheck,
  calculateVarianceReport,
} from '../../src/lib/calculator.ts';
import type {
  ActualCostRecord,
  AlertLog,
  CalibrationPortStat,
  DealCalculationResult,
  DocumentStatus,
  DocumentType,
  ExchangeRate,
  FobLevyType,
  PortChargeBenchmark,
  PortName,
  ScenarioInput,
  Shipment,
  ShipmentDocument,
  ShipmentMode,
  ShipmentStatus,
  TariffCategory,
  TariffRate,
} from '../../src/lib/types.ts';
import type { Env } from '../env.ts';
import {
  extractDocumentFields,
  InvalidDocumentUploadError,
} from '../services/documentExtract.ts';
import { suggestTariffs } from '../services/tariffSuggest.ts';
import {
  buildShipmentDeskAlertMessage,
  dispatchAlert,
  hasAlertRecipient,
  runAutomatedAlertSweep,
} from '../services/whatsappQueue.ts';

export const apiRouter = new Hono<{ Bindings: Env }>();

const REQUIRED_DOCS: DocumentType[] = ['INVOICE', 'PACKING_LIST', 'BOL', 'FORM_M', 'PAAR', 'PERMIT'];
const CHUNK_SIZE = 50;

interface TariffRow {
  id: number;
  hs_code: string;
  description: string;
  category: string;
  duty_rate: number;
  is_vat_exempt: number;
  requires_permit: string | null;
  source: string;
  effective_date: string;
  updated_at: string;
}

interface ExchangeRateRow {
  id: number;
  rate_type: string;
  rate: number;
  source: string;
  effective_date: string;
  recorded_at: string;
}

interface PortBenchmarkRow {
  id: number;
  port_name: string;
  shipment_mode: string;
  port_and_trucking_ngn: number;
  daily_demurrage_ngn: number;
  free_days_default: number;
  source: string;
  effective_date: string;
}

interface ShipmentRow {
  id: string;
  title: string;
  hs_code: string;
  agent_verified_hs: number;
  needs_agent_review: number;
  quantity: number;
  selling_price_ngn: number;
  fob_usd: number;
  freight_usd: number;
  insurance_usd: number;
  paid_usd: number;
  paid_fx_rate: number | null;
  customs_fx_rate: number;
  fob_levy_type: string;
  target_margin_pct: number;
  port_name: string;
  shipment_mode: string;
  status: string;
  arrival_date: string | null;
  free_days: number;
  client_name: string | null;
  client_phone: string | null;
  whatsapp_phone: string | null;
  contact_email: string | null;
  agent_notes: string | null;
  scenarios_json: string;
  created_at: string;
}

interface DocumentRow {
  id: number;
  shipment_id: string;
  doc_type: string;
  status: string;
  notes: string | null;
  updated_at: string;
}

interface ActualCostRow {
  id: number;
  shipment_id: string;
  actual_customs_ngn: number;
  actual_port_trucking_ngn: number;
  actual_demurrage_ngn: number;
  actual_clearing_days: number | null;
  consent_to_anonymize: number;
  notes: string | null;
  recorded_at: string;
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

function toIsoTimestamp(value: string): string {
  if (!value) return new Date().toISOString();
  if (value.includes('T')) return value.endsWith('Z') ? value : `${value}Z`;
  return `${value.replace(' ', 'T')}Z`;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

function parseScenarios(raw: string): DealCalculationResult {
  return JSON.parse(raw) as DealCalculationResult;
}

function mapTariff(row: TariffRow): TariffRate {
  return {
    id: row.id,
    hsCode: row.hs_code,
    description: row.description,
    category: row.category as TariffCategory,
    dutyRate: Number(row.duty_rate),
    isVatExempt: Boolean(row.is_vat_exempt),
    requiresPermit: row.requires_permit,
    source: row.source,
    effectiveDate: row.effective_date,
    updatedAt: toIsoTimestamp(row.updated_at),
  };
}

function mapExchangeRate(row: ExchangeRateRow): ExchangeRate {
  return {
    id: row.id,
    rateType: row.rate_type as 'CBN_CUSTOMS' | 'PARALLEL_NGN',
    rate: Number(row.rate),
    source: row.source,
    effectiveDate: row.effective_date,
    recordedAt: toIsoTimestamp(row.recorded_at),
  };
}

function mapBenchmark(row: PortBenchmarkRow): PortChargeBenchmark {
  return {
    id: row.id,
    portName: row.port_name as PortName,
    shipmentMode: row.shipment_mode as ShipmentMode,
    portAndTruckingNgn: Number(row.port_and_trucking_ngn),
    dailyDemurrageNgn: Number(row.daily_demurrage_ngn),
    freeDaysDefault: row.free_days_default,
    source: row.source,
    effectiveDate: row.effective_date,
  };
}

function mapDocument(row: DocumentRow): ShipmentDocument {
  return {
    id: row.id,
    shipmentId: row.shipment_id,
    docType: row.doc_type as DocumentType,
    status: row.status as DocumentStatus,
    notes: row.notes,
    updatedAt: toIsoTimestamp(row.updated_at),
  };
}

function mapActual(row: ActualCostRow): ActualCostRecord {
  return {
    id: row.id,
    shipmentId: row.shipment_id,
    actualCustomsNgn: Number(row.actual_customs_ngn),
    actualPortTruckingNgn: Number(row.actual_port_trucking_ngn),
    actualDemurrageNgn: Number(row.actual_demurrage_ngn),
    actualClearingDays: row.actual_clearing_days,
    consentToAnonymize: Boolean(row.consent_to_anonymize),
    notes: row.notes,
    recordedAt: toIsoTimestamp(row.recorded_at),
  };
}

function mapAlert(row: AlertLogRow): AlertLog {
  return {
    id: row.id,
    shipmentId: row.shipment_id,
    channel: row.channel as 'WHATSAPP' | 'EMAIL',
    recipient: row.recipient,
    alertType: row.alert_type,
    message: row.message,
    status: row.status as 'QUEUED' | 'SENT' | 'FAILED',
    createdAt: toIsoTimestamp(row.created_at),
  };
}

async function getLatestRatesAndBenchmarks(db: D1Database) {
  const [cbnRow, parallelRow, benchmarksRes] = await Promise.all([
    db
      .prepare(
        `SELECT * FROM exchange_rates WHERE rate_type = 'CBN_CUSTOMS' ORDER BY effective_date DESC, id DESC LIMIT 1`,
      )
      .first<ExchangeRateRow>(),
    db
      .prepare(
        `SELECT * FROM exchange_rates WHERE rate_type = 'PARALLEL_NGN' ORDER BY effective_date DESC, id DESC LIMIT 1`,
      )
      .first<ExchangeRateRow>(),
    db.prepare(`SELECT * FROM port_charge_benchmarks ORDER BY port_name, shipment_mode`).all<PortBenchmarkRow>(),
  ]);

  return {
    cbnCustoms: cbnRow ? mapExchangeRate(cbnRow) : null,
    parallelNgn: parallelRow ? mapExchangeRate(parallelRow) : null,
    portBenchmarks: (benchmarksRes.results ?? []).map(mapBenchmark),
  };
}

async function hydrateShipments(db: D1Database, rows: ShipmentRow[]): Promise<Shipment[]> {
  if (rows.length === 0) return [];

  const shipmentIds = rows.map((r) => r.id);
  const hsCodes = Array.from(new Set(rows.map((r) => r.hs_code)));

  const tariffByHs = new Map<string, TariffRow>();
  const docsByShipment = new Map<string, DocumentRow[]>();
  const actualByShipment = new Map<string, ActualCostRow>();
  const alertsByShipment = new Map<string, AlertLogRow[]>();

  for (const hsBatch of chunk(hsCodes, CHUNK_SIZE)) {
    const placeholders = hsBatch.map(() => '?').join(',');
    const res = await db
      .prepare(`SELECT * FROM tariff_rates WHERE hs_code IN (${placeholders})`)
      .bind(...hsBatch)
      .all<TariffRow>();
    for (const t of res.results ?? []) tariffByHs.set(t.hs_code, t);
  }

  for (const idBatch of chunk(shipmentIds, CHUNK_SIZE)) {
    const placeholders = idBatch.map(() => '?').join(',');
    const [docRes, actualRes, alertRes] = await Promise.all([
      db
        .prepare(`SELECT * FROM shipment_documents WHERE shipment_id IN (${placeholders})`)
        .bind(...idBatch)
        .all<DocumentRow>(),
      db
        .prepare(`SELECT * FROM actual_costs WHERE shipment_id IN (${placeholders})`)
        .bind(...idBatch)
        .all<ActualCostRow>(),
      db
        .prepare(
          `SELECT * FROM alert_logs WHERE shipment_id IN (${placeholders}) ORDER BY created_at DESC, id DESC`,
        )
        .bind(...idBatch)
        .all<AlertLogRow>(),
    ]);

    for (const d of docRes.results ?? []) {
      const list = docsByShipment.get(d.shipment_id) ?? [];
      list.push(d);
      docsByShipment.set(d.shipment_id, list);
    }
    for (const a of actualRes.results ?? []) {
      actualByShipment.set(a.shipment_id, a);
    }
    for (const al of alertRes.results ?? []) {
      const list = alertsByShipment.get(al.shipment_id) ?? [];
      list.push(al);
      alertsByShipment.set(al.shipment_id, list);
    }
  }

  return rows.map((row) => {
    const calc = parseScenarios(row.scenarios_json);
    const tariffRow = tariffByHs.get(row.hs_code);
    const shipmentDocRows = docsByShipment.get(row.id) ?? [];
    const actualRow = actualByShipment.get(row.id);
    const shipmentAlertRows = alertsByShipment.get(row.id) ?? [];

    const mappedActual = actualRow ? mapActual(actualRow) : null;
    const varianceReport = mappedActual
      ? calculateVarianceReport({
          shipmentId: row.id,
          quantity: row.quantity,
          normalScenario: calc.scenarios.normal,
          actualCustomsNgn: mappedActual.actualCustomsNgn,
          actualPortTruckingNgn: mappedActual.actualPortTruckingNgn,
          actualDemurrageNgn: mappedActual.actualDemurrageNgn,
        })
      : null;

    return {
      id: row.id,
      title: row.title,
      hsCode: row.hs_code,
      agentVerifiedHs: Boolean(row.agent_verified_hs),
      needsAgentReview: Boolean(row.needs_agent_review),
      quantity: row.quantity,
      sellingPriceNgn: Number(row.selling_price_ngn),
      fobUsd: Number(row.fob_usd),
      freightUsd: Number(row.freight_usd),
      insuranceUsd: Number(row.insurance_usd),
      paidUsd: Number(row.paid_usd),
      paidFxRate: row.paid_fx_rate !== null ? Number(row.paid_fx_rate) : null,
      customsFxRate: Number(row.customs_fx_rate),
      fobLevyType: row.fob_levy_type as FobLevyType,
      targetMarginPct: Number(row.target_margin_pct),
      portName: row.port_name as PortName,
      shipmentMode: row.shipment_mode as ShipmentMode,
      status: row.status as ShipmentStatus,
      arrivalDate: row.arrival_date,
      freeDays: row.free_days,
      clientName: row.client_name,
      clientPhone: row.client_phone,
      whatsappPhone: row.whatsapp_phone,
      contactEmail: row.contact_email,
      agentNotes: row.agent_notes,
      scenariosJson: calc,
      createdAt: toIsoTimestamp(row.created_at),
      tariff: tariffRow ? mapTariff(tariffRow) : undefined,
      documents: shipmentDocRows
        .sort(
          (a, b) =>
            REQUIRED_DOCS.indexOf(a.doc_type as DocumentType) -
            REQUIRED_DOCS.indexOf(b.doc_type as DocumentType),
        )
        .map(mapDocument),
      actualCost: mappedActual,
      alerts: shipmentAlertRows.map(mapAlert),
      varianceReport,
    };
  });
}

async function hydrateShipment(db: D1Database, row: ShipmentRow): Promise<Shipment> {
  const [hydrated] = await hydrateShipments(db, [row]);
  return hydrated;
}

function getScenarioInputsFromShipment(calc: DealCalculationResult): {
  good: ScenarioInput;
  normal: ScenarioInput;
  bad: ScenarioInput;
} {
  const s = calc.scenarios;
  const pick = (item: ScenarioInput): ScenarioInput => ({
    label: item.label,
    fxScenario: item.fxScenario,
    valuationUplift: item.valuationUplift,
    portAndTruckingNgn: item.portAndTruckingNgn,
    demurrageDays: item.demurrageDays,
    dailyDemurrageNgn: item.dailyDemurrageNgn,
  });
  return { good: pick(s.good), normal: pick(s.normal), bad: pick(s.bad) };
}

async function computeCalibrationStats(db: D1Database) {
  const consentedRes = await db
    .prepare(
      `SELECT s.port_name, s.scenarios_json, a.actual_customs_ngn, a.actual_port_trucking_ngn,
              a.actual_demurrage_ngn, a.actual_clearing_days
       FROM actual_costs a
       INNER JOIN shipments s ON a.shipment_id = s.id
       WHERE a.consent_to_anonymize = 1`,
    )
    .all<{
      port_name: string;
      scenarios_json: string;
      actual_customs_ngn: number;
      actual_port_trucking_ngn: number;
      actual_demurrage_ngn: number;
      actual_clearing_days: number | null;
    }>();

  const rows = consentedRes.results ?? [];
  const portBuckets = new Map<
    PortName,
    { customsErrs: number[]; portErrs: number[]; demurrages: number[]; days: number[] }
  >();

  for (const row of rows) {
    const port = row.port_name as PortName;
    if (!portBuckets.has(port)) {
      portBuckets.set(port, { customsErrs: [], portErrs: [], demurrages: [], days: [] });
    }
    const bucket = portBuckets.get(port)!;
    const calc = parseScenarios(row.scenarios_json);
    const estCustoms = calc.scenarios.normal.customs.totalCustomsNgn;
    const estPort = calc.scenarios.normal.portAndTruckingNgn;
    const actCustoms = Number(row.actual_customs_ngn);
    const actPort = Number(row.actual_port_trucking_ngn);
    const actDem = Number(row.actual_demurrage_ngn);

    if (estCustoms > 0) bucket.customsErrs.push(((actCustoms - estCustoms) / estCustoms) * 100);
    if (estPort > 0) bucket.portErrs.push(((actPort - estPort) / estPort) * 100);
    bucket.demurrages.push(actDem);
    if (row.actual_clearing_days !== null) bucket.days.push(row.actual_clearing_days);
  }

  const avg = (arr: number[]) => (arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);

  const byPort: CalibrationPortStat[] = Array.from(portBuckets.entries()).map(([portName, b]) => ({
    portName,
    sampleCount: b.demurrages.length,
    avgCustomsVariancePct: avg(b.customsErrs),
    avgPortTruckingVariancePct: avg(b.portErrs),
    avgDemurrageNgn: avg(b.demurrages),
    avgClearingDays: b.days.length > 0 ? avg(b.days) : null,
  }));

  return {
    totalConsentedRecords: rows.length,
    byPort,
  };
}

// Health Check
apiRouter.get('/health', (c) => {
  return c.json({
    status: 'ok',
    service: 'rawcost-api',
    database: 'd1',
  });
});

// Latest Exchange Rates & Lagos Port Benchmarks
apiRouter.get('/rates/latest', async (c) => {
  const [data, calibrationStats] = await Promise.all([
    getLatestRatesAndBenchmarks(c.env.DB),
    computeCalibrationStats(c.env.DB),
  ]);
  if (!data.cbnCustoms || !data.parallelNgn) {
    return c.json({ error: 'Exchange rates are not seeded yet.' }, 503);
  }
  return c.json({
    ...data,
    calibrationByPort: calibrationStats.byPort,
  });
});

// Full Tariff Catalog
apiRouter.get('/tariffs', async (c) => {
  const category = c.req.query('category');
  const res = category
    ? await c.env.DB.prepare(`SELECT * FROM tariff_rates WHERE category = ? ORDER BY id`)
        .bind(category)
        .all<TariffRow>()
    : await c.env.DB.prepare(`SELECT * FROM tariff_rates ORDER BY id`).all<TariffRow>();
  return c.json({ tariffs: (res.results ?? []).map(mapTariff) });
});

// HS Code Suggestion
const suggestSchema = z.object({
  query: z.string().max(300).default(''),
  category: z.enum(['MOBILE_DEVICES', 'PHONE_ACCESSORIES', 'COMPUTER_PARTS', 'SOLAR']).optional(),
});

apiRouter.post('/tariffs/suggest', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = suggestSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid suggestion query', details: parsed.error.flatten() }, 400);
  }
  const res = await c.env.DB.prepare(`SELECT * FROM tariff_rates ORDER BY id`).all<TariffRow>();
  const catalog = (res.results ?? []).map(mapTariff);
  const result = await suggestTariffs({
    query: parsed.data.query,
    category: parsed.data.category,
    catalog,
    geminiApiKey: c.env.GEMINI_API_KEY,
  });
  return c.json(result);
});

// Create Deal Check
const dealCheckSchema = z.object({
  title: z.string().min(2).max(150),
  hsCode: z.string().min(4).max(16),
  needsAgentReview: z.boolean().optional().default(false),
  quantity: z.number().int().positive().max(10_000_000),
  sellingPriceNgn: z.number().positive(),
  fobUsd: z.number().positive(),
  freightUsd: z.number().min(0),
  insuranceUsd: z.number().min(0),
  paidUsd: z.number().min(0).default(0),
  paidFxRate: z.number().positive().optional(),
  customsFxRate: z.number().positive(),
  fobLevyType: z.enum(['FCS_4', 'CISS_1']).default('FCS_4'),
  targetMarginPct: z.number().min(0).max(95).default(15),
  portName: z.enum(['APAPA', 'TINCAN', 'LEKKI', 'MMIA_AIR']),
  shipmentMode: z.enum(['FCL_20FT', 'FCL_40FT', 'LCL', 'AIR_CARGO']),
  customPortAndTruckingNgn: z.number().min(0).optional(),
  parallelFxRate: z.number().positive().optional(),
  applyCalibration: z.boolean().optional().default(false),
  clientName: z.string().max(150).optional().nullable(),
  clientPhone: z.string().max(40).optional().nullable(),
  whatsappPhone: z.string().max(40).optional().nullable(),
  contactEmail: z.string().email().or(z.literal('')).optional().nullable(),
});

apiRouter.post('/deal-check', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = dealCheckSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid Deal Check input', details: parsed.error.flatten() }, 400);
  }

  const input = parsed.data;
  const db = c.env.DB;

  const [tariffRow, benchmarkRow, rates] = await Promise.all([
    db
      .prepare(`SELECT * FROM tariff_rates WHERE hs_code = ? LIMIT 1`)
      .bind(input.hsCode)
      .first<TariffRow>(),
    db
      .prepare(
        `SELECT * FROM port_charge_benchmarks WHERE port_name = ? AND shipment_mode = ? LIMIT 1`,
      )
      .bind(input.portName, input.shipmentMode)
      .first<PortBenchmarkRow>(),
    getLatestRatesAndBenchmarks(db),
  ]);

  if (!tariffRow) {
    return c.json({ error: `HS code ${input.hsCode} not found in tariff database.` }, 404);
  }
  if (!benchmarkRow) {
    return c.json({ error: 'Port benchmark not found for selected port and shipment mode.' }, 404);
  }
  if (!rates.cbnCustoms || !rates.parallelNgn) {
    return c.json({ error: 'Exchange rates are missing from database.' }, 503);
  }

  const effectiveParallelFx = input.parallelFxRate ?? rates.parallelNgn.rate;
  const effectivePaidFx = input.paidFxRate ?? effectiveParallelFx;
  const cifUsd = input.fobUsd + input.freightUsd + input.insuranceUsd;
  const clampedPaidUsd = Math.min(input.paidUsd, cifUsd);

  const basePortAndTruckingNgn =
    input.customPortAndTruckingNgn !== undefined
      ? input.customPortAndTruckingNgn
      : Number(benchmarkRow.port_and_trucking_ngn);

  const scenarioInputs = buildDefaultScenarios(effectiveParallelFx, {
    portAndTruckingNgn: basePortAndTruckingNgn,
    dailyDemurrageNgn: Number(benchmarkRow.daily_demurrage_ngn),
  });

  let portSource =
    input.customPortAndTruckingNgn !== undefined
      ? `${benchmarkRow.source} (Custom editable estimate)`
      : benchmarkRow.source;
  if (input.applyCalibration) {
    const calibration = await computeCalibrationStats(db);
    const stat = calibration.byPort.find((item) => item.portName === input.portName);
    if (stat && stat.sampleCount >= 1) {
      const clampedPortErrPct = Math.max(-30, Math.min(50, stat.avgPortTruckingVariancePct));
      const clampedCustomsErrPct = Math.max(0, Math.min(30, stat.avgCustomsVariancePct));
      scenarioInputs.normal.portAndTruckingNgn = Math.round(
        scenarioInputs.normal.portAndTruckingNgn * (1 + clampedPortErrPct / 100),
      );
      scenarioInputs.normal.valuationUplift = Number((1 + clampedCustomsErrPct / 100).toFixed(4));
      portSource = `${benchmarkRow.source} (Calibrated from ${stat.sampleCount} close-out${stat.sampleCount === 1 ? '' : 's'})`;
    }
  }

  const calculation = calculateDealCheck(
    {
      quantity: input.quantity,
      sellingPriceNgn: input.sellingPriceNgn,
      fobUsd: input.fobUsd,
      freightUsd: input.freightUsd,
      insuranceUsd: input.insuranceUsd,
      paidUsd: clampedPaidUsd,
      paidFxRate: effectivePaidFx,
      customsFxRate: input.customsFxRate,
      dutyRate: Number(tariffRow.duty_rate),
      isVatExempt: Boolean(tariffRow.is_vat_exempt),
      fobLevyType: input.fobLevyType,
      targetMarginPct: input.targetMarginPct,
      provenance: {
        dutySource: tariffRow.source,
        dutyEffectiveDate: tariffRow.effective_date,
        cbnSource: rates.cbnCustoms.source,
        cbnEffectiveDate: rates.cbnCustoms.effectiveDate,
        parallelSource: rates.parallelNgn.source,
        parallelEffectiveDate: rates.parallelNgn.effectiveDate,
        portSource,
        portEffectiveDate: benchmarkRow.effective_date,
      },
    },
    scenarioInputs,
  );

  const id = crypto.randomUUID();
  const inserted = await db
    .prepare(
      `INSERT INTO shipments (
         id, title, hs_code, agent_verified_hs, needs_agent_review, quantity, selling_price_ngn,
         fob_usd, freight_usd, insurance_usd, paid_usd, paid_fx_rate, customs_fx_rate,
         fob_levy_type, target_margin_pct, port_name, shipment_mode, status, arrival_date, free_days,
         client_name, client_phone, whatsapp_phone, contact_email, scenarios_json
       ) VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DEAL_CHECK', NULL, ?, ?, ?, ?, ?, ?)
       RETURNING *`,
    )
    .bind(
      id,
      input.title,
      input.hsCode,
      input.needsAgentReview ? 1 : 0,
      input.quantity,
      input.sellingPriceNgn,
      input.fobUsd,
      input.freightUsd,
      input.insuranceUsd,
      clampedPaidUsd,
      effectivePaidFx,
      input.customsFxRate,
      input.fobLevyType,
      input.targetMarginPct,
      input.portName,
      input.shipmentMode,
      benchmarkRow.free_days_default,
      input.clientName ?? null,
      input.clientPhone ?? null,
      input.whatsappPhone ?? null,
      input.contactEmail || null,
      JSON.stringify(calculation),
    )
    .first<ShipmentRow>();

  if (!inserted) {
    return c.json({ error: 'Failed to save Deal Check shipment.' }, 500);
  }

  return c.json(await hydrateShipment(db, inserted), 201);
});

// List Shipments
apiRouter.get('/shipments', async (c) => {
  const statusFilter = c.req.query('status');
  const res = statusFilter
    ? await c.env.DB.prepare(
        `SELECT * FROM shipments WHERE status = ? ORDER BY created_at DESC`,
      )
        .bind(statusFilter)
        .all<ShipmentRow>()
    : await c.env.DB.prepare(`SELECT * FROM shipments ORDER BY created_at DESC`).all<ShipmentRow>();

  const hydrated = await hydrateShipments(c.env.DB, res.results ?? []);
  return c.json({ shipments: hydrated });
});

// Get Single Shipment
apiRouter.get('/shipments/:id', async (c) => {
  const id = c.req.param('id');
  if (!z.string().uuid().safeParse(id).success) {
    return c.json({ error: 'Invalid shipment UUID.' }, 400);
  }
  const row = await c.env.DB.prepare(`SELECT * FROM shipments WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<ShipmentRow>();
  if (!row) {
    return c.json({ error: 'Shipment not found.' }, 404);
  }
  return c.json(await hydrateShipment(c.env.DB, row));
});

// Update Editable Scenarios & Recalculate Deterministically
const scenarioInputSchema = z.object({
  label: z.string().min(1).max(60),
  fxScenario: z.number().positive(),
  valuationUplift: z.number().min(1).max(3),
  portAndTruckingNgn: z.number().min(0),
  demurrageDays: z.number().int().min(0).max(365),
  dailyDemurrageNgn: z.number().min(0),
});

const patchScenariosSchema = z.object({
  scenarios: z.object({
    good: scenarioInputSchema,
    normal: scenarioInputSchema,
    bad: scenarioInputSchema,
  }),
  targetMarginPct: z.number().min(0).max(95).optional(),
  fobLevyType: z.enum(['FCS_4', 'CISS_1']).optional(),
});

apiRouter.patch('/shipments/:id/scenarios', async (c) => {
  const id = c.req.param('id');
  if (!z.string().uuid().safeParse(id).success) {
    return c.json({ error: 'Invalid shipment UUID.' }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = patchScenariosSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid scenario payload', details: parsed.error.flatten() }, 400);
  }

  const db = c.env.DB;
  const existing = await db
    .prepare(`SELECT * FROM shipments WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<ShipmentRow>();
  if (!existing) {
    return c.json({ error: 'Shipment not found.' }, 404);
  }

  const tariffRow = await db
    .prepare(`SELECT * FROM tariff_rates WHERE hs_code = ? LIMIT 1`)
    .bind(existing.hs_code)
    .first<TariffRow>();

  const existingCalc = parseScenarios(existing.scenarios_json);
  const fobLevyType = parsed.data.fobLevyType ?? (existing.fob_levy_type as FobLevyType);
  const targetMarginPct = parsed.data.targetMarginPct ?? Number(existing.target_margin_pct);

  const recalc = calculateDealCheck(
    {
      quantity: existing.quantity,
      sellingPriceNgn: Number(existing.selling_price_ngn),
      fobUsd: Number(existing.fob_usd),
      freightUsd: Number(existing.freight_usd),
      insuranceUsd: Number(existing.insurance_usd),
      paidUsd: Number(existing.paid_usd),
      paidFxRate:
        existing.paid_fx_rate !== null
          ? Number(existing.paid_fx_rate)
          : parsed.data.scenarios.normal.fxScenario,
      customsFxRate: Number(existing.customs_fx_rate),
      dutyRate: tariffRow ? Number(tariffRow.duty_rate) : 0.1,
      isVatExempt: tariffRow ? Boolean(tariffRow.is_vat_exempt) : false,
      fobLevyType,
      targetMarginPct,
      provenance: existingCalc.provenance,
    },
    parsed.data.scenarios,
  );

  const updated = await db
    .prepare(
      `UPDATE shipments
       SET fob_levy_type = ?, target_margin_pct = ?, scenarios_json = ?
       WHERE id = ?
       RETURNING *`,
    )
    .bind(fobLevyType, targetMarginPct, JSON.stringify(recalc), existing.id)
    .first<ShipmentRow>();

  if (!updated) {
    return c.json({ error: 'Failed to update scenarios.' }, 500);
  }
  return c.json(await hydrateShipment(db, updated));
});

// Promote Shipment Status & Initialize Document Checklist
const statusPatchSchema = z.object({
  status: z.enum(['DEAL_CHECK', 'IN_TRANSIT', 'AT_PORT', 'CLOSED']),
  arrivalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  freeDays: z.number().int().min(0).max(60).optional(),
  whatsappPhone: z.string().max(40).nullable().optional(),
  contactEmail: z.string().email().or(z.literal('')).nullable().optional(),
});

apiRouter.patch('/shipments/:id/status', async (c) => {
  const id = c.req.param('id');
  if (!z.string().uuid().safeParse(id).success) {
    return c.json({ error: 'Invalid shipment UUID.' }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = statusPatchSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid status payload', details: parsed.error.flatten() }, 400);
  }

  const db = c.env.DB;
  const existing = await db
    .prepare(`SELECT * FROM shipments WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<ShipmentRow>();
  if (!existing) {
    return c.json({ error: 'Shipment not found.' }, 404);
  }

  const nextArrival =
    parsed.data.arrivalDate !== undefined ? parsed.data.arrivalDate : existing.arrival_date;
  const nextFreeDays = parsed.data.freeDays !== undefined ? parsed.data.freeDays : existing.free_days;
  const nextWhatsapp =
    parsed.data.whatsappPhone !== undefined ? parsed.data.whatsappPhone : existing.whatsapp_phone;
  const nextEmail =
    parsed.data.contactEmail !== undefined
      ? parsed.data.contactEmail || null
      : existing.contact_email;

  const updated = await db
    .prepare(
      `UPDATE shipments
       SET status = ?, arrival_date = ?, free_days = ?, whatsapp_phone = ?, contact_email = ?
       WHERE id = ?
       RETURNING *`,
    )
    .bind(parsed.data.status, nextArrival, nextFreeDays, nextWhatsapp, nextEmail, existing.id)
    .first<ShipmentRow>();

  if (!updated) {
    return c.json({ error: 'Failed to update shipment status.' }, 500);
  }

  const existingDocsRes = await db
    .prepare(`SELECT * FROM shipment_documents WHERE shipment_id = ?`)
    .bind(existing.id)
    .all<DocumentRow>();

  if (
    (existingDocsRes.results?.length ?? 0) === 0 &&
    (parsed.data.status === 'IN_TRANSIT' || parsed.data.status === 'AT_PORT')
  ) {
    await db.batch(
      REQUIRED_DOCS.map((docType) =>
        db
          .prepare(
            `INSERT INTO shipment_documents (shipment_id, doc_type, status, notes) VALUES (?, ?, 'MISSING', ?)`,
          )
          .bind(
            existing.id,
            docType,
            docType === 'PERMIT' ? 'Verify SONCAP / NAFDAC applicability.' : null,
          ),
      ),
    );
  }

  if (
    (parsed.data.status === 'IN_TRANSIT' || parsed.data.status === 'AT_PORT') &&
    hasAlertRecipient(updated.whatsapp_phone, updated.contact_email)
  ) {
    const docsRes = await db
      .prepare(`SELECT * FROM shipment_documents WHERE shipment_id = ?`)
      .bind(existing.id)
      .all<DocumentRow>();
    const calc = parseScenarios(updated.scenarios_json);
    const { alertType, message } = buildShipmentDeskAlertMessage({
      title: updated.title,
      portName: updated.port_name as PortName,
      arrivalDate: updated.arrival_date,
      freeDays: updated.free_days,
      dailyDemurrageNgn: calc.scenarios.normal.dailyDemurrageNgn,
      documents: (docsRes.results ?? []).map(mapDocument),
    });
    await dispatchAlert(db, c.env, {
      shipmentId: updated.id,
      shipmentTitle: updated.title,
      whatsappPhone: updated.whatsapp_phone,
      contactEmail: updated.contact_email,
      alertType,
      message,
    });
  }

  return c.json(await hydrateShipment(db, updated));
});

// Update Document Checklist Item
const docPatchSchema = z.object({
  status: z.enum(['MISSING', 'UPLOADED', 'VERIFIED', 'MISMATCH']),
  notes: z.string().max(500).nullable().optional(),
});

apiRouter.patch('/shipments/:id/documents/:docId', async (c) => {
  const id = c.req.param('id');
  const docIdNum = Number(c.req.param('docId'));
  if (!z.string().uuid().safeParse(id).success || !Number.isInteger(docIdNum) || docIdNum <= 0) {
    return c.json({ error: 'Invalid shipment or document ID.' }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = docPatchSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid document update payload', details: parsed.error.flatten() }, 400);
  }

  const db = c.env.DB;
  const existingDoc = await db
    .prepare(`SELECT * FROM shipment_documents WHERE id = ? AND shipment_id = ? LIMIT 1`)
    .bind(docIdNum, id)
    .first<DocumentRow>();
  if (!existingDoc) {
    return c.json({ error: 'Document not found for this shipment.' }, 404);
  }

  const nextNotes = parsed.data.notes !== undefined ? parsed.data.notes : existingDoc.notes;
  const updatedDoc = await db
    .prepare(
      `UPDATE shipment_documents
       SET status = ?, notes = ?, updated_at = datetime('now')
       WHERE id = ?
       RETURNING *`,
    )
    .bind(parsed.data.status, nextNotes, docIdNum)
    .first<DocumentRow>();

  if (!updatedDoc) {
    return c.json({ error: 'Failed to update document status.' }, 500);
  }

  if (parsed.data.status === 'MISMATCH') {
    const shipmentRow = await db
      .prepare(`SELECT * FROM shipments WHERE id = ? LIMIT 1`)
      .bind(id)
      .first<ShipmentRow>();
    if (shipmentRow && hasAlertRecipient(shipmentRow.whatsapp_phone, shipmentRow.contact_email)) {
      await dispatchAlert(db, c.env, {
        shipmentId: shipmentRow.id,
        shipmentTitle: shipmentRow.title,
        whatsappPhone: shipmentRow.whatsapp_phone,
        contactEmail: shipmentRow.contact_email,
        alertType: 'DOC_MISMATCH',
        message: `URGENT [${shipmentRow.title}]: ${updatedDoc.doc_type} flagged as MISMATCH.${updatedDoc.notes ? ` Note: ${updatedDoc.notes}` : ''}`,
      });
    }
  }

  return c.json({ document: mapDocument(updatedDoc) });
});

// Trigger WhatsApp / Email Alert Manually
const triggerAlertSchema = z.object({
  whatsappPhone: z.string().max(40).nullable().optional(),
  contactEmail: z.string().email().or(z.literal('')).nullable().optional(),
  customMessage: z.string().max(500).optional(),
});

apiRouter.post('/shipments/:id/alerts/trigger', async (c) => {
  const id = c.req.param('id');
  if (!z.string().uuid().safeParse(id).success) {
    return c.json({ error: 'Invalid shipment UUID.' }, 400);
  }
  const body = await c.req.json().catch(() => ({}));
  const parsed = triggerAlertSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return c.json({ error: 'Invalid alert payload', details: parsed.error.flatten() }, 400);
  }

  const db = c.env.DB;
  const shipmentRow = await db
    .prepare(`SELECT * FROM shipments WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<ShipmentRow>();
  if (!shipmentRow) {
    return c.json({ error: 'Shipment not found.' }, 404);
  }

  const whatsappPhone =
    parsed.data.whatsappPhone !== undefined ? parsed.data.whatsappPhone : shipmentRow.whatsapp_phone;
  const contactEmail =
    parsed.data.contactEmail !== undefined
      ? parsed.data.contactEmail || null
      : shipmentRow.contact_email;

  if (parsed.data.whatsappPhone !== undefined || parsed.data.contactEmail !== undefined) {
    await db
      .prepare(`UPDATE shipments SET whatsapp_phone = ?, contact_email = ? WHERE id = ?`)
      .bind(whatsappPhone, contactEmail, shipmentRow.id)
      .run();
  }

  if (!hasAlertRecipient(whatsappPhone, contactEmail)) {
    return c.json(
      { error: 'Enter a WhatsApp number or email address before sending an alert.' },
      400,
    );
  }

  const docsRes = await db
    .prepare(`SELECT * FROM shipment_documents WHERE shipment_id = ?`)
    .bind(shipmentRow.id)
    .all<DocumentRow>();
  const calc = parseScenarios(shipmentRow.scenarios_json);

  const built = buildShipmentDeskAlertMessage({
    title: shipmentRow.title,
    portName: shipmentRow.port_name as PortName,
    arrivalDate: shipmentRow.arrival_date,
    freeDays: shipmentRow.free_days,
    dailyDemurrageNgn: calc.scenarios.normal.dailyDemurrageNgn,
    documents: (docsRes.results ?? []).map(mapDocument),
  });

  const alert = await dispatchAlert(db, c.env, {
    shipmentId: shipmentRow.id,
    shipmentTitle: shipmentRow.title,
    whatsappPhone,
    contactEmail,
    alertType: built.alertType,
    message: parsed.data.customMessage?.trim() || built.message,
  });

  return c.json({ alert }, 201);
});

// Close-Out: Estimate vs. Actual Variance Report
const closeOutSchema = z.object({
  actualCustomsNgn: z.number().min(0),
  actualPortTruckingNgn: z.number().min(0),
  actualDemurrageNgn: z.number().min(0),
  actualClearingDays: z.number().int().min(0).max(365).nullable().optional(),
  consentToAnonymize: z.boolean().default(false),
  notes: z.string().max(1000).nullable().optional(),
});

apiRouter.post('/shipments/:id/close-out', async (c) => {
  const id = c.req.param('id');
  if (!z.string().uuid().safeParse(id).success) {
    return c.json({ error: 'Invalid shipment UUID.' }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = closeOutSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid close-out payload', details: parsed.error.flatten() }, 400);
  }

  const db = c.env.DB;
  const shipmentRow = await db
    .prepare(`SELECT * FROM shipments WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<ShipmentRow>();
  if (!shipmentRow) {
    return c.json({ error: 'Shipment not found.' }, 404);
  }

  const input = parsed.data;
  const actualRow = await db
    .prepare(
      `INSERT INTO actual_costs (
         shipment_id, actual_customs_ngn, actual_port_trucking_ngn, actual_demurrage_ngn,
         actual_clearing_days, consent_to_anonymize, notes
       ) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(shipment_id) DO UPDATE SET
         actual_customs_ngn = excluded.actual_customs_ngn,
         actual_port_trucking_ngn = excluded.actual_port_trucking_ngn,
         actual_demurrage_ngn = excluded.actual_demurrage_ngn,
         actual_clearing_days = excluded.actual_clearing_days,
         consent_to_anonymize = excluded.consent_to_anonymize,
         notes = excluded.notes,
         recorded_at = datetime('now')
       RETURNING *`,
    )
    .bind(
      shipmentRow.id,
      input.actualCustomsNgn,
      input.actualPortTruckingNgn,
      input.actualDemurrageNgn,
      input.actualClearingDays ?? null,
      input.consentToAnonymize ? 1 : 0,
      input.notes ?? null,
    )
    .first<ActualCostRow>();

  const updatedShipment = await db
    .prepare(`UPDATE shipments SET status = 'CLOSED' WHERE id = ? RETURNING *`)
    .bind(shipmentRow.id)
    .first<ShipmentRow>();

  if (!actualRow || !updatedShipment) {
    return c.json({ error: 'Failed to save close-out bills.' }, 500);
  }

  const calc = parseScenarios(shipmentRow.scenarios_json);
  const varianceReport = calculateVarianceReport({
    shipmentId: shipmentRow.id,
    quantity: shipmentRow.quantity,
    normalScenario: calc.scenarios.normal,
    actualCustomsNgn: input.actualCustomsNgn,
    actualPortTruckingNgn: input.actualPortTruckingNgn,
    actualDemurrageNgn: input.actualDemurrageNgn,
  });

  const [hydrated, calibrationStats] = await Promise.all([
    hydrateShipment(db, updatedShipment),
    computeCalibrationStats(db),
  ]);

  return c.json({
    shipment: hydrated,
    actualCost: mapActual(actualRow),
    varianceReport,
    calibrationStats,
  });
});

// Agent Review & HS Code Verification
const agentReviewSchema = z.object({
  hsCode: z.string().min(4).max(16),
  clientName: z.string().max(150).nullable().optional(),
  clientPhone: z.string().max(40).nullable().optional(),
  agentNotes: z.string().max(1000).nullable().optional(),
  agentVerifiedHs: z.boolean().default(true),
});

apiRouter.patch('/shipments/:id/agent-review', async (c) => {
  const id = c.req.param('id');
  if (!z.string().uuid().safeParse(id).success) {
    return c.json({ error: 'Invalid shipment UUID.' }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = agentReviewSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid agent review payload', details: parsed.error.flatten() }, 400);
  }

  const db = c.env.DB;
  const existing = await db
    .prepare(`SELECT * FROM shipments WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<ShipmentRow>();
  if (!existing) {
    return c.json({ error: 'Shipment not found.' }, 404);
  }

  const tariffRow = await db
    .prepare(`SELECT * FROM tariff_rates WHERE hs_code = ? LIMIT 1`)
    .bind(parsed.data.hsCode)
    .first<TariffRow>();
  if (!tariffRow) {
    return c.json({ error: `HS code ${parsed.data.hsCode} not found.` }, 404);
  }

  const existingCalc = parseScenarios(existing.scenarios_json);
  const scenarioInputs = getScenarioInputsFromShipment(existingCalc);
  const recalc = calculateDealCheck(
    {
      quantity: existing.quantity,
      sellingPriceNgn: Number(existing.selling_price_ngn),
      fobUsd: Number(existing.fob_usd),
      freightUsd: Number(existing.freight_usd),
      insuranceUsd: Number(existing.insurance_usd),
      paidUsd: Number(existing.paid_usd),
      paidFxRate:
        existing.paid_fx_rate !== null
          ? Number(existing.paid_fx_rate)
          : scenarioInputs.normal.fxScenario,
      customsFxRate: Number(existing.customs_fx_rate),
      dutyRate: Number(tariffRow.duty_rate),
      isVatExempt: Boolean(tariffRow.is_vat_exempt),
      fobLevyType: existing.fob_levy_type as FobLevyType,
      targetMarginPct: Number(existing.target_margin_pct),
      provenance: {
        ...existingCalc.provenance,
        dutySource: tariffRow.source,
        dutyEffectiveDate: tariffRow.effective_date,
      },
    },
    scenarioInputs,
  );

  const updated = await db
    .prepare(
      `UPDATE shipments
       SET hs_code = ?, agent_verified_hs = ?, needs_agent_review = ?,
           client_name = ?, client_phone = ?, agent_notes = ?, scenarios_json = ?
       WHERE id = ?
       RETURNING *`,
    )
    .bind(
      tariffRow.hs_code,
      parsed.data.agentVerifiedHs ? 1 : 0,
      parsed.data.agentVerifiedHs ? 0 : 1,
      parsed.data.clientName !== undefined ? parsed.data.clientName : existing.client_name,
      parsed.data.clientPhone !== undefined ? parsed.data.clientPhone : existing.client_phone,
      parsed.data.agentNotes !== undefined ? parsed.data.agentNotes : existing.agent_notes,
      JSON.stringify(recalc),
      existing.id,
    )
    .first<ShipmentRow>();

  if (!updated) {
    return c.json({ error: 'Failed to save agent review.' }, 500);
  }
  return c.json(await hydrateShipment(db, updated));
});

// Anonymized Calibration Stats
apiRouter.get('/calibration/stats', async (c) => {
  return c.json(await computeCalibrationStats(c.env.DB));
});

// Bounded Document & Close-Out Bill Field Extraction
const extractUploadSchema = z.object({
  fileName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(120),
  base64Data: z.string().min(1),
});

apiRouter.post('/shipments/:id/documents/:docId/extract', async (c) => {
  const id = c.req.param('id');
  const docIdNum = Number(c.req.param('docId'));
  if (!z.string().uuid().safeParse(id).success || !Number.isInteger(docIdNum) || docIdNum <= 0) {
    return c.json({ error: 'Invalid shipment or document ID.' }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = extractUploadSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid document upload payload', details: parsed.error.flatten() }, 400);
  }

  const db = c.env.DB;
  const shipmentRow = await db
    .prepare(`SELECT * FROM shipments WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<ShipmentRow>();
  if (!shipmentRow) {
    return c.json({ error: 'Shipment not found.' }, 404);
  }

  const docRow = await db
    .prepare(`SELECT id FROM shipment_documents WHERE id = ? AND shipment_id = ? LIMIT 1`)
    .bind(docIdNum, id)
    .first<{ id: number }>();
  if (!docRow) {
    return c.json({ error: 'Document not found for this shipment.' }, 404);
  }

  try {
    const result = await extractDocumentFields({
      mode: 'SHIPMENT_DOC',
      fileName: parsed.data.fileName,
      mimeType: parsed.data.mimeType,
      base64Data: parsed.data.base64Data,
      geminiApiKey: c.env.GEMINI_API_KEY,
      expectedShipment: {
        hsCode: shipmentRow.hs_code,
        fobUsd: Number(shipmentRow.fob_usd),
        freightUsd: Number(shipmentRow.freight_usd),
        insuranceUsd: Number(shipmentRow.insurance_usd),
        quantity: shipmentRow.quantity,
      },
    });
    return c.json(result);
  } catch (err) {
    if (err instanceof InvalidDocumentUploadError) {
      return c.json({ error: err.message }, 400);
    }
    throw err;
  }
});

apiRouter.post('/shipments/:id/close-out/extract', async (c) => {
  const id = c.req.param('id');
  if (!z.string().uuid().safeParse(id).success) {
    return c.json({ error: 'Invalid shipment UUID.' }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = extractUploadSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid bill upload payload', details: parsed.error.flatten() }, 400);
  }

  const shipmentRow = await c.env.DB.prepare(`SELECT id FROM shipments WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<{ id: string }>();
  if (!shipmentRow) {
    return c.json({ error: 'Shipment not found.' }, 404);
  }

  try {
    const result = await extractDocumentFields({
      mode: 'CLOSE_OUT_BILL',
      fileName: parsed.data.fileName,
      mimeType: parsed.data.mimeType,
      base64Data: parsed.data.base64Data,
      geminiApiKey: c.env.GEMINI_API_KEY,
    });
    return c.json(result);
  } catch (err) {
    if (err instanceof InvalidDocumentUploadError) {
      return c.json({ error: err.message }, 400);
    }
    throw err;
  }
});

// Automated Alert Sweep
apiRouter.post('/alerts/run-sweep', async (c) => {
  const result = await runAutomatedAlertSweep(c.env.DB, c.env);
  return c.json(result);
});
