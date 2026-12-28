import { useEffect } from 'react';
import axios from 'axios';
import API_URL from '../config';
import useAuthStore from '../store/authStore';

const GlobalErrorLogger = () => {
  useEffect(() => {
    const isIgnoredError = (msg = '') => {
      const text = String(msg || '');
      return (
        text.includes('Błąd komunikacji z serwerem') ||
        text.includes('ErrorBoundary caught an error') ||
        text.includes('Request failed with status code 401') ||
        text.includes('Failed to fetch dynamically imported module') ||
        text.includes('error loading dynamically imported module') ||
        text.includes('Importing a module script failed') ||
        text.includes("Failed to execute 'appendChild' on 'Node'")
      );
    };

    const sendErrorLog = (message, stack, url) => {
      if (isIgnoredError(message)) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const user = useAuthStore.getState().user;
      axios.post(`${API_URL}/diagnostics/client-error`, {
        error_message: message,
        error_stack: stack || '',
        url: url || window.location.href,
        user_id: user ? user.id : null
      }).catch(() => {
        // Ignoruj błędy przy próbie logowania, żeby nie tworzyć nieskończonych pętli
      });
    };

    const handleWindowError = (event) => {
      // Unikaj logowania błędów rozszerzeń przeglądarki (np. skryptów z chrome-extension)
      if (event.filename && event.filename.includes('chrome-extension')) return;

      sendErrorLog(
        event.message || 'Unknown window error',
        event.error?.stack || '',
        window.location.href
      );
    };

    const handleUnhandledRejection = (event) => {
      // Błędy Axios są już obsługiwane przez reportAxiosError w interceptorach
      if (event.reason?.isAxiosError || event.reason?.name === 'AxiosError') return;

      let message = 'Unhandled Promise Rejection';
      let stack = '';
      
      if (event.reason instanceof Error) {
        message = event.reason.message;
        stack = event.reason.stack;
      } else if (typeof event.reason === 'string') {
        message = event.reason;
      } else if (event.reason && event.reason.message) {
        message = event.reason.message;
      }

      sendErrorLog(message, stack, window.location.href);
    };

    // Przechwytuj oryginalne metody konsoli
    const originalConsoleError = console.error;
    console.error = (...args) => {
      // Nadal loguj do konsoli
      originalConsoleError(...args);

      // Błędy Axios są już obsługiwane przez reportAxiosError w interceptorach — nie dubluj wpisów w logu
      const hasAxiosError = args.some((arg) => arg && (arg.isAxiosError === true || arg.name === 'AxiosError'));
      if (hasAxiosError) return;

      // Zbierz dane do bazy
      let message = '';
      let stack = '';

      // Format strings containing %s, %d, etc. similar to console.log
      let formattedArgs = [...args];
      if (typeof formattedArgs[0] === 'string') {
        let i = 1;
        message = formattedArgs[0].replace(/%[sdj%]/g, (match) => {
          if (match === '%%') return '%';
          if (i >= formattedArgs.length) return match;
          const arg = formattedArgs[i++];
          return typeof arg === 'object' ? JSON.stringify(arg) : String(arg);
        });
        formattedArgs = formattedArgs.slice(i);
      }

      formattedArgs.forEach(arg => {
        if (arg instanceof Error) {
          message += ' ' + arg.message;
          stack += arg.stack + '\n';
        } else if (typeof arg === 'string') {
          message += ' ' + arg;
        } else {
          try {
            message += ' ' + JSON.stringify(arg);
          } catch (e) {
            message += ' [Unserializable Object]';
          }
        }
      });

      // Zabezpieczenie przed logowaniem samego siebie lub błędów Axios, które łapiemy już w interceptorze
      if (message.includes('Błąd komunikacji z serwerem') || message.includes('ErrorBoundary caught an error')) {
        return;
      }

      sendErrorLog(message.trim(), stack, window.location.href);
    };

    window.addEventListener('error', handleWindowError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    return () => {
      window.removeEventListener('error', handleWindowError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
      console.error = originalConsoleError;
    };
  }, []);

  return null; // Ten komponent nic nie renderuje
};

export default GlobalErrorLogger;
