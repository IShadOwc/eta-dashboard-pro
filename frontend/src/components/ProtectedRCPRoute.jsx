import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import useRCPAuthStore from '../store/rcpAuthStore';
import {
  isGlobalAdmin,
  hasSystemAccess,
  hasPageAccess,
  getFirstAllowedPath
} from '../utils/accessConfig';

const rcpRouteMap = [
  { prefix: '/rcp/entries', pageId: 'rcp_entries' },
  { prefix: '/rcp/schedules', pageId: 'rcp_schedules' },
  { prefix: '/rcp/calendar', pageId: 'rcp_calendar' },
  { prefix: '/rcp/reports', pageId: 'rcp_reports', isReports: true },
  { prefix: '/rcp/worker', pageId: 'rcp_reports', isWorkerSelf: true },
  { prefix: '/rcp/admin/users', pageId: 'rcp_users', adminOnlyDefault: true },
  { prefix: '/rcp/admin/projects', pageId: 'rcp_projects', adminOnlyDefault: true },
  { prefix: '/rcp/settings', pageId: 'rcp_settings' },
];

const ProtectedRCPRoute = () => {
  const { isAuthenticated, isCheckingAuth, user } = useRCPAuthStore();
  const location = useLocation();
  const path = location.pathname;

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-900">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 border-4 border-violet-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-neutral-400 text-sm">Sprawdzanie sesji RCP...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login?app=rcp" replace />;
  }

  const isAdmin = isGlobalAdmin(user) || user?.role === 'admin';
  if (isAdmin) {
    return <Outlet />;
  }

  if (path === '/rcp/admin') {
    return <Navigate to="/rcp" replace />;
  }

  if (!hasSystemAccess(user, 'rcp')) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-50 dark:bg-neutral-900 p-6">
        <div className="max-w-md w-full bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl p-6 text-center shadow-sm">
          <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100 mb-2">
            Brak dostępu do systemu RCP
          </h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Twoje konto nie ma obecnie uprawnień do korzystania z systemu RCP. Skontaktuj się z administratorem.
          </p>
        </div>
      </div>
    );
  }

  const hasReportsAccess =
    user?.role === 'manager' ||
    user?.role === 'kadry' ||
    user?.role === 'kierownik' ||
    !!user?.permissions?.rcp_reports?.read;

  const fallbackForPage = (p) => {
    if (p.adminOnlyDefault) return false;
    if (p.id === 'rcp_reports') return hasReportsAccess;
    return true;
  };

  const matched = rcpRouteMap.find(
    (r) => path === r.prefix || path.startsWith(`${r.prefix}/`)
  );
  const pageId = matched ? matched.pageId : (path === '/rcp' ? 'rcp_dashboard' : null);

  if (pageId) {
    let fb = true;
    if (matched?.adminOnlyDefault) fb = false;
    else if (matched?.isReports) fb = hasReportsAccess;
    else if (matched?.isWorkerSelf) fb = hasReportsAccess || path === `/rcp/worker/${user?.id}`;

    if (!hasPageAccess(user, 'rcp', pageId, fb)) {
      const firstAllowed = getFirstAllowedPath(user, 'rcp', fallbackForPage);
      if (firstAllowed && firstAllowed !== path) {
        return <Navigate to={firstAllowed} replace />;
      }
      return (
        <div className="min-h-screen flex items-center justify-center bg-neutral-50 dark:bg-neutral-900 p-6">
          <div className="max-w-md w-full bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl p-6 text-center shadow-sm">
            <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100 mb-2">
              Brak dostępu do tej strony RCP
            </h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Skontaktuj się z administratorem, aby uzyskać dostęp.
            </p>
          </div>
        </div>
      );
    }
  }

  return <Outlet />;
};

export default ProtectedRCPRoute;
