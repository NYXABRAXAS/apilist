import { useState, type FormEvent } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { Spinner } from '../components/ui';

export default function Login() {
  const { login } = useAuth();
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try { await login(u.trim(), p); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <div className="login-page">
      <div className="login-art">
        <div className="brand-logo" style={{ width: 52, height: 52, fontSize: 22 }}>S</div>
        <h1>StratoNext API Tracking Portal</h1>
        <p style={{ color: '#94a3b8', fontSize: 15 }}>Tractor Loan · one place for every API, integration and deployment status.</p>
        <ul style={{ listStyle: 'none', padding: 0 }}>
          {['Live dashboard and MIS report', 'Two-way Excel import / export', 'Google Sheet stays in sync automatically', 'Complete audit trail of every change'].map((t) => (
            <li key={t} className="row"><CheckCircle2 size={18} color="#60a5fa" /> {t}</li>
          ))}
        </ul>
      </div>
      <div className="login-form">
        <form className="login-box" onSubmit={submit}>
          <div>
            <h2 style={{ fontSize: 22 }}>Sign in</h2>
            <p className="muted" style={{ margin: '6px 0 0' }}>Use the account given by your portal administrator.</p>
          </div>
          {err && <div className="alert alert-error">{err}</div>}
          <label className="f">Username<input className="inp" value={u} onChange={(e) => setU(e.target.value)} autoFocus autoComplete="username" required /></label>
          <label className="f">Password<input className="inp" type="password" value={p} onChange={(e) => setP(e.target.value)} autoComplete="current-password" required /></label>
          <button className="btn btn-primary" style={{ justifyContent: 'center', padding: 11 }} disabled={busy}>{busy && <Spinner />} Sign in</button>
        </form>
      </div>
    </div>
  );
}
