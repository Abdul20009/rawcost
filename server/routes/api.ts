import { Router } from 'express';
import { desc, eq, and, inArray } from 'drizzle-orm';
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
import { db } from '../db/index.ts';
import {
  actualCosts,
  alertLogs,
  exchangeRates,
  portChargeBenchmarks,
  shipmentDocuments,
  shipments,
  tariffRates,
} from '../db/schema.ts';
import { suggestTariffs } from '../services/tariffSuggest.ts';
import {
  extractDocumentFields,
  InvalidDocumentUploadError,
} from '../services/documentExtract.ts';
import {
  buildShipmentDeskAlertMessage,
  dispatchAlert,
  hasAlertRecipient,
  runAutomatedAlertSweep,
} from '../services/whatsappQueue.ts';

export const apiRouter = Router();

const REQUIRED_DOCS: DocumentType[] = ['INVOICE', 'PACKING_LIST', 'BOL', 'FORM_M', 'PAAR', 'PERMIT'];

function mapTariff(row: typeof tariffRates.$inferSelect): TariffRate {
  return {
    id: row.id,
    hsCode: row.hsCode,
    description: row.description,
    category: row.category as TariffCategory,
    dutyRate: Number(row.dutyRate),
    isVatExempt: row.isVatExempt,
    requiresPermit: row.requiresPermit,
    source: row.source,
    effectiveDate: row.effectiveDate,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapExchangeRate(row: typeof exchangeRates.$inferSelect): ExchangeRate {
  return {
    id: row.id,
    rateType: row.rateType as 'CBN_CUSTOMS' | 'PARALLEL_NGN',
    rate: Number(row.rate),
    source: row.source,
    effectiveDate: row.effectiveDate,
    recordedAt: row.recordedAt.toISOString(),
  };
}

function mapBenchmark(row: typeof portChargeBenchmarks.$inferSelect): PortChargeBenchmark {
  return {
    id: row.id,
    portName: row.portName as PortName,
    shipmentMode: row.shipmentMode as ShipmentMode,
    portAndTruckingNgn: Number(row.portAndTruckingNgn),
    dailyDemurrageNgn: Number(row.dailyDemurrageNgn),
    freeDaysDefault: row.freeDaysDefault,
    source: row.source,
    effectiveDate: row.effectiveDate,
  };
}

function mapDocument(row: typeof shipmentDocuments.$inferSelect): ShipmentDocument {
  return {
    id: row.id,
    shipmentId: row.shipmentId,
    docType: row.docType as DocumentType,
    status: row.status as DocumentStatus,
    notes: row.notes,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapActual(row: typeof actualCosts.$inferSelect): ActualCostRecord {
  return {
    id: row.id,
    shipmentId: row.shipmentId,
    actualCustomsNgn: Number(row.actualCustomsNgn),
    actualPortTruckingNgn: Number(row.actualPortTruckingNgn),
    actualDemurrageNgn: Number(row.actualDemurrageNgn),
    actualClearingDays: row.actualClearingDays,
    consentToAnonymize: row.consentToAnonymize,
    notes: row.notes,
    recordedAt: row.recordedAt.toISOString(),
  };
}

function mapAlert(row: typeof alertLogs.$inferSelect): AlertLog {
  return {
    id: row.id,
    shipmentId: row.shipmentId,
    channel: row.channel as 'WHATSAPP' | 'EMAIL',
    recipient: row.recipient,
    alertType: row.alertType,
    message: row.message,
    status: row.status as 'QUEUED' | 'SENT' | 'FAILED',
    createdAt: row.createdAt.toISOString(),
  };
}

async function getLatestRatesAndBenchmarks() {
  const [cbnRow] = await db
    .select()
    .from(exchangeRates)
    .where(eq(exchangeRates.rateType, 'CBN_CUSTOMS'))
    .orderBy(desc(exchangeRates.effectiveDate), desc(exchangeRates.id))
    .limit(1);

  const [parallelRow] = await db
    .select()
    .from(exchangeRates)
    .where(eq(exchangeRates.rateType, 'PARALLEL_NGN'))
    .orderBy(desc(exchangeRates.effectiveDate), desc(exchangeRates.id))
    .limit(1);

  const benchmarks = await db.select().from(portChargeBenchmarks);

  return {
    cbnCustoms: cbnRow ? mapExchangeRate(cbnRow) : null,
    parallelNgn: parallelRow ? mapExchangeRate(parallelRow) : null,
    portBenchmarks: benchmarks.map(mapBenchmark),
  };
}

async function hydrateShipments(rows: Array<typeof shipments.$inferSelect>): Promise<Shipment[]> {
  if (rows.length === 0) return [];

  const shipmentIds = rows.map((r) => r.id);
  const hsCodes = Array.from(new Set(rows.map((r) => r.hsCode)));

  const [tariffRows, docRows, actualRows, alertRows] = await Promise.all([
    db.select().from(tariffRates).where(inArray(tariffRates.hsCode, hsCodes)),
    db.select().from(shipmentDocuments).where(inArray(shipmentDocuments.shipmentId, shipmentIds)),
    db.select().from(actualCosts).where(inArray(actualCosts.shipmentId, shipmentIds)),
    db
      .select()
      .from(alertLogs)
      .where(inArray(alertLogs.shipmentId, shipmentIds))
      .orderBy(desc(alertLogs.createdAt), desc(alertLogs.id)),
  ]);

  const tariffByHs = new Map(tariffRows.map((t) => [t.hsCode, t]));
  const docsByShipment = new Map<string, Array<typeof shipmentDocuments.$inferSelect>>();
  for (const doc of docRows) {
    const list = docsByShipment.get(doc.shipmentId) ?? [];
    list.push(doc);
    docsByShipment.set(doc.shipmentId, list);
  }
  const actualByShipment = new Map(actualRows.map((a) => [a.shipmentId, a]));
  const alertsByShipment = new Map<string, Array<typeof alertLogs.$inferSelect>>();
  for (const alert of alertRows) {
    const list = alertsByShipment.get(alert.shipmentId) ?? [];
    list.push(alert);
    alertsByShipment.set(alert.shipmentId, list);
  }

  return rows.map((row) => {
    const tariffRow = tariffByHs.get(row.hsCode);
    const shipmentDocRows = docsByShipment.get(row.id) ?? [];
    const actualRow = actualByShipment.get(row.id);
    const shipmentAlertRows = alertsByShipment.get(row.id) ?? [];

    const mappedActual = actualRow ? mapActual(actualRow) : null;
    const varianceReport = mappedActual
      ? calculateVarianceReport({
          shipmentId: row.id,
          quantity: row.quantity,
          normalScenario: row.scenariosJson.scenarios.normal,
          actualCustomsNgn: mappedActual.actualCustomsNgn,
          actualPortTruckingNgn: mappedActual.actualPortTruckingNgn,
          actualDemurrageNgn: mappedActual.actualDemurrageNgn,
        })
      : null;

    return {
      id: row.id,
      title: row.title,
      hsCode: row.hsCode,
      agentVerifiedHs: row.agentVerifiedHs,
      needsAgentReview: row.needsAgentReview,
      quantity: row.quantity,
      sellingPriceNgn: Number(row.sellingPriceNgn),
      fobUsd: Number(row.fobUsd),
      freightUsd: Number(row.freightUsd),
      insuranceUsd: Number(row.insuranceUsd),
      paidUsd: Number(row.paidUsd),
      paidFxRate: row.paidFxRate !== null ? Number(row.paidFxRate) : null,
      customsFxRate: Number(row.customsFxRate),
      fobLevyType: row.fobLevyType as FobLevyType,
      targetMarginPct: Number(row.targetMarginPct),
      portName: row.portName as PortName,
      shipmentMode: row.shipmentMode as ShipmentMode,
      status: row.status as ShipmentStatus,
      arrivalDate: row.arrivalDate,
      freeDays: row.freeDays,
      clientName: row.clientName,
      clientPhone: row.clientPhone,
      whatsappPhone: row.whatsappPhone,
      contactEmail: row.contactEmail,
      agentNotes: row.agentNotes,
      scenariosJson: row.scenariosJson,
      createdAt: row.createdAt.toISOString(),
      tariff: tariffRow ? mapTariff(tariffRow) : undefined,
      documents: shipmentDocRows
        .sort(
          (a, b) =>
            REQUIRED_DOCS.indexOf(a.docType as DocumentType) -
            REQUIRED_DOCS.indexOf(b.docType as DocumentType),
        )
        .map(mapDocument),
      actualCost: mappedActual,
      alerts: shipmentAlertRows.map(mapAlert),
      varianceReport,
    };
  });
}

async function hydrateShipment(row: typeof shipments.$inferSelect): Promise<Shipment> {
  const [hydrated] = await hydrateShipments([row]);
  return hydrated;
}

function getScenarioInputsFromShipment(row: typeof shipments.$inferSelect): {
  good: ScenarioInput;
  normal: ScenarioInput;
  bad: ScenarioInput;
} {
  const s = row.scenariosJson.scenarios;
  const pick = (item: ScenarioInput): ScenarioInput => ({
    label: item.label,
    fxScenario: item.fxScenario,
    valuationUplift: item.valuationUplift,
    portAndTruckingNgn: item.portAndTruckingNgn,
    demurrageDays: item.demurrageDays,
    dailyDemurrageNgn: item.dailyDemurrageNgn,
  });
  return {
    good: pick(s.good),
    normal: pick(s.normal),
    bad: pick(s.bad),
  };
}

async function computeCalibrationStats() {
  const consented = await db
    .select({
      shipment: shipments,
      actual: actualCosts,
    })
    .from(actualCosts)
    .innerJoin(shipments, eq(actualCosts.shipmentId, shipments.id))
    .where(eq(actualCosts.consentToAnonymize, true));

  const portBuckets = new Map<
    PortName,
    {
      customsErrs: number[];
      portErrs: number[];
      demurrages: number[];
      days: number[];
    }
  >();

  for (const { shipment, actual } of consented) {
    const port = shipment.portName as PortName;
    if (!portBuckets.has(port)) {
      portBuckets.set(port, { customsErrs: [], portErrs: [], demurrages: [], days: [] });
    }
    const bucket = portBuckets.get(port)!;
    const estCustoms = shipment.scenariosJson.scenarios.normal.customs.totalCustomsNgn;
    const estPort = shipment.scenariosJson.scenarios.normal.portAndTruckingNgn;
    const actCustoms = Number(actual.actualCustomsNgn);
    const actPort = Number(actual.actualPortTruckingNgn);
    const actDem = Number(actual.actualDemurrageNgn);

    if (estCustoms > 0) bucket.customsErrs.push(((actCustoms - estCustoms) / estCustoms) * 100);
    if (estPort > 0) bucket.portErrs.push(((actPort - estPort) / estPort) * 100);
    bucket.demurrages.push(actDem);
    if (actual.actualClearingDays !== null) bucket.days.push(actual.actualClearingDays);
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
    totalConsentedRecords: consented.length,
    byPort,
  };
}

// Health Check
apiRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'predictive-import-intelligence-api' });
});

// Latest Exchange Rates & Lagos Port Benchmarks
apiRouter.get('/rates/latest', async (_req, res) => {
  try {
    const [data, calibrationStats] = await Promise.all([
      getLatestRatesAndBenchmarks(),
      computeCalibrationStats(),
    ]);
    if (!data.cbnCustoms || !data.parallelNgn) {
      res.status(503).json({ error: 'Exchange rates are not seeded yet.' });
      return;
    }
    res.json({
      ...data,
      calibrationByPort: calibrationStats.byPort,
    });
  } catch (err) {
    console.error('Error fetching rates:', err);
    res.status(500).json({ error: 'Failed to load exchange rates and benchmarks.' });
  }
});

// Full Tariff Catalog
apiRouter.get('/tariffs', async (req, res) => {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const rows = category
      ? await db.select().from(tariffRates).where(eq(tariffRates.category, category))
      : await db.select().from(tariffRates);
    res.json({ tariffs: rows.map(mapTariff) });
  } catch (err) {
    console.error('Error fetching tariffs:', err);
    res.status(500).json({ error: 'Failed to load tariff catalog.' });
  }
});

// HS Code Suggestion
const suggestSchema = z.object({
  query: z.string().max(300).default(''),
  category: z.enum(['PHONE_ACCESSORIES', 'COMPUTER_PARTS', 'SOLAR']).optional(),
});

apiRouter.post('/tariffs/suggest', async (req, res) => {
  const parsed = suggestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid suggestion query', details: parsed.error.flatten() });
    return;
  }
  try {
    const rows = await db.select().from(tariffRates);
    const catalog = rows.map(mapTariff);
    const result = await suggestTariffs({
      query: parsed.data.query,
      category: parsed.data.category,
      catalog,
    });
    res.json(result);
  } catch (err) {
    console.error('Error suggesting tariffs:', err);
    res.status(500).json({ error: 'Failed to suggest HS codes.' });
  }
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
  portName: z.enum(['APAPA', 'TINCAN', 'LEKKI']),
  shipmentMode: z.enum(['FCL_20FT', 'FCL_40FT', 'LCL']),
  parallelFxRate: z.number().positive().optional(),
  applyCalibration: z.boolean().optional().default(false),
  clientName: z.string().max(150).optional().nullable(),
  clientPhone: z.string().max(40).optional().nullable(),
  whatsappPhone: z.string().max(40).optional().nullable(),
  contactEmail: z.string().email().or(z.literal('')).optional().nullable(),
});

apiRouter.post('/deal-check', async (req, res) => {
  const parsed = dealCheckSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid Deal Check input', details: parsed.error.flatten() });
    return;
  }

  try {
    const input = parsed.data;
    const [tariffRow] = await db
      .select()
      .from(tariffRates)
      .where(eq(tariffRates.hsCode, input.hsCode))
      .limit(1);

    if (!tariffRow) {
      res.status(404).json({ error: `HS code ${input.hsCode} not found in seeded tariff database.` });
      return;
    }

    const [benchmarkRow] = await db
      .select()
      .from(portChargeBenchmarks)
      .where(
        and(
          eq(portChargeBenchmarks.portName, input.portName),
          eq(portChargeBenchmarks.shipmentMode, input.shipmentMode),
        ),
      )
      .limit(1);

    if (!benchmarkRow) {
      res.status(404).json({ error: 'Port benchmark not found for selected port and shipment mode.' });
      return;
    }

    const rates = await getLatestRatesAndBenchmarks();
    if (!rates.cbnCustoms || !rates.parallelNgn) {
      res.status(503).json({ error: 'Exchange rates are missing from database.' });
      return;
    }

    const effectiveParallelFx = input.parallelFxRate ?? rates.parallelNgn.rate;
    const effectivePaidFx = input.paidFxRate ?? effectiveParallelFx;
    const cifUsd = input.fobUsd + input.freightUsd + input.insuranceUsd;
    const clampedPaidUsd = Math.min(input.paidUsd, cifUsd);

    const scenarioInputs = buildDefaultScenarios(effectiveParallelFx, {
      portAndTruckingNgn: Number(benchmarkRow.portAndTruckingNgn),
      dailyDemurrageNgn: Number(benchmarkRow.dailyDemurrageNgn),
    });

    let portSource = benchmarkRow.source;
    if (input.applyCalibration) {
      const calibration = await computeCalibrationStats();
      const stat = calibration.byPort.find((c) => c.portName === input.portName);
      if (stat && stat.sampleCount >= 1) {
        const clampedPortErrPct = Math.max(-30, Math.min(50, stat.avgPortTruckingVariancePct));
        const clampedCustomsErrPct = Math.max(0, Math.min(30, stat.avgCustomsVariancePct));
        scenarioInputs.normal.portAndTruckingNgn = Math.round(
          scenarioInputs.normal.portAndTruckingNgn * (1 + clampedPortErrPct / 100),
        );
        scenarioInputs.normal.valuationUplift = Number(
          (1 + clampedCustomsErrPct / 100).toFixed(4),
        );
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
        dutyRate: Number(tariffRow.dutyRate),
        isVatExempt: tariffRow.isVatExempt,
        fobLevyType: input.fobLevyType,
        targetMarginPct: input.targetMarginPct,
        provenance: {
          dutySource: tariffRow.source,
          dutyEffectiveDate: tariffRow.effectiveDate,
          cbnSource: rates.cbnCustoms.source,
          cbnEffectiveDate: rates.cbnCustoms.effectiveDate,
          parallelSource: rates.parallelNgn.source,
          parallelEffectiveDate: rates.parallelNgn.effectiveDate,
          portSource,
          portEffectiveDate: benchmarkRow.effectiveDate,
        },
      },
      scenarioInputs,
    );

    const [inserted] = await db
      .insert(shipments)
      .values({
        title: input.title,
        hsCode: input.hsCode,
        agentVerifiedHs: false,
        needsAgentReview: input.needsAgentReview,
        quantity: input.quantity,
        sellingPriceNgn: input.sellingPriceNgn.toFixed(2),
        fobUsd: input.fobUsd.toFixed(2),
        freightUsd: input.freightUsd.toFixed(2),
        insuranceUsd: input.insuranceUsd.toFixed(2),
        paidUsd: clampedPaidUsd.toFixed(2),
        paidFxRate: effectivePaidFx.toFixed(2),
        customsFxRate: input.customsFxRate.toFixed(2),
        fobLevyType: input.fobLevyType,
        targetMarginPct: input.targetMarginPct.toFixed(2),
        portName: input.portName,
        shipmentMode: input.shipmentMode,
        status: 'DEAL_CHECK',
        arrivalDate: null,
        freeDays: benchmarkRow.freeDaysDefault,
        clientName: input.clientName ?? null,
        clientPhone: input.clientPhone ?? null,
        whatsappPhone: input.whatsappPhone ?? null,
        contactEmail: input.contactEmail || null,
        scenariosJson: calculation,
      })
      .returning();

    const hydrated = await hydrateShipment(inserted);
    res.status(201).json(hydrated);
  } catch (err) {
    console.error('Error creating deal check:', err);
    res.status(500).json({ error: 'Failed to create Deal Check shipment.' });
  }
});

// List Shipments
apiRouter.get('/shipments', async (req, res) => {
  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
    const rows = statusFilter
      ? await db
          .select()
          .from(shipments)
          .where(eq(shipments.status, statusFilter))
          .orderBy(desc(shipments.createdAt))
      : await db.select().from(shipments).orderBy(desc(shipments.createdAt));

    const hydrated = await hydrateShipments(rows);
    res.json({ shipments: hydrated });
  } catch (err) {
    console.error('Error listing shipments:', err);
    res.status(500).json({ error: 'Failed to list shipments.' });
  }
});

// Get Single Shipment
apiRouter.get('/shipments/:id', async (req, res) => {
  const idCheck = z.string().uuid().safeParse(req.params.id);
  if (!idCheck.success) {
    res.status(400).json({ error: 'Invalid shipment UUID.' });
    return;
  }
  try {
    const [row] = await db.select().from(shipments).where(eq(shipments.id, req.params.id)).limit(1);
    if (!row) {
      res.status(404).json({ error: 'Shipment not found.' });
      return;
    }
    res.json(await hydrateShipment(row));
  } catch (err) {
    console.error('Error fetching shipment:', err);
    res.status(500).json({ error: 'Failed to load shipment.' });
  }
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

apiRouter.patch('/shipments/:id/scenarios', async (req, res) => {
  const idCheck = z.string().uuid().safeParse(req.params.id);
  if (!idCheck.success) {
    res.status(400).json({ error: 'Invalid shipment UUID.' });
    return;
  }
  const parsed = patchScenariosSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid scenario payload', details: parsed.error.flatten() });
    return;
  }

  try {
    const [existing] = await db.select().from(shipments).where(eq(shipments.id, req.params.id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Shipment not found.' });
      return;
    }
    const [tariffRow] = await db
      .select()
      .from(tariffRates)
      .where(eq(tariffRates.hsCode, existing.hsCode))
      .limit(1);

    const fobLevyType = parsed.data.fobLevyType ?? (existing.fobLevyType as FobLevyType);
    const targetMarginPct = parsed.data.targetMarginPct ?? Number(existing.targetMarginPct);

    const recalc = calculateDealCheck(
      {
        quantity: existing.quantity,
        sellingPriceNgn: Number(existing.sellingPriceNgn),
        fobUsd: Number(existing.fobUsd),
        freightUsd: Number(existing.freightUsd),
        insuranceUsd: Number(existing.insuranceUsd),
        paidUsd: Number(existing.paidUsd),
        paidFxRate: existing.paidFxRate !== null ? Number(existing.paidFxRate) : parsed.data.scenarios.normal.fxScenario,
        customsFxRate: Number(existing.customsFxRate),
        dutyRate: tariffRow ? Number(tariffRow.dutyRate) : 0.1,
        isVatExempt: tariffRow ? tariffRow.isVatExempt : false,
        fobLevyType,
        targetMarginPct,
        provenance: existing.scenariosJson.provenance,
      },
      parsed.data.scenarios,
    );

    const [updated] = await db
      .update(shipments)
      .set({
        fobLevyType,
        targetMarginPct: targetMarginPct.toFixed(2),
        scenariosJson: recalc,
      })
      .where(eq(shipments.id, existing.id))
      .returning();

    res.json(await hydrateShipment(updated));
  } catch (err) {
    console.error('Error updating scenarios:', err);
    res.status(500).json({ error: 'Failed to update scenarios.' });
  }
});

// Promote Shipment Status & Initialize Document Checklist
const statusPatchSchema = z.object({
  status: z.enum(['DEAL_CHECK', 'IN_TRANSIT', 'AT_PORT', 'CLOSED']),
  arrivalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  freeDays: z.number().int().min(0).max(60).optional(),
  whatsappPhone: z.string().max(40).nullable().optional(),
  contactEmail: z.string().email().or(z.literal('')).nullable().optional(),
});

apiRouter.patch('/shipments/:id/status', async (req, res) => {
  const idCheck = z.string().uuid().safeParse(req.params.id);
  if (!idCheck.success) {
    res.status(400).json({ error: 'Invalid shipment UUID.' });
    return;
  }
  const parsed = statusPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status payload', details: parsed.error.flatten() });
    return;
  }

  try {
    const [existing] = await db.select().from(shipments).where(eq(shipments.id, req.params.id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Shipment not found.' });
      return;
    }

    const updateFields: Partial<typeof shipments.$inferInsert> = {
      status: parsed.data.status,
    };
    if (parsed.data.arrivalDate !== undefined) updateFields.arrivalDate = parsed.data.arrivalDate;
    if (parsed.data.freeDays !== undefined) updateFields.freeDays = parsed.data.freeDays;
    if (parsed.data.whatsappPhone !== undefined) updateFields.whatsappPhone = parsed.data.whatsappPhone;
    if (parsed.data.contactEmail !== undefined) updateFields.contactEmail = parsed.data.contactEmail || null;

    const [updated] = await db
      .update(shipments)
      .set(updateFields)
      .where(eq(shipments.id, existing.id))
      .returning();

    // Initialize 6 checklist docs when promoted to IN_TRANSIT or AT_PORT
    const existingDocs = await db
      .select()
      .from(shipmentDocuments)
      .where(eq(shipmentDocuments.shipmentId, existing.id));

    if (
      existingDocs.length === 0 &&
      (parsed.data.status === 'IN_TRANSIT' || parsed.data.status === 'AT_PORT')
    ) {
      await db.insert(shipmentDocuments).values(
        REQUIRED_DOCS.map((docType) => ({
          shipmentId: existing.id,
          docType,
          status: 'MISSING',
          notes: docType === 'PERMIT' ? 'Verify SONCAP / NAFDAC applicability.' : null,
        })),
      );
    }

    // Queue automated alert when promoting into Shipment Desk
    if (
      (parsed.data.status === 'IN_TRANSIT' || parsed.data.status === 'AT_PORT') &&
      (updated.whatsappPhone || updated.contactEmail)
    ) {
      const docs = await db
        .select()
        .from(shipmentDocuments)
        .where(eq(shipmentDocuments.shipmentId, existing.id));
      const { alertType, message } = buildShipmentDeskAlertMessage({
        title: updated.title,
        portName: updated.portName as PortName,
        arrivalDate: updated.arrivalDate,
        freeDays: updated.freeDays,
        dailyDemurrageNgn: updated.scenariosJson.scenarios.normal.dailyDemurrageNgn,
        documents: docs.map(mapDocument),
      });
      await dispatchAlert({
        shipmentId: updated.id,
        shipmentTitle: updated.title,
        whatsappPhone: updated.whatsappPhone,
        contactEmail: updated.contactEmail,
        alertType,
        message,
      });
    }

    res.json(await hydrateShipment(updated));
  } catch (err) {
    console.error('Error updating shipment status:', err);
    res.status(500).json({ error: 'Failed to update shipment status.' });
  }
});

// Update Document Checklist Item
const docPatchSchema = z.object({
  status: z.enum(['MISSING', 'UPLOADED', 'VERIFIED', 'MISMATCH']),
  notes: z.string().max(500).nullable().optional(),
});

apiRouter.patch('/shipments/:id/documents/:docId', async (req, res) => {
  const idCheck = z.string().uuid().safeParse(req.params.id);
  const docIdNum = Number(req.params.docId);
  if (!idCheck.success || !Number.isInteger(docIdNum) || docIdNum <= 0) {
    res.status(400).json({ error: 'Invalid shipment or document ID.' });
    return;
  }
  const parsed = docPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid document update payload', details: parsed.error.flatten() });
    return;
  }

  try {
    const [existingDoc] = await db
      .select()
      .from(shipmentDocuments)
      .where(and(eq(shipmentDocuments.id, docIdNum), eq(shipmentDocuments.shipmentId, req.params.id)))
      .limit(1);

    if (!existingDoc) {
      res.status(404).json({ error: 'Document not found for this shipment.' });
      return;
    }

    const [updatedDoc] = await db
      .update(shipmentDocuments)
      .set({
        status: parsed.data.status,
        notes: parsed.data.notes !== undefined ? parsed.data.notes : existingDoc.notes,
        updatedAt: new Date(),
      })
      .where(eq(shipmentDocuments.id, docIdNum))
      .returning();

    if (parsed.data.status === 'MISMATCH') {
      const [shipmentRow] = await db
        .select()
        .from(shipments)
        .where(eq(shipments.id, req.params.id))
        .limit(1);
      if (shipmentRow && hasAlertRecipient(shipmentRow.whatsappPhone, shipmentRow.contactEmail)) {
        await dispatchAlert({
          shipmentId: shipmentRow.id,
          shipmentTitle: shipmentRow.title,
          whatsappPhone: shipmentRow.whatsappPhone,
          contactEmail: shipmentRow.contactEmail,
          alertType: 'DOC_MISMATCH',
          message: `URGENT [${shipmentRow.title}]: ${updatedDoc.docType} flagged as MISMATCH.${updatedDoc.notes ? ` Note: ${updatedDoc.notes}` : ''}`,
        });
      }
    }

    res.json({ document: mapDocument(updatedDoc) });
  } catch (err) {
    console.error('Error updating document:', err);
    res.status(500).json({ error: 'Failed to update document status.' });
  }
});

// Trigger WhatsApp / Email Alert Manually
const triggerAlertSchema = z.object({
  whatsappPhone: z.string().max(40).nullable().optional(),
  contactEmail: z.string().email().or(z.literal('')).nullable().optional(),
  customMessage: z.string().max(500).optional(),
});

apiRouter.post('/shipments/:id/alerts/trigger', async (req, res) => {
  const idCheck = z.string().uuid().safeParse(req.params.id);
  if (!idCheck.success) {
    res.status(400).json({ error: 'Invalid shipment UUID.' });
    return;
  }
  const parsed = triggerAlertSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid alert payload', details: parsed.error.flatten() });
    return;
  }

  try {
    const [shipmentRow] = await db
      .select()
      .from(shipments)
      .where(eq(shipments.id, req.params.id))
      .limit(1);
    if (!shipmentRow) {
      res.status(404).json({ error: 'Shipment not found.' });
      return;
    }

    const whatsappPhone =
      parsed.data.whatsappPhone !== undefined ? parsed.data.whatsappPhone : shipmentRow.whatsappPhone;
    const contactEmail =
      parsed.data.contactEmail !== undefined
        ? parsed.data.contactEmail || null
        : shipmentRow.contactEmail;

    if (
      parsed.data.whatsappPhone !== undefined ||
      parsed.data.contactEmail !== undefined
    ) {
      await db
        .update(shipments)
        .set({ whatsappPhone, contactEmail })
        .where(eq(shipments.id, shipmentRow.id));
    }

    const docs = await db
      .select()
      .from(shipmentDocuments)
      .where(eq(shipmentDocuments.shipmentId, shipmentRow.id));

    const built = buildShipmentDeskAlertMessage({
      title: shipmentRow.title,
      portName: shipmentRow.portName as PortName,
      arrivalDate: shipmentRow.arrivalDate,
      freeDays: shipmentRow.freeDays,
      dailyDemurrageNgn: shipmentRow.scenariosJson.scenarios.normal.dailyDemurrageNgn,
      documents: docs.map(mapDocument),
    });

    if (!hasAlertRecipient(whatsappPhone, contactEmail)) {
      res.status(400).json({ error: 'Enter a WhatsApp number or email address before sending an alert.' });
      return;
    }

    const alert = await dispatchAlert({
      shipmentId: shipmentRow.id,
      shipmentTitle: shipmentRow.title,
      whatsappPhone,
      contactEmail,
      alertType: built.alertType,
      message: parsed.data.customMessage?.trim() || built.message,
    });

    res.status(201).json({ alert });
  } catch (err) {
    console.error('Error triggering alert:', err);
    res.status(500).json({ error: 'Failed to queue alert.' });
  }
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

apiRouter.post('/shipments/:id/close-out', async (req, res) => {
  const idCheck = z.string().uuid().safeParse(req.params.id);
  if (!idCheck.success) {
    res.status(400).json({ error: 'Invalid shipment UUID.' });
    return;
  }
  const parsed = closeOutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid close-out payload', details: parsed.error.flatten() });
    return;
  }

  try {
    const [shipmentRow] = await db
      .select()
      .from(shipments)
      .where(eq(shipments.id, req.params.id))
      .limit(1);
    if (!shipmentRow) {
      res.status(404).json({ error: 'Shipment not found.' });
      return;
    }

    const input = parsed.data;
    const [actualRow] = await db
      .insert(actualCosts)
      .values({
        shipmentId: shipmentRow.id,
        actualCustomsNgn: input.actualCustomsNgn.toFixed(2),
        actualPortTruckingNgn: input.actualPortTruckingNgn.toFixed(2),
        actualDemurrageNgn: input.actualDemurrageNgn.toFixed(2),
        actualClearingDays: input.actualClearingDays ?? null,
        consentToAnonymize: input.consentToAnonymize,
        notes: input.notes ?? null,
      })
      .onConflictDoUpdate({
        target: actualCosts.shipmentId,
        set: {
          actualCustomsNgn: input.actualCustomsNgn.toFixed(2),
          actualPortTruckingNgn: input.actualPortTruckingNgn.toFixed(2),
          actualDemurrageNgn: input.actualDemurrageNgn.toFixed(2),
          actualClearingDays: input.actualClearingDays ?? null,
          consentToAnonymize: input.consentToAnonymize,
          notes: input.notes ?? null,
          recordedAt: new Date(),
        },
      })
      .returning();

    const [updatedShipment] = await db
      .update(shipments)
      .set({ status: 'CLOSED' })
      .where(eq(shipments.id, shipmentRow.id))
      .returning();

    const varianceReport = calculateVarianceReport({
      shipmentId: shipmentRow.id,
      quantity: shipmentRow.quantity,
      normalScenario: shipmentRow.scenariosJson.scenarios.normal,
      actualCustomsNgn: input.actualCustomsNgn,
      actualPortTruckingNgn: input.actualPortTruckingNgn,
      actualDemurrageNgn: input.actualDemurrageNgn,
    });

    const calibrationStats = await computeCalibrationStats();

    res.json({
      shipment: await hydrateShipment(updatedShipment),
      actualCost: mapActual(actualRow),
      varianceReport,
      calibrationStats,
    });
  } catch (err) {
    console.error('Error recording close-out:', err);
    res.status(500).json({ error: 'Failed to save close-out bills.' });
  }
});

// Agent Review & HS Code Verification
const agentReviewSchema = z.object({
  hsCode: z.string().min(4).max(16),
  clientName: z.string().max(150).nullable().optional(),
  clientPhone: z.string().max(40).nullable().optional(),
  agentNotes: z.string().max(1000).nullable().optional(),
  agentVerifiedHs: z.boolean().default(true),
});

apiRouter.patch('/shipments/:id/agent-review', async (req, res) => {
  const idCheck = z.string().uuid().safeParse(req.params.id);
  if (!idCheck.success) {
    res.status(400).json({ error: 'Invalid shipment UUID.' });
    return;
  }
  const parsed = agentReviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid agent review payload', details: parsed.error.flatten() });
    return;
  }

  try {
    const [existing] = await db.select().from(shipments).where(eq(shipments.id, req.params.id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Shipment not found.' });
      return;
    }

    const [tariffRow] = await db
      .select()
      .from(tariffRates)
      .where(eq(tariffRates.hsCode, parsed.data.hsCode))
      .limit(1);
    if (!tariffRow) {
      res.status(404).json({ error: `HS code ${parsed.data.hsCode} not found.` });
      return;
    }

    const scenarioInputs = getScenarioInputsFromShipment(existing);
    const recalc = calculateDealCheck(
      {
        quantity: existing.quantity,
        sellingPriceNgn: Number(existing.sellingPriceNgn),
        fobUsd: Number(existing.fobUsd),
        freightUsd: Number(existing.freightUsd),
        insuranceUsd: Number(existing.insuranceUsd),
        paidUsd: Number(existing.paidUsd),
        paidFxRate: existing.paidFxRate !== null ? Number(existing.paidFxRate) : scenarioInputs.normal.fxScenario,
        customsFxRate: Number(existing.customsFxRate),
        dutyRate: Number(tariffRow.dutyRate),
        isVatExempt: tariffRow.isVatExempt,
        fobLevyType: existing.fobLevyType as FobLevyType,
        targetMarginPct: Number(existing.targetMarginPct),
        provenance: {
          ...existing.scenariosJson.provenance,
          dutySource: tariffRow.source,
          dutyEffectiveDate: tariffRow.effectiveDate,
        },
      },
      scenarioInputs,
    );

    const [updated] = await db
      .update(shipments)
      .set({
        hsCode: tariffRow.hsCode,
        agentVerifiedHs: parsed.data.agentVerifiedHs,
        needsAgentReview: !parsed.data.agentVerifiedHs,
        clientName: parsed.data.clientName !== undefined ? parsed.data.clientName : existing.clientName,
        clientPhone: parsed.data.clientPhone !== undefined ? parsed.data.clientPhone : existing.clientPhone,
        agentNotes: parsed.data.agentNotes !== undefined ? parsed.data.agentNotes : existing.agentNotes,
        scenariosJson: recalc,
      })
      .where(eq(shipments.id, existing.id))
      .returning();

    res.json(await hydrateShipment(updated));
  } catch (err) {
    console.error('Error saving agent review:', err);
    res.status(500).json({ error: 'Failed to save agent review.' });
  }
});

// Anonymized Calibration Stats
apiRouter.get('/calibration/stats', async (_req, res) => {
  try {
    res.json(await computeCalibrationStats());
  } catch (err) {
    console.error('Error computing calibration stats:', err);
    res.status(500).json({ error: 'Failed to compute calibration statistics.' });
  }
});

// Bounded Document & Close-Out Bill Field Extraction
const extractUploadSchema = z.object({
  fileName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(120),
  base64Data: z.string().min(1),
});

apiRouter.post('/shipments/:id/documents/:docId/extract', async (req, res) => {
  const idCheck = z.string().uuid().safeParse(req.params.id);
  const docIdNum = Number(req.params.docId);
  if (!idCheck.success || !Number.isInteger(docIdNum) || docIdNum <= 0) {
    res.status(400).json({ error: 'Invalid shipment or document ID.' });
    return;
  }
  const parsed = extractUploadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid document upload payload', details: parsed.error.flatten() });
    return;
  }

  try {
    const [shipmentRow] = await db
      .select()
      .from(shipments)
      .where(eq(shipments.id, req.params.id))
      .limit(1);
    if (!shipmentRow) {
      res.status(404).json({ error: 'Shipment not found.' });
      return;
    }

    const [docRow] = await db
      .select()
      .from(shipmentDocuments)
      .where(and(eq(shipmentDocuments.id, docIdNum), eq(shipmentDocuments.shipmentId, req.params.id)))
      .limit(1);
    if (!docRow) {
      res.status(404).json({ error: 'Document not found for this shipment.' });
      return;
    }

    const result = await extractDocumentFields({
      mode: 'SHIPMENT_DOC',
      fileName: parsed.data.fileName,
      mimeType: parsed.data.mimeType,
      base64Data: parsed.data.base64Data,
      expectedShipment: {
        hsCode: shipmentRow.hsCode,
        fobUsd: Number(shipmentRow.fobUsd),
        freightUsd: Number(shipmentRow.freightUsd),
        insuranceUsd: Number(shipmentRow.insuranceUsd),
        quantity: shipmentRow.quantity,
      },
    });
    res.json(result);
  } catch (err) {
    if (err instanceof InvalidDocumentUploadError) {
      res.status(400).json({ error: err.message });
      return;
    }
    console.error('Error extracting shipment document fields:', err);
    res.status(500).json({ error: 'Failed to extract fields from shipment document.' });
  }
});

apiRouter.post('/shipments/:id/close-out/extract', async (req, res) => {
  const idCheck = z.string().uuid().safeParse(req.params.id);
  if (!idCheck.success) {
    res.status(400).json({ error: 'Invalid shipment UUID.' });
    return;
  }
  const parsed = extractUploadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid bill upload payload', details: parsed.error.flatten() });
    return;
  }

  try {
    const [shipmentRow] = await db
      .select()
      .from(shipments)
      .where(eq(shipments.id, req.params.id))
      .limit(1);
    if (!shipmentRow) {
      res.status(404).json({ error: 'Shipment not found.' });
      return;
    }

    const result = await extractDocumentFields({
      mode: 'CLOSE_OUT_BILL',
      fileName: parsed.data.fileName,
      mimeType: parsed.data.mimeType,
      base64Data: parsed.data.base64Data,
    });
    res.json(result);
  } catch (err) {
    if (err instanceof InvalidDocumentUploadError) {
      res.status(400).json({ error: err.message });
      return;
    }
    console.error('Error extracting close-out bill fields:', err);
    res.status(500).json({ error: 'Failed to extract fields from close-out bill.' });
  }
});

// Automated Alert Sweep (Free-day expiry, demurrage & mismatches)
apiRouter.post('/alerts/run-sweep', async (_req, res) => {
  try {
    const result = await runAutomatedAlertSweep();
    res.json(result);
  } catch (err) {
    console.error('Error running automated alert sweep:', err);
    res.status(500).json({ error: 'Failed to run automated alert sweep.' });
  }
});
