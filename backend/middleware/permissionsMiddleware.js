import logger from '../utils/logger.js';

/**
 * Zwraca middleware, który sprawdza, czy użytkownik ma prawo do wykonania akcji (read/write) 
 * na określonym zasobie. Administrator (is_admin = true) ma zawsze pełny dostęp.
 * 
 * @param {string} resource - nazwa zasobu, np. 'products', 'components', 'documents'
 * @param {string} action - 'read' (domyślnie GET) lub 'write' (domyślnie POST, PUT, DELETE)
 */
export const requirePermission = (resource, action = 'read') => {
  return (req, res, next) => {
    // 1. Sprawdź czy obiekt użytkownika istnieje (powinien zostać ustawiony przez authMiddleware)
    if (!req.user) {
      return res.status(401).json({ message: 'Brak autoryzacji' });
    }

    // 2. Administrator ma pełen dostęp
    if (req.user.is_admin) {
      return next();
    }

    // 3. Pobierz uprawnienia (User model automatycznie parsuje JSON z TEXT)
    const permissions = req.user.permissions || {};
    
    // 4. Ustal wymaganą akcję: GET = read, POST/PUT/DELETE = write
    const requiredAction = (req.method === 'GET') ? 'read' : 'write';
    
    // 5. Sprawdź konkretny zasób. Uprawnienia zapiszemy np. jako:
    // permissions: { "products": { "read": true, "write": false } }
    const resourcePerms = permissions[resource] || {};
    const hasAccess = !!resourcePerms[requiredAction];

    if (!hasAccess) {
      logger.warn(`Odmowa dostępu do ${resource} (${requiredAction} - ${req.method}) dla ${req.user.username}`);
      return res.status(403).json({ 
        message: 'Odmowa dostępu. Nie masz wystarczających uprawnień do tego zasobu.' 
      });
    }

    next();
  };
};
