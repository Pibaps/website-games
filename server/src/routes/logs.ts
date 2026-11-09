import { Hono } from 'hono';
import { clearDebugLogs, getRecentLogs, recordDebugLog } from '../logger.js';

export const logsRoute = new Hono();

logsRoute.get('/', (c) => {
  const limit = Number(c.req.query('limit') || 100);
  return c.json({
    ok: true,
    logs: getRecentLogs(limit),
  });
});

logsRoute.post('/', async (c) => {
  try {
    const body = await c.req.json();
    const entries = Array.isArray(body?.entries) ? body.entries : [body];
    for (const item of entries) {
      if (item && item.event) {
        recordDebugLog({
          timestamp: item.timestamp,
          source: item.source || 'EXT:CONTENT',
          level: item.level || 'INFO',
          event: String(item.event),
          details: item.details,
          url: item.url,
        });
      }
    }
    return c.json({ ok: true });
  } catch (err: any) {
    return c.json({ ok: false, error: err?.message }, 400);
  }
});

logsRoute.delete('/', (c) => {
  clearDebugLogs();
  return c.json({ ok: true });
});
