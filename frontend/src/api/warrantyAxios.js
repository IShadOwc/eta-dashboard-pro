import axios from 'axios';
import { reportAxiosError } from '../utils/clientErrorReporter';

const warrantyApi = axios.create({
  baseURL: import.meta.env.VITE_WARRANTY_API_URL || '/api/warranty',
  withCredentials: true,
});

// Interceptor do dodawania tokena JWT do nagłówka
warrantyApi.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

warrantyApi.interceptors.response.use(
  (response) => response,
  (error) => {
    reportAxiosError(error, 'warranty-api');
    return Promise.reject(error);
  }
);

export default warrantyApi;
