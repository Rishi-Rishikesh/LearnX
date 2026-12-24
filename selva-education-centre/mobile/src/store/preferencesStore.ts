import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import i18n from '../i18n';
import { AnimationIntensity, AppLanguage, ThemeMode } from '../types/domain';

const PREFS_KEY = 'selva-preferences-v1';

interface PersistedPreferences {
  themeMode: ThemeMode;
  animatedBackground: boolean;
  animationIntensity: AnimationIntensity;
  reduceMotion: boolean;
  language: AppLanguage;
  apiBaseUrl: string;
}

const DEFAULT_PREFS: PersistedPreferences = {
  themeMode: 'black',
  animatedBackground: true,
  animationIntensity: 'medium',
  reduceMotion: false,
  language: 'EN',
  apiBaseUrl: 'http://192.168.1.1:4000/api/v1',
};

interface PreferencesState extends PersistedPreferences {
  hydrated: boolean;
  hydratePreferences: () => Promise<void>;
  setThemeMode: (mode: ThemeMode) => void;
  setAnimatedBackground: (enabled: boolean) => void;
  setAnimationIntensity: (intensity: AnimationIntensity) => void;
  setReduceMotion: (reduce: boolean) => void;
  setLanguage: (lang: AppLanguage) => void;
  setApiBaseUrl: (url: string) => void;
}

function persistState(state: PersistedPreferences): void {
  AsyncStorage.setItem(PREFS_KEY, JSON.stringify(state)).catch(() => {});
}

function pickPersisted(state: PreferencesState): PersistedPreferences {
  return {
    themeMode: state.themeMode,
    animatedBackground: state.animatedBackground,
    animationIntensity: state.animationIntensity,
    reduceMotion: state.reduceMotion,
    language: state.language,
    apiBaseUrl: state.apiBaseUrl,
  };
}

export const usePreferencesStore = create<PreferencesState>((set, get) => ({
  ...DEFAULT_PREFS,
  hydrated: false,

  hydratePreferences: async () => {
    try {
      const raw = await AsyncStorage.getItem(PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedPreferences>;
        const merged: PersistedPreferences = { ...DEFAULT_PREFS, ...parsed };
        await i18n.changeLanguage(merged.language === 'TA' ? 'ta' : 'en').catch(() => {});
        set({ ...merged, hydrated: true });
        return;
      }
    } catch {
      // Fallback to defaults
    }
    set({ hydrated: true });
  },

  setThemeMode: (themeMode) => {
    set({ themeMode });
    persistState({ ...pickPersisted(get()), themeMode });
  },
  setAnimatedBackground: (animatedBackground) => {
    set({ animatedBackground });
    persistState({ ...pickPersisted(get()), animatedBackground });
  },
  setAnimationIntensity: (animationIntensity) => {
    set({ animationIntensity });
    persistState({ ...pickPersisted(get()), animationIntensity });
  },
  setReduceMotion: (reduceMotion) => {
    set({ reduceMotion });
    persistState({ ...pickPersisted(get()), reduceMotion });
  },
  setLanguage: (language) => {
    i18n.changeLanguage(language === 'TA' ? 'ta' : 'en').catch(() => {});
    set({ language });
    persistState({ ...pickPersisted(get()), language });
  },
  setApiBaseUrl: (apiBaseUrl) => {
    set({ apiBaseUrl });
    persistState({ ...pickPersisted(get()), apiBaseUrl });
  },
}));
