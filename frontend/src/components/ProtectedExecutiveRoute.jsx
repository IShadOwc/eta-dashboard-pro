import React, { useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import useExecutiveAuthStore from '../store/executiveAuthStore';

const ProtectedExecutiveRoute = () => {
  const { isAuthenticated, isCheckingAuth, checkAuth } = useExecutiveAuthStore();
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    let active = true;
    checkAuth().finally(() => {
      if (active) setVerified(true);
    });
    return () => {
      active = false;
    };
  }, [checkAuth]);

  if (!verified || isCheckingAuth) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 gap-3">
        <div className="w-12 h-12 rounded-xl bg-white dark:bg-neutral-800 border border-primary-200 dark:border-neutral-700 flex items-center justify-center p-2 shadow-sm animate-pulse">
          <img src="/ETA-logo-small.png" alt="ETA" className="h-7 w-auto object-contain" />
        </div>
        <span className="text-xs font-semibold tracking-wider uppercase text-primary-600 dark:text-primary-400">
          Weryfikacja autoryzacji Panelu Zarządu...
        </span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/zarzad/login" replace />;
  }

  return <Outlet />;
};

export default ProtectedExecutiveRoute;
