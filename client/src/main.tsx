import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import './styles.css';
import { AuthProvider, useAuth, perms } from './lib/auth';
import { ToastProvider, Loading } from './components/ui';
import Layout from './components/Layout';
import Login from './pages/Login';
import DashboardPage from './pages/Dashboard';
import ApiList from './pages/ApiList';
import ApiDetail from './pages/ApiDetail';
import { PhaseTracking, DeveloperTracking } from './pages/GroupTracking';
import IntegrationTracking from './pages/IntegrationTracking';
import DeploymentTracking from './pages/DeploymentTracking';
import ImportExcel from './pages/ImportExcel';
import ExportExcel from './pages/ExportExcel';
import MisReport from './pages/MisReport';
import ActivityLogs from './pages/ActivityLogs';
import UsersPage from './pages/Users';
import SettingsPage from './pages/Settings';
import ChangePassword from './pages/ChangePassword';
import NamePrompt from './pages/NamePrompt';

function Guard({ allow, children }: { allow: boolean; children: React.ReactNode }) {
  return allow ? <>{children}</> : <div className="alert alert-warn">You do not have access to this page.</div>;
}

function AppRoutes() {
  const { user, loading, authRequired, displayName } = useAuth();
  if (loading) return <Loading text="Starting portal…" />;
  if (!authRequired && !displayName) return <NamePrompt />;
  if (!user) return authRequired ? <Login /> : <Loading text="Connecting…" />;
  if (user.must_change_password) return <ChangePassword forced />;
  const p = perms(user);
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<DashboardPage />} />
        <Route path="apis" element={<ApiList />} />
        <Route path="apis/:id" element={<ApiDetail />} />
        <Route path="phase" element={<PhaseTracking />} />
        <Route path="developer" element={<DeveloperTracking />} />
        <Route path="integration" element={<IntegrationTracking />} />
        <Route path="deployment" element={<DeploymentTracking />} />
        <Route path="import" element={<Guard allow={p.importExport}><ImportExcel /></Guard>} />
        <Route path="export" element={<Guard allow={p.importExport}><ExportExcel /></Guard>} />
        <Route path="mis" element={<MisReport />} />
        <Route path="activity" element={<ActivityLogs />} />
        <Route path="users" element={<Guard allow={p.manageUsers && authRequired}><UsersPage /></Guard>} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
