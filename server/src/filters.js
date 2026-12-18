import { FIELD_KEYS, CLOSED_STATUSES } from './columns.js';
import { todayIso } from './apiService.js';

const MULTI = (v) => (Array.isArray(v) ? v : String(v).split('|')).map((x) => x.trim()).filter(Boolean);

/** Build a WHERE clause from list/export query-string filters. Same filters drive the table and the Excel export. */
export function buildApiFilter(q = {}) {
  const where = ['is_deleted = FALSE'];
  const vals = [];
  const add = (sql, v) => { vals.push(v); where.push(sql.replace('?', `$${vals.length}`)); };

  if (q.search) add(`(api_name ILIKE ? )`, `%${q.search}%`);
  const eqCI = (col, val) => {
    const list = MULTI(val);
    if (!list.length) return;
    const blank = list.includes('(Blank)');
    const real = list.filter((x) => x !== '(Blank)').map((x) => x.toLowerCase());
    const parts = [];
    if (real.length) { vals.push(real); parts.push(`LOWER(TRIM(${col})) = ANY($${vals.length})`); }
    if (blank) parts.push(`(${col} IS NULL OR TRIM(${col}) = '')`);
    where.push(`(${parts.join(' OR ')})`);
  };
  if (q.category) eqCI('category', q.category);
  if (q.phase) eqCI('phase', q.phase);
  if (q.developer) eqCI('developer', q.developer);
  if (q.status) eqCI('status', q.status);
  if (q.mobile_status) eqCI('mobile_status', q.mobile_status);
  if (q.web_status) eqCI('web_status', q.web_status);
  if (q.deployment_status) eqCI('deployment_status', q.deployment_status);
  if (q.mobile_owner) eqCI('mobile_owner', q.mobile_owner);
  if (q.web_owner) eqCI('web_owner', q.web_owner);
  if (q.deployment_owner) eqCI('deployment_owner', q.deployment_owner);
  if (q.owner) {
    vals.push(String(q.owner).trim().toLowerCase());
    const p = `$${vals.length}`;
    where.push(`(LOWER(TRIM(developer))=${p} OR LOWER(TRIM(mobile_owner))=${p} OR LOWER(TRIM(web_owner))=${p} OR LOWER(TRIM(deployment_owner))=${p})`);
  }
  if (q.deadline_from) add('deadline_date >= ?', q.deadline_from);
  if (q.deadline_to) add('deadline_date <= ?', q.deadline_to);
  if (q.deadline) add('deadline_date = ?', q.deadline);
  if (q.overdue === 'true') {
    vals.push(todayIso());
    vals.push(CLOSED_STATUSES);
    where.push(`(deadline_date < $${vals.length - 1} AND (status IS NULL OR NOT (status = ANY($${vals.length}))))`);
  }
  return { where: where.join(' AND '), vals };
}

const SORTABLE = new Set([...FIELD_KEYS, 'updated_at', 'updated_by']);

export function buildOrder(q = {}) {
  const sort = SORTABLE.has(q.sort) ? q.sort : 'api_no';
  const dir = String(q.dir).toLowerCase() === 'desc' ? 'DESC' : 'ASC';
  return `ORDER BY ${sort} ${dir} NULLS LAST, api_no ASC`;
}

/** Only the filters that were actually used (for export metadata/history). */
export function activeFilters(q = {}) {
  const keys = ['search', 'category', 'phase', 'developer', 'status', 'mobile_status', 'web_status', 'deployment_status', 'owner', 'deadline_from', 'deadline_to', 'deadline', 'overdue', 'mobile_owner', 'web_owner', 'deployment_owner'];
  return Object.fromEntries(keys.filter((k) => q[k]).map((k) => [k, q[k]]));
}
