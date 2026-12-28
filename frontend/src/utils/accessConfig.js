/**
 * Centralna konfiguracja dostępu do systemów, ról oraz widoczności poszczególnych stron.
 * Struktura w user.permissions:
 *   - _systems: { dashboard: boolean, rcp: boolean, warranty: boolean, baza: boolean }
 *   - _pages: { dashboard: { [pageId]: boolean }, rcp: { [pageId]: boolean }, warranty: { [pageId]: boolean }, baza: { [pageId]: boolean } }
 *   - [resourceId]: { read: boolean, write: boolean } (dotychczasowe uprawnienia zasobów)
 */

export const RCP_ROLES = [
  { id: 'user', label: 'Pracownik (user)' },
  { id: 'manager', label: 'Manager (manager)' },
  { id: 'kierownik', label: 'Kierownik (kierownik)' },
  { id: 'kadry', label: 'Kadry (kadry)' },
  { id: 'admin', label: 'Administrator RCP (admin)' },
];

export const WARRANTY_ROLES = [
  { id: 'brak_dostepu', label: 'Brak dostępu (zablokowany)' },
  { id: 'serwisant', label: 'Serwisant' },
  { id: 'kierownictwo', label: 'Kierownictwo (podgląd i raporty)' },
  { id: 'kierownik', label: 'Kierownik kontraktu' },
  { id: 'koordynator', label: 'Koordynator gwarancji' },
  { id: 'administrator', label: 'Administrator Gwarancji' },
];

export const BAZA_ROLES = [
  { id: 'brak_dostepu', label: 'Brak dostępu (zablokowany)' },
  { id: 'podglad', label: 'Podgląd i Rezerwacje' },
  { id: 'magazynier', label: 'Magazynier (PZ / WZ / Bębny)' },
  { id: 'mechanik', label: 'Mechanik / Flota i Warsztat' },
  { id: 'koordynator', label: 'Koordynator (Flota + Magazyn)' },
  { id: 'administrator', label: 'Administrator Bazy' },
];

export const DASHBOARD_PAGES = [
  { id: 'dashboard', name: 'Pulpit (Dashboard)', path: '/', hasWrite: false },
  { id: 'clients', name: 'Klienci', path: '/clients', resource: 'clients', hasWrite: true },
  { id: 'inquiries', name: 'Zapytania ofertowe (Poczta)', path: '/inquiries', adminOnlyDefault: true, hasWrite: false },
  { id: 'orders', name: 'Zamówienia', path: '/orders', resource: 'orders', hasWrite: true },
  { id: 'map', name: 'Mapa', path: '/map', resource: 'map', hasWrite: true },
  { id: 'components', name: 'Komponenty', path: '/components', resource: 'components', hasWrite: true },
  { id: 'products', name: 'Produkty', path: '/products', resource: 'products', hasWrite: true },
  { id: 'issues', name: 'Usterki', path: '/issues', resource: 'issues', hasWrite: true },
  { id: 'documents', name: 'Dokumenty', path: '/documents', resource: 'documents', hasWrite: true },
  { id: 'tests', name: 'Testy', path: '/tests', resource: 'tests', hasWrite: true },
  { id: 'software', name: 'Oprogramowanie', path: '/software', resource: 'software', hasWrite: true },
  { id: 'gantt', name: 'Schematy Gantt', path: '/gantt', hasWrite: false },
  { id: 'calendar', name: 'Kalendarz', path: '/calendar', hasWrite: false },
  { id: 'server', name: 'Serwer', path: '/server', resource: 'server', hasWrite: true },
  { id: 'deliveries', name: 'Wysyłki (moduł zamówień)', path: null, resource: 'deliveries', hasWrite: true },
  { id: 'changelog', name: 'Co nowego', path: '/changelog', hasWrite: false },
  { id: 'settings', name: 'Ustawienia', path: '/settings', hasWrite: false },
];

export const RCP_PAGES = [
  { id: 'rcp_dashboard', name: 'Dashboard RCP', path: '/rcp', hasWrite: false },
  { id: 'rcp_entries', name: 'Moje godziny', path: '/rcp/entries', hasWrite: false },
  { id: 'rcp_schedules', name: 'Harmonogramy', path: '/rcp/schedules', hasWrite: false },
  { id: 'rcp_calendar', name: 'Kalendarz', path: '/rcp/calendar', hasWrite: false },
  { id: 'rcp_reports', name: 'Raporty i skany', path: '/rcp/reports', resource: 'rcp_reports', hasWrite: true },
  { id: 'rcp_users', name: 'Użytkownicy RCP', path: '/rcp/admin/users', adminOnlyDefault: true, hasWrite: false },
  { id: 'rcp_projects', name: 'Projekty i Święta', path: '/rcp/admin/projects', adminOnlyDefault: true, hasWrite: false },
  { id: 'rcp_settings', name: 'Ustawienia RCP', path: '/rcp/settings', hasWrite: false },
];

export const WARRANTY_PAGES = [
  { id: 'warranty_dashboard', name: 'Pulpit gwarancji', path: '/warranty' },
  { id: 'warranty_tickets', name: 'Rejestr zgłoszeń', path: '/warranty/tickets' },
  { id: 'warranty_inbox', name: 'Skrzynka e-mail', path: '/warranty/inbox' },
  { id: 'warranty_map', name: 'Mapa obiektów i zgłoszeń', path: '/warranty/map' },
  { id: 'warranty_contracts', name: 'Kontrakty i SLA', path: '/warranty/contracts' },
  { id: 'warranty_vendors', name: 'Producenci i dostawcy', path: '/warranty/vendors' },
  { id: 'warranty_devices', name: 'Karty produktów ETA', path: '/warranty/devices' },
  { id: 'warranty_reports', name: 'Raporty i analityka', path: '/warranty/reports' },
  { id: 'warranty_settings', name: 'Ustawienia', path: '/warranty/settings' },
  { id: 'warranty_admin', name: 'Administracja i role', path: '/warranty/admin', adminOnlyDefault: true },
];

export const BAZA_PAGES = [
  { id: 'baza_dashboard', name: 'Pulpit Bazy', path: '/baza' },
  { id: 'baza_calendar', name: 'Kalendarz floty i magazynu', path: '/baza/calendar' },
  { id: 'baza_fleet', name: 'Pojazdy, maszyny i przyczepy', path: '/baza/fleet' },
  { id: 'baza_reservations', name: 'Rezerwacje i wyjazdy', path: '/baza/reservations' },
  { id: 'baza_parts', name: 'Części samochodowe i warsztat', path: '/baza/parts' },
  { id: 'baza_barrels', name: 'Beczki i płyny eksploatacyjne', path: '/baza/barrels' },
  { id: 'baza_warehouse', name: 'Magazyn materiałów (PZ / WZ)', path: '/baza/warehouse' },
  { id: 'baza_drums', name: 'Bębny i szpule kablowe', path: '/baza/drums' },
  { id: 'baza_map2d', name: 'Mapa 2D bazy i placu', path: '/baza/map' },
  { id: 'baza_settings', name: 'Ustawienia konta', path: '/baza/settings' },
  { id: 'baza_admin', name: 'Administracja i role Bazy', path: '/baza/admin', adminOnlyDefault: true },
];

export const SYSTEMS_META = [
  { id: 'dashboard', name: 'ETA Dashboard', icon: '📊', pages: DASHBOARD_PAGES },
  { id: 'rcp', name: 'RCP System', icon: '⏱️', pages: RCP_PAGES, roles: RCP_ROLES },
  { id: 'warranty', name: 'Moduł Gwarancji', icon: '🛡️', pages: WARRANTY_PAGES, roles: WARRANTY_ROLES },
  { id: 'baza', name: 'ETA Baza (Flota i Magazyn)', icon: '🚛', pages: BAZA_PAGES, roles: BAZA_ROLES },
];

export const parsePermissions = (perms) => {
  if (!perms) return {};
  if (typeof perms === 'string') {
    try { return JSON.parse(perms) || {}; } catch { return {}; }
  }
  return perms;
};

export const isGlobalAdmin = (user) =>
  Boolean(user?.is_admin || user?.username === 'admin');

export const hasSystemAccess = (user, systemId) => {
  if (!user) return false;
  if (isGlobalAdmin(user)) return true;

  const perms = parsePermissions(user.permissions);
  if (perms._systems && typeof perms._systems[systemId] === 'boolean') {
    return perms._systems[systemId];
  }

  if (systemId === 'rcp') {
    return user.is_active !== 0 && user.is_active !== false;
  }
  if (systemId === 'warranty') {
    return user.warranty_role ? user.warranty_role !== 'brak_dostepu' : true;
  }
  if (systemId === 'baza') {
    return user.baza_role ? user.baza_role !== 'brak_dostepu' : true;
  }
  return true;
};

export const hasPageAccess = (user, systemId, pageId, fallback = true) => {
  if (!user) return false;
  // Tymczasowa blokada testowa: moduł Zapytania ofertowe widoczny wyłącznie dla użytkownika o ID 1
  if (systemId === 'dashboard' && pageId === 'inquiries') {
    return Number(user.id) === 1;
  }
  if (isGlobalAdmin(user)) return true;
  if (!hasSystemAccess(user, systemId)) return false;

  const perms = parsePermissions(user.permissions);
  const sysPages = perms._pages?.[systemId];
  if (sysPages && typeof sysPages[pageId] === 'boolean') {
    return sysPages[pageId];
  }
  return fallback;
};

export const getFirstAllowedPath = (user, systemId, fallbackCheck) => {
  const sys = SYSTEMS_META.find((s) => s.id === systemId);
  if (!sys) return '/';
  for (const page of sys.pages) {
    if (!page.path) continue;
    const fb = fallbackCheck ? fallbackCheck(page) : true;
    if (hasPageAccess(user, systemId, page.id, fb)) {
      return page.path;
    }
  }
  return null;
};
