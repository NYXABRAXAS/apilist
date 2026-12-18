import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import { query, withTransaction } from '../db.js';
import { can } from '../auth.js';
import { buildApiFilter, buildOrder, activeFilters } from '../filters.js';
import { parseWorkbook, buildExportWorkbook, buildErrorReport } from '../excel.js';
import { buildPreview, applyImport } from '../importService.js';
import { buildMisWorkbook } from '../misExcel.js';
import { computeMis } from '../stats.js';
import { setSetting } from '../settings.js';
import { schedulePush } from '../sync/googleSheet.js';

const r = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, /\.xlsx$/i.test(file.originalname)),
});

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');

const requireImportExport = (req, res, next) => (can.importExport(req.user) ? next() : res.status(403).json({ error: 'Only Admin and Project Manager can import/export Excel' }));

function sendXlsx(res, buf, name) {
  res.setHeader('Content-Type', XLSX);
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(Buffer.from(buf));
}

// GET /api/excel/export?filters... — 20-column export (honours list filters)
r.get('/export', requireImportExport, async (req, res) => {
  const { where, vals } = buildApiFilter(req.query);
  const { rows } = await query(`SELECT * FROM apis WHERE ${where} ${buildOrder(req.query)}`, vals);
  const filters = activeFilters(req.query);
  const fileName = `StratoNext Api List ${stamp()}${Object.keys(filters).length ? ' (filtered)' : ''}.xlsx`;
  const buf = await buildExportWorkbook(rows, { user: req.user.full_name, filters });
  await query('INSERT INTO export_history (file_name, export_type, record_count, filters, user_id, user_name) VALUES ($1,$2,$3,$4,$5,$6)',
    [fileName, 'API_LIST', rows.length, JSON.stringify(filters), req.user.id, req.user.full_name]);
  await setSetting('last_excel_export_at', new Date().toISOString());
  sendXlsx(res, buf, fileName);
});

// GET /api/excel/template — empty template with the exact 20 headers
r.get('/template', async (req, res) => {
  sendXlsx(res, await buildExportWorkbook([], { user: req.user.full_name }), 'StratoNext Api List - Template.xlsx');
});

// GET /api/excel/mis — MIS report workbook
r.get('/mis', async (req, res) => {
  const { rows } = await query('SELECT * FROM apis WHERE is_deleted=FALSE ORDER BY api_no');
  const { rows: act } = await query('SELECT * FROM activity_logs ORDER BY created_at DESC, id DESC LIMIT 300');
  const mis = computeMis(rows, act);
  const fileName = `StratoNext MIS Report ${stamp()}.xlsx`;
  const buf = await buildMisWorkbook(mis, rows, { user: req.user.full_name });
  await query('INSERT INTO export_history (file_name, export_type, record_count, user_id, user_name) VALUES ($1,$2,$3,$4,$5)',
    [fileName, 'MIS_REPORT', rows.length, req.user.id, req.user.full_name]);
  sendXlsx(res, buf, fileName);
});

// POST /api/excel/import/preview  (multipart: file) — validate + diff, nothing is saved yet
r.post('/import/preview', requireImportExport, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Please upload an .xlsx file' });
  let parsed;
  try { parsed = await parseWorkbook(req.file.buffer); } catch (e) {
    return res.status(400).json({ error: `Could not read the Excel file: ${e.message}` });
  }
  const { rows: existing } = await query('SELECT * FROM apis WHERE is_deleted=FALSE');
  const preview = buildPreview(parsed, existing, { allowRename: req.body.allowRename === 'true' });
  const token = crypto.randomBytes(16).toString('hex');
  await query('DELETE FROM import_sessions WHERE created_at < NOW() - INTERVAL \'1 day\'');
  await query('INSERT INTO import_sessions (token, file_name, preview, user_id) VALUES ($1,$2,$3,$4)', [token, req.file.originalname, JSON.stringify(preview), req.user.id]);
  res.json({ token, fileName: req.file.originalname, ...preview, canApply: !preview.headerErrors.length && (preview.counts.add + preview.counts.update) > 0 });
});

// GET /api/excel/import/:token/errors — downloadable error report
r.get('/import/:token/errors', requireImportExport, async (req, res) => {
  const { rows } = await query('SELECT * FROM import_sessions WHERE token=$1', [req.params.token]);
  if (!rows[0]) return res.status(404).json({ error: 'Import preview expired. Upload the file again.' });
  sendXlsx(res, await buildErrorReport(rows[0].preview), `Import Errors - ${rows[0].file_name.replace(/\.xlsx$/i, '')}.xlsx`);
});

// POST /api/excel/import/:token/confirm — apply the previewed changes in one transaction
r.post('/import/:token/confirm', requireImportExport, async (req, res) => {
  const { rows } = await query('SELECT * FROM import_sessions WHERE token=$1 AND user_id IS NOT DISTINCT FROM $2', [req.params.token, req.user.id]);
  if (!rows[0]) return res.status(404).json({ error: 'Import preview expired. Upload the file again.' });
  const session = rows[0];
  if (session.preview.headerErrors.length) return res.status(400).json({ error: 'Fix the column header errors before importing' });
  // Re-check that the matched records did not change since the preview was made.
  const { rows: existing } = await query('SELECT * FROM apis WHERE is_deleted=FALSE');
  const byId = new Map(existing.map((e) => [e.id, e]));
  const stale = session.preview.rows.filter((r0) => r0.action === 'UPDATE' && r0.changes.some((c) => String(byId.get(r0.matchedId)?.[c.field] ?? '') !== String(c.from ?? '')));
  if (stale.length) {
    return res.status(409).json({ error: `${stale.length} API(s) were changed by someone else after this preview was created. Upload the file again to get a fresh preview.` });
  }
  const result = await withTransaction((client) => applyImport(client, session.preview, { user: req.user, fileName: session.file_name }));
  await query('DELETE FROM import_sessions WHERE token=$1', [req.params.token]);
  await setSetting('last_excel_import_at', new Date().toISOString());
  if (result.added || result.updated) schedulePush();
  res.json({ ok: true, ...result });
});

r.get('/history', async (req, res) => {
  const { rows: imports } = await query('SELECT id, file_name, source, total_rows, added, updated, unchanged, skipped, errors, status, user_name, created_at FROM import_history ORDER BY created_at DESC LIMIT 200');
  const { rows: exports } = await query('SELECT * FROM export_history ORDER BY created_at DESC LIMIT 200');
  res.json({ imports, exports });
});

export default r;
