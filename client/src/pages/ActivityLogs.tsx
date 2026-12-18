import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { useFetch } from '../lib/useFetch';
import { qs } from '../lib/api';
import type { ActivityLog } from '../lib/types';
import { fmtDateTime, SOURCE_LABEL } from '../lib/format';
import { Loading, ErrorBox, PageHead, Status } from '../components/ui';

const STATUS_FIELDS = ['status', 'mobile_status', 'web_status', 'deployment_status'];

export default function ActivityLogs() {
  const [f, setF] = useState({ search: '', source: '', action: '', from: '', to: '', statusOnly: '' });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => { setF((x) => ({ ...x, search })); setPage(1); }, 350); return () => clearTimeout(t); }, [search]);
  const d = useFetch<{ total: number; items: ActivityLog[]; pageSize: number }>(`/activity${qs({ ...f, page, pageSize: 50 })}`);
  const set = (k: string, v: string) => { setF({ ...f, [k]: v }); setPage(1); };
  const pages = d.data ? Math.max(1, Math.ceil(d.data.total / d.data.pageSize)) : 1;

  return (
    <>
      <PageHead title="Activity & Audit Log" sub="Every change from the portal, Excel imports and the Google Sheet. History is never overwritten.">
        <button className="btn" onClick={d.reload}><RefreshCw size={16} /> Refresh</button>
      </PageHead>
      <div className="card">
        <div className="filters">
          <label className="f search">Search (API, user, remarks)<input className="inp" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
          <label className="f">Source<select className="inp" value={f.source} onChange={(e) => set('source', e.target.value)}><option value="">All</option>{Object.entries(SOURCE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="f">Action<select className="inp" value={f.action} onChange={(e) => set('action', e.target.value)}><option value="">All</option>{['CREATE', 'UPDATE', 'DELETE'].map((a) => <option key={a}>{a}</option>)}</select></label>
          <label className="f">Changes<select className="inp" value={f.statusOnly} onChange={(e) => set('statusOnly', e.target.value)}><option value="">All fields</option><option value="true">Status changes only</option></select></label>
          <label className="f">From<input type="date" className="inp" value={f.from} onChange={(e) => set('from', e.target.value)} /></label>
          <label className="f">To<input type="date" className="inp" value={f.to} onChange={(e) => set('to', e.target.value)} /></label>
        </div>
        {d.error ? <div className="card-b"><ErrorBox error={d.error} /></div> : !d.data ? <Loading /> : (
          <div className="table-wrap list-table">
            <table className="t">
              <thead><tr><th>Date & Time</th><th>#</th><th>API Name</th><th>Field</th><th>Previous</th><th>Updated</th><th>Updated By</th><th>Source</th><th>Remarks</th></tr></thead>
              <tbody>{d.data.items.map((a) => {
                const isStatus = a.field && STATUS_FIELDS.includes(a.field);
                return (
                  <tr key={a.id}>
                    <td className="nowrap small">{fmtDateTime(a.created_at)}</td>
                    <td>{a.api_no}</td>
                    <td className="name">{a.api_id ? <Link to={`/apis/${a.api_id}`}>{a.api_name}</Link> : a.api_name}</td>
                    <td className="nowrap">{a.action === 'UPDATE' ? a.field_label : <span className={`tag ${a.action === 'DELETE' ? 'tag-red' : 'tag-green'}`}>{a.action === 'CREATE' ? 'Created' : 'Deleted'}</span>}</td>
                    <td>{isStatus ? <Status value={a.old_value} /> : <span className="small">{a.old_value ?? ''}</span>}</td>
                    <td>{isStatus ? <Status value={a.new_value} /> : <span className="small">{a.new_value ?? ''}</span>}</td>
                    <td className="nowrap">{a.user_name}</td>
                    <td><span className="tag">{SOURCE_LABEL[a.source] || a.source}</span></td>
                    <td className="remarks">{a.remarks}</td>
                  </tr>
                );
              })}</tbody>
            </table>
            {!d.data.items.length && <div className="empty">No activity matches.</div>}
          </div>
        )}
        {d.data && (
          <div className="pager"><span className="small muted">{d.data.total} entries</span><span className="spacer" />
            <button className="btn btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Prev</button>
            <span className="small">Page {page} / {pages}</span>
            <button className="btn btn-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next ›</button>
          </div>
        )}
      </div>
    </>
  );
}
