import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import {
  blackPalette,
  orangePalette,
  ResolvedThemeName,
  tealPalette,
  ThemePalette,
  whitePalette,
} from './tokens';
import { usePreferencesStore } from '../store/preferencesStore';

interface ThemeContextValue {
  palette: ThemePalette;
  themeName: ResolvedThemeName;
  isDark: boolean;
}

const ThemeContext = createContext<ThemeContextValue>({
  palette: blackPalette,
  themeName: 'black',
  isDark: true,
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const systemScheme = useColorScheme();
  const themeMode = usePreferencesStore((s) => s.themeMode);

  const value = useMemo<ThemeContextValue>(() => {
    if (themeMode === 'teal') {
      return { palette: tealPalette, themeName: 'teal', isDark: false };
    }
    if (themeMode === 'orange') {
      return { palette: orangePalette, themeName: 'orange', isDark: false };
    }
    if (themeMode === 'black' || themeMode === 'dark') {
      return { palette: blackPalette, themeName: 'black', isDark: true };
    }
    if (themeMode === 'white' || themeMode === 'light') {
      return { palette: whitePalette, themeName: 'white', isDark: false };
    }
    // Follow device settings ('system')
    const isSystemDark = systemScheme === 'dark';
    return {
      palette: isSystemDark ? blackPalette : tealPalette,
      themeName: isSystemDark ? 'black' : 'teal',
      isDark: isSystemDark,
    };
  }, [themeMode, systemScheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
