import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { query } from '../db.js';
import { authenticate, signToken, editableFields } from '../auth.js';
import { config } from '../config.js';

const r = Router();
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many login attempts, try again later.' } });

const publicUser = (u) => ({
  id: u.id, username: u.username, full_name: u.full_name, email: u.email, role: u.role,
  owner_name: u.owner_name, must_change_password: u.must_change_password, editable_fields: editableFields(u.role),
});

r.get('/config', (req, res) => res.json({ authRequired: config.authRequired }));

r.post('/login', loginLimiter, async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'Username and password are required' });
  const { rows } = await query('SELECT * FROM users WHERE LOWER(username)=LOWER($1)', [String(username).trim()]);
  const u = rows[0];
  if (!u || !u.is_active || !(await bcrypt.compare(password, u.password_hash))) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  await query('UPDATE users SET last_login_at=NOW() WHERE id=$1', [u.id]);
  res.json({ token: signToken(u), user: publicUser(u) });
});

r.get('/me', authenticate, (req, res) => res.json({ user: publicUser(req.user) }));

r.post('/change-password', authenticate, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!newPassword || newPassword.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters' });
  const { rows } = await query('SELECT password_hash FROM users WHERE id=$1', [req.user.id]);
  if (!(await bcrypt.compare(currentPassword || '', rows[0].password_hash))) return res.status(400).json({ error: 'Current password is incorrect' });
  await query('UPDATE users SET password_hash=$1, must_change_password=FALSE, updated_at=NOW() WHERE id=$2', [await bcrypt.hash(newPassword, 10), req.user.id]);
  res.json({ ok: true });
});

export default r;
