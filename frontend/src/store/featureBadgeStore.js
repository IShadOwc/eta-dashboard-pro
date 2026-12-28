import { create } from 'zustand';

// Rejestr identyfikatorów nowości w systemie
// Gdy użytkownik wejdzie/kliknie daną sekcję, jej stan 'isNew' znika i zapisuje się w localStorage
export const NEW_FEATURE_IDS = {
  NAV_PRODUCTS: 'nav_products',
  TAB_MRP_CALCULATOR: 'tab_mrp_calculator',
  NAV_ADMIN: 'nav_admin',
  TAB_ADMIN_REPORTS: 'tab_admin_reports',
  NAV_CHANGELOG: 'nav_changelog',
};

const STORAGE_KEY = 'eta_viewed_feature_badges';

const getInitialViewed = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
};

export const useFeatureBadgeStore = create((set, get) => ({
  viewedFeatures: getInitialViewed(),

  isNew: (featureId) => {
    const viewed = get().viewedFeatures;
    return !viewed.includes(featureId);
  },

  markAsViewed: (featureId) => {
    const viewed = get().viewedFeatures;
    if (!viewed.includes(featureId)) {
      const updated = [...viewed, featureId];
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch (e) {
        console.error('Błąd zapisu viewed features do localStorage:', e);
      }
      set({ viewedFeatures: updated });
    }
  },

  // Opcjonalne zresetowanie (do ponownego pokazania odznak)
  resetAll: () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {}
    set({ viewedFeatures: [] });
  }
}));

export default useFeatureBadgeStore;
