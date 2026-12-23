# RawCost

Mobile-first web app for Nigerian importers and clearing agents on the **China-to-Lagos** corridor.

> *"Check your real cost per item and profit before you pay your supplier."*

## Stack

- **Frontend:** React 19 + Vite + TypeScript + Tailwind CSS v4 (hosted on **Cloudflare Pages**)
- **Backend API:** **Cloudflare Pages Functions** (`/api/*` same-origin) + **Hono** (hourly alert-sweep cron Worker via `wrangler.worker.toml`)
- **Database:** **Cloudflare D1** (SQLite, migrations in `migrations/`)
- **PDF Export:** `jsPDF` + `jspdf-autotable` for branded quotes
- **AI Assist (Optional & Bounded):** `GEMINI_API_KEY` (`gemini-2.5-flash`) strictly for product code matching and reading literal fields from uploaded PDFs/images — never for calculating duties, rates, or sums.

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Apply schema & seed local D1 (SQLite — zero Docker)
npm run db:migrate:local
npm run db:seed:local

# 3. Run unit tests
npm test

# 4. Run Worker API (8787) and Vite frontend (5173)
npm run dev:worker
npm run dev:client
```

## Deploy to Cloudflare (Pages + Functions + D1 + Cron Worker)

```bash
# 1. Provision D1 (copy returned database_id into wrangler.toml and wrangler.worker.toml)
wrangler d1 create rawcost-db

# 2. Apply migrations & seed remote D1
npm run db:migrate:remote
npm run db:seed:remote

# 3. Build frontend (same-origin /api/* via Pages Functions) & deploy to Pages
npm run build
npm run deploy:pages

# 4. Deploy background hourly alert-sweep cron Worker (workers_dev = false)
npm run deploy:worker
```

## Optional Worker Secrets

Set via `wrangler secret put <NAME>`:
- `GEMINI_API_KEY` — enables Gemini 2.5 Flash code ranking & PDF/image field reading
- `WHATSAPP_WEBHOOK_URL` — dispatches queued WhatsApp reminders live
- `EMAIL_WEBHOOK_URL` — dispatches fallback email reminders live
- `CORS_ORIGIN` — optional comma-separated allowed origin(s) for `/api/*` (defaults to `*`)

## Disclaimer

*Estimates are for planning only and are not official Nigeria Customs assessments.*
