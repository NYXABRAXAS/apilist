import { Router } from 'express';
import { query, withTransaction } from '../db.js';
import { canEditApi, editableFields, can, isAssigned } from '../auth.js';
import { buildApiFilter, buildOrder } from '../filters.js';
import { COLUMNS, COL_BY_KEY, DATA_KEYS, normalizeStatus, parseDate, cleanText, STATUS_VALUES, sameValue } from '../columns.js';
import { applyAutoDates, updateApi, insertApi, logActivity, newBatchId } from '../apiService.js';
import { schedulePush } from '../sync/googleSheet.js';
import { normalizeName } from '../stats.js';

const r = Router();

const publicApi = (a, user) => {
  const { sheet_snapshot, ...rest } = a;
  return { ...rest, can_edit: user ? canEditApi(user, a) : false };
};

/** Validate + normalize user input for the given keys. Returns { values, errors }. */
function sanitize(body, allowedKeys) {
  const values = {};
  const errors = [];
  for (const key of allowedKeys) {
    if (!(key in body)) continue;
    const col = COL_BY_KEY[key];
    const v = body[key];
    if (col.type === 'date') {
      const p = parseDate(v === '' ? null : v);
      if (p.error) errors.push(`${col.label}: ${p.error}. Use YYYY-MM-DD.`);
      else values[key] = p.value;
    } else if (col.type === 'status') {
      values[key] = normalizeStatus(v);
    } else {
      const t = cleanText(v);
      if (t && t.length > (key === 'remarks' ? 5000 : 300)) errors.push(`${col.label} is too long`);
      values[key] = t;
    }
  }
  return { values, errors };
}

function checkDates(m) {
  const errs = [];
  if (m.mobile_start_date && m.mobile_complete_date && m.mobile_complete_date < m.mobile_start_date) errs.push('Mobile Integration Complete Date cannot be before its Start Date');
  if (m.web_start_date && m.web_complete_date && m.web_complete_date < m.web_start_date) errs.push('Web Integration Complete Date cannot be before its Start Date');
  return errs;
}

// GET /api/apis  — list with filters, sorting and pagination
r.get('/', async (req, res) => {
  const { where, vals } = buildApiFilter(req.query);
  const order = buildOrder(req.query);
  const pageSize = req.query.pageSize === 'all' ? null : Math.min(500, Math.max(1, Number(req.query.pageSize) || 25));
  const page = Math.max(1, Number(req.query.page) || 1);
  const { rows: c } = await query(`SELECT COUNT(*)::int AS n FROM apis WHERE ${where}`, vals);
  let sql = `SELECT * FROM apis WHERE ${where} ${order}`;
  if (pageSize) sql += ` LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
  const { rows } = await query(sql, vals);
  res.json({ total: c[0].n, page, pageSize: pageSize || c[0].n, items: rows.map((a) => publicApi(a, req.user)) });
});

// GET /api/apis/meta — distinct values for filter dropdowns
r.get('/meta', async (req, res) => {
  const { rows } = await query('SELECT category, phase, developer, mobile_owner, web_owner, deployment_owner, status, mobile_status, web_status, deployment_status FROM apis WHERE is_deleted=FALSE');
  const distinct = (k, ci = false) => {
    const m = new Map();
    for (const r0 of rows) {
      const v = r0[k];
      if (!v) continue;
      const key = ci ? v.trim().toLowerCase() : v;
      if (!m.has(key)) m.set(key, ci ? normalizeName(v) : v);
    }
    return [...m.values()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  };
  const statusSet = new Set(STATUS_VALUES);
  for (const k of ['status', 'mobile_status', 'web_status', 'deployment_status']) for (const r0 of rows) if (r0[k]) statusSet.add(r0[k]);
  const owners = new Map();
  for (const k of ['developer', 'mobile_owner', 'web_owner', 'deployment_owner']) for (const r0 of rows) if (r0[k]) owners.set(r0[k].trim().toLowerCase(), normalizeName(r0[k]));
  res.json({
    columns: COLUMNS.map(({ key, header, label, type }) => ({ key, header, label, type })),
    statuses: [...statusSet],
    standardStatuses: STATUS_VALUES,
    categories: distinct('category'),
    phases: distinct('phase'),
    developers: distinct('developer', true),
    owners: [...owners.values()].sort(),
    editableFields: editableFields(req.user.role),
  });
});

// GET /api/apis/:id — record + full history
r.get('/:id', async (req, res) => {
  const { rows } = await query('SELECT * FROM apis WHERE id=$1', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'API not found' });
  const { rows: history } = await query('SELECT * FROM activity_logs WHERE api_id=$1 ORDER BY created_at DESC, id DESC LIMIT 1000', [req.params.id]);
  res.json({ api: publicApi(rows[0], req.user), history, assigned: isAssigned(req.user, rows[0]) });
});

// PUT /api/apis/:id — update allowed fields (optimistic locking via `version`)
r.put('/:id', async (req, res) => {
  const body = req.body || {};
  try {
    const result = await withTransaction(async (client) => {
      const { rows } = await client.query('SELECT * FROM apis WHERE id=$1 AND is_deleted=FALSE FOR UPDATE', [req.params.id]);
      const cur = rows[0];
      if (!cur) return { status: 404, body: { error: 'API not found' } };
      if (!canEditApi(req.user, cur)) return { status: 403, body: { error: req.user.role === 'DEVELOPER' ? 'You can only update APIs assigned to you' : 'You do not have permission to edit' } };
      if (body.version !== undefined && Number(body.version) !== cur.version) {
        return { status: 409, body: { error: `This API was updated by ${cur.updated_by || 'someone else'} while you were editing. Reload to see the latest values.`, current: publicApi(cur, req.user) } };
      }
      const allowed = editableFields(req.user.role);
      const attempted = DATA_KEYS.filter((k) => k in body && !sameValue(body[k] === '' ? null : body[k], cur[k]));
      const denied = attempted.filter((k) => !allowed.includes(k));
      if (denied.length) return { status: 403, body: { error: `Your role cannot change: ${denied.map((k) => COL_BY_KEY[k].label).join(', ')}` } };
      const { values, errors } = sanitize(body, allowed);
      if (values.api_name === null) errors.push('API Name cannot be empty');
      if (errors.length) return { status: 400, body: { error: errors.join('; ') } };
      const changes = applyAutoDates(cur, values);
      const dateErrs = checkDates({ ...cur, ...changes });
      if (dateErrs.length) return { status: 400, body: { error: dateErrs.join('; ') } };
      const out = await updateApi(client, cur, changes, { user: req.user, source: 'PORTAL', batchId: newBatchId('EDIT'), remarks: cleanText(body.change_note) });
      return { status: 200, body: { api: publicApi(out.row, req.user), changed: out.changed } };
    });
    if (result.status === 200 && result.body.changed.length) schedulePush();
    res.status(result.status).json(result.body);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Another API with the same Name and Category already exists' });
    throw err;
  }
});

// POST /api/apis — add a new API (Admin)
r.post('/', async (req, res) => {
  if (!can.createDelete(req.user)) return res.status(403).json({ error: 'Only Admin can add APIs' });
  const { values, errors } = sanitize(req.body || {}, DATA_KEYS);
  if (!values.api_name) errors.push('API Name is required');
  let apiNo = null;
  if (req.body.api_no) {
    apiNo = parseInt(req.body.api_no, 10);
    if (!Number.isInteger(apiNo) || apiNo < 1) errors.push('API ID must be a positive whole number');
  }
  if (errors.length) return res.status(400).json({ error: errors.join('; ') });
  try {
    const row = await withTransaction(async (client) => {
      if (apiNo) {
        const { rows } = await client.query('SELECT 1 FROM apis WHERE api_no=$1', [apiNo]);
        if (rows.length) { const e = new Error(`API ID # ${apiNo} is already used`); e.status = 409; throw e; }
      }
      const rec = applyAutoDates({}, values);
      return insertApi(client, { ...rec, api_no: apiNo }, { user: req.user, source: 'PORTAL', remarks: 'Added from portal' });
    });
    schedulePush();
    res.status(201).json({ api: publicApi(row, req.user) });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    if (err.code === '23505') return res.status(409).json({ error: 'An API with the same Name and Category (or API ID) already exists' });
    throw err;
  }
});

// DELETE /api/apis/:id — soft delete (Admin). History is kept.
r.delete('/:id', async (req, res) => {
  if (!can.createDelete(req.user)) return res.status(403).json({ error: 'Only Admin can delete APIs' });
  const out = await withTransaction(async (client) => {
    const { rows } = await client.query('UPDATE apis SET is_deleted=TRUE, updated_at=NOW(), updated_by=$2, version=version+1 WHERE id=$1 AND is_deleted=FALSE RETURNING *', [req.params.id, req.user.full_name]);
    if (!rows[0]) return null;
    await logActivity(client, { api: rows[0], action: 'DELETE', source: 'PORTAL', user: req.user, oldValue: rows[0].status, remarks: cleanText(req.body?.reason) || 'Deleted from portal' });
    return rows[0];
  });
  if (!out) return res.status(404).json({ error: 'API not found' });
  schedulePush();
  res.json({ ok: true });
});

export default r;
