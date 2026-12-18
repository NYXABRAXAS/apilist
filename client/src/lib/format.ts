const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const fmtDate = (d?: string | null) => {
  if (!d) return '';
  const [y, m, day] = d.slice(0, 10).split('-');
  return `${day}-${MON[Number(m) - 1]}-${y}`;
};

export const fmtDateTime = (d?: string | null) => {
  if (!d) return '—';
  const dt = new Date(d);
  return dt.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export const timeAgo = (d?: string | null) => {
  if (!d) return 'never';
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return fmtDateTime(d);
};

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const CLOSED = ['Completed', 'Already Exist', 'Not Required', 'Not Available In Document'];
export const isOverdue = (a: { deadline_date: string | null; status: string | null }) =>
  !!a.deadline_date && a.deadline_date < todayIso() && !CLOSED.includes(a.status || '');

export const STATUS_COLOR: Record<string, string> = {
  Completed: '#16a34a',
  'In Progress': '#ea580c',
  Pending: '#6b7280',
  Blocked: '#dc2626',
  'Already Exist': '#2563eb',
  'Not Required': '#7c3aed',
  'Not Available In Document': '#b45309',
  '(Blank)': '#cbd5e1',
};
export const statusClass = (s?: string | null) => `st st-${(s || 'blank').toLowerCase().replace(/[^a-z]+/g, '-')}`;

export const ROLE_LABEL: Record<string, string> = {
  ADMIN: 'Admin', PROJECT_MANAGER: 'Project Manager', DEVELOPER: 'Developer', VIEWER: 'Viewer',
};

export const SOURCE_LABEL: Record<string, string> = {
  PORTAL: 'Portal', EXCEL_IMPORT: 'Excel Import', GOOGLE_SHEET: 'Google Sheet', SYSTEM: 'System',
};
