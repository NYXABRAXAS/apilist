import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useFetch } from '../lib/useFetch';
import { qs } from '../lib/api';
import type { Api, GroupProgress, Mis } from '../lib/types';
import { Loading, ErrorBox, PageHead, Pct, Progress, Status } from '../components/ui';
import { GroupStackChart } from '../components/charts';
import { STATUS_COLOR, fmtDate, isOverdue } from '../lib/format';

function GroupApis({ filter }: { filter: Record<string, string> }) {
  const d = useFetch<{ items: Api[] }>(`/apis${qs({ ...filter, pageSize: 'all' })}`);
  if (d.error) return <ErrorBox error={d.error} />;
  if (!d.data) return <Loading />;
  return (
    <table className="t" style={{ background: '#fbfcfe' }}>
      <thead><tr><th>#</th><th>API Name</th><th>Category</th><th>Developer</th><th>Status</th><th>Deadline</th><th>Mobile</th><th>Web</th><th>Deployment</th></tr></thead>
      <tbody>{d.data.items.map((a) => (
        <tr key={a.id}>
          <td>{a.api_no}</td><td className="name"><Link to={`/apis/${a.id}`}>{a.api_name}</Link></td><td>{a.category}</td><td>{a.developer}</td>
          <td><Status value={a.status} /></td><td className={isOverdue(a) ? 'overdue-text nowrap' : 'nowrap'}>{fmtDate(a.deadline_date)}</td>
          <td><Status value={a.mobile_status} /></td><td><Status value={a.web_status} /></td><td><Status value={a.deployment_status} /></td>
        </tr>
      ))}</tbody>
    </table>
  );
}

function GroupTable({ rows, filterKey, firstLabel }: { rows: GroupProgress[]; filterKey: string; firstLabel: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const tot = rows.reduce((a, r) => ({ total: a.total + r.total, completed: a.completed + r.completed, inProgress: a.inProgress + r.inProgress, pending: a.pending + r.pending, blocked: a.blocked + r.blocked, other: a.other + r.other, overdue: a.overdue + r.overdue }), { total: 0, completed: 0, inProgress: 0, pending: 0, blocked: 0, other: 0, overdue: 0 });
  return (
    <div className="table-wrap">
      <table className="t">
        <thead>
          <tr><th>{firstLabel}</th><th className="right">Total</th><th className="right">Completed</th><th className="right">In Progress</th><th className="right">Pending</th><th className="right">Blocked</th><th className="right">Other</th><th className="right">Overdue</th>
            <th style={{ minWidth: 160 }}>Status mix</th><th style={{ minWidth: 150 }}>Completion</th><th className="right">Mobile done/open</th><th className="right">Web done/open</th><th className="right">Deploy done/open</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <Fragment key={r.name}>
              <tr style={{ cursor: 'pointer' }} onClick={() => setOpen(open === r.name ? null : r.name)}>
                <td className="nowrap"><b className="row">{open === r.name ? <ChevronDown size={15} /> : <ChevronRight size={15} />}{r.name}</b></td>
                <td className="right">{r.total}</td><td className="right">{r.completed}</td><td className="right">{r.inProgress}</td><td className="right">{r.pending}</td>
                <td className="right">{r.blocked}</td><td className="right">{r.other}</td><td className="right">{r.overdue ? <span className="tag tag-red">{r.overdue}</span> : 0}</td>
                <td><Progress total={r.total} parts={[{ value: r.completed, color: STATUS_COLOR.Completed, label: 'Completed' }, { value: r.inProgress, color: STATUS_COLOR['In Progress'], label: 'In Progress' }, { value: r.pending, color: STATUS_COLOR.Pending, label: 'Pending' }, { value: r.blocked, color: STATUS_COLOR.Blocked, label: 'Blocked' }, { value: r.other, color: '#a5b4fc', label: 'Other' }]} /></td>
                <td><Pct value={r.completionPct} /></td>
                <td className="right">{r.mobileCompleted} / {r.mobilePending}</td><td className="right">{r.webCompleted} / {r.webPending}</td><td className="right">{r.deployCompleted} / {r.deployPending}</td>
              </tr>
              {open === r.name && <tr><td colSpan={13} style={{ padding: 0 }}><GroupApis filter={{ [filterKey]: r.name === '(Unassigned)' ? '(Blank)' : r.name }} /></td></tr>}
            </Fragment>
          ))}
          <tr className="total"><td>Total</td><td className="right">{tot.total}</td><td className="right">{tot.completed}</td><td className="right">{tot.inProgress}</td><td className="right">{tot.pending}</td><td className="right">{tot.blocked}</td><td className="right">{tot.other}</td><td className="right">{tot.overdue}</td><td colSpan={5} /></tr>
        </tbody>
      </table>
    </div>
  );
}

export function PhaseTracking() {
  const d = useFetch<Mis>('/dashboard/mis');
  if (d.error) return <ErrorBox error={d.error} retry={d.reload} />;
  if (!d.data) return <Loading />;
  return (
    <>
      <PageHead title="Phase-wise Tracking" sub="Progress of every phase. Click a phase to see its APIs." />
      <div className="card"><div className="card-b"><GroupStackChart data={d.data.phaseProgress} /></div></div>
      <div className="card mt"><GroupTable rows={d.data.phaseProgress} filterKey="phase" firstLabel="Phase" /></div>
      <div className="card mt">
        <div className="card-h"><h3>Category-wise Progress</h3></div>
        <GroupTable rows={d.data.categoryProgress} filterKey="category" firstLabel="Category" />
      </div>
    </>
  );
}

export function DeveloperTracking() {
  const d = useFetch<Mis>('/dashboard/mis');
  if (d.error) return <ErrorBox error={d.error} retry={d.reload} />;
  if (!d.data) return <Loading />;
  return (
    <>
      <PageHead title="Developer-wise Tracking" sub="API development owner (“Api's” column). Click a developer to see their APIs." />
      <div className="card"><div className="card-b"><GroupStackChart data={d.data.developerProgress} horizontal /></div></div>
      <div className="card mt"><GroupTable rows={d.data.developerProgress} filterKey="developer" firstLabel="Developer" /></div>
      <div className="card mt">
        <div className="card-h"><h3>Owner Workload across all streams</h3><small>done / total · open = Pending + In Progress + Blocked</small></div>
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>Owner</th><th className="center">API Development</th><th className="center">Mobile Integration</th><th className="center">Web Integration</th><th className="center">Deployment</th><th className="right">API Overdue</th><th /></tr></thead>
            <tbody>{d.data.ownerWorkload.map((o) => (
              <tr key={o.name}>
                <td><b>{o.name}</b></td>
                {[o.api, o.mobile, o.web, o.deployment].map((s, i) => (
                  <td key={i} className="center">{s.total ? <>{s.completed}/{s.total} <span className="muted small">({s.open} open)</span></> : <span className="muted">—</span>}</td>
                ))}
                <td className="right">{o.overdue ? <span className="tag tag-red">{o.overdue}</span> : 0}</td>
                <td><Link to={`/apis?owner=${encodeURIComponent(o.name)}`} className="small">View APIs →</Link></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    </>
  );
}
