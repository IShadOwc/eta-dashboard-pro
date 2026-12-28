import { create } from 'zustand';
import api from '../api/axios';
import toast from 'react-hot-toast';
import { io } from 'socket.io-client';
import API_URL from '../config';

// Base URL dla socketa
const SOCKET_URL = API_URL.startsWith('http') ? API_URL.replace(/\/api\/?$/, '') : window.location.origin;

const useAuthStore = create((set, get) => ({
  user: null,
  token: localStorage.getItem('token') || null,
  isAuthenticated: !!localStorage.getItem('token'),
  isCheckingAuth: !!localStorage.getItem('token'),
  loading: false,
  isMaintenanceMode: false,
  socket: null,

  login: async (username, password, totp_code = undefined, silent = false) => {
    if (!silent) set({ loading: true });
    try {
      const response = await api.post('/auth/login', { username, password, totp_code });
      if (response.data?.requires_2fa) {
        if (!silent) set({ loading: false });
        return { requires2fa: true, tempToken: response.data.temp_token };
      }

      const { token, is_maintenance_mode, ...userData } = response.data;
      localStorage.setItem('token', token);
      try {
        if (userData.password_policy_warning) {
          sessionStorage.setItem('eta_pw_warn', 'true');
        } else {
          sessionStorage.removeItem('eta_pw_warn');
        }
      } catch { }

      const socket = io(SOCKET_URL, {
        auth: { token },
        transports: ['websocket', 'polling']
      });

      set({
        user: userData,
        token,
        isAuthenticated: true,
        loading: false,
        isMaintenanceMode: is_maintenance_mode || false,
        socket
      });

      if (!silent) toast.success('Zalogowano pomyślnie!');
      return true;
    } catch (error) {
      if (!silent) {
        set({ loading: false });
        const message = error.response?.data?.message || 'Błąd logowania';
        toast.error(message);
      }
      return false;
    }
  },

  verify2fa: async (tempToken, totpCode) => {
    set({ loading: true });
    try {
      const response = await api.post('/auth/verify-2fa', {
        temp_token: tempToken,
        totp_code: totpCode
      });
      const { token, is_maintenance_mode, ...userData } = response.data;
      localStorage.setItem('token', token);
      try {
        if (userData.password_policy_warning) {
          sessionStorage.setItem('eta_pw_warn', 'true');
        } else {
          sessionStorage.removeItem('eta_pw_warn');
        }
      } catch { }

      const socket = io(SOCKET_URL, {
        auth: { token },
        transports: ['websocket', 'polling']
      });

      set({
        user: userData,
        token,
        isAuthenticated: true,
        loading: false,
        isMaintenanceMode: is_maintenance_mode || false,
        socket
      });

      toast.success('Zalogowano pomyślnie (2FA)!');
      return true;
    } catch (error) {
      set({ loading: false });
      const message = error.response?.data?.message || 'Nieprawidłowy kod 2FA';
      toast.error(message);
      return false;
    }
  },

  logout: () => {
    const { socket } = get();
    if (socket) {
      socket.disconnect();
    }
    api.post('/auth/logout').catch(() => { });
    localStorage.removeItem('token');
    try { sessionStorage.removeItem('eta_pw_warn'); } catch { }
    set({ user: null, token: null, isAuthenticated: false, isCheckingAuth: false, isMaintenanceMode: false, socket: null });
    toast.success('Wylogowano pomyślnie!');
  },

  checkAuth: async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      set({ isCheckingAuth: false });
      return;
    }

    try {
      const response = await api.get('/auth/me');
      const { is_maintenance_mode, ...userData } = response.data;
      if (typeof userData.preferences === 'string') {
        try { userData.preferences = JSON.parse(userData.preferences); } catch (e) { userData.preferences = {}; }
      }

      const existingSocket = get().socket;
      let newSocket = existingSocket;
      if (!existingSocket) {
        newSocket = io(SOCKET_URL, {
          auth: { token },
          transports: ['websocket', 'polling']
        });
      }

      set({
        user: userData,
        isAuthenticated: true,
        isCheckingAuth: false,
        isMaintenanceMode: is_maintenance_mode || false,
        socket: newSocket
      });
    } catch (error) {
      if (error.response?.status !== 401) {
        console.error('Błąd autoryzacji:', error);
      }

      if (error.response?.status !== 503) {
        localStorage.removeItem('token');
        set({ user: null, token: null, isAuthenticated: false, isCheckingAuth: false, isMaintenanceMode: false });
      } else {
        set({ isCheckingAuth: false, isMaintenanceMode: true });
      }
    }
  },

  updateUserPreferences: (newPreferences) => {
    set((state) => {
      if (!state.user) return state;
      return {
        user: {
          ...state.user,
          preferences: newPreferences
        }
      };
    });
  },

  hasPermission: (resource, action = 'read') => {
    const { user } = useAuthStore.getState();
    if (!user) return false;
    if (user.is_admin) return true;

    const permissions = typeof user.permissions === 'string'
      ? (() => { try { return JSON.parse(user.permissions) || {}; } catch { return {}; } })()
      : (user.permissions || {});
    const resourcePerms = permissions[resource];
    if (resourcePerms && typeof resourcePerms[action] === 'boolean') {
      return resourcePerms[action];
    }
    return action === 'read';
  }
}));

export default useAuthStore;
