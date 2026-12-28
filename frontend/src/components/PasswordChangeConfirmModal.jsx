import React, { useState, useEffect } from 'react';
import { ShieldCheck, KeyRound, AlertTriangle, X } from 'lucide-react';

/**
 * Modal ponownego potwierdzenia zmiany hasła w Ustawieniach.
 * Dla kont Administratora wymaga dodatkowo podania 6-cyfrowego kodu 2FA (Authenticator).
 */
const PasswordChangeConfirmModal = ({
  isOpen,
  onClose,
  onConfirm,
  isAdmin = false,
  twoFactorEnabled = false,
  isSubmitting = false,
  onGoTo2faSetup = null
}) => {
  const [totpCode, setTotpCode] = useState('');

  useEffect(() => {
    if (isOpen) {
      setTotpCode('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const adminMissing2fa = isAdmin && !twoFactorEnabled;
  const requires2faCode = isAdmin && twoFactorEnabled;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (adminMissing2fa) return;
    if (requires2faCode && totpCode.length < 6) return;
    onConfirm(requires2faCode ? totpCode : undefined);
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-md bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="px-6 py-4 border-b border-neutral-100 dark:border-neutral-700 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <ShieldCheck size={19} />
            </div>
            <div>
              <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                Potwierdź zmianę hasła
              </h3>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                {isAdmin ? 'Autoryzacja Administratora (ISO 27001)' : 'Weryfikacja bezpieczeństwa konta'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
            Czy na pewno chcesz zapisać nowe hasło? Nowe hasło zacznie obowiązywać od razu w{' '}
            <strong>Dashboardzie, RCP i Gwarancjach</strong>, a wszystkie pozostałe otwarte sesje na innych urządzeniach zostaną wylogowane.
          </p>

          {adminMissing2fa && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-start gap-2.5">
              <AlertTriangle size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 dark:text-amber-200 space-y-2">
                <p className="font-semibold">
                  Wymagana aktywna weryfikacja dwuskładnikowa (2FA)
                </p>
                <p>
                  Konta Administratora muszą mieć aktywne 2FA (Microsoft / Google Authenticator), aby zmienić hasło. Skonfiguruj 2FA poniżej na stronie Ustawień i spróbuj ponownie.
                </p>
                {onGoTo2faSetup && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onGoTo2faSetup();
                    }}
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg text-xs transition-colors"
                  >
                    Przejdź do konfiguracji 2FA
                  </button>
                )}
              </div>
            </div>
          )}

          {requires2faCode && (
            <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-indigo-200 dark:border-indigo-900/50 space-y-2.5">
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-200 uppercase tracking-wider">
                Wpisz 6-cyfrowy kod z aplikacji Authenticator
              </label>
              <div className="relative">
                <KeyRound
                  size={17}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400"
                />
                <input
                  type="text"
                  name="confirm_password_totp"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full pl-10 pr-4 py-2.5 font-mono text-center text-lg tracking-[0.35em] bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 text-neutral-900 dark:text-neutral-100"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors"
            >
              Anuluj
            </button>
            {!adminMissing2fa && (
              <button
                type="submit"
                disabled={isSubmitting || (requires2faCode && totpCode.length < 6)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-sm transition-colors disabled:opacity-50"
              >
                {isSubmitting ? 'Zapisywanie...' : 'Potwierdź i zmień hasło'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};

export default PasswordChangeConfirmModal;
