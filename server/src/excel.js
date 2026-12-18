import ExcelJS from 'exceljs';
import { COLUMNS, normHeader, normalizeRow, mapHeaderRow } from './columns.js';

const STATUS_COLORS = {
  Completed: 'FF16A34A',
  'In Progress': 'FFEA580C',
  Pending: 'FF6B7280',
  Blocked: 'FFDC2626',
  'Already Exist': 'FF2563EB',
  'Not Required': 'FF7C3AED',
  'Not Available In Document': 'FFB45309',
};

/** Turn a 'YYYY-MM-DD' string into a UTC Date that Excel shows as that same calendar day. */
const toExcelDate = (s) => (s ? new Date(`${s}T00:00:00.000Z`) : null);

/**
 * Read an uploaded workbook. Validates the header row against the 20-column template.
 * Returns { sheetName, headerErrors, headerWarnings, rows: [{ rowNumber, record, errors, rawEmpty }] }
 */
export async function parseWorkbook(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  // Prefer a sheet whose first row looks like the template.
  let ws = null;
  let headerRowNumber = 1;
  for (const sheet of wb.worksheets) {
    for (let r = 1; r <= Math.min(5, sheet.rowCount); r++) {
      const vals = sheet.getRow(r).values.map((v) => normHeader(typeof v === 'object' && v?.richText ? v.richText.map((x) => x.text).join('') : v));
      if (vals.includes('apiname')) { ws = sheet; headerRowNumber = r; break; }
    }
    if (ws) break;
  }
  if (!ws) {
    return { sheetName: null, headerErrors: ['Could not find a header row containing "API Name". Use the StratoNext Api List template.'], headerWarnings: [], rows: [] };
  }

  const headerRow = ws.getRow(headerRowNumber);
  const headers = [];
  headerRow.eachCell({ includeEmpty: true }, (cell, col) => { headers[col] = cell.text?.trim() ?? ''; });

  // Map columns: positional when the header at that position matches, otherwise by unique alias.
  const zeroBased = [];
  for (let i = 1; i <= Math.max(headers.length - 1, COLUMNS.length); i++) zeroBased.push(headers[i] ?? '');
  const mapped = mapHeaderRow(zeroBased);
  const headerErrors = mapped.errors;
  const headerWarnings = mapped.warnings;
  const colIndex = Object.fromEntries(Object.entries(mapped.index).map(([k, v]) => [k, v + 1]));

  const rows = [];
  for (let r = headerRowNumber + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const raw = {};
    let any = false;
    for (const col of COLUMNS) {
      const idx = colIndex[col.key];
      if (!idx) continue;
      const cell = row.getCell(idx);
      let v = cell.value;
      if (v && typeof v === 'object' && 'formula' in v) v = v.result ?? null;
      if (col.type !== 'date' && v instanceof Date) v = cell.text;
      raw[col.key] = v;
      if (v !== null && v !== undefined && String(v).trim() !== '') any = true;
    }
    if (!any) continue; // skip blank lines
    const { record, errors } = normalizeRow(raw, { slashOrder: 'DMY' });
    rows.push({ rowNumber: r, record, errors });
  }
  return { sheetName: ws.name, headerErrors, headerWarnings, rows };
}

function styleHeader(row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  row.height = 30;
  row.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F1E3D' } };
    c.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
  });
}

const WIDTHS = [6, 36, 12, 9, 12, 24, 14, 14, 60, 18, 24, 18, 20, 16, 22, 18, 20, 14, 12, 16];

/** Add the 20-column API sheet (identical header text/order to the original file). */
export function addApiSheet(wb, apis, name = 'StratoNext Api List') {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1, xSplit: 2 }] });
  ws.columns = COLUMNS.map((c, i) => ({ key: c.key, width: WIDTHS[i] }));
  ws.getRow(1).values = COLUMNS.map((c) => c.header);
  styleHeader(ws.getRow(1));
  for (const a of apis) {
    const values = {};
    for (const c of COLUMNS) values[c.key] = c.type === 'date' ? toExcelDate(a[c.key]) : a[c.key] ?? null;
    const row = ws.addRow(values);
    COLUMNS.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      cell.border = { top: { style: 'hair' }, left: { style: 'hair' }, bottom: { style: 'hair' }, right: { style: 'hair' } };
      if (c.type === 'date') cell.numFmt = 'dd-mmm-yyyy';
      if (c.type === 'status' && cell.value) {
        cell.font = { bold: true, color: { argb: STATUS_COLORS[cell.value] || 'FF111827' } };
      }
      if (c.key === 'remarks') cell.alignment = { wrapText: true, vertical: 'top' };
    });
  }
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNS.length } };
  return ws;
}

export async function buildExportWorkbook(apis, meta = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'StratoNext API Tracking Portal';
  wb.created = new Date();
  addApiSheet(wb, apis);
  const info = wb.addWorksheet('Export Info');
  info.columns = [{ width: 28 }, { width: 70 }];
  info.addRows([
    ['Exported At', new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })],
    ['Exported By', meta.user || ''],
    ['Records', apis.length],
    ['Filters', meta.filters && Object.keys(meta.filters).length ? JSON.stringify(meta.filters) : 'None (all records)'],
    ['Note', 'Re-import this file from the portal (Import Excel). Rows are matched by "#" (API ID), then API Name + Category.'],
  ]);
  info.getColumn(1).font = { bold: true };
  return wb.xlsx.writeBuffer();
}

export async function buildErrorReport(preview) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Import Errors');
  ws.columns = [
    { header: 'Excel Row', key: 'row', width: 10 },
    { header: '#', key: 'api_no', width: 8 },
    { header: 'API Name', key: 'api_name', width: 36 },
    { header: 'Category', key: 'category', width: 14 },
    { header: 'Result', key: 'action', width: 12 },
    { header: 'Errors / Warnings', key: 'msg', width: 90 },
  ];
  styleHeader(ws.getRow(1));
  for (const e of preview.headerErrors || []) ws.addRow({ row: 'Header', action: 'ERROR', msg: e });
  for (const r of preview.rows) {
    if (!r.errors.length && !r.warnings?.length) continue;
    const row = ws.addRow({
      row: r.rowNumber, api_no: r.record.api_no, api_name: r.record.api_name, category: r.record.category,
      action: r.action, msg: [...r.errors, ...(r.warnings || [])].join(' | '),
    });
    if (r.errors.length) row.getCell('action').font = { bold: true, color: { argb: 'FFDC2626' } };
  }
  return wb.xlsx.writeBuffer();
}

export { styleHeader, STATUS_COLORS, toExcelDate };
