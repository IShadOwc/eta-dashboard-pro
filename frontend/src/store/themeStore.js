import { create } from 'zustand';

// Sprawdzamy początkowy stan z localStorage lub ustalamy domyślny
const getInitialTheme = () => {
  if (typeof window !== 'undefined' && window.localStorage) {
    const storedPrefs = window.localStorage.getItem('color-theme');
    if (typeof storedPrefs === 'string') {
      return storedPrefs;
    }
    const userMedia = window.matchMedia('(prefers-color-scheme: dark)');
    if (userMedia.matches) {
      return 'dark';
    }
  }
  return 'light'; // domyślnie jasny
};

const getInitialFontSize = () => {
  return localStorage.getItem('font-size') || 'base';
};

export const useThemeStore = create((set) => ({
  theme: getInitialTheme(),
  fontSize: getInitialFontSize(), // 'small', 'base', 'large'

  toggleTheme: () => set((state) => {
    const newTheme = state.theme === 'light' ? 'dark' : 'light';
    localStorage.setItem('color-theme', newTheme);
    
    // Aktualizujemy klasę na obiekcie root (html)
    const root = window.document.documentElement;
    if (newTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    
    return { theme: newTheme };
  }),
  
  initTheme: () => {
    const root = window.document.documentElement;
    const isDark = getInitialTheme() === 'dark';
    
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  },

  setFontSize: (size) => set(() => {
    localStorage.setItem('font-size', size);
    
    // Zmieniamy rozmiar czcionki root html (rem podstawa)
    const root = window.document.documentElement;
    if (size === 'small') root.style.fontSize = '14px';
    else if (size === 'large') root.style.fontSize = '18px';
    else root.style.fontSize = '16px'; // base
    
    return { fontSize: size };
  })
}));
