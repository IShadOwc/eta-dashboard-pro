import { create } from 'zustand';

const VALID_WARRANTY_UI_MODES = ['classic', 'workspace', 'simple', 'board', 'compact', 'guided'];

const readStoredWarrantyUiMode = () => {
  if (typeof window === 'undefined') return 'classic';
  try {
    const raw = localStorage.getItem('eta_warranty_ui_mode');
    return VALID_WARRANTY_UI_MODES.includes(raw) ? raw : 'classic';
  } catch {
    return 'classic';
  }
};

export const useUIStore = create((set) => ({
  sidebarOpen: true,
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  setSidebarOpen: (isOpen) => set({ sidebarOpen: isOpen }),
  layoutWidth: (typeof window !== 'undefined' && localStorage.getItem('eta_warranty_layout_width')) || 'standard',
  setLayoutWidth: (width) => {
    try {
      localStorage.setItem('eta_warranty_layout_width', width);
    } catch (e) {
      console.warn('Failed to save layout width to localStorage:', e);
    }
    set({ layoutWidth: width });
  },
  toggleLayoutWidth: () => set((state) => {
    const next = state.layoutWidth === 'full' ? 'standard' : 'full';
    try {
      localStorage.setItem('eta_warranty_layout_width', next);
    } catch (e) {
      console.warn('Failed to save layout width to localStorage:', e);
    }
    return { layoutWidth: next };
  }),
  warrantyUiMode: readStoredWarrantyUiMode(),
  setWarrantyUiMode: (mode) => {
    const safeMode = VALID_WARRANTY_UI_MODES.includes(mode) ? mode : 'classic';
    try {
      localStorage.setItem('eta_warranty_ui_mode', safeMode);
    } catch (e) {
      console.warn('Failed to save warranty UI mode to localStorage:', e);
    }
    set({ warrantyUiMode: safeMode });
  },
}));

