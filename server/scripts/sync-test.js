/**
 * Two-way Google Sheet sync test against an in-memory mock of the Apps Script web app
 * (same doGet/doPost contract as google-apps-script/Code.gs). Uses a throw-away database.
 * Usage: node server/scripts/sync-test.js
 */
import http from 'node:http';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const TEST_DB = 'stratonext_api_tracker_synctest';
const DB_URL = `postgres://postgres:postgres@localhost:5432/${TEST_DB}`;
const PORT = 4198, MOCK = 4197, SECRET = 'mock-secret';
const BASE = `http://localhost:${PORT}/api`;
let passed = 0, failed = 0;
const ok = (c, m) => { c ? passed++ : failed++; console.log(`  ${c ? '✔' : '✘'} ${m}`); };

// ---- mock spreadsheet ----
let sheet = null; // { headers, rows }
let mis = null;
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    const send = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
    if (req.method === 'GET') return send({ ok: true, headers: sheet.headers, rows: sheet.rows });
    const b = JSON.parse(body);
    if (b.secret !== SECRET) return send({ ok: false, error: 'Bad secret' });
    let updated = 0, appended = 0;
    for (const vals of b.rows) {
      let i = sheet.rows.findIndex((r) => String(r[0]) === String(vals[0]));
      // same as Code.gs: a row without "#" is matched by API Name + Category
      if (i < 0) i = sheet.rows.findIndex((r) => r[0] === '' && `${r[1]}|${r[2]}`.toLowerCase() === `${vals[1]}|${vals[2]}`.toLowerCase());
      const row = vals.map((v) => (v === null ? '' : String(v)));
      if (i >= 0) { sheet.rows[i] = row; updated++; } else { sheet.rows.push(row); appended++; }
    }
    let deleted = 0;
    for (const n of b.deletes || []) { const i = sheet.rows.findIndex((r) => String(r[0]) === String(n)); if (i >= 0) { sheet.rows.splice(i, 1); deleted++; } }
    mis = b.mis;
    send({ ok: true, updated, appended, deleted });
  });
});

const call = async (method, url, token, body) => {
  const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json() };
};
const rowOf = (name) => sheet.rows.find((r) => r[1] === name);

async function main() {
  const admin = new pg.Client({ connectionString: 'postgres://postgres:postgres@localhost:5432/postgres' });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${TEST_DB}`);
  await admin.end();
  await new Promise((r) => mock.listen(MOCK, r));

  const server = spawn(process.execPath, [path.join(ROOT, 'server/src/index.js')], {
    env: { ...process.env, PORT: String(PORT), DATABASE_URL: DB_URL, AUTH_REQUIRED: 'true', DISABLE_SHEET_SYNC: 'true', DISABLE_BACKUPS: 'true', JWT_SECRET: 'x',
      GOOGLE_APPS_SCRIPT_URL: `http://localhost:${MOCK}/exec`, SHEET_SYNC_SECRET: SECRET, ADMIN_PASSWORD: 'Admin@123' },
    stdio: 'ignore',
  });
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* */ } await new Promise((r) => setTimeout(r, 500)); }
    const db = new pg.Client({ connectionString: DB_URL });
    await db.connect();
    await db.query('UPDATE users SET must_change_password=FALSE');
    const token = (await call('POST', '/auth/login', null, { username: 'admin', password: 'Admin@123' })).data.token;

    // Build the mock sheet = what the portal holds (like the real sheet today)
    const { rows } = await db.query('SELECT * FROM apis ORDER BY api_no');
    const keys = ['api_no', 'api_name', 'category', 'phase', 'developer', 'status', 'deadline_date', 'complete_date', 'remarks', 'mobile_owner', 'mobile_status', 'mobile_start_date', 'mobile_complete_date', 'web_owner', 'web_status', 'web_start_date', 'web_complete_date', 'deployment_owner', 'deployment_status', 'deployment_date'];
    sheet = {
      headers: ['#', 'API Name', 'Category', 'Phase', "Api's", 'Status', 'Deadline Date', 'Complete Date', 'Remarks', 'Mobile Integration', 'Mobile Integration Status', 'Mobile Integration Start Date', 'Mobile Integration Complete Date', 'Web Integration', 'Web Integration Status', 'Web Integration Start Date', 'Web Integration Complete Date', 'Deployment', 'Status', 'Deployment Date'],
      rows: rows.map((r) => keys.map((k) => (r[k] === null ? '' : String(r[k])))),
    };

    console.log('\n▶ Initial pull (sheet identical to portal)');
    let p = (await call('POST', '/settings/sync/pull', token)).data;
    ok(p.added === 0 && p.updated === 0, `no changes: added=${p.added} updated=${p.updated}`);

    console.log('\n▶ Sheet → Portal');
    rowOf('Bureau')[5] = 'In Progress';
    rowOf('Bureau')[8] = 'Edited in Google Sheet';
    sheet.rows.push(['', 'Sheet Added API', 'OTHERS', 'Phase 3', 'Faiz', 'Pending', '2027-02-01', '', '', '', '', '', '', '', '', '', '', '', 'Pending', '']);
    p = (await call('POST', '/settings/sync/pull', token)).data;
    ok(p.updated === 1 && p.added === 1, `pull: updated=${p.updated} added=${p.added}`);
    const { rows: [bureau] } = await db.query(`SELECT * FROM apis WHERE api_name='Bureau'`);
    ok(bureau.status === 'In Progress' && bureau.remarks === 'Edited in Google Sheet', `portal shows Bureau = ${bureau.status} / "${bureau.remarks}"`);
    ok(rowOf('Sheet Added API')[0] === '75', `new sheet row got API ID # ${rowOf('Sheet Added API')[0]} written back to the sheet`);
    const { rows: [logRow] } = await db.query(`SELECT * FROM activity_logs WHERE api_name='Bureau' AND field='status' ORDER BY id DESC LIMIT 1`);
    ok(logRow?.source === 'GOOGLE_SHEET', `audit log source = ${logRow?.source}`);

    console.log('\n▶ Portal → Sheet');
    const { rows: [crif] } = await db.query(`SELECT * FROM apis WHERE api_name='CRIF'`);
    await call('PUT', `/apis/${crif.id}`, token, { version: crif.version, status: 'Completed', complete_date: '2026-12-15' });
    await new Promise((r) => setTimeout(r, 2500)); // debounced push
    ok(rowOf('CRIF')[5] === 'Completed' && rowOf('CRIF')[7] === '2026-12-15', `sheet row CRIF = ${rowOf('CRIF')[5]}, complete ${rowOf('CRIF')[7]}`);
    ok(mis && mis.cards.totalApis === 73, `MIS tab payload refreshed (total ${mis?.cards.totalApis})`);

    console.log('\n▶ Both sides edit the same API, different fields (3-way merge)');
    const { rows: [dedupe] } = await db.query(`SELECT * FROM apis WHERE api_name='Dedupe'`);
    // portal edit while push is unavailable -> simulate by editing DB-side via API, then sheet edits another field before push
    mock.close();
    await call('PUT', `/apis/${dedupe.id}`, token, { version: dedupe.version, web_status: 'In Progress' });
    await new Promise((r) => setTimeout(r, 2500)); // push fails (mock down)
    await new Promise((r) => mock.listen(MOCK, r));
    rowOf('Dedupe')[8] = 'Sheet remark';
    p = (await call('POST', '/settings/sync/pull', token)).data;
    const { rows: [dd] } = await db.query(`SELECT * FROM apis WHERE api_name='Dedupe'`);
    ok(dd.web_status === 'In Progress' && dd.remarks === 'Sheet remark', `portal kept its web_status (${dd.web_status}) and took the sheet remark ("${dd.remarks}")`);
    ok(rowOf('Dedupe')[14] === 'In Progress' && rowOf('Dedupe')[8] === 'Sheet remark', `sheet now has both: web=${rowOf('Dedupe')[14]}, remark="${rowOf('Dedupe')[8]}"`);

    console.log('\n▶ Webhook');
    ok((await call('POST', '/webhook/sheet-changed', null, { secret: 'wrong' })).status === 401, 'webhook rejects bad secret');
    ok((await call('POST', '/webhook/sheet-changed', null, { secret: SECRET })).data.queued === true, 'webhook with secret queues a pull');

    console.log('\n▶ Row removed from sheet is not deleted from portal');
    sheet.rows = sheet.rows.filter((r) => r[1] !== 'Get SysDate');
    await call('POST', '/settings/sync/pull', token);
    const { rows: [gs] } = await db.query(`SELECT is_deleted FROM apis WHERE api_name='Get SysDate'`);
    ok(gs.is_deleted === false && !!rowOf('Get SysDate'), 'portal kept it and wrote it back to the sheet');
    await db.end();
  } finally {
    server.kill();
    mock.close();
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
