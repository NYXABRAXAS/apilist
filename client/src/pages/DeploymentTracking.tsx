import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Rocket, CheckCircle2, Clock3, Ban } from 'lucide-react';
import { useFetch } from '../lib/useFetch';
import { qs } from '../lib/api';
import type { Api, Mis } from '../lib/types';
import { Loading, ErrorBox, PageHead, Status, StatCard } from '../components/ui';
import { StatusDonut } from '../components/charts';
import { fmtDate } from '../lib/format';

export default function DeploymentTracking() {
  const mis = useFetch<Mis>('/dashboard/mis');
  const [status, setStatus] = useState('');
  const list = useFetch<{ items: Api[] }>(`/apis${qs({ deployment_status: status, pageSize: 'all' })}`);
  if (mis.error) return <ErrorBox error={mis.error} retry={mis.reload} />;
  if (!mis.data || !list.data) return <Loading />;
  const d = mis.data.deployment;
  return (
    <>
      <PageHead title="Deployment Tracking" sub="Production deployment status of every API" />
      <div className="stats">
        <StatCard label="Deployment Completed" value={d.completed} icon={<CheckCircle2 />} color="green" />
        <StatCard label="Deployment In Progress" value={d.inProgress} icon={<Rocket />} color="orange" />
        <StatCard label="Deployment Pending" value={d.pending} icon={<Clock3 />} color="grey" />
        <StatCard label="Deployment Blocked" value={d.blocked} icon={<Ban />} color="red" />
        <StatCard label="Ready to Deploy" value={mis.data.readyToDeploy.length} icon={<Rocket />} color="blue" sub="API + integrations done" />
      </div>
      <div className="grid g2 mt">
        <div className="card"><div className="card-h"><h3>Deployment Status</h3></div><div className="card-b"><StatusDonut data={mis.data.deploymentBreakdown} onSlice={setStatus} /></div></div>
        <div className="card">
          <div className="card-h"><h3>Ready for Deployment</h3><small>API completed and mobile/web done or not required</small></div>
          <div className="table-wrap" style={{ maxHeight: 300 }}>
            <table className="t"><thead><tr><th>#</th><th>API Name</th><th>Owner</th><th>Status</th></tr></thead>
              <tbody>{mis.data.readyToDeploy.map((a) => <tr key={a.id}><td>{a.api_no}</td><td className="name"><Link to={`/apis/${a.id}`}>{a.api_name}</Link></td><td>{a.deployment_owner}</td><td><Status value={a.deployment_status} /></td></tr>)}</tbody>
            </table>
            {!mis.data.readyToDeploy.length && <div className="empty">Nothing ready yet.</div>}
          </div>
        </div>
      </div>
      <div className="card mt">
        <div className="card-h"><h3>All APIs – Deployment</h3>
          <select className="inp" style={{ width: 200 }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Any deployment status</option>
            {['Pending', 'In Progress', 'Completed', 'Blocked', 'Not Required', '(Blank)'].map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div className="table-wrap list-table">
          <table className="t">
            <thead><tr><th>#</th><th>API Name</th><th>Category</th><th>API Status</th><th>Mobile</th><th>Web</th><th>Deployment Owner</th><th>Deployment Status</th><th>Deployment Date</th></tr></thead>
            <tbody>{list.data.items.map((a) => (
              <tr key={a.id}><td>{a.api_no}</td><td className="name"><Link to={`/apis/${a.id}`}>{a.api_name}</Link></td><td>{a.category}</td>
                <td><Status value={a.status} /></td><td><Status value={a.mobile_status} /></td><td><Status value={a.web_status} /></td>
                <td>{a.deployment_owner}</td><td><Status value={a.deployment_status} /></td><td className="nowrap">{fmtDate(a.deployment_date)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    </>
  );
}
