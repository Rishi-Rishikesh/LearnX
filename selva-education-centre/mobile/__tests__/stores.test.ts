jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (k: string) => store.get(k) ?? null),
      setItem: jest.fn(async (k: string, v: string) => {
        store.set(k, v);
      }),
      removeItem: jest.fn(async (k: string) => {
        store.delete(k);
      }),
    },
  };
});

import { usePreferencesStore } from '../src/store/preferencesStore';

describe('Preferences Store (Theme, Motion & Language)', () => {
  it('updates themeMode, animatedBackground, animationIntensity, reduceMotion and language', () => {
    const state = usePreferencesStore.getState();
    state.setThemeMode('dark');
    state.setAnimatedBackground(false);
    state.setAnimationIntensity('high');
    state.setReduceMotion(true);
    state.setLanguage('TA');

    const next = usePreferencesStore.getState();
    expect(next.themeMode).toBe('dark');
    expect(next.animatedBackground).toBe(false);
    expect(next.animationIntensity).toBe('high');
    expect(next.reduceMotion).toBe(true);
    expect(next.language).toBe('TA');
  });
});
