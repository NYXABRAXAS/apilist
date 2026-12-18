import { useNavigate, Link } from 'react-router-dom';
import { Boxes, CheckCircle2, Clock3, Loader2, Smartphone, Globe, Rocket, AlertTriangle, RefreshCw, Ban } from 'lucide-react';
import { useFetch } from '../lib/useFetch';
import type { Dashboard } from '../lib/types';
import { StatCard, Loading, ErrorBox, PageHead, Status, Pct } from '../components/ui';
import { StatusDonut, GroupStackChart, StreamChart } from '../components/charts';
import { fmtDate, timeAgo } from '../lib/format';
import { qs } from '../lib/api';

export default function DashboardPage() {
  const { data, error, loading, reload } = useFetch<Dashboard>('/dashboard');
  const nav = useNavigate();
  const go = (f: Record<string, string>) => nav(`/apis${qs(f)}`);

  if (error) return <ErrorBox error={error} retry={reload} />;
  if (!data) return <Loading />;
  const c = data.cards;
  return (
    <>
      <PageHead title={data.projectName || 'StratoNext – Tractor Loan'} sub={<>Live status of all StratoNext APIs · last sync {timeAgo(data.lastSyncAt)} · as of {fmtDate(data.today)}</>}>
        <button className="btn" onClick={reload} disabled={loading}><RefreshCw size={16} /> Refresh</button>
      </PageHead>

      <div className="stats">
        <StatCard label="Total APIs" value={c.totalApis} icon={<Boxes />} color="blue" onClick={() => go({})} />
        <StatCard label="Completed APIs" value={c.completedApis} icon={<CheckCircle2 />} color="green" onClick={() => go({ status: 'Completed' })} />
        <StatCard label="Pending APIs" value={c.pendingApis} icon={<Clock3 />} color="grey" onClick={() => go({ status: 'Pending' })} />
        <StatCard label="APIs In Progress" value={c.inProgressApis} icon={<Loader2 />} color="orange" onClick={() => go({ status: 'In Progress' })} />
        <StatCard label="Overdue APIs" value={c.overdueApis} icon={<AlertTriangle />} color="red" onClick={() => go({ overdue: 'true' })} />
        <StatCard label="Blocked APIs" value={c.blockedApis} icon={<Ban />} color="red" onClick={() => go({ status: 'Blocked' })} />
        <StatCard label="Mobile Integration Completed" value={c.mobileCompleted} icon={<Smartphone />} color="green" onClick={() => go({ mobile_status: 'Completed' })} />
        <StatCard label="Mobile Integration Pending" value={c.mobilePending} icon={<Smartphone />} color="orange" sub="Pending + In Progress + Blocked" onClick={() => go({ mobile_status: 'Pending|In Progress|Blocked' })} />
        <StatCard label="Web Integration Completed" value={c.webCompleted} icon={<Globe />} color="green" onClick={() => go({ web_status: 'Completed' })} />
        <StatCard label="Web Integration Pending" value={c.webPending} icon={<Globe />} color="orange" sub="Pending + In Progress + Blocked" onClick={() => go({ web_status: 'Pending|In Progress|Blocked' })} />
        <StatCard label="Deployment Completed" value={c.deploymentCompleted} icon={<Rocket />} color="green" onClick={() => go({ deployment_status: 'Completed' })} />
        <StatCard label="Deployment Pending" value={c.deploymentPending} icon={<Rocket />} color="purple" onClick={() => go({ deployment_status: 'Pending|In Progress|Blocked|(Blank)' })} />
      </div>

      <div className="grid g3 mt">
        <div className="card">
          <div className="card-h"><h3>API Status Overview</h3><small>click a slice to filter</small></div>
          <div className="card-b"><StatusDonut data={data.statusOverview} onSlice={(s) => go({ status: s })} /></div>
        </div>
        <div className="card span2">
          <div className="card-h"><h3>Phase-wise API Progress</h3><Link to="/phase" className="small">Details →</Link></div>
          <div className="card-b"><GroupStackChart data={data.phaseProgress} onBar={(n) => go({ phase: n })} /></div>
        </div>
      </div>

      <div className="grid g2 mt">
        <div className="card">
          <div className="card-h"><h3>Category-wise API Progress</h3><small>{data.categoryProgress.length} categories</small></div>
          <div className="card-b"><GroupStackChart data={data.categoryProgress} horizontal onBar={(n) => go({ category: n })} /></div>
        </div>
        <div className="card">
          <div className="card-h"><h3>Developer-wise API Progress</h3><Link to="/developer" className="small">Details →</Link></div>
          <div className="card-b"><GroupStackChart data={data.developerProgress} horizontal onBar={(n) => go({ developer: n })} /></div>
        </div>
      </div>

      <div className="grid g2 mt">
        <div className="card">
          <div className="card-h"><h3>Mobile vs Web Integration Progress</h3><Link to="/integration" className="small">Details →</Link></div>
          <div className="card-b"><StreamChart streams={[{ name: 'Mobile', counts: data.integration.mobile }, { name: 'Web', counts: data.integration.web }]} /></div>
        </div>
        <div className="card">
          <div className="card-h"><h3>Deployment Progress</h3><Link to="/deployment" className="small">Details →</Link></div>
          <div className="card-b"><StatusDonut data={data.deploymentBreakdown} onSlice={(s) => go({ deployment_status: s })} /></div>
        </div>
      </div>

      <div className="grid g2 mt">
        <div className="card">
          <div className="card-h"><h3>Overdue APIs</h3><span className="tag tag-red">{data.overdueList.length}</span></div>
          <div className="table-wrap" style={{ maxHeight: 340 }}>
            {data.overdueList.length ? (
              <table className="t">
                <thead><tr><th>#</th><th>API Name</th><th>Developer</th><th>Deadline</th><th>Status</th></tr></thead>
                <tbody>{data.overdueList.map((o) => (
                  <tr key={o.id}><td>{o.api_no}</td><td className="name"><Link to={`/apis/${o.id}`}>{o.api_name}</Link></td><td>{o.developer}</td>
                    <td className="overdue-text nowrap">{fmtDate(o.deadline_date)}</td><td><Status value={o.status} /></td></tr>
                ))}</tbody>
              </table>
            ) : <div className="empty">No overdue APIs 🎉</div>}
          </div>
        </div>
        <div className="card">
          <div className="card-h"><h3>Phase Completion</h3></div>
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>Phase</th><th className="right">Total</th><th className="right">Done</th><th className="right">Overdue</th><th style={{ width: '40%' }}>Completion</th></tr></thead>
              <tbody>{data.phaseProgress.map((p) => (
                <tr key={p.name}><td><b>{p.name}</b></td><td className="right">{p.total}</td><td className="right">{p.completed}</td>
                  <td className="right">{p.overdue ? <span className="tag tag-red">{p.overdue}</span> : 0}</td><td><Pct value={p.completionPct} /></td></tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
