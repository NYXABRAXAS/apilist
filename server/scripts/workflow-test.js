/**
 * End-to-end workflow test (runs against a throw-away database, never the real one).
 *   1. initial import: all records + all 20 columns equal the source Excel
 *   2. update API status from the portal
 *   3. export to Excel
 *   4. modify a status inside the exported Excel
 *   5. import the modified Excel (preview + confirm)
 *   6. change visible in the portal
 *   7. no duplicates created (re-import adds nothing)
 *   8. activity log captured every change
 *   + role checks (Viewer / Developer) and optimistic locking
 *
 * Usage: node server/scripts/workflow-test.js   (needs local Postgres; TEST_DATABASE_URL to override)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import ExcelJS from 'exceljs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const ADMIN_URL = process.env.TEST_ADMIN_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/postgres';
const TEST_DB = 'stratonext_api_tracker_test';
const DB_URL = process.env.TEST_DATABASE_URL || `postgres://postgres:postgres@localhost:5432/${TEST_DB}`;
const PORT = 4199;
const BASE = `http://localhost:${PORT}/api`;
const SEED = path.join(ROOT, 'data', 'StratoNext Api List.xlsx');

let passed = 0, failed = 0;
const ok = (cond, msg) => { if (cond) { passed++; console.log(`  ✔ ${msg}`); } else { failed++; console.log(`  ✘ ${msg}`); } };
const step = (t) => console.log(`\n▶ ${t}`);

async function http(method, url, { token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(BASE + url, { method, headers, body: payload });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data };
}

const cellVal = (v) => {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object' && v.richText) return v.richText.map((r) => r.text).join('').trim();
  return String(v).trim();
};
async function readSheetRows(buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  const headers = ws.getRow(1).values.slice(1).map((h) => String(h ?? ''));
  const rows = [];
  ws.eachRow((r, n) => { if (n > 1) rows.push(Array.from({ length: 20 }, (_, i) => cellVal(r.getCell(i + 1).value))); });
  return { headers, rows: rows.filter((r) => r.some((x) => x !== null)) };
}

async function main() {
  // fresh test database
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${TEST_DB}`);
  await admin.end();

  const server = spawn(process.execPath, [path.join(ROOT, 'server/src/index.js')], {
    env: { ...process.env, PORT: String(PORT), DATABASE_URL: DB_URL, AUTH_REQUIRED: 'true', DISABLE_SHEET_SYNC: 'true', DISABLE_BACKUPS: 'true', ADMIN_PASSWORD: 'Admin@123', JWT_SECRET: 'test-secret' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  server.stdout.on('data', (d) => { log += d; });
  server.stderr.on('data', (d) => { log += d; });
  try {
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* starting */ }
      await new Promise((r) => setTimeout(r, 500));
    }
    const db = new pg.Client({ connectionString: DB_URL });
    await db.connect();
    // test accounts (no forced password change)
    const login = async (u, p) => (await http('POST', '/auth/login', { body: { username: u, password: p } })).data.token;
    await db.query('UPDATE users SET must_change_password=FALSE');
    const adminT = await login('admin', 'Admin@123');
    for (const [u, role, owner] of [['qa_pm', 'PROJECT_MANAGER', null], ['qa_dev', 'DEVELOPER', 'Shiv'], ['qa_view', 'VIEWER', null]]) {
      await http('POST', '/users', { token: adminT, body: { username: u, full_name: `QA ${role}`, role, owner_name: owner, password: 'Passw0rd!x' } });
    }
    await db.query('UPDATE users SET must_change_password=FALSE');
    const pmT = await login('qa_pm', 'Passw0rd!x');
    const devT = await login('qa_dev', 'Passw0rd!x');
    const viewT = await login('qa_view', 'Passw0rd!x');

    step('1. Initial import – every record and all 20 columns');
    const src = await readSheetRows(fs.readFileSync(SEED));
    const exp0 = await readSheetRows((await http('GET', '/excel/export', { token: adminT })).data);
    ok(src.rows.length === 72, `source Excel has ${src.rows.length} API rows`);
    ok(exp0.rows.length === src.rows.length, `portal holds ${exp0.rows.length} records`);
    ok(JSON.stringify(exp0.headers) === JSON.stringify(src.headers), `20 column headers identical: ${exp0.headers.length} columns`);
    let mismatches = 0;
    src.rows.forEach((r, i) => r.forEach((v, c) => { if (String(v ?? '') !== String(exp0.rows[i]?.[c] ?? '')) { mismatches++; if (mismatches < 5) console.log(`    diff row ${i + 2} col ${c + 1}: "${v}" vs "${exp0.rows[i]?.[c]}"`); } }));
    ok(mismatches === 0, `all ${src.rows.length * 20} cells match the source Excel (${mismatches} differences)`);
    const dash = (await http('GET', '/dashboard', { token: viewT })).data;
    ok(dash.cards.totalApis === 72, `dashboard total = ${dash.cards.totalApis}`);

    step('2. Update API status from the portal');
    const { rows: [bureau] } = await db.query(`SELECT * FROM apis WHERE api_name='CRIF'`);
    const upd = await http('PUT', `/apis/${bureau.id}`, { token: pmT, body: { version: bureau.version, status: 'Completed', mobile_status: 'In Progress', change_note: 'QA workflow test' } });
    ok(upd.status === 200, `PM updated "CRIF" status → Completed (HTTP ${upd.status})`);
    ok(upd.data.api?.complete_date === upd.data.api?.complete_date && !!upd.data.api?.complete_date, `Complete Date auto-filled: ${upd.data.api?.complete_date}`);
    ok(!!upd.data.api?.mobile_start_date, `Mobile Start Date auto-filled when In Progress: ${upd.data.api?.mobile_start_date}`);
    ok(upd.data.api?.updated_by === 'QA PROJECT_MANAGER', `Last Updated By captured: ${upd.data.api?.updated_by}`);
    const stale = await http('PUT', `/apis/${bureau.id}`, { token: adminT, body: { version: bureau.version, remarks: 'stale edit' } });
    ok(stale.status === 409, `concurrent edit with old version rejected (HTTP ${stale.status})`);

    step('Role permissions');
    ok((await http('PUT', `/apis/${bureau.id}`, { token: viewT, body: { status: 'Pending' } })).status === 403, 'Viewer cannot edit');
    ok((await http('GET', '/excel/export', { token: viewT })).status === 403, 'Viewer cannot export');
    const { rows: [shivApi] } = await db.query(`SELECT * FROM apis WHERE api_name='Token'`);
    const { rows: [notShiv] } = await db.query(`SELECT * FROM apis WHERE api_name='SIGNZY'`);
    ok((await http('PUT', `/apis/${shivApi.id}`, { token: devT, body: { version: shivApi.version, remarks: 'Dev note' } })).status === 200, 'Developer can update an API assigned to them');
    ok((await http('PUT', `/apis/${notShiv.id}`, { token: devT, body: { remarks: 'x' } })).status === 403, 'Developer cannot update an API not assigned to them');
    const { rows: [shivApi2] } = await db.query(`SELECT * FROM apis WHERE api_name='Token'`);
    ok((await http('PUT', `/apis/${shivApi2.id}`, { token: devT, body: { version: shivApi2.version, deadline_date: '2027-01-01' } })).status === 403, 'Developer cannot change deadline');

    step('3. Export updated data to Excel');
    const expRes = await http('GET', '/excel/export', { token: pmT });
    const exp1 = await readSheetRows(expRes.data);
    const crifRow = exp1.rows.find((r) => r[1] === 'CRIF');
    ok(crifRow && crifRow[5] === 'Completed', `exported file shows CRIF status "${crifRow?.[5]}"`);
    const filtered = await readSheetRows((await http('GET', '/excel/export?phase=Phase%203', { token: pmT })).data);
    ok(filtered.rows.length === 6 && filtered.rows.every((r) => r[3] === 'Phase 3'), `filtered export (Phase 3) has ${filtered.rows.length} rows`);

    step('4. Modify status in Excel');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(expRes.data);
    const ws = wb.worksheets[0];
    let signzyRow;
    ws.eachRow((r, n) => { if (n > 1 && r.getCell(2).value === 'SIGNZY') signzyRow = r; });
    signzyRow.getCell(6).value = 'In Progress';
    signzyRow.getCell(19).value = 'Blocked';
    signzyRow.getCell(9).value = 'Waiting for Signzy UAT credentials';
    const newRow = ws.addRow([null, 'QA New Api From Excel', 'OTHERS', 'Phase 3', 'Faiz', 'Pending', new Date(Date.UTC(2027, 0, 15))]);
    newRow.getCell(7).numFmt = 'dd-mmm-yyyy';
    const bad = ws.addRow([999, '', 'OTHERS', 'Phase 3', 'Faiz', 'Pending', 'not-a-date']);
    void bad;
    const modified = Buffer.from(await wb.xlsx.writeBuffer());
    ok(true, 'changed SIGNZY status → In Progress, deployment → Blocked, added 1 new API row and 1 invalid row');

    step('5. Import modified Excel');
    const form = new FormData();
    form.append('file', new Blob([modified]), 'modified.xlsx');
    const prev = await http('POST', '/excel/import/preview', { token: pmT, form });
    ok(prev.status === 200, `preview created (HTTP ${prev.status})`);
    const c = prev.data.counts;
    ok(c.add === 1 && c.update === 1 && c.error === 1, `preview: add=${c.add} update=${c.update} unchanged=${c.unchanged} invalid=${c.error}`);
    const errRpt = await http('GET', `/excel/import/${prev.data.token}/errors`, { token: pmT });
    ok(errRpt.status === 200 && errRpt.data.length > 1000, 'error report downloadable as Excel');
    const { rows: [beforeCount] } = await db.query('SELECT COUNT(*)::int n FROM apis');
    ok(beforeCount.n === 72, 'nothing saved before confirmation');
    const conf = await http('POST', `/excel/import/${prev.data.token}/confirm`, { token: pmT });
    ok(conf.status === 200 && conf.data.added === 1 && conf.data.updated === 1, `import applied: added=${conf.data.added} updated=${conf.data.updated}`);

    step('6. Verify changes appear in the portal');
    const list = (await http('GET', '/apis?search=SIGNZY', { token: viewT })).data.items[0];
    ok(list.status === 'In Progress' && list.deployment_status === 'Blocked' && list.remarks === 'Waiting for Signzy UAT credentials', `SIGNZY now: status=${list.status}, deployment=${list.deployment_status}`);
    const added = (await http('GET', '/apis?search=QA%20New', { token: viewT })).data.items[0];
    ok(added && added.api_no === 75 && added.deadline_date === '2027-01-15', `new API created as # ${added?.api_no} with deadline ${added?.deadline_date}`);
    const dash2 = (await http('GET', '/dashboard', { token: viewT })).data;
    ok(dash2.cards.totalApis === 73 && dash2.cards.inProgressApis === 1, `dashboard recalculated: total=${dash2.cards.totalApis}, in progress=${dash2.cards.inProgressApis}`);

    step('7. Verify no duplicates');
    const form2 = new FormData();
    form2.append('file', new Blob([modified]), 'modified-again.xlsx');
    const prev2 = await http('POST', '/excel/import/preview', { token: pmT, form: form2 });
    ok(prev2.data.counts.add === 0 && prev2.data.counts.update === 0, `re-importing the same file: add=${prev2.data.counts.add}, update=${prev2.data.counts.update}`);
    const { rows: dups } = await db.query(`SELECT LOWER(api_name), LOWER(COALESCE(category,'')), COUNT(*) FROM apis WHERE is_deleted=FALSE GROUP BY 1,2 HAVING COUNT(*)>1`);
    ok(dups.length === 0, 'no duplicate API Name + Category in the database');
    const { rows: [after] } = await db.query('SELECT COUNT(*)::int n FROM apis');
    ok(after.n === 73, `record count ${after.n} (72 original + 1 new)`);
    // rows missing from an import are never deleted
    const small = new ExcelJS.Workbook();
    await small.xlsx.load(expRes.data);
    const sws = small.worksheets[0];
    sws.spliceRows(3, 60);
    const form3 = new FormData();
    form3.append('file', new Blob([Buffer.from(await small.xlsx.writeBuffer())]), 'partial.xlsx');
    const prev3 = await http('POST', '/excel/import/preview', { token: pmT, form: form3 });
    await http('POST', `/excel/import/${prev3.data.token}/confirm`, { token: pmT });
    const { rows: [after2] } = await db.query('SELECT COUNT(*)::int n FROM apis WHERE is_deleted=FALSE');
    ok(after2.n === 73, 'importing a partial sheet deletes nothing');

    step('8. Verify activity logs');
    const acts = (await http('GET', '/activity?pageSize=200', { token: viewT })).data.items;
    const crifAct = acts.find((a) => a.api_name === 'CRIF' && a.field === 'status');
    ok(crifAct && crifAct.old_value === 'Pending' && crifAct.new_value === 'Completed' && crifAct.user_name === 'QA PROJECT_MANAGER' && crifAct.source === 'PORTAL', `portal change logged: CRIF Pending → Completed by ${crifAct?.user_name}`);
    const sigAct = acts.find((a) => a.api_name === 'SIGNZY' && a.field === 'status' && a.new_value === 'In Progress');
    ok(sigAct && sigAct.source === 'EXCEL_IMPORT' && sigAct.old_value === 'Pending' && sigAct.new_value === 'In Progress', `Excel change logged: SIGNZY Pending → In Progress (source ${sigAct?.source})`);
    ok(acts.some((a) => a.action === 'CREATE' && a.api_name === 'QA New Api From Excel'), 'new API creation logged');
    const detail = (await http('GET', `/apis/${bureau.id}`, { token: viewT })).data;
    ok(detail.history.length >= 3, `API detail shows ${detail.history.length} history entries for CRIF`);
    const hist = (await http('GET', '/excel/history', { token: viewT })).data;
    ok(hist.imports.length >= 3 && hist.exports.length >= 3, `import history ${hist.imports.length}, export history ${hist.exports.length}`);

    step('MIS report');
    const mis = await http('GET', '/excel/mis', { token: viewT });
    const mwb = new ExcelJS.Workbook();
    await mwb.xlsx.load(mis.data);
    ok(mwb.worksheets.length >= 9, `MIS workbook sheets: ${mwb.worksheets.map((w) => w.name).join(', ')}`);

    await db.end();
  } finally {
    server.kill();
    if (failed) console.log('\n--- server log ---\n' + log.slice(-3000));
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
