import axios from 'axios';
import API_URL from '../config';

export const EXEC_TOKEN_KEY = 'eta_exec_session_token';

export const getStoredExecToken = () => {
  try {
    return sessionStorage.getItem(EXEC_TOKEN_KEY) || null;
  } catch {
    return null;
  }
};

export const setStoredExecToken = (token) => {
  try {
    if (token) {
      sessionStorage.setItem(EXEC_TOKEN_KEY, token);
    } else {
      sessionStorage.removeItem(EXEC_TOKEN_KEY);
    }
  } catch {}
};

const executiveApi = axios.create({
  baseURL: `${API_URL}/executive`,
  withCredentials: true
});

executiveApi.interceptors.request.use(
  (config) => {
    const token = getStoredExecToken();
    if (token) {
      config.headers['X-Executive-Token'] = token;
      config.headers.Authorization = `Bearer ${token}`;
    } else if (config.headers) {
      delete config.headers['X-Executive-Token'];
      delete config.headers.Authorization;
    }
    return config;
  },
  (err) => Promise.reject(err)
);

export default executiveApi;
