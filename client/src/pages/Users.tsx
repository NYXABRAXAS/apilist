import { useState } from 'react';
import { UserPlus, Pencil } from 'lucide-react';
import { api } from '../lib/api';
import { useFetch } from '../lib/useFetch';
import type { Meta } from '../lib/types';
import { ROLE_LABEL, fmtDateTime } from '../lib/format';
import { Loading, ErrorBox, PageHead, Modal, Spinner, useToast } from '../components/ui';

interface U { id: number; username: string; full_name: string; email: string | null; role: string; owner_name: string | null; is_active: boolean; last_login_at: string | null }

const ROLE_HELP: Record<string, string> = {
  ADMIN: 'Full access, import/export, add/delete APIs, manage users and settings',
  PROJECT_MANAGER: 'Update owners, deadlines and all statuses; import/export Excel',
  DEVELOPER: 'Update statuses, dates and remarks on APIs where they are an owner',
  VIEWER: 'Read-only dashboard, list, filters and reports',
};

export default function UsersPage() {
  const d = useFetch<{ items: U[]; roles: string[] }>('/users');
  const meta = useFetch<Meta>('/apis/meta');
  const toast = useToast();
  const [edit, setEdit] = useState<Partial<U> & { password?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    if (!edit) return;
    setBusy(true); setErr(null);
    try {
      if (edit.id) await api(`/users/${edit.id}`, { method: 'PUT', body: edit });
      else await api('/users', { body: edit });
      toast('success', edit.id ? 'User updated' : `User ${edit.username} created — they must change the password on first login`);
      setEdit(null); d.reload();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  if (d.error) return <ErrorBox error={d.error} retry={d.reload} />;
  if (!d.data) return <Loading />;
  return (
    <>
      <PageHead title="User Management" sub="Create accounts and assign roles. Developers are linked to their name in the Excel owner columns.">
        <button className="btn btn-primary" onClick={() => { setErr(null); setEdit({ role: 'DEVELOPER', is_active: true }); }}><UserPlus size={16} /> Add user</button>
      </PageHead>
      <div className="grid g4" style={{ marginBottom: 16 }}>
        {Object.entries(ROLE_HELP).map(([r, h]) => <div key={r} className="card card-b"><b>{ROLE_LABEL[r]}</b><div className="small muted" style={{ marginTop: 4 }}>{h}</div></div>)}
      </div>
      <div className="card"><div className="table-wrap">
        <table className="t">
          <thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Owner name in Excel</th><th>Email</th><th>Status</th><th>Last login</th><th /></tr></thead>
          <tbody>{d.data.items.map((u) => (
            <tr key={u.id}><td><b>{u.full_name}</b></td><td>{u.username}</td><td><span className="tag tag-blue">{ROLE_LABEL[u.role]}</span></td>
              <td>{u.owner_name || <span className="muted">—</span>}</td><td>{u.email}</td>
              <td>{u.is_active ? <span className="tag tag-green">Active</span> : <span className="tag tag-red">Disabled</span>}</td>
              <td className="small">{fmtDateTime(u.last_login_at)}</td>
              <td><button className="icon-btn" onClick={() => { setErr(null); setEdit({ ...u }); }}><Pencil size={16} /></button></td></tr>
          ))}</tbody>
        </table>
      </div></div>

      {edit && (
        <Modal title={edit.id ? `Edit ${edit.full_name}` : 'Add user'} size="sm" onClose={() => setEdit(null)} footer={<>
          <button className="btn" onClick={() => setEdit(null)}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={busy}>{busy && <Spinner />} Save</button>
        </>}>
          {err && <div className="alert alert-error" style={{ marginBottom: 10 }}>{err}</div>}
          <datalist id="owner-names">{meta.data?.owners.map((o) => <option key={o} value={o} />)}</datalist>
          <div className="grid" style={{ gap: 12 }}>
            <label className="f">Full name<input className="inp" value={edit.full_name || ''} onChange={(e) => setEdit({ ...edit, full_name: e.target.value })} /></label>
            {!edit.id && <label className="f">Username<input className="inp" value={edit.username || ''} onChange={(e) => setEdit({ ...edit, username: e.target.value })} /></label>}
            <label className="f">Email<input className="inp" type="email" value={edit.email || ''} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></label>
            <label className="f">Role<select className="inp" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>{d.data!.roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
              <span className="hint">{ROLE_HELP[edit.role || 'VIEWER']}</span></label>
            <label className="f">Owner name in Excel <span className="hint">e.g. “Raja Babu” — Developers can edit APIs where this name appears as API / Mobile / Web / Deployment owner</span>
              <input className="inp" list="owner-names" value={edit.owner_name || ''} onChange={(e) => setEdit({ ...edit, owner_name: e.target.value })} /></label>
            <label className="f">{edit.id ? 'Reset password (leave blank to keep)' : 'Temporary password'}<input className="inp" type="password" autoComplete="new-password" value={edit.password || ''} onChange={(e) => setEdit({ ...edit, password: e.target.value })} /></label>
            {edit.id && <label className="row"><input type="checkbox" checked={edit.is_active !== false} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} /> Account active</label>}
          </div>
        </Modal>
      )}
    </>
  );
}
