import { suggestTariffs } from '../services/tariffSuggest.ts';
import type { TariffCategory } from '../../src/lib/types.ts';
import { Hono, type Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import type { Env } from '../env.ts';
import { orderSchema, today, type Order } from '../../src/lib/order.ts';
import { calculate } from '../../src/lib/calculator.ts';
import { extractDocumentFields, InvalidDocumentUploadError } from '../services/documentExtract.ts';
import { dispatchAlert, alertParams, canRemind } from '../services/whatsappQueue.ts';

type App = { Bindings: Env; Variables: { owner: string } };
export const apiRouter = new Hono<App>();
const cookie = 'rawcost_session';
const lifetime = 7 * 86400;
const token = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
const digest = async (s: string) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
const body = (c: Context<App>) => c.req.json().catch(() => null);
const secure = (c: Context<App>) =>
  !['localhost', '127.0.0.1', '[::1]'].includes(new URL(c.req.url).hostname);
async function limited(c: Context<App>, action: string, max: number) {
  const window = Math.floor(Date.now() / 600000);
  const bucket = await digest(
    [action, window, c.req.header('cf-connecting-ip') || 'local'].join('|'),
  );
  const row = await c.env.DB.prepare(
    'INSERT INTO limits VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits',
  )
    .bind(bucket, (window + 1) * 600000)
    .first<{ hits: number }>();
  return !row || row.hits > max;
}
apiRouter.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  if (
    c.req.method !== 'GET' &&
    (c.req.header('x-rawcost') !== '1' || c.req.header('sec-fetch-site') === 'cross-site')
  )
    return c.json({ error: 'Use the RawCost site to submit changes.' }, 403);
  return next();
});
apiRouter.use('*', async (c, next) =>
  bodyLimit({
    maxSize: c.req.path.endsWith('/extract') ? 8500000 : 96000,
    onError: (c) => c.json({ error: 'Request is too large.' }, 413),
  })(c, next),
);
const headings: [string, string, TariffCategory][] = [
  ['8517.13', 'Smartphones', 'MOBILE_DEVICES'],
  ['8504.40', 'Static converters, including some chargers and inverters', 'PHONE_ACCESSORIES'],
  ['8518.30', 'Earphones and headphones', 'PHONE_ACCESSORIES'],
  ['8507.60', 'Lithium-ion batteries', 'SOLAR'],
  ['8541.43', 'Solar panels and photovoltaic modules', 'SOLAR'],
  ['8544.42', 'Insulated cables with connectors up to 1,000 V', 'PHONE_ACCESSORIES'],
  ['8471.30', 'Portable computers including laptops up to 10 kg', 'COMPUTER_PARTS'],
  ['8471.70', 'Computer storage units', 'COMPUTER_PARTS'],
];
apiRouter.post('/tariffs/suggest', async (c) => {
  const p = z.object({ query: z.string().trim().min(2).max(100) }).safeParse(await body(c));
  if (!p.success) return c.json({ error: 'Enter a product name first.' }, 400);
  const catalog = headings.map(([hsCode, description, category], id) => ({
    id,
    hsCode,
    description,
    category,
    source: 'WCO HS 2022',
    effectiveDate: '2022-01-01',
  }));
  const result = await suggestTariffs({ query: p.data.query, catalog });
  return c.json({
    suggestions: result.suggestions
      .slice(0, 3)
      .map(({ description, hsCode }) => ({ description, hsCode })),
  });
});
apiRouter.get('/health', async (c) => {
  await c.env.DB.prepare('SELECT id FROM orders LIMIT 0').all();
  return c.json({ ok: true });
});
apiRouter.post('/feedback', async (c) => {
  const p = z
    .object({
      category: z.enum(['Calculation', 'Bug', 'Suggestion']),
      message: z.string().trim().min(5).max(1200),
    })
    .strict()
    .safeParse(await body(c));
  if (!p.success)
    return c.json({ error: 'Please describe the issue in 5 to 1,200 characters.' }, 400);
  if (await limited(c, 'feedback', 12))
    return c.json({ error: 'Too many reports. Try again in 10 minutes.' }, 429);
  await c.env.DB.prepare('INSERT INTO feedback(category,message) VALUES(?,?)')
    .bind(p.data.category, p.data.message)
    .run();
  return c.json({ ok: true });
});
apiRouter.post('/count', async (c) => {
  const p = z
    .object({ event: z.enum(['visit', 'return', 'start', 'complete', 'abandon', 'save']) })
    .strict()
    .safeParse(await body(c));
  if (!p.success) return c.json({ error: 'Invalid event' }, 400);
  if (await limited(c, 'event', 180)) return c.body(null, 429);
  await c.env.DB.prepare(
    'INSERT INTO counters VALUES(?,?,1) ON CONFLICT(day,event) DO UPDATE SET total=total+1',
  )
    .bind(today(), p.data.event)
    .run();
  return c.body(null, 204);
});
apiRouter.post('/session', async (c) => {
  const p = z
    .discriminatedUnion('action', [
      z.object({ action: z.literal('register') }),
      z.object({ action: z.literal('login'), key: z.string().regex(/^[0-9a-f]{64}$/) }),
    ])
    .safeParse(await body(c));
  if (!p.success) return c.json({ error: 'Check the full 64-character key.' }, 400);
  if (await limited(c, 'auth', 30)) return c.json({ error: 'Try again in 10 minutes.' }, 429);
  const db = c.env.DB;
  const registering = p.data.action === 'register';
  const key = p.data.action === 'login' ? p.data.key : token();
  const hash = await digest(key);
  const id = registering
    ? crypto.randomUUID()
    : await db.prepare('SELECT id FROM accounts WHERE key_hash=?').bind(hash).first<string>('id');
  if (!id) return c.json({ error: 'The sign-in key was not recognised.' }, 401);
  const sid = token();
  const statements = [
    db
      .prepare('DELETE FROM sessions WHERE expires<=? OR token_hash=?')
      .bind(Date.now(), await digest(getCookie(c, cookie) || '')),
    db.prepare('DELETE FROM limits WHERE expires<=?').bind(Date.now()),
  ];
  if (registering)
    statements.push(db.prepare('INSERT INTO accounts(id,key_hash) VALUES(?,?)').bind(id, hash));
  statements.push(
    db
      .prepare('INSERT INTO sessions VALUES(?,?,?)')
      .bind(await digest(sid), id, Date.now() + lifetime * 1000),
  );
  await db.batch(statements);
  setCookie(c, cookie, sid, {
    httpOnly: true,
    sameSite: 'Strict',
    secure: secure(c),
    path: '/',
    maxAge: lifetime,
  });
  return c.json({ id, key: registering ? key : undefined });
});
apiRouter.delete('/session', async (c) => {
  await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash=?')
    .bind(await digest(getCookie(c, cookie) || ''))
    .run();
  deleteCookie(c, cookie, { path: '/', secure: secure(c) });
  return c.json({ ok: true });
});
apiRouter.use('*', async (c, next) => {
  const sid = getCookie(c, cookie);
  const owner = sid
    ? await c.env.DB.prepare('SELECT owner FROM sessions WHERE token_hash=? AND expires>?')
        .bind(await digest(sid), Date.now())
        .first<string>('owner')
    : null;
  if (c.req.path === '/api/session' && c.req.method === 'GET')
    return c.json({
      id: owner,
      ai: !!c.env.GEMINI_API_KEY,
      reminders: !!(
        owner &&
        c.env.REMINDER_RECIPIENTS?.split(',').some((s) => s.trim().startsWith(owner + '=')) &&
        (c.env.WHATSAPP_WEBHOOK_URL || c.env.EMAIL_WEBHOOK_URL)
      ),
    });
  if (!owner || c.req.header('x-account') !== owner)
    return c.json({ error: 'Your session changed or expired. Sign in again.' }, 401);
  c.set('owner', owner);
  return next();
});
type Row = { id: string; revision: number; updated: string; payload: string };
const unpack = ({ payload, ...row }: Row) => ({
  ...row,
  order: orderSchema.parse(JSON.parse(payload)) as Order,
});
apiRouter.get('/orders', async (c) => {
  const rows = await c.env.DB.prepare(
    'SELECT id,revision,updated,payload FROM orders WHERE owner=? ORDER BY updated DESC',
  )
    .bind(c.get('owner'))
    .all<Row>();
  return c.json({ orders: rows.results.map(unpack) });
});
const saveSchema = z.object({ revision: z.int().min(0), order: orderSchema });
apiRouter.put('/orders/:id', async (c) => {
  const id = c.req.param('id');
  const p = saveSchema.safeParse(await body(c));
  if (!p.success || !z.uuid().safeParse(id).success)
    return c.json({ error: 'Check order details and amounts.' }, 400);
  const { order, revision } = p.data;
  try {
    calculate(order);
  } catch {
    return c.json({ error: 'Invalid amounts or order too large.' }, 400);
  }
  if (order.reminder && !canRemind(c.env, order, c.get('owner')))
    return c.json({ error: 'This reminder recipient or channel is not enabled.' }, 400);
  if (await limited(c, 'save', 120))
    return c.json({ error: 'Too many changes. Please wait and try again.' }, 429);
  const owner = c.get('owner'),
    now = new Date().toISOString(),
    payload = JSON.stringify(order);
  const db = c.env.DB;
  const q = revision
    ? db
        .prepare(
          'UPDATE orders SET updated=?,payload=?,revision=revision+1 WHERE id=? AND owner=? AND revision=? RETURNING id,revision,updated,payload',
        )
        .bind(now, payload, id, owner, revision)
    : db
        .prepare(
          'INSERT OR IGNORE INTO orders(id,owner,updated,payload) VALUES(?,?,?,?) RETURNING id,revision,updated,payload',
        )
        .bind(id, owner, now, payload);
  const row = await q.first<Row>();
  if (!row)
    return c.json(
      { error: 'This order changed or was removed. Refresh your orders before editing again.' },
      409,
    );
  return c.json(unpack(row));
});
apiRouter.delete('/orders/:id', async (c) => {
  const row = await c.env.DB.prepare(
    'DELETE FROM orders WHERE id=? AND owner=? AND revision=? RETURNING id',
  )
    .bind(c.req.param('id'), c.get('owner'), Number(c.req.query('revision')) || 0)
    .first();
  return row
    ? c.json({ ok: true })
    : c.json({ error: 'Order missing or changed. Refresh and try again.' }, 409);
});
apiRouter.post('/orders/:id/remind', async (c) => {
  const row = await c.env.DB.prepare('SELECT payload FROM orders WHERE id=? AND owner=?')
    .bind(c.req.param('id'), c.get('owner'))
    .first<{ payload: string }>();
  if (!row) return c.json({ error: 'Order not found.' }, 404);
  const o = orderSchema.parse(JSON.parse(row.payload));
  if (!canRemind(c.env, o, c.get('owner')) || (await limited(c, 'alert', 6)))
    return c.json({ error: 'Reminders are unavailable or rate limited.' }, 429);
  const alert = await dispatchAlert(c.env.DB, c.env, alertParams(o, c.req.param('id')));
  return c.json({ status: alert.status });
});
apiRouter.post('/extract', async (c) => {
  const p = z
    .object({
      mode: z.enum(['SHIPMENT_DOC', 'CLOSE_OUT_BILL']),
      fileName: z.string().max(250),
      mimeType: z.string().max(100),
      base64Data: z.string().max(8388608),
      ai: z.boolean(),
    })
    .safeParse(await body(c));
  if (!p.success) return c.json({ error: 'Invalid document.' }, 400);
  if (await limited(c, 'extract', 10))
    return c.json({ error: 'Too many files. Try again later.' }, 429);
  try {
    return c.json(
      await extractDocumentFields({
        ...p.data,
        geminiApiKey: p.data.ai ? c.env.GEMINI_API_KEY : undefined,
      }),
    );
  } catch (e) {
    if (e instanceof InvalidDocumentUploadError) return c.json({ error: e.message }, 400);
    throw e;
  }
});
