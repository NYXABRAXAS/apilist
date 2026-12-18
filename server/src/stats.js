import { CLOSED_STATUSES, STATUS_VALUES } from './columns.js';
import { todayIso } from './apiService.js';

const isOverdue = (a, today) => a.deadline_date && a.deadline_date < today && !CLOSED_STATUSES.includes(a.status);
const cnt = (arr, fn) => arr.reduce((n, x) => n + (fn(x) ? 1 : 0), 0);
const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);

function statusBreakdown(apis, field) {
  const map = new Map(STATUS_VALUES.map((s) => [s, 0]));
  for (const a of apis) {
    const s = a[field] || '(Blank)';
    map.set(s, (map.get(s) || 0) + 1);
  }
  return [...map.entries()].map(([status, count]) => ({ status, count })).filter((x) => x.count > 0 || STATUS_VALUES.slice(0, 4).includes(x.status));
}

function groupProgress(apis, keyFn, today) {
  const groups = new Map();
  for (const a of apis) {
    const k = keyFn(a) || '(Unassigned)';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(a);
  }
  return [...groups.entries()].map(([name, list]) => {
    const completed = cnt(list, (a) => a.status === 'Completed');
    const applicable = cnt(list, (a) => !['Not Required', 'Not Available In Document', 'Already Exist'].includes(a.status));
    return {
      name,
      total: list.length,
      completed,
      inProgress: cnt(list, (a) => a.status === 'In Progress'),
      pending: cnt(list, (a) => a.status === 'Pending'),
      blocked: cnt(list, (a) => a.status === 'Blocked'),
      other: cnt(list, (a) => !['Completed', 'In Progress', 'Pending', 'Blocked'].includes(a.status)),
      overdue: cnt(list, (a) => isOverdue(a, today)),
      mobileCompleted: cnt(list, (a) => a.mobile_status === 'Completed'),
      mobilePending: cnt(list, (a) => ['Pending', 'In Progress', 'Blocked'].includes(a.mobile_status)),
      webCompleted: cnt(list, (a) => a.web_status === 'Completed'),
      webPending: cnt(list, (a) => ['Pending', 'In Progress', 'Blocked'].includes(a.web_status)),
      deployCompleted: cnt(list, (a) => a.deployment_status === 'Completed'),
      deployPending: cnt(list, (a) => a.deployment_status !== 'Completed' && !['Not Required', 'Already Exist'].includes(a.deployment_status)),
      completionPct: pct(completed, applicable || list.length),
    };
  }).sort((x, y) => y.total - x.total || x.name.localeCompare(y.name));
}

/** All dashboard numbers, computed from the live database rows. */
export function computeDashboard(apis) {
  const today = todayIso();
  const total = apis.length;
  const integ = (field) => ({
    completed: cnt(apis, (a) => a[field] === 'Completed'),
    inProgress: cnt(apis, (a) => a[field] === 'In Progress'),
    pending: cnt(apis, (a) => a[field] === 'Pending'),
    blocked: cnt(apis, (a) => a[field] === 'Blocked'),
    notRequired: cnt(apis, (a) => a[field] === 'Not Required'),
    other: cnt(apis, (a) => !['Completed', 'In Progress', 'Pending', 'Blocked', 'Not Required'].includes(a[field])),
  });
  const cards = {
    totalApis: total,
    completedApis: cnt(apis, (a) => a.status === 'Completed'),
    pendingApis: cnt(apis, (a) => a.status === 'Pending'),
    inProgressApis: cnt(apis, (a) => a.status === 'In Progress'),
    blockedApis: cnt(apis, (a) => a.status === 'Blocked'),
    mobileCompleted: cnt(apis, (a) => a.mobile_status === 'Completed'),
    mobilePending: cnt(apis, (a) => ['Pending', 'In Progress', 'Blocked'].includes(a.mobile_status)),
    webCompleted: cnt(apis, (a) => a.web_status === 'Completed'),
    webPending: cnt(apis, (a) => ['Pending', 'In Progress', 'Blocked'].includes(a.web_status)),
    deploymentCompleted: cnt(apis, (a) => a.deployment_status === 'Completed'),
    deploymentPending: cnt(apis, (a) => a.deployment_status !== 'Completed' && !['Not Required', 'Already Exist'].includes(a.deployment_status)),
    overdueApis: cnt(apis, (a) => isOverdue(a, today)),
  };
  return {
    today,
    cards,
    statusOverview: statusBreakdown(apis, 'status'),
    phaseProgress: groupProgress(apis, (a) => a.phase, today).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
    categoryProgress: groupProgress(apis, (a) => a.category, today),
    developerProgress: groupProgress(apis, (a) => normalizeName(a.developer), today),
    integration: { mobile: integ('mobile_status'), web: integ('web_status') },
    deployment: integ('deployment_status'),
    deploymentBreakdown: statusBreakdown(apis, 'deployment_status'),
    overdueList: apis.filter((a) => isOverdue(a, today))
      .map((a) => ({ id: a.id, api_no: a.api_no, api_name: a.api_name, developer: a.developer, deadline_date: a.deadline_date, status: a.status }))
      .sort((a, b) => a.deadline_date.localeCompare(b.deadline_date)),
  };
}

/** Group owners case-insensitively ("Raja babu" == "Raja Babu") for reporting only — stored values are untouched. */
export function normalizeName(n) {
  if (!n) return null;
  return n.trim().split(/\s+/).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}

/** Owner-wise workload across all four streams (API dev, mobile, web, deployment). */
export function ownerWorkload(apis) {
  const today = todayIso();
  const map = new Map();
  const add = (name, stream, status, a) => {
    const n = normalizeName(name);
    if (!n) return;
    if (!map.has(n)) map.set(n, { name: n, api: { total: 0, completed: 0, open: 0 }, mobile: { total: 0, completed: 0, open: 0 }, web: { total: 0, completed: 0, open: 0 }, deployment: { total: 0, completed: 0, open: 0 }, overdue: 0 });
    const o = map.get(n)[stream];
    o.total++;
    if (status === 'Completed') o.completed++;
    else if (['Pending', 'In Progress', 'Blocked'].includes(status)) o.open++;
    if (stream === 'api' && isOverdue(a, today)) map.get(n).overdue++;
  };
  for (const a of apis) {
    add(a.developer, 'api', a.status, a);
    add(a.mobile_owner, 'mobile', a.mobile_status, a);
    add(a.web_owner, 'web', a.web_status, a);
    add(a.deployment_owner, 'deployment', a.deployment_status, a);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function computeMis(apis, recentActivity = []) {
  const dash = computeDashboard(apis);
  const today = dash.today;
  const applicable = cnt(apis, (a) => !['Not Required', 'Not Available In Document', 'Already Exist'].includes(a.status));
  const upcoming = apis
    .filter((a) => a.deadline_date && a.deadline_date >= today && !CLOSED_STATUSES.includes(a.status))
    .sort((a, b) => a.deadline_date.localeCompare(b.deadline_date))
    .slice(0, 25)
    .map((a) => ({ id: a.id, api_no: a.api_no, api_name: a.api_name, developer: a.developer, deadline_date: a.deadline_date, status: a.status }));
  const blocked = apis.filter((a) => [a.status, a.mobile_status, a.web_status, a.deployment_status].includes('Blocked'))
    .map((a) => ({ id: a.id, api_no: a.api_no, api_name: a.api_name, developer: a.developer, status: a.status, mobile_status: a.mobile_status, web_status: a.web_status, deployment_status: a.deployment_status, remarks: a.remarks }));
  const withRemarks = apis.filter((a) => a.remarks).map((a) => ({ id: a.id, api_no: a.api_no, api_name: a.api_name, category: a.category, status: a.status, remarks: a.remarks }));
  // "Ready for deployment": API + all required integrations done, deployment not yet done.
  const readyToDeploy = apis.filter((a) => a.status === 'Completed'
    && ['Completed', 'Not Required', 'Already Exist', null].includes(a.mobile_status ?? null)
    && ['Completed', 'Not Required', 'Already Exist', null].includes(a.web_status ?? null)
    && a.deployment_status !== 'Completed')
    .map((a) => ({ id: a.id, api_no: a.api_no, api_name: a.api_name, category: a.category, deployment_owner: a.deployment_owner, deployment_status: a.deployment_status }));
  return {
    generatedAt: new Date().toISOString(),
    ...dash,
    kpis: {
      overallCompletionPct: pct(dash.cards.completedApis, applicable || apis.length),
      mobileCompletionPct: pct(dash.cards.mobileCompleted, dash.cards.mobileCompleted + dash.cards.mobilePending),
      webCompletionPct: pct(dash.cards.webCompleted, dash.cards.webCompleted + dash.cards.webPending),
      deploymentCompletionPct: pct(dash.cards.deploymentCompleted, dash.cards.deploymentCompleted + dash.cards.deploymentPending),
      applicableApis: applicable,
    },
    ownerWorkload: ownerWorkload(apis),
    upcomingDeadlines: upcoming,
    blockedItems: blocked,
    remarksItems: withRemarks,
    readyToDeploy,
    recentActivity,
  };
}

export { isOverdue };
