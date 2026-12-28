import React from 'react';
import { CheckCircle2, Circle } from 'lucide-react';

/**
 * Elegancki wskaźnik siły hasła oraz interaktywna checklista wymogów (ISO/IEC 27001 A.5.17 / A.8.5).
 * Dopasowuje listę wymogów w zależności od tego, czy konto ma uprawnienia Administratora.
 */
const PasswordRequirementsChecklist = ({
  password = '',
  confirmPassword = undefined,
  isAdmin = false,
  lightOnly = false
}) => {
  if (!password || password.length === 0) return null;

  const minLength = isAdmin ? 10 : 8;
  const len = password.length;

  const rules = isAdmin
    ? [
        {
          id: 'length',
          label: `Minimum ${minLength} znaków (${len}/${minLength})`,
          met: len >= minLength
        },
        {
          id: 'lower',
          label: 'Mała litera (a–z)',
          met: /[a-z]/.test(password)
        },
        {
          id: 'upper',
          label: 'Wielka litera (A–Z)',
          met: /[A-Z]/.test(password)
        },
        {
          id: 'digit',
          label: 'Cyfra (0–9)',
          met: /[0-9]/.test(password)
        },
        {
          id: 'special',
          label: 'Znak specjalny (np. !@#$%^&*)',
          met: /[^A-Za-z0-9]/.test(password)
        }
      ]
    : [
        {
          id: 'length',
          label: `Minimum ${minLength} znaków (${len}/${minLength})`,
          met: len >= minLength
        },
        {
          id: 'letter',
          label: 'Przynajmniej jedna litera (a–z / A–Z)',
          met: /[a-zA-Z]/.test(password)
        },
        {
          id: 'digit',
          label: 'Przynajmniej jedna cyfra (0–9)',
          met: /[0-9]/.test(password)
        }
      ];

  if (confirmPassword !== undefined && confirmPassword.length > 0) {
    rules.push({
      id: 'match',
      label: 'Hasła są identyczne',
      met: password === confirmPassword
    });
  }

  const metCount = rules.filter((r) => r.met).length;
  const totalCount = rules.length;
  const ratio = totalCount > 0 ? metCount / totalCount : 0;

  let strengthLabel = 'Za słabe';
  let strengthColor = 'text-rose-500';
  let barColor = 'bg-rose-500';

  if (ratio === 1) {
    strengthLabel = isAdmin ? 'Bardzo silne (Zgodne z ISO)' : 'Spełnia wymogi';
    strengthColor = 'text-emerald-500';
    barColor = 'bg-emerald-500';
  } else if (ratio >= 0.66) {
    strengthLabel = 'Prawie gotowe';
    strengthColor = 'text-amber-500';
    barColor = 'bg-amber-500';
  } else if (ratio >= 0.34) {
    strengthLabel = 'Słabe';
    strengthColor = 'text-orange-500';
    barColor = 'bg-orange-500';
  }

  const boxBg = lightOnly
    ? 'bg-slate-50 border-slate-200'
    : 'bg-neutral-50/90 dark:bg-neutral-900/70 border-neutral-200 dark:border-neutral-700/80';

  const trackBg = lightOnly ? 'bg-slate-200' : 'bg-neutral-200 dark:bg-neutral-700';
  const labelMuted = lightOnly ? 'text-slate-500' : 'text-neutral-500 dark:text-neutral-400';

  return (
    <div className={`mt-2.5 p-3 rounded-xl border ${boxBg} space-y-2.5`}>
      {/* Pasek postępu siły hasła */}
      <div>
        <div className="flex justify-between items-center mb-1.5">
          <span className={`text-[11px] font-medium ${labelMuted}`}>
            Siła hasła ({metCount}/{totalCount} wymogów)
          </span>
          <span className={`text-[11px] font-semibold ${strengthColor}`}>{strengthLabel}</span>
        </div>
        <div className={`h-1.5 w-full ${trackBg} rounded-full overflow-hidden`}>
          <div
            className={`h-full transition-all duration-300 ${barColor}`}
            style={{ width: `${Math.max(12, Math.round(ratio * 100))}%` }}
          />
        </div>
      </div>

      {/* Checklista wymagań */}
      <ul className="space-y-1.5 pt-0.5">
        {rules.map((rule) => (
          <li
            key={rule.id}
            className={`flex items-center gap-2 text-xs transition-colors ${
              rule.met
                ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                : labelMuted
            }`}
          >
            {rule.met ? (
              <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
            ) : (
              <Circle size={14} className="opacity-45 shrink-0" />
            )}
            <span>{rule.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default PasswordRequirementsChecklist;
