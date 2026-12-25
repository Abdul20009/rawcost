import { Hono } from 'hono';
import { handle } from 'hono/cloudflare-pages';
import type { Env } from '../../server/env.ts';
import { apiRouter } from '../../server/routes/api.ts';

const app = new Hono<{ Bindings: Env }>();

app.route('/api', apiRouter);

app.notFound((c) => c.json({ error: 'Not found' }, 404));

app.onError((_err, c) => {
  return c.json({ error: 'Internal server error' }, 500);
});

export const onRequest = handle(app);
