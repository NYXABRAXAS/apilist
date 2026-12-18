import { useEffect, useMemo, useState } from 'react';
import { Code2, Smartphone, Globe, Rocket, Info } from 'lucide-react';
import { api } from '../lib/api';
import type { Api, Meta } from '../lib/types';
import { useAuth } from '../lib/auth';
import { todayIso, fmtDateTime } from '../lib/format';
import { Modal, Spinner, useToast } from './ui';

type Form = Record<string, string>;
const KEYS = ['api_no', 'api_name', 'category', 'phase', 'developer', 'status', 'deadline_date', 'complete_date', 'remarks',
  'mobile_owner', 'mobile_status', 'mobile_start_date', 'mobile_complete_date', 'web_owner', 'web_status', 'web_start_date', 'web_complete_date',
  'deployment_owner', 'deployment_status', 'deployment_date'];

const AUTO: { status: string; done: string; start?: string }[] = [
  { status: 'status', done: 'complete_date' },
  { status: 'mobile_status', done: 'mobile_complete_date', start: 'mobile_start_date' },
  { status: 'web_status', done: 'web_complete_date', start: 'web_start_date' },
  { status: 'deployment_status', done: 'deployment_date' },
];

export default function EditApiModal({ apiRow, meta, onClose, onSaved }: { apiRow: Api | null; meta: Meta; onClose: () => void; onSaved: (a: Api) => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const isNew = !apiRow;
  const initial = useMemo<Form>(() => Object.fromEntries(KEYS.map((k) => [k, apiRow ? String((apiRow as any)[k] ?? '') : ''])), [apiRow]);
  const [form, setForm] = useState<Form>(initial);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoFilled, setAutoFilled] = useState<string[]>([]);
  useEffect(() => setForm(initial), [initial]);

  const editable = new Set(isNew ? KEYS : user?.editable_fields || []);
  const dis = (k: string) => !editable.has(k);

  const set = (k: string, v: string) => {
    setForm((f) => {
      const next = { ...f, [k]: v };
      const rule = AUTO.find((r) => r.status === k);
      const filled: string[] = [];
      if (rule && v !== initial[k]) {
        if (v === 'Completed' && !next[rule.done]) { next[rule.done] = todayIso(); filled.push(rule.done); }
        if (rule.start && (v === 'In Progress' || v === 'Completed') && !next[rule.start]) { next[rule.start] = todayIso(); filled.push(rule.start); }
      }
      if (filled.length) setAutoFilled((a) => [...new Set([...a, ...filled])]);
      return next;
    });
  };

  const changed = KEYS.filter((k) => form[k] !== initial[k]);

  const save = async () => {
    setError(null);
    if (!form.api_name.trim()) { setError('API Name is required'); return; }
    setSaving(true);
    try {
      const body: Record<string, any> = {};
      for (const k of changed) body[k] = form[k];
      let saved: Api;
      if (isNew) {
        saved = (await api<{ api: Api }>('/apis', { method: 'POST', body: { ...form } })).api;
        toast('success', `API "${saved.api_name}" added (# ${saved.api_no})`);
      } else {
        if (!changed.length) { onClose(); return; }
        body.version = apiRow!.version;
        if (note.trim()) body.change_note = note.trim();
        const r = await api<{ api: Api; changed: string[] }>(`/apis/${apiRow!.id}`, { method: 'PUT', body });
        saved = r.api;
        toast('success', `Saved ${r.changed.length} change(s) to "${saved.api_name}"`);
      }
      onSaved(saved);
    } catch (e: any) {
      setError(e.message);
      if (e.status === 409 && e.body?.current) toast('error', 'Someone else updated this API. Close and reopen to get the latest values.');
    } finally {
      setSaving(false);
    }
  };

  const statusOptions = (k: string) => {
    const opts = [...meta.standardStatuses];
    if (form[k] && !opts.includes(form[k])) opts.unshift(form[k]);
    return opts;
  };

  const txt = (k: string, label: string, cls = '', list?: string) => (
    <label className={`f ${cls}`}>{label}
      <input className="inp" value={form[k]} disabled={dis(k)} onChange={(e) => set(k, e.target.value)} list={list} />
    </label>
  );
  const date = (k: string, label: string) => (
    <label className="f">{label}{autoFilled.includes(k) && <span className="hint">auto-filled — change if needed</span>}
      <input type="date" className="inp" value={form[k]} disabled={dis(k)} onChange={(e) => { set(k, e.target.value); setAutoFilled((a) => a.filter((x) => x !== k)); }} />
    </label>
  );
  const sel = (k: string, label: string) => (
    <label className="f">{label}
      <select className="inp" value={form[k]} disabled={dis(k)} onChange={(e) => set(k, e.target.value)}>
        <option value="">— Select —</option>
        {statusOptions(k).map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
    </label>
  );

  return (
    <Modal
      title={isNew ? 'Add New API' : <>Edit API <span className="muted">#{apiRow!.api_no} · {apiRow!.api_name}</span></>}
      onClose={onClose}
      footer={<>
        {!isNew && <span className="small muted" style={{ marginRight: 'auto' }}>Last updated by {apiRow!.updated_by || '—'} · {fmtDateTime(apiRow!.updated_at)}</span>}
        <button className="btn" onClick={onClose} disabled={saving}>Cancel</button>
        <button className="btn btn-primary" onClick={save} disabled={saving || (!isNew && !changed.length)}>{saving && <Spinner />} Save{!isNew && changed.length ? ` (${changed.length})` : ''}</button>
      </>}
    >
      <datalist id="owners">{meta.owners.map((o) => <option key={o} value={o} />)}</datalist>
      <datalist id="categories">{meta.categories.map((o) => <option key={o} value={o} />)}</datalist>
      <datalist id="phases">{meta.phases.map((o) => <option key={o} value={o} />)}</datalist>
      {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}
      {user?.role === 'DEVELOPER' && <div className="alert alert-info row" style={{ marginBottom: 12 }}><Info size={16} /> As a Developer you can update statuses, dates and remarks. Owners and deadlines are managed by the Project Manager.</div>}

      <div className="form-sec">
        <h4><Code2 size={16} /> API Development</h4>
        <div className="fgrid">
          {isNew && <label className="f">API ID (#)<input className="inp" value={form.api_no} onChange={(e) => set('api_no', e.target.value.replace(/\D/g, ''))} placeholder="auto" /></label>}
          {txt('api_name', 'API Name *', isNew ? '' : 'span2')}
          {txt('category', 'Category', '', 'categories')}
          {txt('phase', 'Phase', '', 'phases')}
          {txt('developer', "API's (Developer / Owner)", '', 'owners')}
          {sel('status', 'API Status')}
          {date('deadline_date', 'Deadline Date')}
          {date('complete_date', 'Complete Date')}
          <label className="f span4">Remarks
            <textarea className="inp" rows={2} value={form.remarks} disabled={dis('remarks')} onChange={(e) => set('remarks', e.target.value)} />
          </label>
        </div>
      </div>
      <div className="form-sec">
        <h4><Smartphone size={16} /> Mobile Integration</h4>
        <div className="fgrid">
          {txt('mobile_owner', 'Mobile Integration Owner', '', 'owners')}
          {sel('mobile_status', 'Mobile Integration Status')}
          {date('mobile_start_date', 'Start Date')}
          {date('mobile_complete_date', 'Complete Date')}
        </div>
      </div>
      <div className="form-sec">
        <h4><Globe size={16} /> Web Integration</h4>
        <div className="fgrid">
          {txt('web_owner', 'Web Integration Owner', '', 'owners')}
          {sel('web_status', 'Web Integration Status')}
          {date('web_start_date', 'Start Date')}
          {date('web_complete_date', 'Complete Date')}
        </div>
      </div>
      <div className="form-sec">
        <h4><Rocket size={16} /> Deployment</h4>
        <div className="fgrid">
          {txt('deployment_owner', 'Deployment Owner', '', 'owners')}
          {sel('deployment_status', 'Deployment Status')}
          {date('deployment_date', 'Deployment Date')}
        </div>
      </div>
      {!isNew && (
        <label className="f">Change note (optional — saved in the activity log)
          <input className="inp" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. UAT sign-off received" maxLength={500} />
        </label>
      )}
    </Modal>
  );
}
