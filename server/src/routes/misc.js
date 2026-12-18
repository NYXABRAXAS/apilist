import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db.js';
import { ROLES, requireRole, can } from '../auth.js';
import { computeDashboard, computeMis } from '../stats.js';
import { getSettings, setSetting, envLocked } from '../settings.js';
import { pull, push, state as syncState } from '../sync/googleSheet.js';
import { createBackup, listBackups } from '../backup.js';

// ---------------- dashboard + MIS ----------------
export const dashboard = Router();
dashboard.get('/', async (req, res) => {
  const { rows } = await query('SELECT * FROM apis WHERE is_deleted=FALSE ORDER BY api_no');
  const s = await getSettings();
  res.json({ ...computeDashboard(rows), lastSyncAt: s.last_sync_at || null, projectName: s.project_name });
});
dashboard.get('/mis', async (req, res) => {
  const { rows } = await query('SELECT * FROM apis WHERE is_deleted=FALSE ORDER BY api_no');
  const { rows: act } = await query('SELECT * FROM activity_logs ORDER BY created_at DESC, id DESC LIMIT 50');
  const s = await getSettings();
  res.json({ ...computeMis(rows, act), lastSyncAt: s.last_sync_at || null, projectName: s.project_name });
});

// ---------------- activity log ----------------
export const activity = Router();
activity.get('/', async (req, res) => {
  const where = ['1=1'];
  const vals = [];
  const add = (sql, v) => { vals.push(v); where.push(sql.replace('?', `$${vals.length}`)); };
  if (req.query.search) add('(api_name ILIKE ? OR user_name ILIKE $X OR remarks ILIKE $X)'.replace(/\$X/g, `$${vals.length + 1}`), `%${req.query.search}%`);
  if (req.query.source) add('source = ?', req.query.source);
  if (req.query.action) add('action = ?', req.query.action);
  if (req.query.user) add('user_name ILIKE ?', `%${req.query.user}%`);
  if (req.query.statusOnly === 'true') where.push(`(field IN ('status','mobile_status','web_status','deployment_status') OR action <> 'UPDATE')`);
  if (req.query.from) add('created_at >= ?::date', req.query.from);
  if (req.query.to) add(`created_at < (?::date + INTERVAL '1 day')`, req.query.to);
  if (req.query.apiId) add('api_id = ?', req.query.apiId);
  const pageSize = Math.min(200, Number(req.query.pageSize) || 50);
  const page = Math.max(1, Number(req.query.page) || 1);
  const w = where.join(' AND ');
  const { rows: c } = await query(`SELECT COUNT(*)::int n FROM activity_logs WHERE ${w}`, vals);
  const { rows } = await query(`SELECT * FROM activity_logs WHERE ${w} ORDER BY created_at DESC, id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`, vals);
  res.json({ total: c[0].n, page, pageSize, items: rows });
});

// ---------------- users (Admin) ----------------
export const users = Router();
users.use(requireRole('ADMIN'));
users.get('/', async (req, res) => {
  const { rows } = await query('SELECT id, username, full_name, email, role, owner_name, is_active, must_change_password, last_login_at, created_at FROM users ORDER BY id');
  res.json({ items: rows, roles: ROLES });
});
const validUser = (b, isNew) => {
  const errs = [];
  if (isNew && !/^[a-zA-Z0-9._-]{3,60}$/.test(b.username || '')) errs.push('Username must be 3-60 letters, numbers, dot, dash or underscore');
  if (!b.full_name?.trim()) errs.push('Full name is required');
  if (b.role && !ROLES.includes(b.role)) errs.push('Invalid role');
  if (isNew && (!b.password || b.password.length < 8)) errs.push('Password must be at least 8 characters');
  if (!isNew && b.password && b.password.length < 8) errs.push('Password must be at least 8 characters');
  return errs;
};
users.post('/', async (req, res) => {
  const b = req.body || {};
  const errs = validUser(b, true);
  if (errs.length) return res.status(400).json({ error: errs.join('; ') });
  try {
    const { rows } = await query(
      `INSERT INTO users (username, full_name, email, role, owner_name, password_hash, must_change_password)
       VALUES ($1,$2,$3,$4,$5,$6,TRUE) RETURNING id`,
      [b.username.trim(), b.full_name.trim(), b.email || null, b.role || 'VIEWER', b.owner_name?.trim() || null, await bcrypt.hash(b.password, 10)],
    );
    res.status(201).json({ id: rows[0].id });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Username already exists' });
    throw e;
  }
});
users.put('/:id', async (req, res) => {
  const b = req.body || {};
  const errs = validUser(b, false);
  if (errs.length) return res.status(400).json({ error: errs.join('; ') });
  if (Number(req.params.id) === req.user.id && (b.role !== 'ADMIN' || b.is_active === false)) {
    return res.status(400).json({ error: 'You cannot remove your own Admin role or deactivate yourself' });
  }
  await query(
    `UPDATE users SET full_name=$1, email=$2, role=$3, owner_name=$4, is_active=$5, updated_at=NOW() WHERE id=$6`,
    [b.full_name.trim(), b.email || null, b.role, b.owner_name?.trim() || null, b.is_active !== false, req.params.id],
  );
  if (b.password) await query('UPDATE users SET password_hash=$1, must_change_password=TRUE WHERE id=$2', [await bcrypt.hash(b.password, 10), req.params.id]);
  res.json({ ok: true });
});

// ---------------- settings + Google Sheet sync ----------------
export const settings = Router();
const PUBLIC_KEYS = ['google_sheet_id', 'google_sheet_gid', 'apps_script_url', 'sync_enabled', 'auto_pull_minutes', 'sheet_date_order', 'project_name'];

settings.get('/', async (req, res) => {
  const s = await getSettings();
  const out = {
    ...Object.fromEntries(PUBLIC_KEYS.map((k) => [k, s[k]])),
    last_sync_at: s.last_sync_at, last_pull_at: s.last_pull_at, last_push_at: s.last_push_at,
    last_excel_import_at: s.last_excel_import_at, last_excel_export_at: s.last_excel_export_at,
    push_enabled: !!s.apps_script_url,
    env_locked: envLocked(),
    sync_state: syncState,
  };
  if (can.manageSettings(req.user)) out.sync_secret = s.sync_secret;
  const { rows: dirty } = await query('SELECT COUNT(*)::int n FROM apis WHERE sheet_dirty=TRUE AND is_deleted=FALSE');
  out.pending_push = dirty[0].n;
  res.json(out);
});

settings.put('/', requireRole('ADMIN'), async (req, res) => {
  const b = req.body || {};
  if (b.apps_script_url && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(b.apps_script_url.trim())) {
    return res.status(400).json({ error: 'Apps Script URL must look like https://script.google.com/macros/s/XXXX/exec' });
  }
  if (b.auto_pull_minutes !== undefined && !(Number(b.auto_pull_minutes) >= 0.5 && Number(b.auto_pull_minutes) <= 1440)) {
    return res.status(400).json({ error: 'Auto sync interval must be between 0.5 and 1440 minutes' });
  }
  if (b.google_sheet_id) {
    const m = String(b.google_sheet_id).match(/\/d\/([\w-]+)/);
    if (m) b.google_sheet_id = m[1];
  }
  for (const k of PUBLIC_KEYS) if (k in b) await setSetting(k, typeof b[k] === 'string' ? b[k].trim() : b[k]);
  res.json({ ok: true });
});

settings.post('/sync/pull', requireRole('ADMIN', 'PROJECT_MANAGER'), async (req, res) => {
  try { res.json(await pull('MANUAL')); } catch (e) { res.status(502).json({ error: e.message }); }
});
settings.post('/sync/push', requireRole('ADMIN', 'PROJECT_MANAGER'), async (req, res) => {
  try {
    if (req.body?.all) await query('UPDATE apis SET sheet_dirty=TRUE WHERE is_deleted=FALSE');
    res.json(await push('MANUAL'));
  } catch (e) { res.status(502).json({ error: e.message }); }
});
settings.get('/sync/log', async (req, res) => {
  const { rows } = await query('SELECT * FROM sync_log ORDER BY created_at DESC LIMIT 100');
  res.json({ items: rows });
});

settings.get('/backups', requireRole('ADMIN'), async (req, res) => res.json({ items: listBackups() }));
settings.post('/backups', requireRole('ADMIN'), async (req, res) => {
  const out = await createBackup('MANUAL');
  await query('INSERT INTO export_history (file_name, export_type, record_count, user_id, user_name) VALUES ($1,$2,$3,$4,$5)',
    [out.file, 'BACKUP', out.apis, req.user.id, req.user.full_name]);
  res.json(out);
});
settings.get('/backups/download', requireRole('ADMIN'), async (req, res) => {
  const out = await createBackup('DOWNLOAD', { returnData: true });
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="${out.file}"`);
  res.send(JSON.stringify(out.data, null, 2));
});

// ---------------- public webhook (Apps Script onEdit -> immediate pull) ----------------
export const webhook = Router();
let webhookTimer = null;
webhook.post('/sheet-changed', async (req, res) => {
  const s = await getSettings();
  const secret = req.body?.secret || req.query.secret;
  if (!s.sync_secret || secret !== s.sync_secret) return res.status(401).json({ ok: false, error: 'Bad secret' });
  clearTimeout(webhookTimer);
  // small debounce: several quick edits in the sheet -> one pull
  webhookTimer = setTimeout(() => pull('WEBHOOK').catch((e) => console.warn('[sync] webhook pull failed:', e.message)), 3000);
  res.json({ ok: true, queued: true });
});
