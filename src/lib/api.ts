import type { Saved } from './order.ts';
import type { DocumentExtractResponse } from './types.ts';
export type Session = { id: string | null; ai: boolean; reminders: boolean };
export async function request<T>(
  path: string,
  method = 'GET',
  data?: unknown,
  owner?: string | null,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch('/api/' + path, {
      method,
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-RawCost': '1',
        ...(owner ? { 'X-Account': owner } : {}),
      },
      body: data === undefined ? undefined : JSON.stringify(data),
      signal: AbortSignal.timeout(path === 'extract' ? 25000 : 10000),
    });
  } catch {
    throw Error('Could not reach RawCost. Check your connection and try again.');
  }
  const value = await res.json().catch(() => null);
  if (!res.ok || !value) throw Error(value?.error || 'Service unavailable. Please try again.');
  return value;
}
export const api = {
  session: () => request<Session>('session'),
  login: (key?: string) =>
    request<{ id: string; key?: string }>(
      'session',
      'POST',
      key ? { action: 'login', key } : { action: 'register' },
    ),
  logout: () => request('session', 'DELETE'),
  orders: (owner: string) => request<{ orders: Saved[] }>('orders', 'GET', undefined, owner),
  save: (owner: string, row: Saved) =>
    request<Saved>('orders/' + row.id, 'PUT', { order: row.order, revision: row.revision }, owner),
  remove: (owner: string, row: Saved) =>
    request('orders/' + row.id + '?revision=' + row.revision, 'DELETE', undefined, owner),
  suggest: (query: string) =>
    request<{ suggestions: { description: string; hsCode: string }[] }>('tariffs/suggest', 'POST', {
      query,
    }),
  extract: (owner: string, data: unknown) =>
    request<DocumentExtractResponse>('extract', 'POST', data, owner),
};
export function count(event: string) {
  try {
    if (localStorage.getItem('rc.stats') !== 'yes' || navigator.doNotTrack === '1') return;
    void fetch('/api/count', {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { 'X-RawCost': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ event }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* optional storage */
  }
}
export const message = (e: unknown) => (e instanceof Error ? e.message : 'Please try again.');
