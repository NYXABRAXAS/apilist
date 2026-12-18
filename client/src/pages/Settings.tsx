import { useEffect, useState } from 'react';
import { RefreshCw, UploadCloud, Save, Database, Download, Sheet, KeyRound, Copy } from 'lucide-react';
import { api, download } from '../lib/api';
import { useFetch } from '../lib/useFetch';
import { useAuth, perms } from '../lib/auth';
import { fmtDateTime, timeAgo } from '../lib/format';
import { Loading, ErrorBox, PageHead, Spinner, useToast } from '../components/ui';
import ChangePassword from './ChangePassword';

export default function SettingsPage() {
  const { user, authRequired } = useAuth();
  const p = perms(user);
  const toast = useToast();
  const s = useFetch<any>('/settings');
  const log = useFetch<{ items: any[] }>('/settings/sync/log');
  const backups = useFetch<{ items: any[] }>(p.settings ? '/settings/backups' : null);
  const [form, setForm] = useState<any>({});
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { if (s.data) setForm(s.data); }, [s.data]);

  const act = async (key: string, fn: () => Promise<any>, ok: (r: any) => string) => {
    setBusy(key);
    try { const r = await fn(); toast('success', ok(r)); s.reload(); log.reload(); backups.reload(); } catch (e: any) { toast('error', e.message); } finally { setBusy(null); }
  };
  const copy = (t: string) => { navigator.clipboard.writeText(t); toast('info', 'Copied'); };

  if (s.error) return <ErrorBox error={s.error} retry={s.reload} />;
  if (!s.data) return <Loading />;
  const d = s.data;
  const locked = (k: string) => d.env_locked?.includes(k);
  const portalUrl = window.location.origin;

  return (
    <>
      <PageHead title="Settings" />

      <div className="card">
        <div className="card-h"><h3 className="row"><Sheet size={17} /> Google Sheet Sync</h3>
          <span className={`tag ${d.push_enabled ? 'tag-green' : 'tag-orange'}`}>{d.push_enabled ? 'Two-way sync active' : 'One-way (Sheet → Portal) — add Apps Script URL for Portal → Sheet'}</span></div>
        <div className="card-b">
          <div className="grid g4">
            <div><div className="small muted">Last sync</div><b>{timeAgo(d.last_sync_at)}</b></div>
            <div><div className="small muted">Last read from sheet</div><b>{fmtDateTime(d.last_pull_at)}</b></div>
            <div><div className="small muted">Last write to sheet</div><b>{fmtDateTime(d.last_push_at)}</b></div>
            <div><div className="small muted">Portal changes waiting for sheet</div><b>{d.pending_push}</b></div>
          </div>
          {d.sync_state?.lastError && <div className="alert alert-error mt">Last {d.sync_state.lastError.direction} error ({fmtDateTime(d.sync_state.lastError.at)}): {d.sync_state.lastError.message}</div>}
          {p.sync && (
            <div className="row mt">
              <button className="btn btn-primary" disabled={!!busy} onClick={() => act('pull', () => api('/settings/sync/pull', { method: 'POST' }), (r) => r.status === 'SKIPPED' ? r.message : `Sheet read via ${r.via}: ${r.added} added, ${r.updated} updated`)}>
                {busy === 'pull' ? <Spinner /> : <RefreshCw size={16} />} Sync now</button>
              <button className="btn" disabled={!!busy || !d.push_enabled} onClick={() => act('push', () => api('/settings/sync/push', { body: { all: true } }), (r) => `Wrote ${r.pushed} row(s) to the Google Sheet and refreshed the MIS tab`)}>
                {busy === 'push' ? <Spinner /> : <UploadCloud size={16} />} Re-write all rows to sheet</button>
              {d.google_sheet_id && <a className="btn btn-ghost" href={`https://docs.google.com/spreadsheets/d/${d.google_sheet_id}/edit`} target="_blank" rel="noreferrer">Open Google Sheet ↗</a>}
            </div>
          )}

          {p.settings && (
            <>
              <div className="hr" />
              <div className="fgrid">
                <label className="f span2">Google Sheet link or ID<input className="inp" disabled={locked('google_sheet_id')} value={form.google_sheet_id || ''} onChange={(e) => setForm({ ...form, google_sheet_id: e.target.value })} /></label>
                <label className="f">Sheet tab gid <span className="hint">0 = first tab</span><input className="inp" disabled={locked('google_sheet_gid')} value={form.google_sheet_gid || ''} onChange={(e) => setForm({ ...form, google_sheet_gid: e.target.value })} /></label>
                <label className="f">Auto sync every (minutes)<input className="inp" type="number" min={0.5} step={0.5} value={form.auto_pull_minutes || ''} onChange={(e) => setForm({ ...form, auto_pull_minutes: e.target.value })} /></label>
                <label className="f span2">Apps Script Web App URL <span className="hint">enables Portal → Sheet. Ends with /exec</span>
                  <input className="inp" disabled={locked('apps_script_url')} placeholder="https://script.google.com/macros/s/…/exec" value={form.apps_script_url || ''} onChange={(e) => setForm({ ...form, apps_script_url: e.target.value })} /></label>
                <label className="f">Auto sync<select className="inp" value={form.sync_enabled} onChange={(e) => setForm({ ...form, sync_enabled: e.target.value })}><option value="true">On</option><option value="false">Off</option></select></label>
                <label className="f">Sheet date format (CSV mode)<select className="inp" value={form.sheet_date_order} onChange={(e) => setForm({ ...form, sheet_date_order: e.target.value })}><option value="MDY">M/D/YYYY (US)</option><option value="DMY">D/M/YYYY (India/UK)</option></select></label>
                <label className="f span2">Project name<input className="inp" value={form.project_name || ''} onChange={(e) => setForm({ ...form, project_name: e.target.value })} /></label>
              </div>
              {d.env_locked?.length > 0 && <p className="small muted">Fields set by server environment variables are locked: {d.env_locked.join(', ')}</p>}
              <button className="btn btn-primary mt" disabled={!!busy} onClick={() => act('save', () => api('/settings', { method: 'PUT', body: form }), () => 'Settings saved')}>{busy === 'save' ? <Spinner /> : <Save size={16} />} Save settings</button>

              <div className="hr" />
              <h4 style={{ marginBottom: 8 }}>Set up Portal → Google Sheet (one time, ~5 minutes)</h4>
              <ol className="steps small">
                <li>Open the Google Sheet → <b>Extensions → Apps Script</b>. Replace the code with <span className="code">google-apps-script/Code.gs</span> from the project repository.</li>
                <li>At the top of the script set:<br />
                  <span className="code">PORTAL_URL = '{portalUrl}'</span> <button className="icon-btn" onClick={() => copy(portalUrl)}><Copy size={13} /></button><br />
                  <span className="code">SYNC_SECRET = '{d.sync_secret}'</span> <button className="icon-btn" onClick={() => copy(d.sync_secret)}><Copy size={13} /></button></li>
                <li><b>Deploy → New deployment → Web app</b>, Execute as <b>Me</b>, Who has access <b>Anyone</b>. Copy the <span className="code">/exec</span> URL into “Apps Script Web App URL” above and save.</li>
                <li>In the Apps Script editor run <span className="code">installTriggers</span> once (approve access). Sheet edits then reach the portal within seconds; otherwise they are picked up by the auto sync.</li>
                <li>Click <b>Sync now</b>. The script also maintains an <b>MIS Report</b> tab in the sheet.</li>
              </ol>
              <p className="small muted">How conflicts are handled: each field is compared with the value last seen in the sheet. A field edited in the sheet is copied to the portal; a field edited in the portal is written to the sheet. Rows are never deleted by a sync — only an Admin delete in the portal removes a row.</p>
            </>
          )}
        </div>
      </div>

      <div className="card mt">
        <div className="card-h"><h3>Sync Log</h3><button className="btn btn-sm" onClick={log.reload}><RefreshCw size={14} /></button></div>
        <div className="table-wrap" style={{ maxHeight: 320 }}>
          <table className="t">
            <thead><tr><th>When</th><th>Direction</th><th>Trigger</th><th>Result</th><th className="right">Added</th><th className="right">Updated</th><th className="right">Written</th><th>Message</th></tr></thead>
            <tbody>{(log.data?.items || []).map((l) => (
              <tr key={l.id}><td className="nowrap small">{fmtDateTime(l.created_at)}</td><td>{l.direction === 'PULL' ? 'Sheet → Portal' : 'Portal → Sheet'}</td><td><span className="tag">{l.trigger}</span></td>
                <td><span className={`tag ${l.status === 'SUCCESS' ? 'tag-green' : l.status === 'FAILED' ? 'tag-red' : ''}`}>{l.status}</span></td>
                <td className="right">{l.added}</td><td className="right">{l.updated}</td><td className="right">{l.pushed}</td><td className="remarks">{l.message}</td></tr>
            ))}</tbody>
          </table>
          {!log.data?.items?.length && <div className="empty">No sync runs yet.</div>}
        </div>
      </div>

      {p.settings && (
        <div className="card mt">
          <div className="card-h"><h3 className="row"><Database size={17} /> Backups</h3>
            <div className="actions">
              <button className="btn btn-sm" disabled={!!busy} onClick={() => act('bk', () => api('/settings/backups', { method: 'POST' }), (r) => `Backup saved: ${r.file}`)}>{busy === 'bk' ? <Spinner /> : <Database size={14} />} Backup now</button>
              <button className="btn btn-sm" onClick={() => download('/settings/backups/download', 'backup.json').catch((e) => toast('error', e.message))}><Download size={14} /> Download full backup (JSON)</button>
            </div>
          </div>
          <div className="card-b">
            <p className="small muted" style={{ marginTop: 0 }}>A JSON snapshot of all APIs, activity, import/export history and settings is saved automatically every day on the server (last 30 kept). For production also enable the database provider’s point-in-time backups (e.g. Supabase / Render Postgres).</p>
            <ul className="small">{(backups.data?.items || []).slice(0, 8).map((b) => <li key={b.file}>{b.file} · {(b.size / 1024).toFixed(0)} KB</li>)}</ul>
          </div>
        </div>
      )}

      {authRequired && (
        <div className="card mt">
          <div className="card-h"><h3 className="row"><KeyRound size={17} /> Change my password</h3></div>
          <div className="card-b"><ChangePassword /></div>
        </div>
      )}
    </>
  );
}
