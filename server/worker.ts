import { Hono } from 'hono';
import type { Env } from './env.ts';
import { apiRouter } from './routes/api.ts';
import { runAutomatedAlertSweep } from './services/whatsappQueue.ts';

const app = new Hono<{ Bindings: Env }>();

app.route('/api', apiRouter);

app.notFound((c) => {
  if (c.req.path.startsWith('/api')) {
    return c.json({ error: 'Not found' }, 404);
  }
  return c.text('RawCost API Worker', 404);
});

app.onError((_err, c) => {
  return c.json({ error: 'Internal server error' }, 500);
});

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runAutomatedAlertSweep(env.DB, env));
  },
};
