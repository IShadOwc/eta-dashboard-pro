import { create } from 'zustand';
import toast from 'react-hot-toast';
import executiveApi, { getStoredExecToken, setStoredExecToken } from '../api/executiveAxios';

const useExecutiveAuthStore = create((set) => ({
  user: null,
  token: getStoredExecToken(),
  isAuthenticated: Boolean(getStoredExecToken()),
  isCheckingAuth: Boolean(getStoredExecToken()),
  loading: false,

  login: async (username, password) => {
    set({ loading: true });
    try {
      const { data } = await executiveApi.post('/auth/login', { username, password });
      if (data?.requires_2fa) {
        set({ loading: false });
        return { requires2fa: true, tempToken: data.temp_token };
      }

      const { token, ...userData } = data;
      setStoredExecToken(token);
      set({
        user: userData,
        token,
        isAuthenticated: true,
        isCheckingAuth: false,
        loading: false
      });
      toast.success('Autoryzacja zakończona pomyślnie');
      return { success: true };
    } catch (error) {
      set({ loading: false });
      const msg = error.response?.data?.message || 'Błąd uwierzytelniania';
      toast.error(msg);
      return { success: false };
    }
  },

  verify2fa: async (tempToken, totpCode) => {
    set({ loading: true });
    try {
      const { data } = await executiveApi.post('/auth/verify-2fa', {
        temp_token: tempToken,
        totp_code: totpCode
      });
      const { token, ...userData } = data;
      setStoredExecToken(token);
      set({
        user: userData,
        token,
        isAuthenticated: true,
        isCheckingAuth: false,
        loading: false
      });
      toast.success('Zweryfikowano kod 2FA');
      return true;
    } catch (error) {
      set({ loading: false });
      const msg = error.response?.data?.message || 'Nieprawidłowy kod 2FA';
      toast.error(msg);
      return false;
    }
  },

  checkAuth: async () => {
    const token = getStoredExecToken();
    set({ isCheckingAuth: true });
    try {
      const { data } = await executiveApi.get('/auth/me');
      set({
        user: data,
        token: token || 'cookie',
        isAuthenticated: true,
        isCheckingAuth: false
      });
      return true;
    } catch {
      setStoredExecToken(null);
      set({
        user: null,
        token: null,
        isAuthenticated: false,
        isCheckingAuth: false
      });
      return false;
    }
  },

  logout: async () => {
    try {
      await executiveApi.post('/auth/logout');
    } catch {}
    setStoredExecToken(null);
    set({
      user: null,
      token: null,
      isAuthenticated: false,
      isCheckingAuth: false
    });
    toast.success('Wylogowano z Panelu Zarządu');
  }
}));

export default useExecutiveAuthStore;
