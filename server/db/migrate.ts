import 'dotenv/config';
import { closeDb, dbTargetLabel, execSql } from './index.ts';

const MIGRATION_SQL = `
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS tariff_rates (
  id SERIAL PRIMARY KEY,
  hs_code VARCHAR(16) UNIQUE NOT NULL,
  description TEXT NOT NULL,
  category VARCHAR(60) NOT NULL,
  duty_rate NUMERIC(5,4) NOT NULL,
  is_vat_exempt BOOLEAN NOT NULL DEFAULT FALSE,
  requires_permit VARCHAR(100),
  source VARCHAR(150) NOT NULL,
  effective_date DATE NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS exchange_rates (
  id SERIAL PRIMARY KEY,
  rate_type VARCHAR(30) NOT NULL,
  rate NUMERIC(12,2) NOT NULL,
  source VARCHAR(100) NOT NULL,
  effective_date DATE NOT NULL,
  recorded_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS port_charge_benchmarks (
  id SERIAL PRIMARY KEY,
  port_name VARCHAR(40) NOT NULL,
  shipment_mode VARCHAR(20) NOT NULL,
  port_and_trucking_ngn NUMERIC(12,2) NOT NULL,
  daily_demurrage_ngn NUMERIC(12,2) NOT NULL,
  free_days_default INTEGER NOT NULL DEFAULT 5,
  source VARCHAR(100) NOT NULL,
  effective_date DATE NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS port_mode_unique_idx
  ON port_charge_benchmarks (port_name, shipment_mode);

CREATE TABLE IF NOT EXISTS shipments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(150) NOT NULL,
  hs_code VARCHAR(16) NOT NULL,
  agent_verified_hs BOOLEAN NOT NULL DEFAULT FALSE,
  needs_agent_review BOOLEAN NOT NULL DEFAULT FALSE,
  quantity INTEGER NOT NULL,
  selling_price_ngn NUMERIC(12,2) NOT NULL,
  fob_usd NUMERIC(12,2) NOT NULL,
  freight_usd NUMERIC(12,2) NOT NULL,
  insurance_usd NUMERIC(12,2) NOT NULL,
  paid_usd NUMERIC(12,2) NOT NULL DEFAULT 0,
  paid_fx_rate NUMERIC(12,2),
  customs_fx_rate NUMERIC(12,2) NOT NULL,
  fob_levy_type VARCHAR(10) NOT NULL DEFAULT 'FCS_4',
  target_margin_pct NUMERIC(5,2) NOT NULL DEFAULT 15.00,
  port_name VARCHAR(40) NOT NULL,
  shipment_mode VARCHAR(20) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'DEAL_CHECK',
  arrival_date DATE,
  free_days INTEGER NOT NULL DEFAULT 5,
  client_name VARCHAR(150),
  client_phone VARCHAR(40),
  whatsapp_phone VARCHAR(40),
  contact_email VARCHAR(150),
  agent_notes TEXT,
  scenarios_json JSONB NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shipment_documents (
  id SERIAL PRIMARY KEY,
  shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  doc_type VARCHAR(50) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'MISSING',
  notes TEXT,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS actual_costs (
  id SERIAL PRIMARY KEY,
  shipment_id UUID UNIQUE NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  actual_customs_ngn NUMERIC(12,2) NOT NULL,
  actual_port_trucking_ngn NUMERIC(12,2) NOT NULL,
  actual_demurrage_ngn NUMERIC(12,2) NOT NULL,
  actual_clearing_days INTEGER,
  consent_to_anonymize BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  recorded_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS alert_logs (
  id SERIAL PRIMARY KEY,
  shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  channel VARCHAR(20) NOT NULL,
  recipient VARCHAR(150) NOT NULL,
  alert_type VARCHAR(40) NOT NULL,
  message TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'QUEUED',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
`;

async function migrate() {
  console.log(`Running idempotent PostgreSQL schema migration (${dbTargetLabel})...`);
  await execSql(MIGRATION_SQL);
  console.log('Migration completed successfully.');
}

migrate()
  .catch((err) => {
    console.error('Migration failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
