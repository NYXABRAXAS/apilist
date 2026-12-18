import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { config } from './config.js';
import { pool } from './db.js';
import { runMigrations } from './migrate.js';
import { seed } from './seed.js';
import { authenticate } from './auth.js';
import authRoutes from './routes/auth.js';
import apiRoutes from './routes/apis.js';
import excelRoutes from './routes/excel.js';
import { dashboard, activity, users, settings, webhook } from './routes/misc.js';
import { startAutoSync, stopAutoSync } from './sync/googleSheet.js';
import { scheduleBackups } from './backup.js';

// Express 4 does not catch rejected promises from async handlers: wrap every route.
function wrapAsync(router) {
  for (const l of router.stack) {
    if (l.route) {
      for (const s of l.route.stack) {
        const fn = s.handle;
        if (fn.length <= 3) s.handle = (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
      }
    } else if (l.handle?.stack) wrapAsync(l.handle);
  }
}

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(compression());
app.use(cors({ origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',') }));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: false }));

app.get('/api/health', async (req, res) => {
  try { await pool.query('SELECT 1'); res.json({ ok: true, time: new Date().toISOString() }); } catch (e) { res.status(503).json({ ok: false, error: e.message }); }
});
app.use('/api/auth', authRoutes);
app.use('/api/webhook', webhook);
app.use('/api/apis', authenticate, apiRoutes);
app.use('/api/excel', authenticate, excelRoutes);
app.use('/api/dashboard', authenticate, dashboard);
app.use('/api/activity', authenticate, activity);
app.use('/api/users', authenticate, users);
app.use('/api/settings', authenticate, settings);
for (const r of [authRoutes, apiRoutes, excelRoutes, dashboard, activity, users, settings, webhook]) wrapAsync(r);

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Serve the built React app (single deployment).
if (fs.existsSync(config.clientDist)) {
  app.use(express.static(config.clientDist, { maxAge: '1h', index: false }));
  app.get('*', (req, res) => res.sendFile(path.join(config.clientDist, 'index.html')));
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[error]', req.method, req.originalUrl, err);
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large' });
  if (err.name === 'MulterError') return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File is larger than 10 MB' : err.message });
  res.status(err.status || 500).json({ error: err.expose ? err.message : 'Something went wrong on the server. Please try again.' });
});

async function main() {
  await runMigrations();
  await seed();
  const server = app.listen(config.port, () => console.log(`[server] StratoNext API Tracker on http://localhost:${config.port}`));
  if (process.env.DISABLE_SHEET_SYNC !== 'true') startAutoSync();
  if (process.env.DISABLE_BACKUPS !== 'true') scheduleBackups();
  const shutdown = () => { stopAutoSync(); server.close(() => pool.end().then(() => process.exit(0))); };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((e) => { console.error('[server] failed to start', e); process.exit(1); });

export default app;
