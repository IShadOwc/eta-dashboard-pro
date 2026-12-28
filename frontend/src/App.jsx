import React, { useState, useEffect, Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import MainLayout from './components/layout/MainLayout';
import RCPLayout from './components/layout/RCPLayout';
import WarrantyLayout from './components/layout/WarrantyLayout';
import BazaLayout from './components/layout/BazaLayout';
import LoginPage from './pages/LoginPage';
import ProtectedRoute from './components/ProtectedRoute';
import ProtectedRCPRoute from './components/ProtectedRCPRoute';
import ProtectedExecutiveRoute from './components/ProtectedExecutiveRoute';
import ExecutiveLoginPage from './pages/executive/ExecutiveLoginPage';
import ExecutivePortalPage from './pages/executive/ExecutivePortalPage';
import axios from 'axios';
import toast from 'react-hot-toast';
import useAuthStore from './store/authStore';
import useRCPAuthStore from './store/rcpAuthStore';
import GlobalErrorLogger from './components/GlobalErrorLogger';
import UpdateNotificationBanner from './components/UpdateNotificationBanner';
import SingleFileReplaceModal from './components/SingleFileReplaceModal';
import API_URL from './config';
import { reportAxiosError } from './utils/clientErrorReporter';

// Pages (imported directly so navigation never fails with dynamic modulepreload / appendChild chunk errors)
import DashboardPage from './pages/DashboardPage';
import DocumentsPage from './pages/DocumentsPage';
import ClientsPage from './pages/ClientsPage';
import ProductsPage from './pages/ProductsPage';
import OrdersPage from './pages/OrdersPage';
import InquiriesPage from './pages/InquiriesPage';
import MapPage from './pages/MapPage';
import ComponentsPage from './pages/ComponentsPage';
import IssuesPage from './pages/IssuesPage';
import TestsPage from './pages/TestsPage';
import ServerPage from './pages/ServerPage';
import AdminPage from './pages/AdminPage';
import SoftwarePage from './pages/SoftwarePage';
import SettingsPage from './pages/SettingsPage';
import GanttPage from './pages/GanttPage';
import GlobalCalendarPage from './pages/GlobalCalendarPage';
import ChangelogPage from './pages/ChangelogPage';
import MigrationAuditPage from './pages/MigrationAuditPage';

// Warranty Pages
import WarrantyDashboardPage from './pages/warranty/WarrantyDashboardPage';
import WarrantyPanelPage from './pages/warranty/WarrantyPanelPage';
import WarrantyTicketsPage from './pages/warranty/WarrantyTicketsPage';
import WarrantyTicketDetailPage from './pages/warranty/WarrantyTicketDetailPage';
import WarrantyContractsPage from './pages/warranty/WarrantyContractsPage';
import WarrantyVendorsPage from './pages/warranty/WarrantyVendorsPage';
import WarrantyReportsPage from './pages/warranty/WarrantyReportsPage';
import WarrantyAdminPage from './pages/warranty/WarrantyAdminPage';
import WarrantyInboxPage from './pages/warranty/WarrantyInboxPage';
import WarrantySettingsPage from './pages/warranty/WarrantySettingsPage';
import WarrantyMapPage from './pages/warranty/WarrantyMapPage';

// ETA Baza Pages (Flota, Warsztat, Beczki, Magazyn, Mapa 2D)
import BazaDashboardPage from './pages/baza/BazaDashboardPage';
import BazaCalendarPage from './pages/baza/BazaCalendarPage';
import BazaFleetPage from './pages/baza/BazaFleetPage';
import BazaVehicleDetailPage from './pages/baza/BazaVehicleDetailPage';
import BazaReservationsPage from './pages/baza/BazaReservationsPage';
import BazaPartsPage from './pages/baza/BazaPartsPage';
import BazaBarrelsPage from './pages/baza/BazaBarrelsPage';
import BazaWarehousePage from './pages/baza/BazaWarehousePage';
import BazaDrumsPage from './pages/baza/BazaDrumsPage';
import BazaMap2DPage from './pages/baza/BazaMap2DPage';
import BazaAdminPage from './pages/baza/BazaAdminPage';

// RCP Pages
import RCPDashboard from './pages/rcp/RCPDashboard';
import WorkEntriesPage from './pages/rcp/WorkEntriesPage';
import CalendarPage from './pages/rcp/CalendarPage';
import ReportsPage from './pages/rcp/ReportsPage';
import WorkerDetailPage from './pages/rcp/WorkerDetailPage';
import ScheduleConfigurator from './pages/rcp/ScheduleConfigurator';
import UsersPage from './pages/rcp/UsersPage';
import AdminProjectsPage from './pages/rcp/AdminProjectsPage';
import RCPSettingsPage from './pages/rcp/RCPSettingsPage';

const PageLoader = () => (
  <div className="flex items-center justify-center min-h-[40vh] text-slate-400 text-sm">
    Ładowanie widoku...
  </div>
);

const ScaleManager = () => {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const rcpUser = useRCPAuthStore((state) => state.user);

  useEffect(() => {
    const isRCP = location.pathname.startsWith('/rcp');
    const isWarranty = location.pathname.startsWith('/warranty') || location.pathname.startsWith('/gwarancje');
    const isBaza = location.pathname.startsWith('/baza');
    const isExecutive = location.pathname.startsWith('/zarzad');
    document.title = isExecutive
      ? 'ETA — Panel Zarządu'
      : isBaza
        ? 'ETA Baza — Flota i Magazyn'
        : isWarranty
          ? 'ETA Moduł Gwarancji'
          : (isRCP ? 'ETA RCP' : 'ETA Dashboard');

    const activePreferences = isRCP ? (rcpUser?.preferences || user?.preferences) : (user?.preferences || rcpUser?.preferences);
    const scale = activePreferences?.ui_scale || 'standard';
    
    const htmlElement = document.documentElement;
    htmlElement.style.transition = 'font-size 0.3s ease-in-out';
    if (scale === 'small') htmlElement.style.fontSize = '14px';
    else if (scale === 'large') htmlElement.style.fontSize = '18px';
    else htmlElement.style.fontSize = '16px';
  }, [location.pathname, user?.preferences?.ui_scale, rcpUser?.preferences?.ui_scale]);

  return null;
};

function App() {
  const checkAuth = useAuthStore((state) => state.checkAuth);
  const checkRCPAuth = useRCPAuthStore((state) => state.checkAuth);

  useEffect(() => {
    checkAuth();
    checkRCPAuth();

    const handlePreloadError = () => {
      const storageKey = `eta_preload_retry_${window.location.pathname}`;
      try {
        if (sessionStorage.getItem(storageKey) !== 'true') {
          sessionStorage.setItem(storageKey, 'true');
          window.location.reload();
        }
      } catch {}
    };
    window.addEventListener('vite:preloadError', handlePreloadError);
    
    // Globalny interceptor Axios do logowania błędów
    const interceptor = axios.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error.response?.status === 503) {
          toast.error('Trwa przerwa techniczna. Ta akcja jest obecnie zablokowana.', { id: 'maintenance-503' });
        } else {
          reportAxiosError(error, 'dashboard-api');
        }
        return Promise.reject(error);
      }
    );

    return () => {
      window.removeEventListener('vite:preloadError', handlePreloadError);
      axios.interceptors.response.eject(interceptor);
    };
  }, [checkAuth, checkRCPAuth]);

  return (
    <Router>
      <ScaleManager />
      <GlobalErrorLogger />
      <UpdateNotificationBanner />
      <SingleFileReplaceModal />
      <Toaster position="top-right" />
      <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/zarzad/login" element={<ExecutiveLoginPage />} />

        {/* Odizolowany Panel Zarządu (osobne logowanie + dostęp wyłącznie ID 1 oraz Zarząd) */}
        <Route element={<ProtectedExecutiveRoute />}>
          <Route path="/zarzad" element={<ExecutivePortalPage />} />
        </Route>
        
        {/* Dashboard Routes */}
        <Route element={<ProtectedRoute />}>
          <Route element={<MainLayout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/clients" element={<ClientsPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/orders/:id" element={<OrdersPage />} />
            <Route path="/inquiries" element={<InquiriesPage />} />
            <Route path="/map" element={<MapPage />} />
            <Route path="/components" element={<ComponentsPage />} />
            <Route path="/products" element={<ProductsPage />} />
            <Route path="/products/:id" element={<ProductsPage />} />
            <Route path="/issues" element={<IssuesPage />} />
            <Route path="/documents" element={<DocumentsPage />} />
            <Route path="/documents/:id" element={<DocumentsPage />} />
            <Route path="/tests" element={<TestsPage />} />
            <Route path="/server" element={<ServerPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/software" element={<SoftwarePage />} />
            <Route path="/gantt" element={<GanttPage />} />
            <Route path="/calendar" element={<GlobalCalendarPage />} />
            <Route path="/changelog" element={<ChangelogPage />} />
            <Route path="/co-nowego" element={<Navigate to="/changelog" replace />} />
            <Route path="/migration" element={<MigrationAuditPage />} />
            <Route path="/admin/migration" element={<MigrationAuditPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
        </Route>

        {/* RCP Routes */}
        <Route element={<ProtectedRCPRoute />}>
          <Route element={<RCPLayout />}>
            <Route path="/rcp" element={<RCPDashboard />} />
            <Route path="/rcp/entries" element={<WorkEntriesPage />} />
            <Route path="/rcp/calendar" element={<CalendarPage />} />
            <Route path="/rcp/reports" element={<ReportsPage />} />
            <Route path="/rcp/worker/:id" element={<WorkerDetailPage />} />
            <Route path="/rcp/schedules" element={<ScheduleConfigurator />} />
            <Route path="/rcp/admin/users" element={<UsersPage />} />
            <Route path="/rcp/admin/projects" element={<AdminProjectsPage />} />
            <Route path="/rcp/admin" element={<AdminPage />} />
            <Route path="/rcp/settings" element={<RCPSettingsPage />} />
          </Route>
        </Route>

        {/* Warranty Routes (Moduł Gwarancji) */}
        <Route element={<ProtectedRoute />}>
          <Route element={<WarrantyLayout />}>
            <Route path="/warranty" element={<WarrantyPanelPage />} />
            <Route path="/warranty/tickets" element={<WarrantyTicketsPage />} />
            <Route path="/warranty/tickets/:id" element={<WarrantyTicketDetailPage />} />
            <Route path="/warranty/inbox" element={<WarrantyInboxPage />} />
            <Route path="/warranty/map" element={<WarrantyMapPage />} />
            <Route path="/warranty/contracts" element={<WarrantyContractsPage />} />
            <Route path="/warranty/vendors" element={<WarrantyVendorsPage />} />
            <Route path="/warranty/devices" element={<WarrantyDashboardPage />} />
            <Route path="/warranty/reports" element={<WarrantyReportsPage />} />
            <Route path="/warranty/settings" element={<WarrantySettingsPage />} />
            <Route path="/warranty/admin" element={<WarrantyAdminPage />} />
            <Route path="/warranty/panel-admina" element={<AdminPage />} />
            <Route path="/gwarancje" element={<Navigate to="/warranty" replace />} />
          </Route>
        </Route>

        {/* ETA Baza Routes (Moduł Floty, Warsztatu, Beczek i Magazynu) */}
        <Route element={<ProtectedRoute />}>
          <Route element={<BazaLayout />}>
            <Route path="/baza" element={<BazaDashboardPage />} />
            <Route path="/baza/calendar" element={<BazaCalendarPage />} />
            <Route path="/baza/fleet" element={<BazaFleetPage />} />
            <Route path="/baza/fleet/:id" element={<BazaVehicleDetailPage />} />
            <Route path="/baza/reservations" element={<BazaReservationsPage />} />
            <Route path="/baza/parts" element={<BazaPartsPage />} />
            <Route path="/baza/barrels" element={<BazaBarrelsPage />} />
            <Route path="/baza/warehouse" element={<BazaWarehousePage />} />
            <Route path="/baza/drums" element={<BazaDrumsPage />} />
            <Route path="/baza/map" element={<BazaMap2DPage />} />
            <Route path="/baza/settings" element={<SettingsPage />} />
            <Route path="/baza/admin" element={<BazaAdminPage />} />
            <Route path="/baza/panel-admina" element={<AdminPage />} />
          </Route>
        </Route>
      </Routes>
      </Suspense>
    </Router>
  );
}

export default App;
