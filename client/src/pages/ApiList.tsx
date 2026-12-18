import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Pencil, Download, Plus, X, ArrowUp, ArrowDown, Search, Trash2, RefreshCw } from 'lucide-react';
import { api, download, qs } from '../lib/api';
import { useFetch } from '../lib/useFetch';
import type { Api, Meta } from '../lib/types';
import { useAuth, perms } from '../lib/auth';
import { fmtDate, isOverdue, fmtDateTime } from '../lib/format';
import { Status, Loading, ErrorBox, PageHead, useToast, Confirm } from '../components/ui';
import EditApiModal from '../components/EditApiModal';

const FILTER_KEYS = ['search', 'category', 'phase', 'developer', 'status', 'mobile_status', 'web_status', 'deployment_status', 'deadline_from', 'deadline_to', 'overdue', 'owner'];

const COLS: { key: keyof Api; label: string; date?: boolean; status?: boolean }[] = [
  { key: 'api_no', label: '#' },
  { key: 'api_name', label: 'API Name' },
  { key: 'category', label: 'Category' },
  { key: 'phase', label: 'Phase' },
  { key: 'developer', label: "API's (Developer)" },
  { key: 'status', label: 'Status', status: true },
  { key: 'deadline_date', label: 'Deadline Date', date: true },
  { key: 'complete_date', label: 'Complete Date', date: true },
  { key: 'remarks', label: 'Remarks' },
  { key: 'mobile_owner', label: 'Mobile Integration' },
  { key: 'mobile_status', label: 'Mobile Integration Status', status: true },
  { key: 'mobile_start_date', label: 'Mobile Start Date', date: true },
  { key: 'mobile_complete_date', label: 'Mobile Complete Date', date: true },
  { key: 'web_owner', label: 'Web Integration' },
  { key: 'web_status', label: 'Web Integration Status', status: true },
  { key: 'web_start_date', label: 'Web Start Date', date: true },
  { key: 'web_complete_date', label: 'Web Complete Date', date: true },
  { key: 'deployment_owner', label: 'Deployment' },
  { key: 'deployment_status', label: 'Deployment Status', status: true },
  { key: 'deployment_date', label: 'Deployment Date', date: true },
  { key: 'updated_at', label: 'Last Updated' },
];

export default function ApiList() {
  const [sp, setSp] = useSearchParams();
  const { user } = useAuth();
  const p = perms(user);
  const toast = useToast();
  const meta = useFetch<Meta>('/apis/meta');
  const [searchText, setSearchText] = useState(sp.get('search') || '');
  const [editing, setEditing] = useState<Api | null | 'new'>(null);
  const [deleting, setDeleting] = useState<Api | null>(null);
  const [busy, setBusy] = useState(false);

  const filters = useMemo(() => Object.fromEntries(FILTER_KEYS.map((k) => [k, sp.get(k) || ''])), [sp]);
  const sort = sp.get('sort') || 'api_no';
  const dir = sp.get('dir') || 'asc';
  const page = Number(sp.get('page') || 1);
  const pageSize = sp.get('pageSize') || '25';
  const query = qs({ ...filters, sort, dir, page, pageSize });
  const list = useFetch<{ total: number; items: Api[]; page: number; pageSize: number }>(`/apis${query}`);

  // debounce search box -> URL
  useEffect(() => {
    const t = setTimeout(() => { if ((sp.get('search') || '') !== searchText) update({ search: searchText }); }, 350);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText]);

  function update(patch: Record<string, string>, resetPage = true) {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
    if (resetPage) next.delete('page');
    setSp(next, { replace: true });
  }
  const setSort = (k: string) => update({ sort: k, dir: sort === k && dir === 'asc' ? 'desc' : 'asc' }, false);
  const activeCount = FILTER_KEYS.filter((k) => filters[k]).length;
  const clear = () => { setSearchText(''); setSp(new URLSearchParams(), { replace: true }); };

  const exportFiltered = async () => {
    setBusy(true);
    try {
      const name = await download(`/excel/export${qs({ ...filters, sort, dir })}`);
      toast('success', `Exported ${list.data?.total ?? ''} record(s) → ${name}`);
    } catch (e: any) { toast('error', e.message); } finally { setBusy(false); }
  };

  const doDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await api(`/apis/${deleting.id}`, { method: 'DELETE', body: { reason: 'Deleted from API Master List' } });
      toast('success', `Deleted "${deleting.api_name}" (history kept in Activity Logs)`);
      setDeleting(null);
      list.reload();
    } catch (e: any) { toast('error', e.message); } finally { setBusy(false); }
  };

  const m = meta.data;
  const sel = (k: string, label: string, options: string[]) => (
    <label className="f">{label}
      <select className="inp" value={filters[k]} onChange={(e) => update({ [k]: e.target.value })}>
        <option value="">All</option>
        {filters[k] && !options.includes(filters[k]) && <option value={filters[k]}>{filters[k].replace(/\|/g, ' / ')}</option>}
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
        {k.endsWith('status') && <option value="(Blank)">(Blank)</option>}
      </select>
    </label>
  );

  const totalPages = list.data ? Math.max(1, Math.ceil(list.data.total / Number(list.data.pageSize || 1))) : 1;

  return (
    <>
      <PageHead title="API Master List" sub={list.data ? <>{list.data.total} record(s){activeCount ? ` · ${activeCount} filter(s) applied` : ''}</> : 'Loading…'}>
        <button className="btn" onClick={() => list.reload()}><RefreshCw size={16} /> Refresh</button>
        {p.importExport && <button className="btn" onClick={exportFiltered} disabled={busy}><Download size={16} /> Export {activeCount ? 'Filtered' : 'All'} to Excel</button>}
        {p.createDelete && m && <button className="btn btn-primary" onClick={() => setEditing('new')}><Plus size={16} /> Add API</button>}
      </PageHead>

      <div className="card">
        {m ? (
          <div className="filters">
            <label className="f search">Search API name
              <div style={{ position: 'relative' }}>
                <Search size={15} style={{ position: 'absolute', left: 10, top: 11, color: '#9ca3af' }} />
                <input className="inp" style={{ paddingLeft: 32 }} value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="Type to search…" />
              </div>
            </label>
            {sel('category', 'Category', m.categories)}
            {sel('phase', 'Phase', m.phases)}
            {sel('developer', 'Developer', m.developers)}
            {sel('status', 'API Status', m.statuses)}
            {sel('mobile_status', 'Mobile Integration', m.statuses)}
            {sel('web_status', 'Web Integration', m.statuses)}
            {sel('deployment_status', 'Deployment', m.statuses)}
            <label className="f">Deadline from<input type="date" className="inp" value={filters.deadline_from} onChange={(e) => update({ deadline_from: e.target.value })} /></label>
            <label className="f">Deadline to<input type="date" className="inp" value={filters.deadline_to} onChange={(e) => update({ deadline_to: e.target.value })} /></label>
            <label className="f">Overdue
              <select className="inp" value={filters.overdue} onChange={(e) => update({ overdue: e.target.value })}><option value="">All</option><option value="true">Overdue only</option></select>
            </label>
            <div className="f" style={{ justifyContent: 'flex-end' }}>
              <button className="btn" onClick={clear} disabled={!activeCount}><X size={15} /> Clear filters</button>
            </div>
          </div>
        ) : meta.error ? <ErrorBox error={meta.error} /> : <Loading />}

        {list.error ? <div className="card-b"><ErrorBox error={list.error} retry={list.reload} /></div> : !list.data ? <Loading /> : (
          <div className="table-wrap list-table">
            <table className="t">
              <thead>
                <tr>
                  {COLS.map((c) => (
                    <th key={c.key} className={`sortable ${c.key === 'api_name' ? 'sticky-col' : ''}`} onClick={() => setSort(c.key)}>
                      {c.label} {sort === c.key && (dir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                    </th>
                  ))}
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((a) => {
                  const od = isOverdue(a);
                  return (
                    <tr key={a.id} style={list.loading ? { opacity: .6 } : undefined}>
                      {COLS.map((c) => {
                        const v = a[c.key] as any;
                        if (c.key === 'api_name') return <td key={c.key} className="name sticky-col"><Link to={`/apis/${a.id}`}>{v}</Link>{od && <span className="tag tag-red" style={{ marginLeft: 6 }}>Overdue</span>}</td>;
                        if (c.status) return <td key={c.key}><Status value={v} /></td>;
                        if (c.date) return <td key={c.key} className={`nowrap ${c.key === 'deadline_date' && od ? 'overdue-text' : ''}`}>{fmtDate(v)}</td>;
                        if (c.key === 'remarks') return <td key={c.key} className="remarks">{v}</td>;
                        if (c.key === 'updated_at') return <td key={c.key} className="small muted nowrap">{fmtDateTime(v)}<br />{a.updated_by}</td>;
                        return <td key={c.key} className="nowrap">{v}</td>;
                      })}
                      <td className="nowrap">
                        {a.can_edit && <button className="icon-btn" title="Edit" onClick={() => setEditing(a)}><Pencil size={16} /></button>}
                        {p.createDelete && <button className="icon-btn" title="Delete" onClick={() => setDeleting(a)}><Trash2 size={16} /></button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!list.data.items.length && <div className="empty">No APIs match these filters.</div>}
          </div>
        )}
        {list.data && (
          <div className="pager">
            <span className="muted small">Showing {list.data.items.length ? (page - 1) * Number(list.data.pageSize) + 1 : 0}–{(page - 1) * Number(list.data.pageSize) + list.data.items.length} of <b>{list.data.total}</b></span>
            <span className="spacer" />
            <label className="row small">Rows
              <select className="inp" style={{ width: 80 }} value={pageSize} onChange={(e) => update({ pageSize: e.target.value })}>
                {['10', '25', '50', '100', 'all'].map((n) => <option key={n} value={n}>{n === 'all' ? 'All' : n}</option>)}
              </select>
            </label>
            <button className="btn btn-sm" disabled={page <= 1} onClick={() => update({ page: String(page - 1) }, false)}>‹ Prev</button>
            <span className="small">Page {page} / {totalPages}</span>
            <button className="btn btn-sm" disabled={page >= totalPages} onClick={() => update({ page: String(page + 1) }, false)}>Next ›</button>
          </div>
        )}
      </div>

      {editing && m && (
        <EditApiModal apiRow={editing === 'new' ? null : editing} meta={m} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); list.reload(); meta.reload(); }} />
      )}
      {deleting && (
        <Confirm title="Delete API" danger confirmText="Delete" busy={busy} onClose={() => setDeleting(null)} onConfirm={doDelete}
          message={<p>Delete <b>#{deleting.api_no} {deleting.api_name}</b>? It will be hidden from the portal, exports and the Google Sheet. Its change history stays in the Activity Log.</p>} />
      )}
    </>
  );
}
