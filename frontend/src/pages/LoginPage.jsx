import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Eye,
  EyeOff,
  LogIn,
  Lock,
  User,
  CheckCircle2,
  LayoutDashboard,
  Clock,
  ShieldCheck,
  Truck,
  KeyRound,
  ArrowLeft,
  Mail
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api/axios';
import useAuthStore from '../store/authStore';
import useRCPAuthStore from '../store/rcpAuthStore';
import PasswordRequirementsChecklist from '../components/PasswordRequirementsChecklist';

const APPS = [
  {
    id: 'dashboard',
    name: 'Dashboard ETA',
    desc: 'Dokumenty i zlecenia',
    icon: LayoutDashboard,
    color: 'bg-blue-500 text-white',
    iconText: 'text-blue-600 bg-blue-50',
    hover: 'hover:bg-blue-600',
    ring: 'focus:ring-blue-500',
  },
  {
    id: 'rcp',
    name: 'System RCP',
    desc: 'Ewidencja czasu pracy',
    icon: Clock,
    color: 'bg-violet-500 text-white',
    iconText: 'text-violet-600 bg-violet-50',
    hover: 'hover:bg-violet-600',
    ring: 'focus:ring-violet-500',
  },
  {
    id: 'warranty',
    name: 'Gwarancje',
    desc: 'Serwis i zgłoszenia',
    icon: ShieldCheck,
    color: 'bg-emerald-500 text-white',
    iconText: 'text-emerald-600 bg-emerald-50',
    hover: 'hover:bg-emerald-600',
    ring: 'focus:ring-emerald-500',
  },
  {
    id: 'baza',
    name: 'ETA Baza',
    desc: 'Flota, warsztat, magazyn',
    icon: Truck,
    color: 'bg-amber-500 text-white',
    iconText: 'text-amber-600 bg-amber-50',
    hover: 'hover:bg-amber-600',
    ring: 'focus:ring-amber-500',
  },
];

const LoginPage = () => {
  const [searchParams] = useSearchParams();
  const appParam = searchParams.get('app');
  const defaultApp = appParam === 'rcp' ? 'rcp' : (appParam === 'warranty' ? 'warranty' : (appParam === 'baza' ? 'baza' : 'dashboard'));

  const [selectedApp, setSelectedApp] = useState(defaultApp);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  // Stan dla weryfikacji dwuskładnikowej (2FA TOTP - Microsoft / Google Authenticator)
  const [twoFactorStep, setTwoFactorStep] = useState(false);
  const [tempToken, setTempToken] = useState('');
  const [totpCode, setTotpCode] = useState('');

  // Stan dla odzyskiwania hasła ("Zapomniałeś hasła?")
  const [forgotMode, setForgotMode] = useState(false); // false | 'request' | 'verify'
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [resetMaskedEmail, setResetMaskedEmail] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  const dashLogin = useAuthStore((s) => s.login);
  const dashVerify2fa = useAuthStore((s) => s.verify2fa);
  const rcpLogin = useRCPAuthStore((s) => s.login);
  const rcpVerify2fa = useRCPAuthStore((s) => s.verify2fa);
  const dashLoading = useAuthStore((s) => s.loading);
  const rcpLoading = useRCPAuthStore((s) => s.loading);
  const dashAuth = useAuthStore((s) => s.isAuthenticated);
  const rcpAuth = useRCPAuthStore((s) => s.isAuthenticated);

  const navigate = useNavigate();
  const loading = selectedApp === 'rcp' ? rcpLoading : dashLoading;
  const app = APPS.find(a => a.id === selectedApp);
  const Icon = app.icon;

  useEffect(() => {
    const p = searchParams.get('app');
    if (p === 'rcp') setSelectedApp('rcp');
    else if (p === 'warranty') setSelectedApp('warranty');
    else if (p === 'baza') setSelectedApp('baza');
  }, [searchParams]);

  const handleRequestPasswordReset = async (e) => {
    e.preventDefault();
    if (!resetIdentifier.trim()) {
      return toast.error('Podaj swój adres e-mail lub login');
    }
    setResetLoading(true);
    try {
      const { data } = await api.post('/auth/forgot-password', {
        identifier: resetIdentifier.trim()
      });
      setResetMaskedEmail(data.masked_email || '');
      toast.success(data.message || 'Kod odzyskiwania został wysłany na e-mail!');
      setForgotMode('verify');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Nie udało się wysłać kodu odzyskiwania hasła');
    } finally {
      setResetLoading(false);
    }
  };

  const handleConfirmPasswordReset = async (e) => {
    e.preventDefault();
    if (resetCode.length < 6) {
      return toast.error('Wpisz 6-cyfrowy kod otrzymany w wiadomości e-mail');
    }
    if (resetNewPassword.length < 8) {
      return toast.error('Nowe hasło musi mieć co najmniej 8 znaków (dla administratora min. 10 znaków)');
    }
    if (resetNewPassword !== resetConfirmPassword) {
      return toast.error('Nowe hasła nie są identyczne');
    }
    setResetLoading(true);
    try {
      const { data } = await api.post('/auth/reset-password', {
        identifier: resetIdentifier.trim(),
        code: resetCode.trim(),
        new_password: resetNewPassword
      });
      toast.success(data.message || 'Hasło zostało zmienione! Możesz się zalogować.');
      setUsername(resetIdentifier.includes('@') ? username : resetIdentifier.trim());
      setPassword('');
      setForgotMode(false);
      setResetCode('');
      setResetNewPassword('');
      setResetConfirmPassword('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Nie udało się zmienić hasła');
    } finally {
      setResetLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (twoFactorStep) {
      const cleanCode = totpCode.replace(/\s+/g, '');
      if (selectedApp === 'rcp') {
        const ok = await rcpVerify2fa(tempToken, cleanCode);
        if (ok) {
          dashLogin(username, password, cleanCode, true).catch(() => { });
          navigate('/rcp');
        }
      } else {
        const ok = await dashVerify2fa(tempToken, cleanCode);
        if (ok) {
          rcpLogin(username, password, cleanCode, true).catch(() => { });
          if (selectedApp === 'warranty') {
            navigate('/warranty');
          } else if (selectedApp === 'baza') {
            navigate('/baza');
          } else {
            navigate('/');
          }
        }
      }
      return;
    }

    if (selectedApp === 'rcp') {
      const result = await rcpLogin(username, password);
      if (result && typeof result === 'object' && result.requires2fa) {
        setTempToken(result.tempToken);
        setTwoFactorStep(true);
        return;
      }
      if (result === true) {
        dashLogin(username, password, undefined, true).catch(() => { });
        navigate('/rcp');
      }
    } else {
      const result = await dashLogin(username, password);
      if (result && typeof result === 'object' && result.requires2fa) {
        setTempToken(result.tempToken);
        setTwoFactorStep(true);
        return;
      }
      if (result === true) {
        rcpLogin(username, password, undefined, true).catch(() => { });
        if (selectedApp === 'warranty') {
          navigate('/warranty');
        } else if (selectedApp === 'baza') {
          navigate('/baza');
        } else {
          navigate('/');
        }
      }
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 relative overflow-hidden font-sans py-6 px-4">
      <div className="absolute top-0 left-0 w-full h-96 bg-gradient-to-b from-slate-200/50 to-transparent pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-[490px] relative z-10"
      >
        <div className="bg-white rounded-3xl shadow-xl shadow-slate-200/60 border border-slate-100 overflow-hidden">
          <div className="p-7 sm:p-9">
            {/* Header */}
            <div className="text-center mb-6">
              <div className={`w-14 h-14 mx-auto mb-3.5 rounded-2xl flex items-center justify-center shadow-sm transition-colors duration-300 ${app.color}`}>
                <Icon size={28} />
              </div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                {forgotMode
                  ? 'Odzyskiwanie hasła'
                  : twoFactorStep
                    ? 'Weryfikacja dwuskładnikowa'
                    : 'Witaj ponownie'}
              </h1>
              <p className="text-slate-500 text-sm mt-1">
                {forgotMode === 'request'
                  ? 'Podaj e-mail lub login przypisany do Twojego konta'
                  : forgotMode === 'verify'
                    ? `Wpisz 6-cyfrowy kod wysłany na adres ${resetMaskedEmail || 'e-mail'}`
                    : twoFactorStep
                      ? 'Wpisz 6-cyfrowy kod z Microsoft / Google Authenticator'
                      : `Zaloguj się do modułu ${app.name}`}
              </p>
            </div>

            {/* App Toggle — przestronna siatka 2x2 */}
            {!twoFactorStep && !forgotMode && (
              <div className="grid grid-cols-2 gap-2 p-1.5 mb-7 rounded-2xl bg-slate-100/90 border border-slate-200/60">
                {APPS.map((a) => {
                  const isActive = selectedApp === a.id;
                  const AppIcon = a.icon;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setSelectedApp(a.id)}
                      className={`relative px-3 py-2.5 flex items-center gap-2.5 text-left transition-colors z-10 rounded-xl cursor-pointer ${
                        isActive ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {isActive && (
                        <motion.div
                          layoutId="activeTab"
                          className="absolute inset-0 bg-white rounded-xl -z-10 shadow-sm border border-slate-200/80"
                          transition={{ type: 'spring', bounce: 0.18, duration: 0.5 }}
                        />
                      )}
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${isActive ? a.color : 'bg-slate-200/70 text-slate-500'}`}>
                        <AppIcon size={16} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[13px] font-bold leading-tight truncate">{a.name}</div>
                        <div className="text-[10.5px] text-slate-400 leading-tight truncate mt-0.5">{a.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Forms */}
            <AnimatePresence mode="wait">
              {forgotMode === 'request' ? (
                <motion.form
                  key="forgot-request"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.2 }}
                  onSubmit={handleRequestPasswordReset}
                  className="space-y-5"
                >
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                      Adres e-mail lub Login
                    </label>
                    <div className="relative group">
                      <Mail size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-slate-600 transition-colors" />
                      <input
                        type="text"
                        value={resetIdentifier}
                        onChange={(e) => setResetIdentifier(e.target.value)}
                        required
                        autoFocus
                        placeholder="np. jan.kowalski@etagliwice.pl lub login"
                        className={`w-full pl-10 pr-4 py-3 rounded-xl outline-none text-sm text-slate-900 bg-slate-50 border border-slate-200 focus:border-slate-300 focus:ring-2 focus:ring-offset-1 ${app.ring} transition-all`}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 pt-1">
                      System wyszuka konto w bazie i wyśle jednorazowy kod bezpieczeństwa na przypisany adres e-mail.
                    </p>
                  </div>

                  <motion.button
                    type="submit"
                    disabled={resetLoading}
                    whileHover={{ scale: resetLoading ? 1 : 1.01 }}
                    whileTap={{ scale: resetLoading ? 1 : 0.99 }}
                    className={`w-full py-3 rounded-xl font-medium flex items-center justify-center gap-2 mt-2 transition-all disabled:opacity-70 ${app.color} ${app.hover}`}
                  >
                    {resetLoading ? (
                      <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <Mail size={18} />
                        Wyślij kod odzyskiwania
                      </>
                    )}
                  </motion.button>

                  <button
                    type="button"
                    onClick={() => setForgotMode(false)}
                    className="w-full py-2 text-xs text-slate-500 hover:text-slate-700 flex items-center justify-center gap-1.5"
                  >
                    <ArrowLeft size={14} /> Wróć do logowania
                  </button>
                </motion.form>
              ) : forgotMode === 'verify' ? (
                <motion.form
                  key="forgot-verify"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.2 }}
                  onSubmit={handleConfirmPasswordReset}
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                      Kod z wiadomości e-mail (6 cyfr)
                    </label>
                    <div className="relative group">
                      <KeyRound size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                        required
                        autoFocus
                        placeholder="000000"
                        className={`w-full pl-10 pr-4 py-2.5 rounded-xl outline-none text-base tracking-[0.3em] font-mono text-center text-slate-900 bg-slate-50 border border-slate-200 focus:ring-2 ${app.ring}`}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                      Nowe hasło
                    </label>
                    <div className="relative group">
                      <Lock size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type={showPass ? 'text' : 'password'}
                        value={resetNewPassword}
                        onChange={(e) => setResetNewPassword(e.target.value)}
                        required
                        placeholder="Min. 8 znaków (litera i cyfra)"
                        className={`w-full pl-10 pr-10 py-2.5 rounded-xl outline-none text-sm text-slate-900 bg-slate-50 border border-slate-200 focus:ring-2 ${app.ring}`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass(!showPass)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    <PasswordRequirementsChecklist
                      password={resetNewPassword}
                      confirmPassword={resetConfirmPassword}
                      isAdmin={false}
                      lightOnly={true}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                      Powtórz nowe hasło
                    </label>
                    <div className="relative group">
                      <Lock size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type={showPass ? 'text' : 'password'}
                        value={resetConfirmPassword}
                        onChange={(e) => setResetConfirmPassword(e.target.value)}
                        required
                        placeholder="Powtórz hasło"
                        className={`w-full pl-10 pr-4 py-2.5 rounded-xl outline-none text-sm text-slate-900 bg-slate-50 border border-slate-200 focus:ring-2 ${app.ring}`}
                      />
                    </div>
                  </div>

                  <motion.button
                    type="submit"
                    disabled={resetLoading}
                    whileHover={{ scale: resetLoading ? 1 : 1.01 }}
                    whileTap={{ scale: resetLoading ? 1 : 0.99 }}
                    className={`w-full py-3 rounded-xl font-medium flex items-center justify-center gap-2 mt-2 transition-all disabled:opacity-70 ${app.color} ${app.hover}`}
                  >
                    {resetLoading ? (
                      <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <ShieldCheck size={18} />
                        Zapisz nowe hasło
                      </>
                    )}
                  </motion.button>

                  <button
                    type="button"
                    onClick={() => setForgotMode('request')}
                    className="w-full py-1.5 text-xs text-slate-500 hover:text-slate-700 flex items-center justify-center gap-1.5"
                  >
                    <ArrowLeft size={14} /> Wyślij kod ponownie / zmień e-mail
                  </button>
                </motion.form>
              ) : (
                <motion.form
                  key={twoFactorStep ? '2fa' : selectedApp}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.2 }}
                  onSubmit={handleSubmit}
                  className="space-y-5"
                >
                  {twoFactorStep ? (
                    <>
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                          Kod 2FA (6 cyfr)
                        </label>
                        <div className="relative group">
                          <KeyRound size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-slate-600 transition-colors" />
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9 ]*"
                            maxLength={7}
                            autoFocus
                            value={totpCode}
                            onChange={(e) => setTotpCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                            required
                            placeholder="000000"
                            className={`w-full pl-10 pr-4 py-3 rounded-xl outline-none text-lg tracking-[0.35em] font-mono text-center text-slate-900 bg-slate-50 border border-slate-200 focus:border-slate-300 focus:ring-2 focus:ring-offset-1 ${app.ring} transition-all`}
                          />
                        </div>
                      </div>

                      <motion.button
                        type="submit"
                        disabled={loading || totpCode.length < 6}
                        whileHover={{ scale: loading ? 1 : 1.01 }}
                        whileTap={{ scale: loading ? 1 : 0.99 }}
                        className={`w-full py-3 rounded-xl font-medium flex items-center justify-center gap-2 mt-2 transition-all disabled:opacity-70 ${app.color} ${app.hover}`}
                      >
                        {loading ? (
                          <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                          <>
                            <ShieldCheck size={18} />
                            Potwierdź kod i zaloguj
                          </>
                        )}
                      </motion.button>

                      <button
                        type="button"
                        onClick={() => {
                          setTwoFactorStep(false);
                          setTempToken('');
                          setTotpCode('');
                        }}
                        className="w-full py-2 text-xs text-slate-500 hover:text-slate-700 flex items-center justify-center gap-1.5"
                      >
                        <ArrowLeft size={14} /> Wróć do logowania hasłem
                      </button>
                    </>
                  ) : (
                    <>
                      {/* Username Input */}
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Login</label>
                        <div className="relative group">
                          <User size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-slate-600 transition-colors" />
                          <input
                            type="text"
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            required
                            autoComplete="username"
                            placeholder="Wprowadź nazwę użytkownika"
                            className={`w-full pl-10 pr-4 py-3 rounded-xl outline-none text-sm text-slate-900 bg-slate-50 border border-slate-200 focus:border-slate-300 focus:ring-2 focus:ring-offset-1 ${app.ring} transition-all`}
                          />
                        </div>
                      </div>

                      {/* Password Input */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Hasło</label>
                          <button
                            type="button"
                            onClick={() => {
                              setResetIdentifier(username || '');
                              setForgotMode('request');
                            }}
                            className="text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline transition-colors"
                          >
                            Zapomniałeś hasła?
                          </button>
                        </div>
                        <div className="relative group">
                          <Lock size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-slate-600 transition-colors" />
                          <input
                            type={showPass ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            required
                            autoComplete="current-password"
                            placeholder="••••••••"
                            className={`w-full pl-10 pr-12 py-3 rounded-xl outline-none text-sm text-slate-900 bg-slate-50 border border-slate-200 focus:border-slate-300 focus:ring-2 focus:ring-offset-1 ${app.ring} transition-all`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPass(!showPass)}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                          >
                            {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      </div>

                      {/* Submit Button */}
                      <motion.button
                        type="submit"
                        disabled={loading}
                        whileHover={{ scale: loading ? 1 : 1.01 }}
                        whileTap={{ scale: loading ? 1 : 0.99 }}
                        className={`w-full py-3 rounded-xl font-medium flex items-center justify-center gap-2 mt-2 transition-all disabled:opacity-70 ${app.color} ${app.hover}`}
                      >
                        {loading ? (
                          <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                          <>
                            <LogIn size={18} />
                            Zaloguj się
                          </>
                        )}
                      </motion.button>
                    </>
                  )}
                </motion.form>
              )}
            </AnimatePresence>
          </div>

          {/* Active Sessions Footer */}
          {(dashAuth || rcpAuth) && !forgotMode && (
            <div className="px-7 sm:px-9 py-4 bg-slate-50 border-t border-slate-100">
              <p className="text-[11px] text-slate-400 font-semibold text-center mb-2.5 uppercase tracking-wider">Aktywne sesje — szybkie przejście</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {dashAuth && (
                  <>
                    <button onClick={() => navigate('/')} className="flex items-center justify-between px-3 py-2 rounded-xl bg-white hover:bg-blue-50/60 transition-colors border border-slate-200/70 cursor-pointer">
                      <span className="text-xs text-slate-700 flex items-center gap-2 font-semibold"><CheckCircle2 size={14} className="text-blue-500 shrink-0" /> Dashboard ETA</span>
                      <span className="text-[11px] font-semibold text-blue-600">&rarr;</span>
                    </button>
                    <button onClick={() => navigate('/warranty')} className="flex items-center justify-between px-3 py-2 rounded-xl bg-white hover:bg-emerald-50/60 transition-colors border border-slate-200/70 cursor-pointer">
                      <span className="text-xs text-slate-700 flex items-center gap-2 font-semibold"><CheckCircle2 size={14} className="text-emerald-500 shrink-0" /> Gwarancje</span>
                      <span className="text-[11px] font-semibold text-emerald-600">&rarr;</span>
                    </button>
                    <button onClick={() => navigate('/baza')} className="flex items-center justify-between px-3 py-2 rounded-xl bg-white hover:bg-amber-50/60 transition-colors border border-slate-200/70 cursor-pointer">
                      <span className="text-xs text-slate-700 flex items-center gap-2 font-semibold"><CheckCircle2 size={14} className="text-amber-500 shrink-0" /> ETA Baza</span>
                      <span className="text-[11px] font-semibold text-amber-600">&rarr;</span>
                    </button>
                  </>
                )}
                {rcpAuth && (
                  <button onClick={() => navigate('/rcp')} className="flex items-center justify-between px-3 py-2 rounded-xl bg-white hover:bg-violet-50/60 transition-colors border border-slate-200/70 cursor-pointer">
                    <span className="text-xs text-slate-700 flex items-center gap-2 font-semibold"><CheckCircle2 size={14} className="text-violet-500 shrink-0" /> System RCP</span>
                    <span className="text-[11px] font-semibold text-violet-600">&rarr;</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};

export default LoginPage;
