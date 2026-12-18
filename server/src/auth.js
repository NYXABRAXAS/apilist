import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { query } from './db.js';

export const ROLES = ['ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'VIEWER'];

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

/** Verifies the bearer token and loads the (still active) user on req.user. */
/** Display name sent by the open portal (URI-encoded X-User-Name header). */
function guestName(req) {
  let n = req.headers['x-user-name'] || '';
  try { n = decodeURIComponent(n); } catch { /* keep raw */ }
  n = String(n).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 80);
  return n || 'Portal User';
}

export async function authenticate(req, res, next) {
  if (!config.authRequired) {
    req.user = { id: null, username: 'guest', full_name: guestName(req), email: null, role: 'ADMIN', owner_name: null, is_active: true, must_change_password: false };
    return next();
  }
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : req.query.access_token;
  if (!token) return res.status(401).json({ error: 'Not signed in' });
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    const { rows } = await query(
      'SELECT id, username, full_name, email, role, owner_name, is_active, must_change_password FROM users WHERE id=$1',
      [payload.sub],
    );
    const user = rows[0];
    if (!user || !user.is_active) return res.status(401).json({ error: 'Account disabled or not found' });
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired, please sign in again' });
  }
}

export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return res.status(403).json({ error: 'You do not have permission for this action' });
  }
  next();
};

// ---- Field-level edit permissions -------------------------------------------------
const OWNER_FIELDS = ['developer', 'mobile_owner', 'web_owner', 'deployment_owner'];
const DEVELOPER_EDITABLE = [
  'status', 'complete_date', 'remarks',
  'mobile_status', 'mobile_start_date', 'mobile_complete_date',
  'web_status', 'web_start_date', 'web_complete_date',
  'deployment_status', 'deployment_date',
];
const PM_EDITABLE = [...DEVELOPER_EDITABLE, ...OWNER_FIELDS, 'deadline_date'];
const ADMIN_EDITABLE = [...PM_EDITABLE, 'api_name', 'category', 'phase'];

export function editableFields(role) {
  if (role === 'ADMIN') return ADMIN_EDITABLE;
  if (role === 'PROJECT_MANAGER') return PM_EDITABLE;
  if (role === 'DEVELOPER') return DEVELOPER_EDITABLE;
  return [];
}

/** A developer may only edit APIs where they are named in one of the owner columns. */
export function isAssigned(user, api) {
  const me = (user.owner_name || user.full_name || '').trim().toLowerCase();
  if (!me) return false;
  return OWNER_FIELDS.some((f) => (api[f] || '').trim().toLowerCase() === me);
}

export function canEditApi(user, api) {
  if (user.role === 'ADMIN' || user.role === 'PROJECT_MANAGER') return true;
  if (user.role === 'DEVELOPER') return isAssigned(user, api);
  return false;
}

export const can = {
  importExport: (u) => ['ADMIN', 'PROJECT_MANAGER'].includes(u.role),
  manageUsers: (u) => u.role === 'ADMIN',
  createDelete: (u) => u.role === 'ADMIN',
  manageSettings: (u) => u.role === 'ADMIN',
};
