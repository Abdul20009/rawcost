import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { handle } from 'hono/cloudflare-pages';
import type { Env } from '../../server/env.ts';
import { apiRouter } from '../../server/routes/api.ts';

const app = new Hono<{ Bindings: Env }>();

app.use(
  '/api/*',
  cors({
    origin: (origin, c) => {
      const configured = c.env.CORS_ORIGIN?.trim();
      if (!configured || configured === '*') return '*';
      const allowed = configured.split(',').map((s: string) => s.trim());
      return allowed.includes(origin) ? origin : allowed[0];
    },
    allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  }),
);

app.route('/api', apiRouter);

app.notFound((c) => c.json({ error: 'Not found' }, 404));

app.onError((err, c) => {
  console.error('Unhandled Pages API error:', err);
  return c.json({ error: 'Internal server error' }, 500);
});

export const onRequest = handle(app);
