import axios from 'axios';

// Włącz wysyłanie bezpiecznych ciasteczek HttpOnly dla wszystkich instancji axios
axios.defaults.withCredentials = true;

// Globalny interceptor dla komponentów używających bezpośrednio 'axios' zamiast instancji 'api'
axios.interceptors.request.use(
  (config) => {
    const authHeader = config.headers?.Authorization;
    if (!authHeader || authHeader === 'Bearer null' || authHeader === 'Bearer undefined') {
      const url = String(config.url || '');
      const token = url.includes('/rcp')
        ? (localStorage.getItem('rcp_token') || localStorage.getItem('token'))
        : (localStorage.getItem('token') || localStorage.getItem('rcp_token'));
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      } else if (config.headers) {
        delete config.headers.Authorization;
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
});

// Interceptor do dodawania tokena JWT do nagłówka
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token') || localStorage.getItem('rcp_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

export default api;
