/**
 * Two-way Google Sheet sync.
 *
 *  Sheet -> Portal (PULL): reads the sheet (Apps Script web app if configured, otherwise the
 *    public CSV export of the link-shared sheet), and does a field-level 3-way merge using the
 *    per-record `sheet_snapshot` (the values last seen in / written to the sheet):
 *      - a field that changed in the sheet since the snapshot is applied to the portal;
 *      - a field changed only in the portal is kept and pushed back to the sheet.
 *  Portal -> Sheet (PUSH): every portal edit / Excel import marks the row `sheet_dirty`, and a
 *    debounced push sends those rows to the Apps Script web app, which upserts them by "#".
 *    The push also refreshes an "MIS Report" tab in the same spreadsheet.
 */
import { pool, query } from '../db.js';
import { COLUMNS, DATA_KEYS, mapHeaderRow, normalizeRow, sameValue, pickFields, FIELD_KEYS } from '../columns.js';
import { buildMatcher, insertApi, updateApi, newBatchId } from '../apiService.js';
import { getSettings, setSetting } from '../settings.js';
import { computeMis } from '../stats.js';

const LOCK_KEY = 7342001;
const SYSTEM_USER = { id: null, full_name: 'Google Sheet', username: 'google-sheet' };
let pushTimer = null;
let pullTimer = null;
let running = false;

export const state = { lastError: null, lastPull: null, lastPush: null };

// ---------- reading the sheet --------------------------------------------------------
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, { redirect: 'follow', ...options, signal: AbortSignal.timeout(30000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} from Google: ${text.slice(0, 200)}`);
  try { return JSON.parse(text); } catch {
    throw new Error('Apps Script did not return JSON. Check the web app is deployed with access "Anyone" and the URL ends with /exec.');
  }
}

/** Returns { headers: [...], rows: [[...]], dateOrder, via } */
export async function readSheet(settings) {
  if (settings.apps_script_url) {
    const u = new URL(settings.apps_script_url);
    u.searchParams.set('action', 'read');
    u.searchParams.set('secret', settings.sync_secret);
    const data = await fetchJson(u.toString());
    if (!data.ok) throw new Error(`Apps Script error: ${data.error || 'unknown'}`);
    return { headers: data.headers, rows: data.rows, dateOrder: 'MDY', via: 'Apps Script' };
  }
  if (!settings.google_sheet_id) throw new Error('Google Sheet ID is not configured.');
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(settings.google_sheet_id)}/export?format=csv&gid=${encodeURIComponent(settings.google_sheet_gid || '0')}`;
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(30000) });
  const text = await res.text();
  if (!res.ok || /^\s*<(!doctype|html)/i.test(text)) {
    throw new Error('Could not read the Google Sheet. Share it as "Anyone with the link can view", or configure the Apps Script URL.');
  }
  const all = parseCsv(text);
  return { headers: all[0] || [], rows: all.slice(1), dateOrder: settings.sheet_date_order || 'MDY', via: 'CSV export' };
}

function sheetRowsToRecords(sheet) {
  const mapped = mapHeaderRow(sheet.headers);
  if (mapped.errors.length) throw new Error(`Google Sheet header problem: ${mapped.errors.join(' ')}`);
  const out = [];
  sheet.rows.forEach((cells, i) => {
    const raw = {};
    let any = false;
    for (const col of COLUMNS) {
      const v = cells[mapped.index[col.key]];
      raw[col.key] = v === '' ? null : v;
      if (v !== null && v !== undefined && String(v).trim() !== '') any = true;
    }
    if (!any) return;
    const { record, errors } = normalizeRow(raw, { slashOrder: sheet.dateOrder });
    out.push({ sheetRow: i + 2, record, errors });
  });
  return out;
}

// ---------- pull ----------------------------------------------------------------------
export async function pull(trigger = 'MANUAL') {
  const settings = await getSettings();
  const client = await pool.connect();
  const result = { added: 0, updated: 0, unchanged: 0, skipped: 0, warnings: [], via: null };
  try {
    const { rows: lk } = await client.query('SELECT pg_try_advisory_lock($1) AS ok', [LOCK_KEY]);
    if (!lk[0].ok) return { ...result, status: 'SKIPPED', message: 'Another sync is already running' };
    try {
      const sheet = await readSheet(settings);
      result.via = sheet.via;
      const records = sheetRowsToRecords(sheet);
      const batchId = newBatchId('GS');
      await client.query('BEGIN');
      const { rows: existing } = await client.query('SELECT * FROM apis FOR UPDATE');
      const live = existing.filter((r) => !r.is_deleted);
      const match = buildMatcher(live);
      const deletedNos = new Set(existing.filter((r) => r.is_deleted).map((r) => r.api_no));
      const seen = new Set();

      for (const { sheetRow, record, errors } of records) {
        const blocking = errors.filter((e) => e.field === 'api_name' || e.field === 'api_no');
        if (blocking.length) { result.skipped++; result.warnings.push(`Sheet row ${sheetRow}: ${blocking.map((e) => e.message).join('; ')}`); continue; }
        const badDates = new Set(errors.map((e) => e.field));
        for (const e of errors) result.warnings.push(`Sheet row ${sheetRow}: ${e.message} (kept portal value)`);
        if (record.api_no && deletedNos.has(record.api_no)) { result.skipped++; continue; }

        const m = match(record);
        const snapshotNow = pickFields(record);
        if (!m) {
          if (record.api_no && existing.some((r) => r.api_no === record.api_no)) { result.skipped++; continue; }
          const row = await insertApi(client, record, { user: SYSTEM_USER, source: 'GOOGLE_SHEET', batchId, remarks: `Added from Google Sheet row ${sheetRow}`, markSheetDirty: !record.api_no, sheetSnapshot: snapshotNow });
          seen.add(row.id);
          result.added++;
          continue;
        }
        const cur = m.row;
        seen.add(cur.id);
        const base = cur.sheet_snapshot;
        const changes = {};
        for (const k of DATA_KEYS) {
          if (badDates.has(k)) continue;
          const sheetChanged = base ? !sameValue(record[k], base[k]) : true;
          if (sheetChanged && !sameValue(record[k], cur[k])) changes[k] = record[k];
        }
        const merged = { ...cur, ...changes };
        const stillDiffers = FIELD_KEYS.some((k) => k !== 'api_no' && !badDates.has(k) && !sameValue(merged[k], record[k]))
          || (!record.api_no);
        const res = await updateApi(client, cur, changes, {
          user: SYSTEM_USER, source: 'GOOGLE_SHEET', batchId, remarks: `Edited in Google Sheet (row ${sheetRow})`,
          markSheetDirty: false, sheetSnapshot: snapshotNow,
        });
        await client.query('UPDATE apis SET sheet_dirty=$1 WHERE id=$2', [stillDiffers || (cur.sheet_dirty && stillDiffers), cur.id]);
        if (res.updated) result.updated++; else result.unchanged++;
      }
      // Portal rows that are not in the sheet yet -> push them (never delete from the portal).
      for (const r of live) {
        if (!seen.has(r.id)) await client.query('UPDATE apis SET sheet_dirty=TRUE, sheet_snapshot=NULL WHERE id=$1', [r.id]);
      }
      await client.query('COMMIT');
      const now = new Date().toISOString();
      await setSetting('last_pull_at', now);
      await setSetting('last_sync_at', now);
      await query(`INSERT INTO sync_log (direction, trigger, status, added, updated, message) VALUES ('PULL',$1,'SUCCESS',$2,$3,$4)`,
        [trigger, result.added, result.updated, `${sheet.via}: ${records.length} rows read${result.warnings.length ? `; ${result.warnings.length} warning(s): ${result.warnings.slice(0, 5).join(' | ')}` : ''}`]);
      state.lastPull = { at: now, ...result };
      state.lastError = null;
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => {});
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    state.lastError = { at: new Date().toISOString(), direction: 'PULL', message: err.message };
    await query(`INSERT INTO sync_log (direction, trigger, status, message) VALUES ('PULL',$1,'FAILED',$2)`, [trigger, err.message]).catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  // Anything the portal has that the sheet doesn't -> push now.
  if (settings.apps_script_url) await push('AFTER_PULL').catch(() => {});
  return { ...result, status: 'SUCCESS' };
}

// ---------- push ----------------------------------------------------------------------
async function misPayload() {
  const { rows } = await query('SELECT * FROM apis WHERE is_deleted=FALSE ORDER BY api_no');
  const mis = computeMis(rows);
  return {
    generatedAt: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
    cards: mis.cards,
    kpis: mis.kpis,
    phase: mis.phaseProgress.map((p) => [p.name, p.total, p.completed, p.inProgress, p.pending, p.blocked, p.overdue, `${p.completionPct}%`]),
    category: mis.categoryProgress.map((p) => [p.name, p.total, p.completed, p.inProgress, p.pending, p.blocked, p.overdue, `${p.completionPct}%`]),
    developer: mis.developerProgress.map((p) => [p.name, p.total, p.completed, p.inProgress, p.pending, p.blocked, p.overdue, `${p.completionPct}%`]),
    owners: mis.ownerWorkload.map((o) => [o.name, o.api.total, o.api.completed, o.mobile.total, o.mobile.completed, o.web.total, o.web.completed, o.deployment.total, o.deployment.completed, o.overdue]),
    overdue: mis.overdueList.map((o) => [o.api_no, o.api_name, o.developer, o.deadline_date, o.status]),
  };
}

export async function push(trigger = 'MANUAL') {
  const settings = await getSettings();
  if (!settings.apps_script_url) {
    return { status: 'SKIPPED', pushed: 0, message: 'Apps Script URL not configured — portal changes are not written to the Google Sheet yet.' };
  }
  const { rows: dirty } = await query('SELECT * FROM apis WHERE sheet_dirty=TRUE AND is_deleted=FALSE ORDER BY api_no');
  const { rows: deleted } = await query('SELECT id, api_no FROM apis WHERE is_deleted=TRUE AND sheet_snapshot IS NOT NULL');
  try {
    const payload = {
      secret: settings.sync_secret,
      action: 'upsert',
      headers: COLUMNS.map((c) => c.header),
      dateColumns: COLUMNS.map((c, i) => (c.type === 'date' ? i : -1)).filter((i) => i >= 0),
      rows: dirty.map((r) => COLUMNS.map((c) => r[c.key] ?? '')),
      deletes: deleted.map((r) => r.api_no),
      mis: await misPayload(),
    };
    const data = await fetchJson(settings.apps_script_url, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload),
    });
    if (!data.ok) throw new Error(`Apps Script error: ${data.error || 'unknown'}`);
    for (const r of dirty) {
      await query('UPDATE apis SET sheet_dirty=FALSE, sheet_snapshot=$1 WHERE id=$2 AND version=$3',
        [JSON.stringify(pickFields(r)), r.id, r.version]);
    }
    for (const r of deleted) await query('UPDATE apis SET sheet_snapshot=NULL WHERE id=$1', [r.id]);
    const now = new Date().toISOString();
    await setSetting('last_push_at', now);
    await setSetting('last_sync_at', now);
    await query(`INSERT INTO sync_log (direction, trigger, status, pushed, message) VALUES ('PUSH',$1,'SUCCESS',$2,$3)`,
      [trigger, dirty.length, `Upserted ${data.updated ?? 0} / appended ${data.appended ?? 0} / deleted ${data.deleted ?? 0} row(s); MIS tab refreshed`]);
    state.lastPush = { at: now, pushed: dirty.length };
    return { status: 'SUCCESS', pushed: dirty.length, ...data };
  } catch (err) {
    state.lastError = { at: new Date().toISOString(), direction: 'PUSH', message: err.message };
    await query(`INSERT INTO sync_log (direction, trigger, status, message) VALUES ('PUSH',$1,'FAILED',$2)`, [trigger, err.message]).catch(() => {});
    throw err;
  }
}

/** Call after any portal-side change; pushes shortly after (batched). */
export function schedulePush() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { push('EDIT').catch((e) => console.warn('[sync] push failed:', e.message)); }, 1500);
}

export async function startAutoSync() {
  const tick = async () => {
    try {
      const s = await getSettings();
      const minutes = Math.max(0.5, Number(s.auto_pull_minutes) || 1);
      if (s.sync_enabled === 'true' && !running) {
        running = true;
        try { await pull('AUTO'); } catch (e) { console.warn('[sync] auto pull failed:', e.message); } finally { running = false; }
      }
      pullTimer = setTimeout(tick, minutes * 60 * 1000);
    } catch (e) {
      console.warn('[sync] scheduler error:', e.message);
      pullTimer = setTimeout(tick, 60 * 1000);
    }
  };
  pullTimer = setTimeout(tick, 5000);
}

export function stopAutoSync() { clearTimeout(pullTimer); clearTimeout(pushTimer); }
