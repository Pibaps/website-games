import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { generateRoute } from './routes/generate.js';
import { publishRoute } from './routes/publish.js';
import { cartridgeRoute, catalogRoute } from './routes/catalog.js';
import { logsRoute } from './routes/logs.js';
import { recordDebugLog } from './logger.js';
import { isGitHubConfigured } from './storage/github-store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

export const app = new Hono();

app.use(
  '*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  })
);

// Middleware de log HTTP automatique (hors /api/logs pour éviter le bruit récursif)
app.use('*', async (c, next) => {
  const start = Date.now();
  await next();
  if (!c.req.path.startsWith('/api/logs')) {
    recordDebugLog({
      source: 'SERVER',
      level: c.res.status >= 400 ? 'WARN' : 'INFO',
      event: `${c.req.method} ${c.req.path} -> HTTP ${c.res.status} (${Date.now() - start}ms)`,
      url: c.req.query('url') || undefined,
    });
  }
});

app.get('/api/health', (c) => {
  return c.json({
    status: 'ok',
    service: 'webarcade-proxy',
    githubConfigured: isGitHubConfigured(),
    providers: {
      openrouter: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
      gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
      openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
      anthropic: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    },
  });
});

app.route('/api/generate', generateRoute);
app.route('/api/publish', publishRoute);
app.route('/api/catalog', catalogRoute);
app.route('/api/cartridge', cartridgeRoute);
app.route('/api/logs', logsRoute);

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() ===
    fileURLToPath(import.meta.url).toLowerCase();

if (isMain) {
  const port = Number(process.env.PORT) || 3847;
  serve({ fetch: app.fetch, port }, (info) => {
    console.log(`🎮 [WebArcade Server] Micro-Proxy actif sur http://localhost:${info.port}`);
  });
}
