import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Download, Printer, RefreshCw } from 'lucide-react';
import { useFetch } from '../lib/useFetch';
import { download } from '../lib/api';
import type { GroupProgress, Mis } from '../lib/types';
import { fmtDate, fmtDateTime, timeAgo } from '../lib/format';
import { Loading, ErrorBox, PageHead, Pct, Status, Spinner, useToast } from '../components/ui';
import { StatusDonut, GroupStackChart, StreamChart } from '../components/charts';

function Kpi({ label, value, color }: { label: string; value: ReactNode; color?: string }) {
  return <div className="card stat"><div><div className="v" style={{ color }}>{value}</div><div className="l">{label}</div></div></div>;
}

function ProgTable({ rows, first }: { rows: GroupProgress[]; first: string }) {
  return (
    <div className="table-wrap">
      <table className="t">
        <thead><tr><th>{first}</th><th className="right">Total</th><th className="right">Completed</th><th className="right">In Prog.</th><th className="right">Pending</th><th className="right">Blocked</th><th className="right">Overdue</th><th style={{ minWidth: 140 }}>Completion</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.name}><td><b>{r.name}</b></td><td className="right">{r.total}</td><td className="right">{r.completed}</td><td className="right">{r.inProgress}</td>
            <td className="right">{r.pending}</td><td className="right">{r.blocked}</td><td className="right">{r.overdue ? <span className="tag tag-red">{r.overdue}</span> : 0}</td><td><Pct value={r.completionPct} /></td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export default function MisReport() {
  const d = useFetch<Mis>('/dashboard/mis');
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (d.error) return <ErrorBox error={d.error} retry={d.reload} />;
  if (!d.data) return <Loading />;
  const m = d.data;
  const c = m.cards;
  const dl = async () => {
    setBusy(true);
    try { toast('success', `Downloaded ${await download('/excel/mis')}`); } catch (e: any) { toast('error', e.message); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHead title="MIS Report" sub={<>StratoNext – Tractor Loan · generated {fmtDateTime(m.generatedAt)} · data synced {timeAgo(m.lastSyncAt)}</>}>
        <span className="no-print actions">
          <button className="btn" onClick={d.reload}><RefreshCw size={16} /> Refresh</button>
          <button className="btn" onClick={() => window.print()}><Printer size={16} /> Print / PDF</button>
          <button className="btn btn-primary" onClick={dl} disabled={busy}>{busy ? <Spinner /> : <Download size={16} />} Download MIS (Excel)</button>
        </span>
      </PageHead>

      <div className="card"><div className="card-h"><h3>1. Executive Summary</h3><small>as of {fmtDate(m.today)}</small></div>
        <div className="card-b">
          <div className="stats">
            <Kpi label="Total APIs" value={c.totalApis} />
            <Kpi label="Completed" value={c.completedApis} color="#16a34a" />
            <Kpi label="In Progress" value={c.inProgressApis} color="#ea580c" />
            <Kpi label="Pending" value={c.pendingApis} color="#6b7280" />
            <Kpi label="Blocked" value={c.blockedApis} color="#dc2626" />
            <Kpi label="Overdue" value={c.overdueApis} color="#dc2626" />
            <Kpi label="API completion" value={`${m.kpis.overallCompletionPct}%`} color="#16a34a" />
            <Kpi label="Mobile integration done" value={`${m.kpis.mobileCompletionPct}%`} />
            <Kpi label="Web integration done" value={`${m.kpis.webCompletionPct}%`} />
            <Kpi label="Deployment done" value={`${m.kpis.deploymentCompletionPct}%`} />
          </div>
          <p className="small muted" style={{ marginBottom: 0 }}>Completion % is measured on {m.kpis.applicableApis} applicable APIs (excluding Not Required / Already Exist / Not Available In Document). Integration % = completed ÷ (completed + pending + in progress + blocked).</p>
        </div>
      </div>

      <div className="grid g2 mt">
        <div className="card"><div className="card-h"><h3>2. API Status Overview</h3></div><div className="card-b"><StatusDonut data={m.statusOverview} /></div></div>
        <div className="card"><div className="card-h"><h3>3. Mobile vs Web vs Deployment</h3></div>
          <div className="card-b"><StreamChart streams={[{ name: 'Mobile', counts: m.integration.mobile }, { name: 'Web', counts: m.integration.web }, { name: 'Deployment', counts: m.deployment }]} /></div></div>
      </div>

      <div className="card mt"><div className="card-h"><h3>4. Phase-wise Progress</h3></div>
        <div className="card-b"><GroupStackChart data={m.phaseProgress} height={220} /></div><ProgTable rows={m.phaseProgress} first="Phase" /></div>
      <div className="grid g2 mt">
        <div className="card"><div className="card-h"><h3>5. Category-wise Progress</h3></div><ProgTable rows={m.categoryProgress} first="Category" /></div>
        <div className="card"><div className="card-h"><h3>6. Developer-wise Progress</h3></div><ProgTable rows={m.developerProgress} first="Developer" /></div>
      </div>

      <div className="card mt"><div className="card-h"><h3>7. Owner Workload (all streams)</h3><small>completed / total (open)</small></div>
        <div className="table-wrap"><table className="t">
          <thead><tr><th>Owner</th><th className="center">API Dev</th><th className="center">Mobile</th><th className="center">Web</th><th className="center">Deployment</th><th className="right">Overdue</th></tr></thead>
          <tbody>{m.ownerWorkload.map((o) => (
            <tr key={o.name}><td><b>{o.name}</b></td>
              {[o.api, o.mobile, o.web, o.deployment].map((s, i) => <td key={i} className="center">{s.total ? `${s.completed}/${s.total} (${s.open})` : '—'}</td>)}
              <td className="right">{o.overdue ? <span className="tag tag-red">{o.overdue}</span> : 0}</td></tr>
          ))}</tbody>
        </table></div>
      </div>

      <div className="grid g2 mt">
        <div className="card"><div className="card-h"><h3>8. Overdue APIs</h3><span className="tag tag-red">{m.overdueList.length}</span></div>
          <div className="table-wrap"><table className="t"><thead><tr><th>#</th><th>API</th><th>Developer</th><th>Deadline</th><th className="right">Days late</th></tr></thead>
            <tbody>{m.overdueList.map((o) => <tr key={o.id}><td>{o.api_no}</td><td className="name"><Link to={`/apis/${o.id}`}>{o.api_name}</Link></td><td>{o.developer}</td>
              <td className="overdue-text nowrap">{fmtDate(o.deadline_date)}</td><td className="right">{Math.round((new Date(m.today).getTime() - new Date(o.deadline_date).getTime()) / 86400000)}</td></tr>)}</tbody></table>
            {!m.overdueList.length && <div className="empty">None</div>}</div></div>
        <div className="card"><div className="card-h"><h3>9. Upcoming Deadlines</h3></div>
          <div className="table-wrap"><table className="t"><thead><tr><th>#</th><th>API</th><th>Developer</th><th>Deadline</th><th>Status</th></tr></thead>
            <tbody>{m.upcomingDeadlines.map((o) => <tr key={o.id}><td>{o.api_no}</td><td className="name"><Link to={`/apis/${o.id}`}>{o.api_name}</Link></td><td>{o.developer}</td><td className="nowrap">{fmtDate(o.deadline_date)}</td><td><Status value={o.status} /></td></tr>)}</tbody></table>
            {!m.upcomingDeadlines.length && <div className="empty">No open APIs with future deadlines</div>}</div></div>
      </div>

      <div className="grid g2 mt">
        <div className="card"><div className="card-h"><h3>10. Ready for Deployment</h3><span className="tag tag-green">{m.readyToDeploy.length}</span></div>
          <div className="table-wrap" style={{ maxHeight: 380 }}><table className="t"><thead><tr><th>#</th><th>API</th><th>Category</th><th>Deployment</th></tr></thead>
            <tbody>{m.readyToDeploy.map((o) => <tr key={o.id}><td>{o.api_no}</td><td className="name"><Link to={`/apis/${o.id}`}>{o.api_name}</Link></td><td>{o.category}</td><td><Status value={o.deployment_status} /></td></tr>)}</tbody></table></div></div>
        <div className="card"><div className="card-h"><h3>11. Blocked Items & Remarks</h3></div>
          <div className="table-wrap" style={{ maxHeight: 380 }}><table className="t"><thead><tr><th>#</th><th>API</th><th>Status</th><th>Remarks</th></tr></thead>
            <tbody>
              {m.blockedItems.map((o) => <tr key={`b${o.id}`}><td>{o.api_no}</td><td className="name"><Link to={`/apis/${o.id}`}>{o.api_name}</Link></td><td><Status value="Blocked" /></td><td className="remarks">{o.remarks}</td></tr>)}
              {m.remarksItems.filter((r) => !m.blockedItems.some((b) => b.id === r.id)).map((o) => <tr key={`r${o.id}`}><td>{o.api_no}</td><td className="name"><Link to={`/apis/${o.id}`}>{o.api_name}</Link></td><td><Status value={o.status} /></td><td className="remarks">{o.remarks}</td></tr>)}
            </tbody></table></div></div>
      </div>

      <div className="card mt"><div className="card-h"><h3>12. Recent Activity</h3><Link to="/activity" className="small no-print">All activity →</Link></div>
        <div className="table-wrap" style={{ maxHeight: 400 }}><table className="t"><thead><tr><th>When</th><th>API</th><th>Change</th><th>By</th><th>Source</th></tr></thead>
          <tbody>{m.recentActivity.map((a) => <tr key={a.id}><td className="nowrap small">{fmtDateTime(a.created_at)}</td><td>{a.api_name}</td>
            <td className="chg">{a.action === 'UPDATE' ? <>{a.field_label}: <del>{a.old_value || '(blank)'}</del> → <ins>{a.new_value || '(blank)'}</ins></> : a.action}</td>
            <td>{a.user_name}</td><td><span className="tag">{a.source}</span></td></tr>)}</tbody></table></div></div>
    </>
  );
}
