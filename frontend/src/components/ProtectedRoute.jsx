import { Navigate, Outlet, useLocation } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import {
  isGlobalAdmin,
  hasSystemAccess,
  hasPageAccess,
  getFirstAllowedPath
} from '../utils/accessConfig';

const dashboardRouteMap = [
  { prefix: '/clients', pageId: 'clients', resource: 'clients' },
  { prefix: '/orders', pageId: 'orders', resource: 'orders' },
  { prefix: '/map', pageId: 'map', resource: 'map' },
  { prefix: '/components', pageId: 'components', resource: 'components' },
  { prefix: '/products', pageId: 'products', resource: 'products' },
  { prefix: '/issues', pageId: 'issues', resource: 'issues' },
  { prefix: '/documents', pageId: 'documents', resource: 'documents' },
  { prefix: '/tests', pageId: 'tests', resource: 'tests' },
  { prefix: '/software', pageId: 'software', resource: 'software' },
  { prefix: '/gantt', pageId: 'gantt' },
  { prefix: '/calendar', pageId: 'calendar' },
  { prefix: '/server', pageId: 'server', resource: 'server' },
  { prefix: '/changelog', pageId: 'changelog' },
  { prefix: '/settings', pageId: 'settings' },
];

const warrantyRouteMap = [
  { prefix: '/warranty/tickets', pageId: 'warranty_tickets' },
  { prefix: '/warranty/inbox', pageId: 'warranty_inbox' },
  { prefix: '/warranty/map', pageId: 'warranty_map' },
  { prefix: '/warranty/contracts', pageId: 'warranty_contracts' },
  { prefix: '/warranty/vendors', pageId: 'warranty_vendors' },
  { prefix: '/warranty/devices', pageId: 'warranty_devices' },
  { prefix: '/warranty/reports', pageId: 'warranty_reports' },
  { prefix: '/warranty/settings', pageId: 'warranty_settings' },
  { prefix: '/warranty/admin', pageId: 'warranty_admin' },
];

const bazaRouteMap = [
  { prefix: '/baza/calendar', pageId: 'baza_calendar' },
  { prefix: '/baza/fleet', pageId: 'baza_fleet' },
  { prefix: '/baza/reservations', pageId: 'baza_reservations' },
  { prefix: '/baza/parts', pageId: 'baza_parts' },
  { prefix: '/baza/barrels', pageId: 'baza_barrels' },
  { prefix: '/baza/warehouse', pageId: 'baza_warehouse' },
  { prefix: '/baza/drums', pageId: 'baza_drums' },
  { prefix: '/baza/map', pageId: 'baza_map2d' },
  { prefix: '/baza/settings', pageId: 'baza_settings' },
  { prefix: '/baza/admin', pageId: 'baza_admin', adminOnly: true },
];

const NoSystemAccess = ({ systemName, fallbackPath, fallbackLabel }) => (
  <div className="flex items-center justify-center min-h-screen bg-neutral-50 dark:bg-neutral-900 p-6">
    <div className="max-w-md w-full bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl p-6 text-center shadow-sm">
      <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100 mb-2">
        Brak dostępu do systemu {systemName}
      </h2>
      <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-4">
        Administrator nie nadał Twojemu kontu dostępu do tego systemu lub widocznych stron.
      </p>
      {fallbackPath && (
        <a
          href={fallbackPath}
          className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 transition-colors"
        >
          {fallbackLabel}
        </a>
      )}
    </div>
  </div>
);

const ProtectedRoute = () => {
  const { isAuthenticated, isCheckingAuth, hasPermission, user } = useAuthStore();
  const location = useLocation();
  const path = location.pathname;

  if (isCheckingAuth) {
    return (
      <div className="flex items-center justify-center h-screen bg-neutral-50 dark:bg-neutral-900">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  if (!isAuthenticated) {
    const isWarrantyPath = path.startsWith('/warranty') || path.startsWith('/gwarancje');
    const isBazaPath = path.startsWith('/baza');
    return <Navigate to={isWarrantyPath ? '/login?app=warranty' : (isBazaPath ? '/login?app=baza' : '/login')} replace />;
  }

  if (isGlobalAdmin(user)) {
    return <Outlet />;
  }

  const isWarrantyPath = path.startsWith('/warranty') || path.startsWith('/gwarancje');
  const isBazaPath = path.startsWith('/baza');

  if (isWarrantyPath) {
    if (path === '/warranty/panel-admina') {
      return <Navigate to="/warranty" replace />;
    }

    if (!hasSystemAccess(user, 'warranty')) {
      return (
        <NoSystemAccess
          systemName="Moduł Gwarancji"
          fallbackPath={hasSystemAccess(user, 'dashboard') ? '/' : null}
          fallbackLabel="Przejdź do ETA Dashboard"
        />
      );
    }

    const matchedW = warrantyRouteMap.find(
      (r) => path === r.prefix || path.startsWith(`${r.prefix}/`)
    );
    const pageId = matchedW ? matchedW.pageId : 'warranty_dashboard';
    if (!hasPageAccess(user, 'warranty', pageId, true)) {
      const firstAllowed = getFirstAllowedPath(user, 'warranty');
      if (firstAllowed && firstAllowed !== path) {
        return <Navigate to={firstAllowed} replace />;
      }
      return <NoSystemAccess systemName="Moduł Gwarancji" />;
    }

    return <Outlet />;
  }

  if (isBazaPath) {
    if (path === '/baza/panel-admina') {
      return <Navigate to="/baza" replace />;
    }

    if (!hasSystemAccess(user, 'baza')) {
      return (
        <NoSystemAccess
          systemName="ETA Baza (Flota i Magazyn)"
          fallbackPath={hasSystemAccess(user, 'dashboard') ? '/' : null}
          fallbackLabel="Przejdź do ETA Dashboard"
        />
      );
    }

    const matchedB = bazaRouteMap.find(
      (r) => path === r.prefix || path.startsWith(`${r.prefix}/`)
    );
    const pageId = matchedB ? matchedB.pageId : 'baza_dashboard';
    if (!hasPageAccess(user, 'baza', pageId, !matchedB?.adminOnly)) {
      const firstAllowed = getFirstAllowedPath(user, 'baza', (p) => !p.adminOnlyDefault);
      if (firstAllowed && firstAllowed !== path) {
        return <Navigate to={firstAllowed} replace />;
      }
      return <NoSystemAccess systemName="ETA Baza (Flota i Magazyn)" />;
    }

    return <Outlet />;
  }

  // Admin-only routes in Dashboard
  if (path === '/admin' || path === '/migration' || path === '/admin/migration') {
    return <Navigate to="/" replace />;
  }

  if (!hasSystemAccess(user, 'dashboard')) {
    if (hasSystemAccess(user, 'warranty')) {
      return <Navigate to="/warranty" replace />;
    }
    if (hasSystemAccess(user, 'baza')) {
      return <Navigate to="/baza" replace />;
    }
    return <NoSystemAccess systemName="ETA Dashboard" />;
  }

  const matched = dashboardRouteMap.find(
    (r) => path === r.prefix || path.startsWith(`${r.prefix}/`)
  );
  const pageId = matched ? matched.pageId : (path === '/' ? 'dashboard' : null);
  const fallback = matched?.resource ? hasPermission(matched.resource, 'read') : true;

  if (pageId && !hasPageAccess(user, 'dashboard', pageId, fallback)) {
    const firstAllowed = getFirstAllowedPath(user, 'dashboard', (p) =>
      p.resource ? hasPermission(p.resource, 'read') : true
    );
    if (firstAllowed && firstAllowed !== path) {
      return <Navigate to={firstAllowed} replace />;
    }
    return <NoSystemAccess systemName="ETA Dashboard" />;
  }

  return <Outlet />;
};

export default ProtectedRoute;
