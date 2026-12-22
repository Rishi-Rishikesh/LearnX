import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { ThemeProvider, useTheme } from '../theme/ThemeContext';
import { MotionProvider } from '../theme/MotionContext';
import { RootNavigator } from './navigation/RootNavigator';
import { useAuthStore } from '../store/authStore';
import { usePreferencesStore } from '../store/preferencesStore';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
    },
  },
});

const AppBootstrap: React.FC = () => {
  const { palette, isDark } = useTheme();
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const prefsHydrated = usePreferencesStore((s) => s.hydrated);
  const hydratePreferences = usePreferencesStore((s) => s.hydratePreferences);

  useEffect(() => {
    hydratePreferences().then(() => bootstrap());
  }, [hydratePreferences, bootstrap]);

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {!isHydrated || !prefsHydrated ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.background }}>
          <ActivityIndicator size="large" color={palette.textPrimary} />
        </View>
      ) : (
        <RootNavigator />
      )}
    </>
  );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <MotionProvider>
            <AppBootstrap />
          </MotionProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
