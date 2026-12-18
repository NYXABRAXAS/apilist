import crypto from 'node:crypto';
import { query } from './db.js';
import { config } from './config.js';

const DEFAULTS = {
  google_sheet_id: '1tszsuI52h__DyiXXoNvRE39dLpk-8899DvkJJv5ZefA',
  google_sheet_gid: '0',
  apps_script_url: '',
  sync_secret: '',
  sync_enabled: 'true',
  auto_pull_minutes: '1',
  sheet_date_order: 'MDY',
  last_sync_at: '',
  last_pull_at: '',
  last_push_at: '',
  last_excel_import_at: '',
  last_excel_export_at: '',
  project_name: 'StratoNext – Tractor Loan',
};

const ENV_OVERRIDES = () => ({
  google_sheet_id: config.googleSheetId,
  google_sheet_gid: config.googleSheetId ? config.googleSheetGid : '',
  apps_script_url: config.appsScriptUrl,
  sync_secret: config.sheetSyncSecret,
});

export async function getSettings() {
  const { rows } = await query('SELECT key, value FROM settings');
  const s = { ...DEFAULTS };
  for (const r of rows) s[r.key] = r.value ?? '';
  for (const [k, v] of Object.entries(ENV_OVERRIDES())) if (v) s[k] = v;
  return s;
}

export async function setSetting(key, value) {
  await query(
    `INSERT INTO settings (key, value, updated_at) VALUES ($1,$2,NOW())
     ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=NOW()`,
    [key, value == null ? '' : String(value)],
  );
}

export async function ensureSyncSecret() {
  const s = await getSettings();
  if (!s.sync_secret) await setSetting('sync_secret', crypto.randomBytes(18).toString('base64url'));
}

export const envLocked = () => Object.entries(ENV_OVERRIDES()).filter(([, v]) => v).map(([k]) => k);
