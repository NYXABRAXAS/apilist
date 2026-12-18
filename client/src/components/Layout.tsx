import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, ListChecks, Layers, Users, Plug, Rocket, Upload, Download, History, UserCog, Settings,
  FileBarChart2, Menu, LogOut, RefreshCw,
} from 'lucide-react';
import { useAuth, perms } from '../lib/auth';
import { api } from '../lib/api';
import { ROLE_LABEL, timeAgo } from '../lib/format';

const TITLES: Record<string, string> = {
  '/': 'Dashboard', '/apis': 'API Master List', '/phase': 'Phase-wise Tracking', '/developer': 'Developer-wise Tracking',
  '/integration': 'Integration Tracking', '/deployment': 'Deployment Tracking', '/import': 'Import Excel', '/export': 'Export Excel',
  '/mis': 'MIS Report', '/activity': 'Activity Logs', '/users': 'User Management', '/settings': 'Settings',
};

export default function Layout() {
  const { user, logout, authRequired, displayName, setDisplayName } = useAuth();
  const p = perms(user);
  const loc = useLocation();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [sync, setSync] = useState<{ last_sync_at?: string; pending_push?: number; push_enabled?: boolean; sync_state?: any } | null>(null);

  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    let stop = false;
    const load = () => api('/settings').then((s) => !stop && setSync(s)).catch(() => {});
    load();
    const t = setInterval(load, 30000);
    return () => { stop = true; clearInterval(t); };
  }, [loc.pathname]);

  const title = TITLES[loc.pathname] || (loc.pathname.startsWith('/apis/') ? 'API Details' : 'StratoNext');
  const syncWarn = sync?.sync_state?.lastError;
  const items = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, show: true },
    { to: '/apis', label: 'API Master List', icon: ListChecks, show: true },
    { to: '/phase', label: 'Phase-wise Tracking', icon: Layers, show: true },
    { to: '/developer', label: 'Developer-wise Tracking', icon: Users, show: true },
    { to: '/integration', label: 'Integration Tracking', icon: Plug, show: true },
    { to: '/deployment', label: 'Deployment Tracking', icon: Rocket, show: true },
    { sec: 'Data' },
    { to: '/import', label: 'Import Excel', icon: Upload, show: p.importExport },
    { to: '/export', label: 'Export Excel', icon: Download, show: p.importExport },
    { to: '/mis', label: 'MIS Report', icon: FileBarChart2, show: true },
    { to: '/activity', label: 'Activity Logs', icon: History, show: true },
    { sec: 'Administration' },
    { to: '/users', label: 'User Management', icon: UserCog, show: p.manageUsers && authRequired },
    { to: '/settings', label: 'Settings', icon: Settings, show: true },
  ];

  return (
    <div className="shell">
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-logo">S</div>
          <div><h1>StratoNext</h1><small>API Tracker · Tractor Loan</small></div>
        </div>
        <nav className="nav">
          {items.map((it, i) => ('sec' in it
            ? <div key={i} className="nav-sec">{it.sec}</div>
            : it.show && <NavLink key={it.to} to={it.to!} end={it.to === '/'}>{it.icon && <it.icon />} {it.label}</NavLink>))}
        </nav>
        <div className="side-foot">Central source of truth · Excel & Google Sheet sync</div>
      </aside>
      <div className={`backdrop ${open ? 'open' : ''}`} onClick={() => setOpen(false)} />
      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
          <div className="title">{title}</div>
          {sync && (
            <span className={`sync-pill ${syncWarn ? 'warn' : ''}`} title={syncWarn ? `Last sync error: ${syncWarn.message}` : `${sync.pending_push || 0} change(s) waiting to be written to the Google Sheet`}
              onClick={() => nav('/settings')} style={{ cursor: 'pointer' }}>
              <span className="dot" /><RefreshCw size={12} /><span className="txt">Synced {timeAgo(sync.last_sync_at)}</span>
            </span>
          )}
          {authRequired ? (
            <div className="user-chip">
              <div className="avatar">{user?.full_name?.[0]?.toUpperCase()}</div>
              <div className="meta"><div>{user?.full_name}</div><small>{ROLE_LABEL[user?.role || '']}</small></div>
              <button className="icon-btn" onClick={logout} title="Sign out" aria-label="Sign out"><LogOut size={18} /></button>
            </div>
          ) : (
            <button className="user-chip btn btn-ghost" title="Your name is saved as 'Updated By' on your changes. Click to change."
              onClick={() => { const n = window.prompt('Your name (shown as "Updated By" on your changes):', displayName); if (n && n.trim()) setDisplayName(n); }}>
              <div className="avatar">{(displayName || 'U')[0].toUpperCase()}</div>
              <div className="meta" style={{ textAlign: 'left' }}><div>{displayName || 'Guest'}</div><small>{displayName ? 'click to change name' : 'click to set your name'}</small></div>
            </button>
          )}
        </header>
        <main className="content"><Outlet /></main>
      </div>
    </div>
  );
}
