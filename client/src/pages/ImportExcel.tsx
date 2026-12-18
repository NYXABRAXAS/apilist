import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Upload, FileSpreadsheet, Download, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api, download } from '../lib/api';
import { useFetch } from '../lib/useFetch';
import { fmtDateTime } from '../lib/format';
import { PageHead, Spinner, useToast, Confirm, Loading } from '../components/ui';

interface PreviewRow {
  rowNumber: number; action: 'ADD' | 'UPDATE' | 'UNCHANGED' | 'ERROR'; matchedApiNo: number | null;
  record: Record<string, any>; changes: { field: string; label: string; from: any; to: any }[]; errors: string[]; warnings: string[];
}
interface Preview {
  token: string; fileName: string; sheetName: string; headerErrors: string[]; headerWarnings: string[];
  counts: { total: number; add: number; update: number; unchanged: number; skip: number; error: number };
  rows: PreviewRow[]; canApply: boolean;
}

const ACTION_TAG: Record<string, string> = { ADD: 'tag-green', UPDATE: 'tag-blue', UNCHANGED: '', ERROR: 'tag-red' };

export default function ImportExcel() {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [tab, setTab] = useState<'changes' | 'all' | 'errors'>('changes');
  const [allowRename, setAllowRename] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState<any>(null);
  const history = useFetch<{ imports: any[] }>('/excel/history');

  const upload = async (file?: File) => {
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name)) { toast('error', 'Please choose an .xlsx file'); return; }
    setBusy(true); setPreview(null); setResult(null);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('allowRename', String(allowRename));
      const p = await api<Preview>('/excel/import/preview', { form });
      setPreview(p);
      setTab(p.counts.error && !(p.counts.add + p.counts.update) ? 'errors' : 'changes');
    } catch (e: any) { toast('error', e.message); } finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  };

  const apply = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const r = await api(`/excel/import/${preview.token}/confirm`, { method: 'POST' });
      setResult(r); setPreview(null); setConfirm(false);
      toast('success', `Import complete: ${r.added} added, ${r.updated} updated`);
      history.reload();
    } catch (e: any) { toast('error', e.message); setConfirm(false); } finally { setBusy(false); }
  };

  const rows = preview?.rows.filter((r) => (tab === 'all' ? true : tab === 'errors' ? r.errors.length || r.warnings.length : r.action === 'ADD' || r.action === 'UPDATE')) || [];

  return (
    <>
      <PageHead title="Import Excel" sub="Upload the StratoNext Api List (.xlsx). You will see a preview before anything is saved.">
        <button className="btn" onClick={() => download('/excel/template', 'template.xlsx').catch((e) => toast('error', e.message))}><FileSpreadsheet size={16} /> Download template</button>
        <button className="btn" onClick={() => download('/excel/export', 'export.xlsx').catch((e) => toast('error', e.message))}><Download size={16} /> Download current data</button>
      </PageHead>

      <div className="card">
        <div className="card-b">
          <div className={`dropzone ${drag ? 'drag' : ''}`} onClick={() => fileRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files[0]); }}>
            {busy && !preview ? <><Spinner /><p>Reading and validating file…</p></> : <>
              <Upload size={34} color="#2563eb" />
              <p style={{ fontSize: 15, fontWeight: 600, margin: '10px 0 4px' }}>Drop the Excel file here or click to choose</p>
              <p className="muted small">Same 20 columns as “StratoNext Api List.xlsx”. Rows are matched by # (API ID), then by API Name + Category. Nothing is ever deleted by an import.</p>
            </>}
            <input ref={fileRef} type="file" accept=".xlsx" hidden onChange={(e) => upload(e.target.files?.[0])} />
          </div>
          <label className="row small" style={{ marginTop: 10 }}>
            <input type="checkbox" checked={allowRename} onChange={(e) => setAllowRename(e.target.checked)} />
            Allow this file to change existing API Names / Categories (off by default — names and categories are protected)
          </label>
        </div>
      </div>

      {result && (
        <div className="alert alert-success mt row"><CheckCircle2 size={18} />
          Import applied: <b>{result.added}</b> added, <b>{result.updated}</b> updated, {result.unchanged} unchanged, {result.errors} skipped with errors.
          <Link to="/activity">See changes in Activity Logs →</Link>
        </div>
      )}

      {preview && (
        <div className="card mt">
          <div className="card-h">
            <div><h3>Preview · {preview.fileName}</h3><small>Sheet “{preview.sheetName}” · {preview.counts.total} data rows</small></div>
            <div className="actions">
              {(preview.counts.error > 0 || preview.headerErrors.length > 0 || preview.rows.some((r) => r.warnings.length)) &&
                <button className="btn" onClick={() => download(`/excel/import/${preview.token}/errors`).catch((e) => toast('error', e.message))}><Download size={16} /> Error report (Excel)</button>}
              <button className="btn" onClick={() => setPreview(null)}>Cancel</button>
              <button className="btn btn-success" disabled={!preview.canApply || busy} onClick={() => setConfirm(true)}>Apply {preview.counts.add + preview.counts.update} change(s)</button>
            </div>
          </div>
          <div className="card-b">
            {preview.headerErrors.map((e) => <div key={e} className="alert alert-error" style={{ marginBottom: 8 }}>{e}</div>)}
            {preview.headerWarnings.map((e) => <div key={e} className="alert alert-warn" style={{ marginBottom: 8 }}>{e}</div>)}
            <div className="stats" style={{ marginBottom: 14 }}>
              <div className="card stat"><div><div className="v" style={{ color: '#16a34a' }}>{preview.counts.add}</div><div className="l">New records to add</div></div></div>
              <div className="card stat"><div><div className="v" style={{ color: '#2563eb' }}>{preview.counts.update}</div><div className="l">Existing records to update</div></div></div>
              <div className="card stat"><div><div className="v" style={{ color: '#6b7280' }}>{preview.counts.unchanged}</div><div className="l">Unchanged (skipped)</div></div></div>
              <div className="card stat"><div><div className="v" style={{ color: '#dc2626' }}>{preview.counts.error}</div><div className="l">Invalid rows (skipped)</div></div></div>
            </div>
            {!preview.canApply && !preview.headerErrors.length && <div className="alert alert-info" style={{ marginBottom: 10 }}>No new or changed records found — the portal already matches this file.</div>}
            <div className="tabs">
              <button className={tab === 'changes' ? 'on' : ''} onClick={() => setTab('changes')}>Adds & updates ({preview.counts.add + preview.counts.update})</button>
              <button className={tab === 'errors' ? 'on' : ''} onClick={() => setTab('errors')}>Errors & warnings ({preview.rows.filter((r) => r.errors.length || r.warnings.length).length})</button>
              <button className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>All rows ({preview.counts.total})</button>
            </div>
            <div className="table-wrap" style={{ maxHeight: 520 }}>
              <table className="t">
                <thead><tr><th>Excel row</th><th>Result</th><th>#</th><th>API Name</th><th>Category</th><th>Changes / problems</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.rowNumber} style={r.errors.length ? { background: '#fff5f5' } : undefined}>
                    <td>{r.rowNumber}</td>
                    <td><span className={`tag ${ACTION_TAG[r.action]}`}>{r.action === 'UNCHANGED' ? 'No change' : r.action === 'ERROR' ? 'Invalid' : r.action === 'ADD' ? 'Add' : 'Update'}</span></td>
                    <td>{r.record.api_no ?? <span className="muted">new</span>}</td>
                    <td className="name">{r.record.api_name || <span className="overdue-text">(missing)</span>}</td>
                    <td>{r.record.category}</td>
                    <td>
                      {r.errors.map((e) => <div key={e} className="small overdue-text row"><AlertTriangle size={13} /> {e}</div>)}
                      {r.warnings.map((e) => <div key={e} className="small" style={{ color: '#b45309' }}>⚠ {e}</div>)}
                      {r.changes.map((c) => <div key={c.field} className="chg">{c.label}: <del>{c.from ?? '(blank)'}</del> → <ins>{c.to ?? '(blank)'}</ins></div>)}
                    </td>
                  </tr>
                ))}</tbody>
              </table>
              {!rows.length && <div className="empty">Nothing to show here.</div>}
            </div>
          </div>
        </div>
      )}

      <div className="card mt">
        <div className="card-h"><h3>Import History</h3></div>
        {!history.data ? <Loading /> : (
          <div className="table-wrap" style={{ maxHeight: 360 }}>
            <table className="t">
              <thead><tr><th>Date & Time</th><th>File</th><th>Source</th><th className="right">Rows</th><th className="right">Added</th><th className="right">Updated</th><th className="right">Unchanged</th><th className="right">Errors</th><th>By</th></tr></thead>
              <tbody>{history.data.imports.map((h) => (
                <tr key={h.id}><td className="nowrap">{fmtDateTime(h.created_at)}</td><td>{h.file_name}</td><td><span className="tag">{h.source}</span></td>
                  <td className="right">{h.total_rows}</td><td className="right">{h.added}</td><td className="right">{h.updated}</td><td className="right">{h.unchanged}</td>
                  <td className="right">{h.errors ? <span className="tag tag-red">{h.errors}</span> : 0}</td><td>{h.user_name}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>

      {confirm && preview && (
        <Confirm title="Apply import?" confirmText="Yes, apply changes" busy={busy} onClose={() => setConfirm(false)} onConfirm={apply}
          message={<>
            <p>This will <b>add {preview.counts.add}</b> new API(s) and <b>update {preview.counts.update}</b> existing API(s) from <b>{preview.fileName}</b>.</p>
            <p className="muted small">{preview.counts.unchanged} unchanged and {preview.counts.error} invalid row(s) will be skipped. No records are deleted. Every change is written to the Activity Log and then synced to the Google Sheet.</p>
          </>} />
      )}
    </>
  );
}
