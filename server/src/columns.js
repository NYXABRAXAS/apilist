// Single definition of the 20 Excel / Google Sheet columns, in their original order.
// `header` is the exact header text written on export; `aliases` are accepted on import.

export const COLUMNS = [
  { key: 'api_no',               header: '#',                               type: 'int',  label: 'API ID',                          aliases: ['#', 'sno', 'srno', 'no', 'apiid', 'id'] },
  { key: 'api_name',             header: 'API Name',                        type: 'text', label: 'API Name',                        aliases: ['apiname', 'name'] },
  { key: 'category',             header: 'Category',                        type: 'text', label: 'Category',                        aliases: ['category'] },
  { key: 'phase',                header: 'Phase',                           type: 'text', label: 'Phase',                           aliases: ['phase'] },
  { key: 'developer',            header: "Api's",                           type: 'text', label: "API's (Developer/Owner)",         aliases: ['apis', 'apisdeveloperowner', 'developer', 'owner', 'developerowner', 'apideveloper'] },
  { key: 'status',               header: 'Status',                          type: 'status', label: 'API Status',                    aliases: ['status', 'apistatus'] },
  { key: 'deadline_date',        header: 'Deadline Date',                   type: 'date', label: 'Deadline Date',                   aliases: ['deadlinedate', 'deadline'] },
  { key: 'complete_date',        header: 'Complete Date',                   type: 'date', label: 'Complete Date',                   aliases: ['completedate', 'completiondate'] },
  { key: 'remarks',              header: 'Remarks',                         type: 'text', label: 'Remarks',                         aliases: ['remarks', 'remark'] },
  { key: 'mobile_owner',         header: 'Mobile Integration',              type: 'text', label: 'Mobile Integration Owner',        aliases: ['mobileintegration', 'mobileintegrationowner'] },
  { key: 'mobile_status',        header: 'Mobile Integration Status',       type: 'status', label: 'Mobile Integration Status',     aliases: ['mobileintegrationstatus'] },
  { key: 'mobile_start_date',    header: 'Mobile Integration Start Date',   type: 'date', label: 'Mobile Integration Start Date',   aliases: ['mobileintegrationstartdate'] },
  { key: 'mobile_complete_date', header: 'Mobile Integration Complete Date',type: 'date', label: 'Mobile Integration Complete Date',aliases: ['mobileintegrationcompletedate'] },
  { key: 'web_owner',            header: 'Web Integration',                 type: 'text', label: 'Web Integration Owner',           aliases: ['webintegration', 'webintegrationowner'] },
  { key: 'web_status',           header: 'Web Integration Status',          type: 'status', label: 'Web Integration Status',        aliases: ['webintegrationstatus'] },
  { key: 'web_start_date',       header: 'Web Integration Start Date',      type: 'date', label: 'Web Integration Start Date',      aliases: ['webintegrationstartdate'] },
  { key: 'web_complete_date',    header: 'Web Integration Complete Date',   type: 'date', label: 'Web Integration Complete Date',   aliases: ['webintegrationcompletedate'] },
  { key: 'deployment_owner',     header: 'Deployment',                      type: 'text', label: 'Deployment Owner',                aliases: ['deployment', 'deploymentowner'] },
  { key: 'deployment_status',    header: 'Status',                          type: 'status', label: 'Deployment Status',             aliases: ['status', 'deploymentstatus'] },
  { key: 'deployment_date',      header: 'Deployment Date',                 type: 'date', label: 'Deployment Date',                 aliases: ['deploymentdate'] },
];

export const FIELD_KEYS = COLUMNS.map((c) => c.key);
export const DATA_KEYS = FIELD_KEYS.filter((k) => k !== 'api_no');
export const COL_BY_KEY = Object.fromEntries(COLUMNS.map((c) => [c.key, c]));

export const STATUS_VALUES = [
  'Pending', 'In Progress', 'Completed', 'Blocked', 'Already Exist', 'Not Required', 'Not Available In Document',
];
// Statuses that mean "nothing left to do" (excluded from overdue / pending work).
export const CLOSED_STATUSES = ['Completed', 'Already Exist', 'Not Required', 'Not Available In Document'];

export const normHeader = (h) => String(h ?? '').toLowerCase().replace(/[^a-z0-9#]/g, '');

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, '0');

function validYmd(y, m, d) {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/**
 * Parse any reasonable date value into 'YYYY-MM-DD'.
 * Returns { value, error }. Empty input => { value: null }.
 * slashOrder: 'MDY' (Google Sheets US locale default) or 'DMY'.
 */
export function parseDate(input, slashOrder = 'MDY') {
  if (input === null || input === undefined || input === '') return { value: null };
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return { value: null, error: 'Invalid date' };
    // ExcelJS gives dates as UTC midnight
    return { value: `${input.getUTCFullYear()}-${pad(input.getUTCMonth() + 1)}-${pad(input.getUTCDate())}` };
  }
  if (typeof input === 'number') {
    // Excel serial date
    if (input > 20000 && input < 80000) {
      const ms = Math.round((input - 25569) * 86400 * 1000);
      return parseDate(new Date(ms));
    }
    return { value: null, error: `Invalid date "${input}"` };
  }
  if (typeof input === 'object' && input.result !== undefined) return parseDate(input.result, slashOrder); // formula cell
  if (typeof input === 'object' && input.text !== undefined) return parseDate(input.text, slashOrder);
  const s = String(input).trim();
  if (!s || s === '-' || s.toLowerCase() === 'na' || s.toLowerCase() === 'n/a') return { value: null };
  let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/))) {
    const v = validYmd(+m[1], +m[2], +m[3]);
    return v ? { value: v } : { value: null, error: `Invalid date "${s}"` };
  }
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/))) {
    let a = +m[1], b = +m[2], y = +m[3];
    if (y < 100) y += 2000;
    let mo, d;
    if (a > 12) { d = a; mo = b; } else if (b > 12) { mo = a; d = b; } else if (slashOrder === 'DMY') { d = a; mo = b; } else { mo = a; d = b; }
    const v = validYmd(y, mo, d);
    return v ? { value: v } : { value: null, error: `Invalid date "${s}"` };
  }
  if ((m = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3,9})[\s,-]+(\d{2,4})$/))) {
    const mo = MONTHS[m[2].toLowerCase().slice(0, 4)] || MONTHS[m[2].toLowerCase().slice(0, 3)];
    let y = +m[3]; if (y < 100) y += 2000;
    const v = mo && validYmd(y, mo, +m[1]);
    return v ? { value: v } : { value: null, error: `Invalid date "${s}"` };
  }
  if ((m = s.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/))) {
    const mo = MONTHS[m[1].toLowerCase().slice(0, 4)] || MONTHS[m[1].toLowerCase().slice(0, 3)];
    const v = mo && validYmd(+m[3], mo, +m[2]);
    return v ? { value: v } : { value: null, error: `Invalid date "${s}"` };
  }
  return { value: null, error: `Invalid date "${s}"` };
}

/** Clean a cell value into a trimmed string or null. Keeps original text exactly (no case changes). */
export function cleanText(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'object') {
    if (v.richText) v = v.richText.map((r) => r.text).join('');
    else if (v.text !== undefined) v = v.text;
    else if (v.result !== undefined) v = v.result;
    else if (v.hyperlink) v = v.text || v.hyperlink;
  }
  const s = String(v).replace(/\u00a0/g, ' ').trim();
  return s === '' ? null : s;
}

/** Map free-typed status text to the canonical value when it matches case-insensitively; otherwise keep it as-is. */
export function normalizeStatus(v) {
  const s = cleanText(v);
  if (!s) return null;
  const hit = STATUS_VALUES.find((x) => x.toLowerCase() === s.toLowerCase().replace(/\s+/g, ' '));
  return hit || s;
}

/**
 * Normalize one raw row (keyed by column key) into DB-ready values.
 * Returns { record, errors: [{field, message}] }.
 */
export function normalizeRow(raw, { slashOrder = 'MDY' } = {}) {
  const record = {};
  const errors = [];
  for (const col of COLUMNS) {
    const v = raw[col.key];
    if (col.type === 'date') {
      const r = parseDate(v, slashOrder);
      if (r.error) errors.push({ field: col.key, message: `${col.label}: ${r.error}` });
      record[col.key] = r.value;
    } else if (col.type === 'int') {
      const s = cleanText(v);
      if (s === null) record[col.key] = null;
      else if (/^\d+(\.0+)?$/.test(s)) record[col.key] = parseInt(s, 10);
      else { record[col.key] = null; errors.push({ field: col.key, message: `API ID "#" must be a whole number (got "${s}")` }); }
    } else if (col.type === 'status') {
      record[col.key] = normalizeStatus(v);
    } else {
      record[col.key] = cleanText(v);
    }
  }
  if (!record.api_name) errors.push({ field: 'api_name', message: 'API Name is mandatory' });
  return { record, errors };
}

/**
 * Map a header row (0-based array of header texts) to column keys.
 * Positional match first (handles the two "Status" columns), then by unique alias.
 * Returns { index: {key: 0-based col}, errors: [], warnings: [] }.
 */
export function mapHeaderRow(headers) {
  const index = {};
  const used = new Set();
  const errors = [];
  const warnings = [];
  COLUMNS.forEach((col, i) => {
    const h = normHeader(headers[i]);
    if (col.aliases.includes(h) || h === normHeader(col.header)) { index[col.key] = i; used.add(i); }
  });
  COLUMNS.forEach((col, i) => {
    if (index[col.key] !== undefined) return;
    const pos = headers.findIndex((h, idx) => !used.has(idx) && col.aliases.filter((a) => a !== 'status').includes(normHeader(h)));
    if (pos >= 0) { index[col.key] = pos; used.add(pos); warnings.push(`Column "${col.header}" found at position ${pos + 1} instead of ${i + 1}.`); }
    else errors.push(`Missing column "${col.header}" (${col.label}) at position ${i + 1}.`);
  });
  if (index.api_name === undefined) errors.unshift('Mandatory column "API Name" is missing.');
  return { index, errors, warnings };
}

/** Compare two normalized values (null-safe, string compare). */
export const sameValue = (a, b) => (a ?? null) === (b ?? null) || String(a ?? '') === String(b ?? '');

/** Pick only the 20 data fields from a DB row (used for snapshots and comparisons). */
export function pickFields(row) {
  const o = {};
  for (const k of FIELD_KEYS) o[k] = row[k] ?? null;
  return o;
}
