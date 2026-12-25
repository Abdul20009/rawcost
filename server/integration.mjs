// Exercise only a local Worker/Pages deployment using fresh test accounts.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { blank, newProduct, duplicate } from '../src/lib/order.ts';

const port = Number(process.argv[2] || 8787);
assert(Number.isInteger(port) && port > 0 && port <= 65535);
const base = 'http://127.0.0.1:' + port + '/api/';
async function call(client, path, method = 'GET', data, status = 200, headers = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      'X-RawCost': '1',
      'Content-Type': 'application/json',
      Cookie: client.cookie || '',
      'X-Account': client.id || '',
      ...headers,
    },
    body: data ? JSON.stringify(data) : undefined,
    redirect: 'error',
  });
  const value = await res.json().catch(() => null);
  assert.equal(
    res.status,
    status,
    method + ' ' + path + ' got ' + res.status + ' ' + (value?.error || ''),
  );
  assert.match(res.headers.get('cache-control') || '', /no-store/);
  if (path === 'session' && method === 'POST' && res.ok) {
    const cookie = res.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);
    client.cookie = cookie.split(';')[0];
    client.id = value.id;
  }
  return value;
}
const a = {},
  b = {};
await call({}, 'health');
await call({}, 'orders', 'GET', null, 401);
await call({}, 'shipments', 'GET', null, 401);
await call({}, 'session', 'POST', { action: 'register' }, 403, { 'X-RawCost': '' });
await call({}, 'session', 'POST', { action: 'login', key: '0'.repeat(64) }, 401);
const key = (await call(a, 'session', 'POST', { action: 'register' })).key;
await call(b, 'session', 'POST', { action: 'register' });
assert.notEqual(a.id, b.id);
assert.equal((await call(a, 'session')).id, a.id);
const first = {
  ...blank(),
  currency: 'NGN',
  freightCurrency: 'NGN',
  products: [{ ...newProduct(), name: 'Test item', qty: '12', price: '1500', sell: '2500' }],
  freight: '2500',
  cover: 'included',
};
const path = 'orders/' + randomUUID();
const created = await call(a, path, 'PUT', { order: first, revision: 0 });
assert.equal(created.revision, 1);
assert.equal((await call(a, 'orders')).orders[0].order.products[0].name, 'Test item');
assert.deepEqual((await call(b, 'orders')).orders, []);
await call({ ...b, id: a.id }, 'orders', 'GET', null, 401);
await call(b, path, 'PUT', { order: first, revision: 1 }, 409);
await call(b, path + '?revision=1', 'DELETE', null, 409);
await call(b, path + '/remind', 'POST', {}, 404);
await call(a, path, 'PUT', { order: { ...first, deposit: '20000' }, revision: 1 }, 400);
await call(
  a,
  path,
  'PUT',
  { order: { ...first, products: [{ ...first.products[0], qty: '1e40' }] }, revision: 1 },
  400,
);
const tracked = {
  ...first,
  status: 'At port',
  arrival: '2026-01-01',
  free: '5',
  tracking: 'XYZ',
  daily: '3800',
};
tracked.docs[0] = { state: 'Checked', note: 'Invoice inspected' };
await call(a, path, 'PUT', { order: tracked, revision: 1 });
await call(a, path, 'PUT', { order: first, revision: 1 }, 409);
const closed = {
  ...tracked,
  status: 'Closed',
  actual: {
    goods: '18000',
    shipping: '2700',
    customs: '0',
    local: '0',
    delay: '3800',
    other: '500',
    sales: '30000',
    days: '6',
    notes: 'Receipt',
  },
};
await call(a, path, 'PUT', { order: closed, revision: 2 });
const second = 'orders/' + randomUUID();
await call(a, second, 'PUT', { order: duplicate(closed), revision: 0 });
await call(a, 'session', 'DELETE');
await call(a, 'orders', 'GET', null, 401);
await call(a, 'session', 'POST', { key, action: 'login' });
const saved = await call(a, 'orders');
assert.equal(saved.orders.length, 2);
assert.deepEqual(saved.orders.find((v) => v.id === created.id).order, closed);
assert.equal((await call(b, 'orders')).orders.length, 0);
const parsed = await call(a, 'extract', 'POST', {
  fileName: 'test.txt',
  mimeType: 'text/plain',
  ai: false,
  mode: 'SHIPMENT_DOC',
  base64Data: Buffer.from('Quantity: 12').toString('base64'),
});
assert.equal(parsed.shipmentDocFields.quantity, 12);
const headings = await call({}, 'tariffs/suggest', 'POST', { query: 'smartphone' });
assert.equal(headings.suggestions[0]?.hsCode, '8517.13');
await call({}, 'count', 'POST', { event: 'complete', id: 'extra' }, 400);
await call({}, 'count', 'POST', { event: 'complete' }, 204);
await call({}, 'feedback', 'POST', {
  category: 'Calculation',
  message: 'Integration test with dummy figures.',
});
await call(a, second + '?revision=1', 'DELETE');
await call(a, path + '?revision=3', 'DELETE');
assert.deepEqual((await call(a, 'orders')).orders, []);
await call(a, 'session', 'DELETE');
await call(b, 'session', 'DELETE');
console.log(
  'Local D1 API passed. Guest access, session rotation, isolation, stale edits, tracking, close-out, duplication, persistence, extraction, lookup, feedback, counters, deletion and logout.',
);
