import fs from 'node:fs';
import path from 'node:path';
import { query } from './db.js';
import { config } from './config.js';

const TABLES = ['apis', 'activity_logs', 'import_history', 'export_history', 'sync_log', 'settings', 'master_values'];
const KEEP = 30;

/** JSON snapshot of all business tables (users are included without password hashes). */
export async function createBackup(reason = 'AUTO', { returnData = false } = {}) {
  const data = { createdAt: new Date().toISOString(), reason, tables: {} };
  for (const t of TABLES) {
    const { rows } = await query(`SELECT * FROM ${t}`);
    data.tables[t] = t === 'settings' ? rows.filter((r) => r.key !== 'sync_secret') : rows;
  }
  const { rows: users } = await query('SELECT id, username, full_name, email, role, owner_name, is_active, created_at FROM users');
  data.tables.users = users;
  const file = `stratonext-backup-${data.createdAt.replace(/[:.]/g, '-')}.json`;
  if (returnData) return { file, data, apis: data.tables.apis.length };
  fs.mkdirSync(config.backupDir, { recursive: true });
  fs.writeFileSync(path.join(config.backupDir, file), JSON.stringify(data));
  // keep the newest KEEP files
  const files = listBackups();
  for (const f of files.slice(KEEP)) fs.rmSync(path.join(config.backupDir, f.file), { force: true });
  return { file, apis: data.tables.apis.length };
}

export function listBackups() {
  if (!fs.existsSync(config.backupDir)) return [];
  return fs.readdirSync(config.backupDir)
    .filter((f) => f.startsWith('stratonext-backup-') && f.endsWith('.json'))
    .map((f) => ({ file: f, size: fs.statSync(path.join(config.backupDir, f)).size, at: fs.statSync(path.join(config.backupDir, f)).mtime }))
    .sort((a, b) => b.at - a.at);
}

/** Daily automatic backup (plus one shortly after start). */
export function scheduleBackups() {
  const run = () => createBackup('AUTO').catch((e) => console.warn('[backup] failed:', e.message));
  setTimeout(run, 60 * 1000);
  setInterval(run, 24 * 60 * 60 * 1000);
}
