# LandedNG — Predictive Import Intelligence (MVP v2)

Mobile-first web application built for Nigerian importers, wholesalers, and licensed clearing agents on the **China-to-Lagos** corridor (phone accessories, computer parts, and solar equipment).

> *"Know your real cost per item before you pay your supplier, and don't lose your profit at the port."*

## Stack

- **Frontend:** React + Vite + TypeScript + Tailwind CSS v4 (mobile-first, Warm Trade Ledger design)
- **Backend:** Node.js + Express + TypeScript
- **Database:** PostgreSQL 16 + Drizzle ORM
- **PDF Export:** `jsPDF` + `jspdf-autotable` for branded clearing-agent quotes
- **AI Assist (Bounded):** Optional `GEMINI_API_KEY` (`gemini-2.5-flash`) strictly for ranking HS codes from the DB catalog — never for calculating duties, rates, or sums.
- **Alerts:** WhatsApp-first queue (optional `WHATSAPP_WEBHOOK_URL`), with email fallback.

## Project Structure

- `src/lib/calculator.ts` — Pure deterministic calculation engine (Customs duties, payment-split goods cost, Good/Normal/Bad scenarios, Break-Even Dollar Rate, Break-Even Delay Days, and close-out variance math)
- `src/lib/calculator.test.ts` — Vitest unit test suite verifying the `$2,774.80` worked example and break-even identities
- `src/components/DealCheckForm.tsx` — Screen 1: New Deal Check (HS suggestion, catalog browser, payment split, port benchmarks)
- `src/components/DealCheckResult.tsx` — Screen 2: Decision Engine (`BUY` / `RENEGOTIATE` / `SKIP`, editable 3-scenario cards, break-even callouts, customs provenance table)
- `src/components/ShipmentDesk.tsx` — Screen 3: Shipment Desk (free-day countdown, accruing demurrage meter, 6-document checklist, WhatsApp alerts)
- `src/components/CloseOutView.tsx` — Screen 4: Close-Out (Estimate vs. Actual variance report + anonymized calibration dataset)
- `src/components/AgentView.tsx` & `src/lib/pdfQuote.ts` — Screen 5: Agent View (HS verification queue + Branded PDF Quote studio)
- `server/db/schema.ts`, `migrate.ts`, `seed.ts` — PostgreSQL schema & idempotent seed (30 ECOWAS CET items, FX rates, 9 Lagos port benchmarks, 3 sample shipments)
- `server/routes/api.ts` — Complete Express REST API

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure PostgreSQL (already running locally, or use Docker Compose)
docker compose up -d   # optional if not using local PostgreSQL

# 3. Migrate & seed PostgreSQL
npm run db:setup

# 4. Run unit tests
npm test

# 5. Start API (3001) & Vite frontend (5173)
npm run dev
```

## Environment Variables (`.env`)

- `DATABASE_URL` — PostgreSQL connection string
- `PORT` — Express API port (default `3001`)
- `GEMINI_API_KEY` — Optional; enables Gemini 2.5 Flash HS ranking over the seeded catalog
- `WHATSAPP_WEBHOOK_URL` — Optional; dispatches queued WhatsApp alerts live

## Disclaimer

*Estimates are for planning only and are not official Nigeria Customs assessments.*
