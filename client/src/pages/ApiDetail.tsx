import { Fragment, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Code2, Smartphone, Globe, Rocket, Check, Clock3, X, Minus } from 'lucide-react';
import { useFetch } from '../lib/useFetch';
import type { Api, ActivityLog, Meta } from '../lib/types';
import { fmtDate, fmtDateTime, isOverdue, SOURCE_LABEL } from '../lib/format';
import { Status, Loading, ErrorBox, PageHead } from '../components/ui';
import EditApiModal from '../components/EditApiModal';

function stepState(status?: string | null) {
  if (status === 'Completed' || status === 'Already Exist') return 'done';
  if (status === 'In Progress') return 'active';
  if (status === 'Blocked') return 'blocked';
  if (status === 'Not Required' || status === 'Not Available In Document') return 'na';
  return '';
}
const stepIcon = (s: string) => (s === 'done' ? <Check size={18} /> : s === 'blocked' ? <X size={18} /> : s === 'na' ? <Minus size={18} /> : <Clock3 size={16} />);

export default function ApiDetail() {
  const { id } = useParams();
  const d = useFetch<{ api: Api; history: ActivityLog[]; assigned: boolean }>(`/apis/${id}`);
  const meta = useFetch<Meta>('/apis/meta');
  const [editing, setEditing] = useState(false);

  if (d.error) return <ErrorBox error={d.error} retry={d.reload} />;
  if (!d.data) return <Loading />;
  const a = d.data.api;
  const od = isOverdue(a);
  const steps = [
    { title: 'API Development', icon: Code2, status: a.status, owner: a.developer, lines: [`Deadline: ${fmtDate(a.deadline_date) || '—'}`, `Completed: ${fmtDate(a.complete_date) || '—'}`] },
    { title: 'Mobile Integration', icon: Smartphone, status: a.mobile_status, owner: a.mobile_owner, lines: [`Start: ${fmtDate(a.mobile_start_date) || '—'}`, `Completed: ${fmtDate(a.mobile_complete_date) || '—'}`] },
    { title: 'Web Integration', icon: Globe, status: a.web_status, owner: a.web_owner, lines: [`Start: ${fmtDate(a.web_start_date) || '—'}`, `Completed: ${fmtDate(a.web_complete_date) || '—'}`] },
    { title: 'Deployment', icon: Rocket, status: a.deployment_status, owner: a.deployment_owner, lines: [`Date: ${fmtDate(a.deployment_date) || '—'}`] },
  ];
  const section = (title: string, icon: ReactNode, rows: [string, ReactNode][]) => (
    <div className="card">
      <div className="card-h"><h3 className="row">{icon} {title}</h3></div>
      <div className="card-b"><dl className="kv">{rows.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v || '—'}</dd></Fragment>)}</dl></div>
    </div>
  );

  // group history entries made in the same save
  const groups: { key: string; items: ActivityLog[] }[] = [];
  for (const h of d.data.history) {
    const key = h.batch_id || `x${h.id}`;
    const g = groups.find((x) => x.key === key);
    if (g) g.items.push(h); else groups.push({ key, items: [h] });
  }

  return (
    <>
      <Link to="/apis" className="row small" style={{ marginBottom: 10 }}><ArrowLeft size={15} /> Back to API Master List</Link>
      <PageHead title={a.api_name} sub={<span className="row"><span className="tag">#{a.api_no}</span><span className="tag tag-blue">{a.category}</span><span className="tag">{a.phase}</span><Status value={a.status} />{od && <span className="tag tag-red">Overdue</span>}</span>}>
        {a.can_edit && meta.data && <button className="btn btn-primary" onClick={() => setEditing(true)}><Pencil size={16} /> Edit / Update Status</button>}
      </PageHead>

      <div className="card">
        <div className="card-h"><h3>Progress Timeline</h3><small>Last updated by {a.updated_by || '—'} · {fmtDateTime(a.updated_at)}</small></div>
        <div className="card-b">
          <div className="timeline">
            {steps.map((s) => {
              const st = stepState(s.status);
              return (
                <div key={s.title} className={`tl-step ${st}`}>
                  <div className="tl-dot">{stepIcon(st)}</div>
                  <h5 className="row" style={{ justifyContent: 'center' }}><s.icon size={14} /> {s.title}</h5>
                  <div style={{ margin: '4px 0' }}><Status value={s.status} /></div>
                  <p>Owner: <b>{s.owner || '—'}</b></p>
                  {s.lines.map((l) => <p key={l}>{l}</p>)}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid g2 mt">
        {section('API Development', <Code2 size={16} />, [
          ['API Name', a.api_name], ['Category', a.category], ['Phase', a.phase], ['Assigned Developer', a.developer],
          ['Overall API Status', <Status value={a.status} />],
          ['Deadline Date', <span className={od ? 'overdue-text' : ''}>{fmtDate(a.deadline_date)}</span>], ['Completion Date', fmtDate(a.complete_date)],
          ['Remarks', a.remarks],
        ])}
        {section('Mobile Integration', <Smartphone size={16} />, [
          ['Owner', a.mobile_owner], ['Status', <Status value={a.mobile_status} />], ['Start Date', fmtDate(a.mobile_start_date)], ['Complete Date', fmtDate(a.mobile_complete_date)],
        ])}
        {section('Web Integration', <Globe size={16} />, [
          ['Owner', a.web_owner], ['Status', <Status value={a.web_status} />], ['Start Date', fmtDate(a.web_start_date)], ['Complete Date', fmtDate(a.web_complete_date)],
        ])}
        {section('Deployment', <Rocket size={16} />, [
          ['Owner', a.deployment_owner], ['Status', <Status value={a.deployment_status} />], ['Deployment Date', fmtDate(a.deployment_date)],
          ['Record created', `${fmtDateTime(a.created_at)} by ${a.created_by || '—'}`],
        ])}
      </div>

      <div className="card mt">
        <div className="card-h"><h3>Status Update History</h3><small>{d.data.history.length} change(s)</small></div>
        <div className="card-b">
          {!groups.length ? <div className="empty">No changes recorded yet.</div> : (
            <ul className="history">
              {groups.map((g) => {
                const h0 = g.items[0];
                return (
                  <li key={g.key}>
                    <span className={`hdot ${h0.source}`} />
                    <div style={{ flex: 1 }}>
                      <div className="row small"><b>{h0.user_name || 'System'}</b><span className="tag">{SOURCE_LABEL[h0.source] || h0.source}</span><span className="muted">{fmtDateTime(h0.created_at)}</span></div>
                      {g.items.map((h) => (
                        <div key={h.id} className="chg" style={{ marginTop: 4 }}>
                          {h.action === 'UPDATE'
                            ? <>{h.field_label}: <del>{h.old_value || '(blank)'}</del> → <ins>{h.new_value || '(blank)'}</ins></>
                            : <b>{h.action === 'CREATE' ? 'Record created' : h.action === 'DELETE' ? 'Record deleted' : h.action}</b>}
                        </div>
                      ))}
                      {h0.remarks && <div className="small muted" style={{ marginTop: 3 }}>“{h0.remarks}”</div>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {editing && meta.data && <EditApiModal apiRow={a} meta={meta.data} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); d.reload(); }} />}
    </>
  );
}
