-- No owner can be inferred for legacy shipments. Keep those tables offline.
CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL UNIQUE,
  created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_expiry ON sessions(expires);
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 1,
  updated TEXT NOT NULL,
  payload TEXT NOT NULL CHECK(json_valid(payload))
);
CREATE INDEX orders_by_owner ON orders(owner,updated DESC);
CREATE TABLE reminders (
  id INTEGER PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,recipient TEXT NOT NULL,alert_type TEXT NOT NULL,
  message TEXT NOT NULL,status TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX reminders_by_order ON reminders(shipment_id,created_at);
CREATE TABLE feedback (id INTEGER PRIMARY KEY, category TEXT NOT NULL, message TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE counters (day TEXT NOT NULL,event TEXT NOT NULL,total INTEGER NOT NULL,PRIMARY KEY(day,event));
CREATE TABLE limits (bucket TEXT PRIMARY KEY,expires INTEGER NOT NULL,hits INTEGER NOT NULL);
CREATE INDEX limit_expiry ON limits(expires);
