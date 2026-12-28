import { useEffect, useCallback } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { useUIStore } from '../../store/uiStore';
import useAuthStore from '../../store/authStore';
import API_URL from '../../config';

export const WARRANTY_UI_MODES = [
  {
    id: 'classic',
    name: 'Klasyczny',
    shortName: 'Klasyczny',
    badge: 'Opcja 1 · Oryginał',
    audience: 'Dla użytkowników przyzwyczajonych do obecnego układu',
    description: 'Tradycyjny boczny pasek ze wszystkimi pozycjami na jednej liście, 7 kafelków KPI na pulpicie i pełna tabela zgłoszeń.',
    highlights: [
      'Pełny pasek boczny z wszystkimi zakładkami',
      'Wszystkie narzędzia widoczne w górnym pasku',
      'Klasyczna tabela zgłoszeń z pełnym panelem filtrów'
    ]
  },
  {
    id: 'workspace',
    name: 'Stanowisko pracy (Helpdesk)',
    shortName: 'Helpdesk',
    badge: 'Opcja 2 · Split-View',
    audience: 'Dla koordynatorów i serwisu pracujących na zgłoszeniach cały dzień',
    description: 'Pogrupowany pasek nawigacji po lewej, stały przycisk + Nowe zgłoszenie i podgląd sprawy obok listy bez przeładowywania widoku.',
    highlights: [
      'Lista spraw + podgląd i szybkie akcje obok siebie (Split-View)',
      'Menu podzielone na Operacje / Baza / System + czystszy górny pasek',
      'Kompaktowy pulpit operacyjny z zakładkami kolejki dnia'
    ]
  },
  {
    id: 'simple',
    name: 'Prosty i zadaniowy',
    shortName: 'Prosty',
    badge: 'Opcja 3 · Kafelkowy',
    audience: 'Dla osób zaglądających okazjonalnie i szukających prostoty',
    description: 'Brak menu bocznego — czysta górna nawigacja, ekran startowy „Co chcesz zrobić?” oraz przejrzyste karty lub tablica Kanban.',
    highlights: [
      'Górna nawigacja bez przytłaczającego paska bocznego',
      'Ekran startowy z 4 dużymi kaflami głównych akcji',
      'Sprawy jako czytelne karty lub tablica Kanban + ukryte zaawansowane filtry'
    ]
  },
  {
    id: 'board',
    name: 'Tablica i Centrum Dowodzenia',
    shortName: 'Tablica',
    badge: 'Opcja 4 · Kanban + Dock',
    audience: 'Dla osób myślących wizualnie (tablice, kolumny, priorytety)',
    description: 'Pełna szerokość ekranu z pływającym dolnym dockiem, tablicą Kanban (grupowanie wg statusu, priorytetu lub osoby) i wysuwanym panelem sprawy.',
    highlights: [
      'Pływający dolny pasek nawigacji — 100% szerokości na treść',
      'Tablica Kanban z grupowaniem wg Statusu, Priorytetu lub Właściciela',
      'Wysuwany panel boczny (drawer) do obsługi sprawy bez opuszczania tablicy'
    ]
  },
  {
    id: 'compact',
    name: 'Kompaktowy / Tabela Pro',
    shortName: 'Tabela Pro',
    badge: 'Opcja 5 · Analityczny',
    audience: 'Dla zaawansowanych użytkowników lubiących dużo danych na 1 ekranie',
    description: 'Ultracienki górny pasek (44px), filtry przeniesione do lewego panelu bocznego oraz maksymalnie gęsta tabela z szybkimi akcjami w wierszu.',
    highlights: [
      'Ultracienka nawigacja u góry — maksimum miejsca na dane',
      'Filtry po lewej stronie (jak w systemach BI / Jira) zamiast nad tabelą',
      'Gęsty pulpit tabelaryczny i szybkie akcje bezpośrednio w wierszach'
    ]
  },
  {
    id: 'guided',
    name: 'Asystent Smart Focus (100% User-Friendly)',
    shortName: 'Smart Focus',
    badge: 'Opcja 6 · Najwygodniejszy',
    audience: 'Dla osób, które chcą widzieć tylko to, co ważne teraz — bez przytłoczenia ścianą pól',
    description: 'Inteligentne stopniowe odkrywanie danych (Progressive Disclosure): na górze zawsze 1 karta „Co zrobić teraz”, po lewej 3 przejrzyste pigułki z edycją po kliknięciu, a szczegóły techniczne schowane w czystych szufladkach.',
    highlights: [
      'Inteligentny Asystent na górze sam podpowiada i otwiera dokładnie 1 następny krok',
      'Zamiast 30 pól naraz — 3 czyste karty podsumowania (Co i gdzie / Kto i sprzęt / Stan naprawy) z edycją po kliknięciu',
      'Czat-podobna oś wydarzeń i zwijane szufladki na zaawansowane dane (BOM, SLA, audyt)'
    ]
  }
];

export const VALID_WARRANTY_UI_MODES = ['classic', 'workspace', 'simple', 'board', 'compact', 'guided'];

export const useWarrantyUiMode = () => {
  const warrantyUiMode = useUIStore((s) => s.warrantyUiMode);
  const setWarrantyUiMode = useUIStore((s) => s.setWarrantyUiMode);
  const user = useAuthStore((s) => s.user);
  const updateUserPreferences = useAuthStore((s) => s.updateUserPreferences);

  const userPrefMode = user?.preferences?.warranty_ui_mode;

  useEffect(() => {
    if (userPrefMode && VALID_WARRANTY_UI_MODES.includes(userPrefMode) && userPrefMode !== warrantyUiMode) {
      setWarrantyUiMode(userPrefMode);
    }
  }, [userPrefMode, warrantyUiMode, setWarrantyUiMode]);

  const changeUiMode = useCallback(async (nextMode, { silent = false } = {}) => {
    if (!VALID_WARRANTY_UI_MODES.includes(nextMode)) return;
    setWarrantyUiMode(nextMode);

    const nextPreferences = {
      ...(user?.preferences || {}),
      warranty_ui_mode: nextMode
    };
    updateUserPreferences(nextPreferences);

    try {
      const token = localStorage.getItem('token');
      if (token) {
        await axios.put(
          `${API_URL}/auth/me`,
          { preferences: nextPreferences },
          { headers: { Authorization: `Bearer ${token}` } }
        );
      }
      if (!silent) {
        const meta = WARRANTY_UI_MODES.find((m) => m.id === nextMode);
        toast.success(`Przełączono widok na: ${meta?.name || nextMode}`);
      }
    } catch (err) {
      console.error('Błąd zapisu trybu interfejsu Gwarancji:', err);
      if (!silent) {
        toast.error('Zmieniono lokalnie, ale nie udało się zapisać na serwerze');
      }
    }
  }, [setWarrantyUiMode, updateUserPreferences, user?.preferences]);

  return {
    uiMode: warrantyUiMode || 'classic',
    changeUiMode,
    modes: WARRANTY_UI_MODES
  };
};
