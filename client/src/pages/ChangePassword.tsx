import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Spinner, useToast } from '../components/ui';

export default function ChangePassword({ forced }: { forced?: boolean }) {
  const { refresh, logout } = useAuth();
  const toast = useToast();
  const [cur, setCur] = useState('');
  const [n1, setN1] = useState('');
  const [n2, setN2] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (n1 !== n2) return setErr('New passwords do not match');
    if (n1.length < 8) return setErr('New password must be at least 8 characters');
    setBusy(true);
    try {
      await api('/auth/change-password', { body: { currentPassword: cur, newPassword: n1 } });
      toast('success', 'Password changed');
      setCur(''); setN1(''); setN2('');
      await refresh();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };

  const form = (
    <form className="login-box" onSubmit={submit} style={{ width: forced ? 380 : '100%', maxWidth: 420 }}>
      {forced && <div><h2 style={{ fontSize: 21 }}>Set a new password</h2><p className="muted">For security, change the temporary password before continuing.</p></div>}
      {err && <div className="alert alert-error">{err}</div>}
      <label className="f">Current password<input className="inp" type="password" value={cur} onChange={(e) => setCur(e.target.value)} required autoComplete="current-password" /></label>
      <label className="f">New password <span className="hint">at least 8 characters</span><input className="inp" type="password" value={n1} onChange={(e) => setN1(e.target.value)} required autoComplete="new-password" /></label>
      <label className="f">Confirm new password<input className="inp" type="password" value={n2} onChange={(e) => setN2(e.target.value)} required autoComplete="new-password" /></label>
      <div className="row">
        <button className="btn btn-primary" disabled={busy}>{busy && <Spinner />} Change password</button>
        {forced && <button type="button" className="btn btn-ghost" onClick={logout}>Sign out</button>}
      </div>
    </form>
  );
  return forced ? <div className="login-form" style={{ minHeight: '100vh' }}>{form}</div> : form;
}
