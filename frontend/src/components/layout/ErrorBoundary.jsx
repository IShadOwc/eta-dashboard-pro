import React, { Component } from 'react';
import axios from 'axios';
import { AlertTriangle, RefreshCcw } from 'lucide-react';
import useAuthStore from '../../store/authStore';
import API_URL from '../../config';

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidMount() {
    window.addEventListener('popstate', this.handlePopState);
  }

  componentWillUnmount() {
    window.removeEventListener('popstate', this.handlePopState);
  }

  handlePopState = () => {
    // Resetuj błąd gdy użytkownik cofnie stronę przyciskiem w przeglądarce
    if (this.state.hasError) {
      this.setState({ hasError: false, error: null });
    }
  };

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);

    const msg = String(error?.message || error || '');
    const isStaleChunkError =
      msg.includes("Failed to execute 'appendChild' on 'Node'") ||
      msg.includes('Failed to fetch dynamically imported module') ||
      msg.includes('error loading dynamically imported module') ||
      msg.includes('Importing a module script failed') ||
      msg.includes('Unable to preload CSS');

    if (isStaleChunkError) {
      const retryKey = `eta_eb_chunk_retry_${window.location.pathname}`;
      try {
        if (sessionStorage.getItem(retryKey) !== 'true') {
          sessionStorage.setItem(retryKey, 'true');
          window.location.reload();
          return;
        }
      } catch {}
    }

    // Wysyłamy błąd do bazy danych (Self Check)
    const user = useAuthStore.getState().user;
    
    axios.post(`${API_URL}/diagnostics/client-error`, {
      error_message: error.toString(),
      error_stack: errorInfo.componentStack,
      url: window.location.href,
      user_id: user ? user.id : null
    }).catch(err => {
      console.error('Nie udało się wysłać raportu o błędzie', err);
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-neutral-50 dark:bg-neutral-900 p-6">
          <div className="max-w-md w-full bg-white dark:bg-neutral-800 rounded-2xl shadow-xl p-8 text-center border border-neutral-200 dark:border-neutral-700">
            <div className="w-16 h-16 bg-red-100 dark:bg-red-900/30 text-red-500 rounded-full flex items-center justify-center mx-auto mb-6">
              <AlertTriangle size={32} />
            </div>
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-white mb-2">Ups, coś poszło nie tak!</h1>
            <p className="text-neutral-500 dark:text-neutral-400 mb-6">
              Wystąpił nieoczekiwany błąd w aplikacji. Administrator został automatycznie powiadomiony.
            </p>
            
            <div className="flex flex-col sm:flex-row gap-3">
              <button 
                onClick={() => window.location.reload()}
                className="flex-1 flex items-center justify-center gap-2 py-3 px-4 bg-primary-600 hover:bg-primary-700 text-white rounded-xl font-medium transition-colors"
              >
                <RefreshCcw size={18} />
                Odśwież
              </button>
              
              <button 
                onClick={() => window.location.href = '/'}
                className="flex-1 flex items-center justify-center gap-2 py-3 px-4 bg-neutral-200 dark:bg-neutral-700 hover:bg-neutral-300 dark:hover:bg-neutral-600 text-neutral-800 dark:text-neutral-200 rounded-xl font-medium transition-colors"
              >
                Wróć do głównej
              </button>
            </div>
            
            <div className="mt-6 pt-6 border-t border-neutral-100 dark:border-neutral-700 text-left">
              <details className="text-sm text-neutral-400">
                <summary className="cursor-pointer hover:text-neutral-600 dark:hover:text-neutral-300">Pokaż szczegóły techniczne</summary>
                <pre className="mt-2 text-xs bg-neutral-100 dark:bg-neutral-900 p-3 rounded overflow-auto text-red-600 dark:text-red-400">
                  {this.state.error?.toString()}
                </pre>
              </details>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children; 
  }
}

export default ErrorBoundary;
