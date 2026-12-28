import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Lock,
  User,
  Eye,
  EyeOff,
  KeyRound,
  ArrowLeft,
  ArrowRight,
  Sun,
  Moon,
  ShieldCheck
} from 'lucide-react';
import useExecutiveAuthStore from '../../store/executiveAuthStore';
import { useThemeStore } from '../../store/themeStore';

const ExecutiveLoginPage = () => {
  const navigate = useNavigate();
  const { login, verify2fa, isAuthenticated, checkAuth, loading } = useExecutiveAuthStore();
  const { theme, toggleTheme, initTheme } = useThemeStore();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [twoFactorStep, setTwoFactorStep] = useState(false);
  const [tempToken, setTempToken] = useState('');
  const [totpCode, setTotpCode] = useState('');

  useEffect(() => {
    initTheme();
    document.title = 'ETA — Panel Zarządu (Logowanie)';
  }, [initTheme]);

  useEffect(() => {
    checkAuth().then((ok) => {
      if (ok) navigate('/zarzad', { replace: true });
    });
  }, [checkAuth, navigate]);

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/zarzad', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  const handleCredentialsSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) return;
    const res = await login(username.trim(), password);
    if (res?.requires2fa) {
      setTempToken(res.tempToken);
      setTotpCode('');
      setTwoFactorStep(true);
      return;
    }
    if (res?.success) {
      navigate('/zarzad', { replace: true });
    }
  };

  const handle2faSubmit = async (e) => {
    e.preventDefault();
    const cleaned = totpCode.replace(/\s+/g, '');
    if (cleaned.length < 6) return;
    const ok = await verify2fa(tempToken, cleaned);
    if (ok) {
      navigate('/zarzad', { replace: true });
    }
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center p-4 sm:p-6 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 transition-colors overflow-hidden">
      {/* Dekoracyjne tło w kolorystyce ETA (pomarańczowy akcent) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-36 -right-36 w-[28rem] h-[28rem] rounded-full bg-primary-500/15 dark:bg-primary-500/15 blur-3xl" />
        <div className="absolute -bottom-36 -left-36 w-[26rem] h-[26rem] rounded-full bg-amber-500/10 dark:bg-primary-700/10 blur-3xl" />
      </div>

      {/* Przełącznik motywu */}
      <button
        type="button"
        onClick={toggleTheme}
        className="absolute top-4 right-4 sm:top-6 sm:right-6 p-2.5 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 shadow-sm transition-colors cursor-pointer"
        title={theme === 'dark' ? 'Przełącz na jasny motyw' : 'Przełącz na ciemny motyw'}
      >
        {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
      </button>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="relative w-full max-w-md"
      >
        <div className="bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-2xl shadow-neutral-900/10 dark:shadow-black/50 overflow-hidden">
          {/* Pomarańczowy pasek marki ETA */}
          <div className="h-1.5 w-full bg-gradient-to-r from-primary-500 via-primary-600 to-amber-500" />

          <div className="p-7 sm:p-9">
            <div className="flex items-center gap-3.5 mb-7">
              <div className="w-12 h-12 rounded-xl bg-primary-50 dark:bg-neutral-900 border border-primary-200/80 dark:border-neutral-700 flex items-center justify-center p-1.5 shadow-sm shrink-0">
                <img
                  src="/ETA-logo-small.png"
                  alt="ETA Logo"
                  className="h-8 w-auto object-contain"
                />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-widest text-primary-600 dark:text-primary-400">
                    Strefa Zarządu
                  </span>
                </div>
                <h1 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-white">
                  ETA • Panel Zarządu
                </h1>
              </div>
            </div>

            <AnimatePresence mode="wait">
              {!twoFactorStep ? (
                <motion.form
                  key="step-credentials"
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 12 }}
                  onSubmit={handleCredentialsSubmit}
                  className="space-y-4"
                >
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed mb-2">
                    Autoryzowany dostęp analityczny do połączonych systemów ETA. Sesja jest szyfrowana i rejestrowana w dzienniku bezpieczeństwa.
                  </p>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-300 mb-1.5">
                      Login użytkownika
                    </label>
                    <div className="relative">
                      <User
                        size={17}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400"
                      />
                      <input
                        type="text"
                        autoComplete="username"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Wpisz login"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-sm text-neutral-900 dark:text-white placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-300 mb-1.5">
                      Hasło
                    </label>
                    <div className="relative">
                      <Lock
                        size={17}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400"
                      />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••••••"
                        className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-sm text-neutral-900 dark:text-white placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 p-1 cursor-pointer"
                        tabIndex={-1}
                      >
                        {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full mt-2 py-3 px-4 rounded-xl bg-primary-500 hover:bg-primary-600 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-primary-500/25 transition-all cursor-pointer"
                  >
                    {loading ? (
                      <span>Weryfikacja poświadczeń...</span>
                    ) : (
                      <>
                        <span>Zaloguj do Panelu Zarządu</span>
                        <ArrowRight size={17} />
                      </>
                    )}
                  </button>
                </motion.form>
              ) : (
                <motion.form
                  key="step-2fa"
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  onSubmit={handle2faSubmit}
                  className="space-y-4"
                >
                  <div className="p-3.5 rounded-xl bg-primary-50 dark:bg-primary-900/25 border border-primary-200 dark:border-primary-800/60 flex items-start gap-3">
                    <KeyRound size={19} className="text-primary-600 dark:text-primary-400 shrink-0 mt-0.5" />
                    <div className="text-xs text-neutral-800 dark:text-neutral-200 leading-relaxed">
                      <span className="font-bold block mb-0.5">Weryfikacja dwuskładnikowa (2FA)</span>
                      Wprowadź 6-cyfrowy kod jednorazowy z aplikacji Microsoft lub Google Authenticator.
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-300 mb-1.5">
                      Kod 2FA (6 cyfr)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      autoFocus
                      maxLength={7}
                      required
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value.replace(/[^\d\s]/g, ''))}
                      placeholder="000 000"
                      className="w-full px-4 py-3 text-center tracking-[0.35em] font-mono text-lg font-bold rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </div>

                  <div className="flex items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setTwoFactorStep(false);
                        setTempToken('');
                        setTotpCode('');
                      }}
                      className="px-3.5 py-3 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ArrowLeft size={15} />
                      Wstecz
                    </button>
                    <button
                      type="submit"
                      disabled={loading || totpCode.replace(/\s+/g, '').length < 6}
                      className="flex-1 py-3 px-4 rounded-xl bg-primary-500 hover:bg-primary-600 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-primary-500/25 transition-all cursor-pointer"
                    >
                      {loading ? 'Weryfikacja...' : 'Potwierdź i wejdź'}
                    </button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>
          </div>

          <div className="px-7 py-3.5 bg-neutral-50 dark:bg-neutral-900/70 border-t border-neutral-200 dark:border-neutral-700 flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
            <span className="flex items-center gap-1.5">
              <ShieldCheck size={13} className="text-primary-500" />
              Ochrona sesji JWT + 2FA
            </span>
            <span>ETA Platforma Zarządcza</span>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default ExecutiveLoginPage;
