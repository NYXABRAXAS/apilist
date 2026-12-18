import crypto from 'node:crypto';
import { COLUMNS, COL_BY_KEY, DATA_KEYS, sameValue } from './columns.js';

export const newBatchId = (prefix) => `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;

export const todayIso = () => {
  // Local date of the server's configured timezone (TZ env), not UTC.
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Portal-only convenience: fill completion / start dates automatically when a
 * status moves to Completed / In Progress and the matching date is empty.
 * Dates the user typed in the same request always win.
 */
export function applyAutoDates(current, changes) {
  const out = { ...changes };
  const merged = { ...current, ...changes };
  const today = todayIso();
  const rules = [
    { status: 'status', done: 'complete_date' },
    { status: 'mobile_status', done: 'mobile_complete_date', start: 'mobile_start_date' },
    { status: 'web_status', done: 'web_complete_date', start: 'web_start_date' },
    { status: 'deployment_status', done: 'deployment_date' },
  ];
  for (const r of rules) {
    if (!(r.status in changes) || sameValue(changes[r.status], current[r.status])) continue;
    const st = changes[r.status];
    if (st === 'Completed' && !merged[r.done] && !(r.done in changes && changes[r.done])) out[r.done] = today;
    if (r.start && (st === 'In Progress' || st === 'Completed') && !merged[r.start]) out[r.start] = today;
  }
  return out;
}

/**
 * Update one API row with `changes` and write one activity-log entry per changed field.
 * Returns { updated: boolean, row, changed: [keys] }.
 */
export async function updateApi(client, current, changes, { user, source = 'PORTAL', batchId = null, remarks = null, markSheetDirty = true, sheetSnapshot } = {}) {
  const changed = [];
  for (const key of DATA_KEYS) {
    if (!(key in changes)) continue;
    if (!sameValue(changes[key], current[key])) changed.push(key);
  }
  if (!changed.length && sheetSnapshot === undefined) return { updated: false, row: current, changed };

  const sets = [];
  const vals = [];
  for (const key of changed) { vals.push(changes[key] ?? null); sets.push(`${key}=$${vals.length}`); }
  if (changed.length) {
    vals.push(user?.full_name || user?.username || source);
    sets.push(`updated_by=$${vals.length}`, 'updated_at=NOW()', 'version=version+1');
    if (markSheetDirty) sets.push('sheet_dirty=TRUE');
  }
  if (sheetSnapshot !== undefined) { vals.push(sheetSnapshot ? JSON.stringify(sheetSnapshot) : null); sets.push(`sheet_snapshot=$${vals.length}`); }
  vals.push(current.id);
  const { rows } = await client.query(`UPDATE apis SET ${sets.join(', ')} WHERE id=$${vals.length} RETURNING *`, vals);
  const row = rows[0];

  for (const key of changed) {
    await logActivity(client, {
      api: row, action: 'UPDATE', field: key, oldValue: current[key], newValue: changes[key],
      source, batchId, remarks, user,
    });
  }
  return { updated: changed.length > 0, row, changed };
}

export async function insertApi(client, record, { user, source = 'PORTAL', batchId = null, remarks = null, markSheetDirty = true, sheetSnapshot = null } = {}) {
  let apiNo = record.api_no;
  if (!apiNo) {
    const { rows } = await client.query('SELECT COALESCE(MAX(api_no),0)+1 AS n FROM apis');
    apiNo = rows[0].n;
  }
  const cols = ['api_no', ...DATA_KEYS, 'created_by', 'updated_by', 'sheet_dirty', 'sheet_snapshot'];
  const who = user?.full_name || user?.username || source;
  const vals = [apiNo, ...DATA_KEYS.map((k) => record[k] ?? null), who, who, markSheetDirty, sheetSnapshot ? JSON.stringify(sheetSnapshot) : null];
  const { rows } = await client.query(
    `INSERT INTO apis (${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`,
    vals,
  );
  await logActivity(client, { api: rows[0], action: 'CREATE', source, batchId, remarks, user, newValue: rows[0].status });
  return rows[0];
}

export async function logActivity(client, { api, action, field = null, oldValue = null, newValue = null, source = 'PORTAL', batchId = null, remarks = null, user = null }) {
  await client.query(
    `INSERT INTO activity_logs (api_id, api_no, api_name, action, field, field_label, old_value, new_value, source, batch_id, remarks, user_id, user_name)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [
      api?.id ?? null, api?.api_no ?? null, api?.api_name ?? null, action, field,
      field ? COL_BY_KEY[field]?.label || field : null,
      oldValue === undefined || oldValue === null ? null : String(oldValue),
      newValue === undefined || newValue === null ? null : String(newValue),
      source, batchId, remarks, user?.id && Number.isInteger(user.id) ? user.id : null,
      user?.full_name || user?.username || (source === 'GOOGLE_SHEET' ? 'Google Sheet' : source),
    ],
  );
}

/** Find an existing record: first by API ID (#), then by API Name + Category (case-insensitive). */
export function buildMatcher(existingRows) {
  const byNo = new Map();
  const byKey = new Map();
  for (const r of existingRows) {
    byNo.set(r.api_no, r);
    byKey.set(nameKey(r), r);
  }
  return (rec) => {
    if (rec.api_no && byNo.has(rec.api_no)) {
      const r = byNo.get(rec.api_no);
      return { row: r, by: 'API ID' };
    }
    const r = byKey.get(nameKey(rec));
    return r ? { row: r, by: 'API Name + Category' } : null;
  };
}
export const nameKey = (r) => `${(r.api_name || '').trim().toLowerCase()}|${(r.category || '').trim().toLowerCase()}`;

export const HEADERS = COLUMNS.map((c) => c.header);
