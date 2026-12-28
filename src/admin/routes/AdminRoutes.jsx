import React, { lazy } from 'react';
import { Navigate, Route, useLocation } from 'react-router-dom';

const AdminLayout = lazy(() => import('../components/AdminLayout'));
const AdminDashboard = lazy(() => import('../pages/Dashboard'));
const UserManagement = lazy(() => import('../pages/UserManagement'));
const PlacementManagement = lazy(() => import('../pages/PlacementManagement'));
const ResumeManagement = lazy(() => import('../pages/ResumeManagement'));
const AIManagement = lazy(() => import('../pages/AIManagement'));
const ReportsAnalytics = lazy(() => import('../pages/ReportsAnalytics'));
const ActivityLogs = lazy(() => import('../pages/ActivityLogs'));
const AdminSettings = lazy(() => import('../pages/Settings'));
const AdminSecurity = lazy(() => import('../pages/Security'));
const DevOpsLayout = lazy(() => import('../devops/components/DevOpsLayout'));
const DevOpsOverview = lazy(() => import('../devops/pages/DevOpsOverview'));
const DevOpsLogs = lazy(() => import('../devops/pages/DevOpsLogs'));
const DevOpsAlerts = lazy(() => import('../devops/pages/DevOpsAlerts'));
const DevOpsIncidents = lazy(() => import('../devops/pages/DevOpsIncidents'));
const DevOpsHealth = lazy(() => import('../devops/pages/DevOpsHealth'));
const DevOpsDeployments = lazy(() => import('../devops/pages/DevOpsDeployments'));
const DevOpsResumePipeline = lazy(() => import('../devops/pages/DevOpsResumePipeline'));
const DevOpsPerformance = lazy(() => import('../devops/pages/DevOpsPerformance'));
const AdminNotFoundPage = lazy(() => import('../pages/AdminNotFoundPage'));
const PortalLoginPage = lazy(() => import('../../components/PortalLoginPage'));

export function isAdminUser(user) {
  if (!user) return false;
  const role = String(user.rawRole || user.role || '').toLowerCase();
  if (role === 'admin' || role === 'super_admin') return true;
  if (role === 'placement_officer' && Boolean(user.isPlatformAdmin)) return true;
  return false;
}

export function AdminProtectedOutlet({ currentUser, onLogout }) {
  const location = useLocation();
  if (!currentUser) {
    return <Navigate to="/admin" replace state={{ from: location.pathname }} />;
  }
  if (!isAdminUser(currentUser)) {
    const role = String(currentUser.rawRole || currentUser.role || '').toLowerCase();
    if (role === 'placement_officer') {
      return <Navigate to="/placement/dashboard" replace />;
    }
    return <Navigate to="/home" replace />;
  }
  return <AdminLayout user={currentUser} onLogout={onLogout} />;
}

export function renderAdminRoutes(currentUser, onLogout, onAdminLoginSuccess) {
  return (
    <Route path="/admin">
      <Route
        index
        element={
          isAdminUser(currentUser) ? (
            <Navigate to="/admin/dashboard" replace />
          ) : (
            <PortalLoginPage portal="admin" onLoginSuccess={onAdminLoginSuccess} />
          )
        }
      />
      <Route
        element={<AdminProtectedOutlet currentUser={currentUser} onLogout={onLogout} />}
      >
        <Route path="dashboard" element={<AdminDashboard />} />
        <Route path="users" element={<UserManagement />} />
        <Route path="placement" element={<PlacementManagement />} />
        <Route path="placements" element={<Navigate to="/admin/placement" replace />} />
        <Route path="resumes" element={<ResumeManagement />} />
        <Route path="ai" element={<AIManagement />} />
        <Route path="ai-management" element={<AIManagement />} />
        <Route path="analytics" element={<ReportsAnalytics />} />
        <Route path="activity-logs" element={<ActivityLogs />} />
        <Route path="devops" element={<DevOpsLayout />}>
          <Route index element={<DevOpsOverview />} />
          <Route path="logs" element={<DevOpsLogs />} />
          <Route path="alerts" element={<DevOpsAlerts />} />
          <Route path="incidents" element={<DevOpsIncidents />} />
          <Route path="health" element={<DevOpsHealth />} />
          <Route path="deployments" element={<DevOpsDeployments />} />
          <Route path="resume-pipeline" element={<DevOpsResumePipeline />} />
          <Route path="performance" element={<DevOpsPerformance />} />
        </Route>
        <Route path="security" element={<AdminSecurity />} />
        <Route path="settings" element={<AdminSettings />} />
        <Route path="*" element={<AdminNotFoundPage />} />
      </Route>
    </Route>
  );
}
