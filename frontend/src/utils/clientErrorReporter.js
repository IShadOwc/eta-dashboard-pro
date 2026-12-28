import axios from 'axios';
import API_URL from '../config';
import useAuthStore from '../store/authStore';

/**
 * Wysyła błędy sieciowe (ERR_NETWORK) oraz błędy serwera (>= 500)
 * z dowolnej instancji Axios (Dashboard, RCP, Gwarancje) do /diagnostics/client-error.
 */
export const reportAxiosError = (error, source = 'api') => {
  try {
    const reqUrl = String(error?.config?.url || '');
    if (reqUrl.includes('/diagnostics/client-error')) return;
    if (error?.config?.skipErrorReport) return;
    if (error?.code === 'ERR_CANCELED') return;

    const status = error?.response?.status;
    const isNetwork = error?.code === 'ERR_NETWORK';
    const isServer = typeof status === 'number' && status >= 500 && status !== 503;
    const isBlobError = typeof status === 'number' && status >= 400 && error?.config?.responseType === 'blob';

    // Nie raportuj przejściowych błędów sieciowych z zapytań w tle, w uśpionej/ukrytej karcie lub offline
    if (
      isNetwork &&
      (error?.config?.silentNetworkError ||
        (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        (typeof document !== 'undefined' && document.visibilityState === 'hidden'))
    ) {
      return;
    }

    if (!isNetwork && !isServer && !isBlobError) return;

    const user = useAuthStore.getState().user;
    const statusLabel = status ? `HTTP ${status}` : (error?.code || 'NETWORK');
    const detail = error?.response?.data?.message || error?.message || 'Nieznany błąd komunikacji';

    axios.post(`${API_URL}/diagnostics/client-error`, {
      error_message: `[${source}] ${statusLabel}: ${detail}`,
      error_stack: error?.stack || '',
      url: `${window.location.pathname} -> ${reqUrl}`,
      user_id: user ? user.id : null
    }).catch(() => {});
  } catch {}
};
