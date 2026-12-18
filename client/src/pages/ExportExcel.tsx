import { useState } from 'react';
import { Download, FileSpreadsheet, FileBarChart2, Filter } from 'lucide-react';
import { download, qs } from '../lib/api';
import { useFetch } from '../lib/useFetch';
import type { Meta } from '../lib/types';
import { fmtDateTime } from '../lib/format';
import { PageHead, Spinner, useToast, Loading } from '../components/ui';

export default function ExportExcel() {
  const toast = useToast();
  const meta = useFetch<Meta>('/apis/meta');
  const history = useFetch<{ exports: any[] }>('/excel/history');
  const [f, setF] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (key: string, path: string) => {
    setBusy(key);
    try { const n = await download(path); toast('success', `Downloaded ${n}`); history.reload(); } catch (e: any) { toast('error', e.message); } finally { setBusy(null); }
  };
  const m = meta.data;
  const sel = (k: string, label: string, opts: string[]) => (
    <label className="f">{label}<select className="inp" value={f[k] || ''} onChange={(e) => setF({ ...f, [k]: e.target.value })}><option value="">All</option>{opts.map((o) => <option key={o}>{o}</option>)}</select></label>
  );

  return (
    <>
      <PageHead title="Export Excel" sub="Exports always contain the original 20 columns, so the file can be edited and imported back." />
      <div className="grid g3">
        <div className="card"><div className="card-b">
          <FileSpreadsheet size={28} color="#16a34a" />
          <h3 style={{ margin: '10px 0 6px' }}>All APIs</h3>
          <p className="muted small">Complete StratoNext Api List with every record and all 20 columns, dates and status values preserved.</p>
          <button className="btn btn-primary" onClick={() => run('all', '/excel/export')} disabled={!!busy}>{busy === 'all' ? <Spinner /> : <Download size={16} />} Export all</button>
        </div></div>
        <div className="card"><div className="card-b">
          <FileBarChart2 size={28} color="#2563eb" />
          <h3 style={{ margin: '10px 0 6px' }}>MIS Report</h3>
          <p className="muted small">Multi-sheet management report: summary KPIs, phase/category/developer progress, owner workload, overdue, blocked, ready to deploy.</p>
          <button className="btn btn-primary" onClick={() => run('mis', '/excel/mis')} disabled={!!busy}>{busy === 'mis' ? <Spinner /> : <Download size={16} />} Download MIS</button>
        </div></div>
        <div className="card"><div className="card-b">
          <FileSpreadsheet size={28} color="#6b7280" />
          <h3 style={{ margin: '10px 0 6px' }}>Blank template</h3>
          <p className="muted small">Empty workbook with the exact 20 headers, for adding new APIs in bulk.</p>
          <button className="btn" onClick={() => run('tpl', '/excel/template')} disabled={!!busy}>{busy === 'tpl' ? <Spinner /> : <Download size={16} />} Template</button>
        </div></div>
      </div>

      <div className="card mt">
        <div className="card-h"><h3 className="row"><Filter size={16} /> Export filtered records</h3><small>tip: you can also export from the API Master List with its filters</small></div>
        {!m ? <Loading /> : (
          <>
            <div className="filters">
              <label className="f search">API name contains<input className="inp" value={f.search || ''} onChange={(e) => setF({ ...f, search: e.target.value })} /></label>
              {sel('category', 'Category', m.categories)}
              {sel('phase', 'Phase', m.phases)}
              {sel('developer', 'Developer', m.developers)}
              {sel('status', 'API Status', m.statuses)}
              {sel('mobile_status', 'Mobile Integration', m.statuses)}
              {sel('web_status', 'Web Integration', m.statuses)}
              {sel('deployment_status', 'Deployment', m.statuses)}
              <label className="f">Deadline from<input type="date" className="inp" value={f.deadline_from || ''} onChange={(e) => setF({ ...f, deadline_from: e.target.value })} /></label>
              <label className="f">Deadline to<input type="date" className="inp" value={f.deadline_to || ''} onChange={(e) => setF({ ...f, deadline_to: e.target.value })} /></label>
            </div>
            <div className="card-b row">
              <button className="btn btn-primary" onClick={() => run('flt', `/excel/export${qs(f)}`)} disabled={!!busy}>{busy === 'flt' ? <Spinner /> : <Download size={16} />} Export filtered</button>
              <button className="btn btn-ghost" onClick={() => setF({})}>Clear</button>
            </div>
          </>
        )}
      </div>

      <div className="card mt">
        <div className="card-h"><h3>Export History</h3></div>
        {!history.data ? <Loading /> : (
          <div className="table-wrap" style={{ maxHeight: 360 }}>
            <table className="t">
              <thead><tr><th>Date & Time</th><th>File</th><th>Type</th><th className="right">Records</th><th>Filters</th><th>By</th></tr></thead>
              <tbody>{history.data.exports.map((h) => (
                <tr key={h.id}><td className="nowrap">{fmtDateTime(h.created_at)}</td><td>{h.file_name}</td><td><span className="tag">{h.export_type}</span></td>
                  <td className="right">{h.record_count}</td><td className="small muted">{h.filters && Object.keys(h.filters).length ? Object.entries(h.filters).map(([k, v]) => `${k}=${v}`).join(', ') : '—'}</td><td>{h.user_name}</td></tr>
              ))}</tbody>
            </table>
            {!history.data.exports.length && <div className="empty">No exports yet.</div>}
          </div>
        )}
      </div>
    </>
  );
}
