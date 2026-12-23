-- LandedNG initial schema for Cloudflare D1 (SQLite)

CREATE TABLE IF NOT EXISTS tariff_rates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hs_code TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  duty_rate REAL NOT NULL,
  is_vat_exempt INTEGER NOT NULL DEFAULT 0,
  requires_permit TEXT,
  source TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS exchange_rates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rate_type TEXT NOT NULL,
  rate REAL NOT NULL,
  source TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS exchange_rates_type_date_idx
  ON exchange_rates (rate_type, effective_date DESC, id DESC);

CREATE TABLE IF NOT EXISTS port_charge_benchmarks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  port_name TEXT NOT NULL,
  shipment_mode TEXT NOT NULL,
  port_and_trucking_ngn REAL NOT NULL,
  daily_demurrage_ngn REAL NOT NULL,
  free_days_default INTEGER NOT NULL DEFAULT 5,
  source TEXT NOT NULL,
  effective_date TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS port_mode_unique_idx
  ON port_charge_benchmarks (port_name, shipment_mode);

CREATE TABLE IF NOT EXISTS shipments (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  hs_code TEXT NOT NULL,
  agent_verified_hs INTEGER NOT NULL DEFAULT 0,
  needs_agent_review INTEGER NOT NULL DEFAULT 0,
  quantity INTEGER NOT NULL,
  selling_price_ngn REAL NOT NULL,
  fob_usd REAL NOT NULL,
  freight_usd REAL NOT NULL,
  insurance_usd REAL NOT NULL,
  paid_usd REAL NOT NULL DEFAULT 0,
  paid_fx_rate REAL,
  customs_fx_rate REAL NOT NULL,
  fob_levy_type TEXT NOT NULL DEFAULT 'FCS_4',
  target_margin_pct REAL NOT NULL DEFAULT 15.0,
  port_name TEXT NOT NULL,
  shipment_mode TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DEAL_CHECK',
  arrival_date TEXT,
  free_days INTEGER NOT NULL DEFAULT 5,
  client_name TEXT,
  client_phone TEXT,
  whatsapp_phone TEXT,
  contact_email TEXT,
  agent_notes TEXT,
  scenarios_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS shipments_status_created_idx
  ON shipments (status, created_at DESC);

CREATE TABLE IF NOT EXISTS shipment_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shipment_id TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'MISSING',
  notes TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS shipment_documents_shipment_idx
  ON shipment_documents (shipment_id);

CREATE TABLE IF NOT EXISTS actual_costs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shipment_id TEXT NOT NULL UNIQUE REFERENCES shipments(id) ON DELETE CASCADE,
  actual_customs_ngn REAL NOT NULL,
  actual_port_trucking_ngn REAL NOT NULL,
  actual_demurrage_ngn REAL NOT NULL,
  actual_clearing_days INTEGER,
  consent_to_anonymize INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS alert_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shipment_id TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  recipient TEXT NOT NULL,
  alert_type TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'QUEUED',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS alert_logs_shipment_idx
  ON alert_logs (shipment_id, created_at DESC, id DESC);
