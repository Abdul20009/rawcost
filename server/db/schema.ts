import {
  pgTable,
  serial,
  varchar,
  text,
  numeric,
  boolean,
  date,
  timestamp,
  integer,
  uuid,
  jsonb,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { DealCalculationResult } from '../../src/lib/types.ts';

export const tariffRates = pgTable('tariff_rates', {
  id: serial('id').primaryKey(),
  hsCode: varchar('hs_code', { length: 16 }).notNull().unique(),
  description: text('description').notNull(),
  category: varchar('category', { length: 60 }).notNull(),
  dutyRate: numeric('duty_rate', { precision: 5, scale: 4 }).notNull(),
  isVatExempt: boolean('is_vat_exempt').notNull().default(false),
  requiresPermit: varchar('requires_permit', { length: 100 }),
  source: varchar('source', { length: 150 }).notNull(),
  effectiveDate: date('effective_date').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const exchangeRates = pgTable('exchange_rates', {
  id: serial('id').primaryKey(),
  rateType: varchar('rate_type', { length: 30 }).notNull(),
  rate: numeric('rate', { precision: 12, scale: 2 }).notNull(),
  source: varchar('source', { length: 100 }).notNull(),
  effectiveDate: date('effective_date').notNull(),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
});

export const portChargeBenchmarks = pgTable(
  'port_charge_benchmarks',
  {
    id: serial('id').primaryKey(),
    portName: varchar('port_name', { length: 40 }).notNull(),
    shipmentMode: varchar('shipment_mode', { length: 20 }).notNull(),
    portAndTruckingNgn: numeric('port_and_trucking_ngn', { precision: 12, scale: 2 }).notNull(),
    dailyDemurrageNgn: numeric('daily_demurrage_ngn', { precision: 12, scale: 2 }).notNull(),
    freeDaysDefault: integer('free_days_default').notNull().default(5),
    source: varchar('source', { length: 100 }).notNull(),
    effectiveDate: date('effective_date').notNull(),
  },
  (table) => [
    uniqueIndex('port_mode_unique_idx').on(table.portName, table.shipmentMode),
  ],
);

export const shipments = pgTable('shipments', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: varchar('title', { length: 150 }).notNull(),
  hsCode: varchar('hs_code', { length: 16 }).notNull(),
  agentVerifiedHs: boolean('agent_verified_hs').notNull().default(false),
  needsAgentReview: boolean('needs_agent_review').notNull().default(false),
  quantity: integer('quantity').notNull(),
  sellingPriceNgn: numeric('selling_price_ngn', { precision: 12, scale: 2 }).notNull(),
  fobUsd: numeric('fob_usd', { precision: 12, scale: 2 }).notNull(),
  freightUsd: numeric('freight_usd', { precision: 12, scale: 2 }).notNull(),
  insuranceUsd: numeric('insurance_usd', { precision: 12, scale: 2 }).notNull(),
  paidUsd: numeric('paid_usd', { precision: 12, scale: 2 }).notNull().default('0'),
  paidFxRate: numeric('paid_fx_rate', { precision: 12, scale: 2 }),
  customsFxRate: numeric('customs_fx_rate', { precision: 12, scale: 2 }).notNull(),
  fobLevyType: varchar('fob_levy_type', { length: 10 }).notNull().default('FCS_4'),
  targetMarginPct: numeric('target_margin_pct', { precision: 5, scale: 2 }).notNull().default('15.00'),
  portName: varchar('port_name', { length: 40 }).notNull(),
  shipmentMode: varchar('shipment_mode', { length: 20 }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('DEAL_CHECK'),
  arrivalDate: date('arrival_date'),
  freeDays: integer('free_days').notNull().default(5),
  clientName: varchar('client_name', { length: 150 }),
  clientPhone: varchar('client_phone', { length: 40 }),
  whatsappPhone: varchar('whatsapp_phone', { length: 40 }),
  contactEmail: varchar('contact_email', { length: 150 }),
  agentNotes: text('agent_notes'),
  scenariosJson: jsonb('scenarios_json').$type<DealCalculationResult>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const shipmentDocuments = pgTable('shipment_documents', {
  id: serial('id').primaryKey(),
  shipmentId: uuid('shipment_id')
    .notNull()
    .references(() => shipments.id, { onDelete: 'cascade' }),
  docType: varchar('doc_type', { length: 50 }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('MISSING'),
  notes: text('notes'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const actualCosts = pgTable('actual_costs', {
  id: serial('id').primaryKey(),
  shipmentId: uuid('shipment_id')
    .notNull()
    .unique()
    .references(() => shipments.id, { onDelete: 'cascade' }),
  actualCustomsNgn: numeric('actual_customs_ngn', { precision: 12, scale: 2 }).notNull(),
  actualPortTruckingNgn: numeric('actual_port_trucking_ngn', { precision: 12, scale: 2 }).notNull(),
  actualDemurrageNgn: numeric('actual_demurrage_ngn', { precision: 12, scale: 2 }).notNull(),
  actualClearingDays: integer('actual_clearing_days'),
  consentToAnonymize: boolean('consent_to_anonymize').notNull().default(false),
  notes: text('notes'),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
});

export const alertLogs = pgTable('alert_logs', {
  id: serial('id').primaryKey(),
  shipmentId: uuid('shipment_id')
    .notNull()
    .references(() => shipments.id, { onDelete: 'cascade' }),
  channel: varchar('channel', { length: 20 }).notNull(),
  recipient: varchar('recipient', { length: 150 }).notNull(),
  alertType: varchar('alert_type', { length: 40 }).notNull(),
  message: text('message').notNull(),
  status: varchar('status', { length: 20 }).notNull().default('QUEUED'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
