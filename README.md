# RawCost

Free planning calculator for imports through Lagos. React, Vite, TypeScript and Tailwind run the interface. Cloudflare Pages Functions and a scheduled Worker share a Hono API and D1 database. No payment processor or mandatory account.

## Run locally

Use Node 24 and Wrangler 4. The verified local environment used Node 24.22.1 and Wrangler 4.177.0. Run these commands from the project root.

```sh
npm ci
npm run db:migrate:local
npm run dev:worker
```

In a second terminal, run `npm run dev:client` and open the printed URL. Vite proxies same-origin API calls to port 8787. Keep credentials in an untracked .dev.vars for local use. No seed data or external services are needed.

```sh
npm test
npm run build
npm run test:api
```

The API test requires the local Worker. It creates isolated local accounts, one test feedback entry and a counter, deletes its orders and revokes its sessions. To test the compiled Pages app on a separate D1 database, run the following commands. Use another terminal for the last command.

```sh
wrangler d1 migrations apply rawcost-db --local -c wrangler.worker.toml --persist-to .wrangler/beta-check
wrangler pages dev dist --port 8791 --persist-to .wrangler/beta-check
node server/integration.mjs 8791
```

## Data and calculation policy

- Guests can calculate, simulate risk, prepare quotes and compare actuals in memory. Reloading discards unsaved inputs. The sample is generated separately and cannot be saved. Only explicit saving writes an order.
- Rates, product classification, origin-related relief, fees and dates require user confirmation. There is no live feed. The quote date initially uses today's Lagos date. Older dates trigger a warning. The editable 15% target is illustrative.
- Use one goods currency per order and one freight currency, each USD, CNY or NGN. Prices are per item or totals for each product line. A deposit applies to the supplier invoice only. Enter cumulative payments with their weighted average rate. Quoted freight and insurance are treated as unpaid. If already paid, use NGN with the settled amount and confirm the customs value separately.
- Choose all-inclusive, a separate customs total, or itemised import charges. For all-inclusive shipping, put only uncovered services in extra expenses. The calculation cannot identify duplicates inside free-text expenses. Use the quoted mode when customs and commercial values differ or when fees use unsupported bases.
- Decimal arithmetic with monetary lines rounded half-up to kobo. Quantity is integral. CBM and kg use total billable measurements per line. Flat freight, containers, insurance, quoted customs, local and extra charges use the product's share of goods value. Cumulative rounding preserves each charge total. Itemised taxes are assessed on each line. One daily charge applies to elapsed days beyond free time. Arrival counts as day zero in Lagos. Use a quoted expense for tiered or overlapping charges.
- Sales require a selling price on every line. Margin is profit divided by sales. Missing sales and zero denominators display as unavailable. Break-even FX varies one currency at a time, holding the deposit, customs valuation and other amounts fixed. The delay limit is the number of whole charged days before a loss. Profit assumes all units sell and import VAT is a cash cost. It excludes VAT recovery, output taxes and unentered overheads.
- Tracking is manual. Carrier terms can override the estimate on the tracking screen without changing its baseline. The final bill compares all-in actual purchase, shipping, customs, local, delay, miscellaneous and sales totals. Keep the order estimate unchanged when recording receipts. Close-out freezes inputs in the UI until reopened. There is no separate immutable revision history.
- Client previews exclude profit, selling prices and private tracking details. Expense names, quoted costs, rates, source, notes and business details are shareable. Review them first. PDF uses Latin characters. For other scripts use the text preview. Logo images are temporary.

See [research and checks](BETA.md) for evidence and scope.

## Accounts and privacy

The server generates a random 256-bit sign-in key. Copy it once into a password manager. Possession grants access. No email collection, password reset or key recovery. D1 stores the key digest and digests of separate seven-day session tokens. Session cookies are HttpOnly, SameSite Strict and Secure outside loopback. Logout revokes the current session. Never send a sign-in key in a report or log. Review the key workflow with the initial testers before broad distribution.

Each query for a private order is constrained by the authenticated owner. Revisions protect against stale overwrites and deletes. A separate account header guards against a change of session in another tab. Same-origin writes require a custom request header. Public API responses do not expose a list of users, usage events, feedback or stored documents. The app uses short-lived hashed network buckets to limit abuse. Hosting logs and backups are separate operational concerns. The operator must define a privacy contact and a process for data requests and lost keys before public launch.

Counters are off by default. Enable under Feedback & privacy. A device flag distinguishes subsequent page loads. Do Not Track disables collection. Only approved event names and aggregate counts per Lagos day are stored in counters. Abandonment is best effort on leaving an uncompleted real calculation. Counts include reloads, can be blocked or inflated, and are unsuitable for exact unique-user measurement. Feedback stores the submitted category, message and time. The scheduled Worker removes feedback older than 90 days and expired sessions and limit buckets. Review reports through the restricted D1 console.

```sql
SELECT day,event,total FROM counters ORDER BY day DESC,event;
SELECT created,category,message FROM feedback ORDER BY created DESC LIMIT 50;
```

## Release

1. Before sharing the existing URL, restrict access to legacy builds and stop any legacy cron processing. The earlier API exposed shared shipments without ownership controls. Review access logs and existing records privately. Back up D1 and verify the production and preview bindings. Keep preview databases separate. Do not attach production D1 to old deploy previews.
2. Confirm the intended Cloudflare account, project and database IDs in both Wrangler configurations. Migration 0002 adds new tables and leaves the legacy schema intact. Old records have no proven owners. They are excluded from the new API, statistics and alerts. Do not assign them to new accounts or rerun the old seed. Resolve retention or recovery separately with evidence of ownership.
3. Run the local tests and build. With production authorization, apply `npm run db:migrate:remote`, replace the cron Worker using `npm run deploy:worker`, then publish Pages using `npm run deploy:pages`. Verify the target branch, same-origin /api routing, HTTPS cookies, cron and database health. Do not roll back to an unauthenticated API. Restrict access if release verification fails.
4. Verify account isolation with two test accounts, feedback receipt, save/reload/delete and PDF on the deployed build. Check the legacy preview URLs and Worker routes are inaccessible. Obtain anonymised assessments and final invoices with consent. Compare each charge with a Nigerian clearing agent before opening a public beta.

### Optional services

Set secrets through Cloudflare's encrypted settings. Never put them in frontend variables. Pages handles interactive requests. The scheduled Worker needs its own matching alert settings. Leave unused features disabled.

- GEMINI_API_KEY on Pages optionally enables PDF or image extraction sent to Google Gemini. TXT and CSV use the basic parser. Review extracted fields manually. The server does not archive the upload. Verify provider availability and terms before enabling.
- WHATSAPP_WEBHOOK_URL or EMAIL_WEBHOOK_URL must be an HTTPS endpoint accepting the JSON sent by the alert service. On both deployments, set REMINDER_RECIPIENTS to comma-separated pairs of internal account UUID, equals sign and approved contact. Verify consent and account ownership before provisioning. Scheduled reminders read saved orders only. A successful HTTP response means the webhook accepted the request. Delivery, retries and opt-out management beyond disabling the reminder require the operator's service. WhatsApp quote drafts work without a webhook.
