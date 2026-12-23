import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env } from './env.ts';
import { apiRouter } from './routes/api.ts';
import { runAutomatedAlertSweep } from './services/whatsappQueue.ts';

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

app.notFound((c) => {
  if (c.req.path.startsWith('/api')) {
    return c.json({ error: 'Not found' }, 404);
  }
  return c.text('LandedNG API Worker', 404);
});

app.onError((err, c) => {
  console.error('Unhandled Worker error:', err);
  return c.json({ error: 'Internal server error' }, 500);
});

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runAutomatedAlertSweep(env.DB, env));
  },
};
