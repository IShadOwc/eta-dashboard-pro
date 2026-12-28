import axios from 'axios';
import { reportAxiosError } from '../utils/clientErrorReporter';

const rcpApi = axios.create({
  baseURL: import.meta.env.VITE_RCP_API_URL || '/api/rcp',
  withCredentials: true,
});

rcpApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('rcp_token') || localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

rcpApi.interceptors.response.use(
  (response) => response,
  (error) => {
    reportAxiosError(error, 'rcp-api');
    if (error.response?.status === 401) {
      localStorage.removeItem('rcp_token');
      localStorage.removeItem('rcp_user');
    }
    return Promise.reject(error);
  }
);

export default rcpApi;
