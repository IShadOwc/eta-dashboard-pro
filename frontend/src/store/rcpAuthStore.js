import { create } from 'zustand';
import rcpApi from '../api/rcpAxios';
import toast from 'react-hot-toast';

const useRCPAuthStore = create((set) => ({
  user: (() => {
    try { return JSON.parse(localStorage.getItem('rcp_user') || 'null'); } catch { return null; }
  })(),
  token: localStorage.getItem('rcp_token') || null,
  isAuthenticated: !!localStorage.getItem('rcp_token'),
  isCheckingAuth: !!localStorage.getItem('rcp_token'),
  loading: false,

  login: async (username, password, totp_code = undefined, silent = false) => {
    if (!silent) set({ loading: true });
    try {
      const response = await rcpApi.post('/auth/login', { username, password, totp_code });
      if (response.data?.requires_2fa) {
        if (!silent) set({ loading: false });
        return { requires2fa: true, tempToken: response.data.temp_token };
      }

      const { token, ...userData } = response.data;
      if (typeof userData.preferences === 'string') {
        try { userData.preferences = JSON.parse(userData.preferences); } catch (e) { userData.preferences = {}; }
      }

      localStorage.setItem('rcp_token', token);
      localStorage.setItem('rcp_user', JSON.stringify(userData));
      try {
        if (userData.password_policy_warning) {
          sessionStorage.setItem('eta_pw_warn', 'true');
        } else {
          sessionStorage.removeItem('eta_pw_warn');
        }
      } catch {}
      set({ user: userData, token, isAuthenticated: true, loading: false });

      if (!silent) toast.success('Zalogowano do RCP!');
      return true;
    } catch (error) {
      if (!silent) {
        set({ loading: false });
        const message = error.response?.data?.message || 'Błąd logowania do RCP';
        toast.error(message);
      }
      return false;
    }
  },

  verify2fa: async (tempToken, totpCode) => {
    set({ loading: true });
    try {
      const response = await rcpApi.post('/auth/verify-2fa', {
        temp_token: tempToken,
        totp_code: totpCode
      });
      const { token, ...userData } = response.data;
      if (typeof userData.preferences === 'string') {
        try { userData.preferences = JSON.parse(userData.preferences); } catch (e) { userData.preferences = {}; }
      }

      localStorage.setItem('rcp_token', token);
      localStorage.setItem('rcp_user', JSON.stringify(userData));
      try {
        if (userData.password_policy_warning) {
          sessionStorage.setItem('eta_pw_warn', 'true');
        } else {
          sessionStorage.removeItem('eta_pw_warn');
        }
      } catch {}
      set({ user: userData, token, isAuthenticated: true, loading: false });

      toast.success('Zalogowano do RCP (2FA)!');
      return true;
    } catch (error) {
      set({ loading: false });
      const message = error.response?.data?.message || 'Nieprawidłowy kod 2FA';
      toast.error(message);
      return false;
    }
  },

  logout: () => {
    rcpApi.post('/auth/logout').catch(() => { });
    localStorage.removeItem('rcp_token');
    localStorage.removeItem('rcp_user');
    set({ user: null, token: null, isAuthenticated: false, isCheckingAuth: false });
    toast.success('Wylogowano z RCP!');
  },

  checkAuth: async () => {
    const token = localStorage.getItem('rcp_token');
    if (!token) {
      set({ isCheckingAuth: false });
      return;
    }
    try {
      const response = await rcpApi.get('/auth/me');
      const userData = response.data;
      if (typeof userData.preferences === 'string') {
        try { userData.preferences = JSON.parse(userData.preferences); } catch (e) { userData.preferences = {}; }
      }
      localStorage.setItem('rcp_user', JSON.stringify(userData));
      set({ user: userData, isAuthenticated: true, isCheckingAuth: false });
    } catch {
      localStorage.removeItem('rcp_token');
      localStorage.removeItem('rcp_user');
      set({ user: null, token: null, isAuthenticated: false, isCheckingAuth: false });
    }
  },

  updateUserPreferences: (newPreferences) => set((state) => {
    if (!state.user) return state;
    const updatedUser = {
      ...state.user,
      preferences: {
        ...state.user.preferences,
        ...newPreferences
      }
    };
    localStorage.setItem('rcp_user', JSON.stringify(updatedUser));
    return { user: updatedUser };
  }),
}));

export default useRCPAuthStore;
