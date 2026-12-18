import { useState, type FormEvent } from 'react';
import { useAuth } from '../lib/auth';

/** Open portal: no login, just ask once for a name so changes show "Updated By". */
export default function NamePrompt() {
  const { setDisplayName } = useAuth();
  const [name, setName] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) setDisplayName(name);
  };
  return (
    <div className="login-form" style={{ minHeight: '100vh' }}>
      <form className="login-box" onSubmit={submit}>
        <div className="brand-logo" style={{ width: 48, height: 48, fontSize: 20 }}>S</div>
        <div>
          <h2 style={{ fontSize: 22 }}>StratoNext API Tracking Portal</h2>
          <p className="muted" style={{ margin: '6px 0 0' }}>Enter your name. It is saved in this browser and recorded as “Updated By” on the changes you make. No password needed.</p>
        </div>
        <label className="f">Your name<input className="inp" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={80} placeholder="e.g. Lokesh" /></label>
        <button className="btn btn-primary" style={{ justifyContent: 'center', padding: 11 }} disabled={!name.trim()}>Open portal</button>
      </form>
    </div>
  );
}
