import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Smartphone, Globe } from 'lucide-react';
import { useFetch } from '../lib/useFetch';
import { qs } from '../lib/api';
import type { Api, Dashboard } from '../lib/types';
import { Loading, ErrorBox, PageHead, Status, StatCard } from '../components/ui';
import { StreamChart } from '../components/charts';
import { fmtDate } from '../lib/format';

export default function IntegrationTracking() {
  const dash = useFetch<Dashboard>('/dashboard');
  const [stream, setStream] = useState<'all' | 'mobile' | 'web'>('all');
  const [status, setStatus] = useState('');
  const f: Record<string, string> = {};
  if (status && stream !== 'web') f.mobile_status = status;
  if (status && stream === 'web') f.web_status = status;
  const list = useFetch<{ items: Api[]; total: number }>(`/apis${qs({ ...f, pageSize: 'all' })}`);

  if (dash.error) return <ErrorBox error={dash.error} retry={dash.reload} />;
  if (!dash.data || !list.data) return <Loading />;
  const { mobile, web } = dash.data.integration;
  const rows = list.data.items.filter((a) => {
    if (stream === 'mobile') return a.mobile_status !== 'Not Required' || a.mobile_owner;
    if (stream === 'web') return a.web_status !== 'Not Required' || a.web_owner;
    return true;
  });
  return (
    <>
      <PageHead title="Integration Tracking" sub="Mobile app and Web LOS integration status of every API" />
      <div className="stats">
        <StatCard label="Mobile Completed" value={mobile.completed} icon={<Smartphone />} color="green" />
        <StatCard label="Mobile In Progress" value={mobile.inProgress} icon={<Smartphone />} color="orange" />
        <StatCard label="Mobile Pending" value={mobile.pending} icon={<Smartphone />} color="grey" />
        <StatCard label="Web Completed" value={web.completed} icon={<Globe />} color="green" />
        <StatCard label="Web In Progress" value={web.inProgress} icon={<Globe />} color="orange" />
        <StatCard label="Web Pending" value={web.pending} icon={<Globe />} color="grey" />
      </div>
      <div className="card mt">
        <div className="card-h"><h3>Mobile vs Web</h3></div>
        <div className="card-b"><StreamChart streams={[{ name: 'Mobile', counts: mobile }, { name: 'Web', counts: web }]} /></div>
      </div>
      <div className="card mt">
        <div className="card-h">
          <div className="tabs" style={{ margin: 0, border: 0 }}>
            {(['all', 'mobile', 'web'] as const).map((s) => <button key={s} className={stream === s ? 'on' : ''} onClick={() => setStream(s)}>{s === 'all' ? 'All APIs' : s === 'mobile' ? 'Mobile (applicable)' : 'Web (applicable)'}</button>)}
          </div>
          <select className="inp" style={{ width: 200 }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{stream === 'web' ? 'Any web status' : 'Any mobile status'}</option>
            {['Pending', 'In Progress', 'Completed', 'Blocked', 'Not Required', 'Already Exist'].map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div className="table-wrap list-table">
          <table className="t">
            <thead><tr><th>#</th><th>API Name</th><th>API Status</th>
              {stream !== 'web' && <><th>Mobile Owner</th><th>Mobile Status</th><th>Mobile Start</th><th>Mobile Complete</th></>}
              {stream !== 'mobile' && <><th>Web Owner</th><th>Web Status</th><th>Web Start</th><th>Web Complete</th></>}
            </tr></thead>
            <tbody>{rows.map((a) => (
              <tr key={a.id}>
                <td>{a.api_no}</td><td className="name"><Link to={`/apis/${a.id}`}>{a.api_name}</Link></td><td><Status value={a.status} /></td>
                {stream !== 'web' && <><td>{a.mobile_owner}</td><td><Status value={a.mobile_status} /></td><td className="nowrap">{fmtDate(a.mobile_start_date)}</td><td className="nowrap">{fmtDate(a.mobile_complete_date)}</td></>}
                {stream !== 'mobile' && <><td>{a.web_owner}</td><td><Status value={a.web_status} /></td><td className="nowrap">{fmtDate(a.web_start_date)}</td><td className="nowrap">{fmtDate(a.web_complete_date)}</td></>}
              </tr>
            ))}</tbody>
          </table>
          {!rows.length && <div className="empty">No APIs.</div>}
        </div>
      </div>
    </>
  );
}
