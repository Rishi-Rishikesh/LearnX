import { create } from 'zustand';
import { UserProfile } from '../types/domain';
import { clearTokens, loadTokens, saveTokens } from '../utils/secureStorage';
import { apiClient, registerUnauthorizedHandler, setInMemoryAccessToken } from '../api/client';
import { registerExpoPushToken, unregisterExpoPushToken } from '../utils/pushNotifications';
import { usePreferencesStore } from './preferencesStore';

interface AuthState {
  user: UserProfile | null;
  isHydrated: boolean;
  isAuthenticated: boolean;
  bootstrap: () => Promise<void>;
  signIn: (identifier: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isHydrated: false,
  isAuthenticated: false,

  bootstrap: async () => {
    try {
      const tokens = await loadTokens();
      if (!tokens) {
        set({ user: null, isAuthenticated: false, isHydrated: true });
        return;
      }
      setInMemoryAccessToken(tokens.accessToken);
      const res = await apiClient.get<{ data: UserProfile }>('/auth/me');
      const user = res.data.data;
      usePreferencesStore.getState().setLanguage(user.preferredLanguage);
      set({ user, isAuthenticated: true, isHydrated: true });
      registerExpoPushToken().catch(() => {});
    } catch {
      await clearTokens();
      setInMemoryAccessToken(null);
      set({ user: null, isAuthenticated: false, isHydrated: true });
    }
  },

  signIn: async (identifier, password) => {
    const res = await apiClient.post<{
      data: { accessToken: string; refreshToken: string; user: UserProfile };
    }>('/auth/login', {
      identifier,
      password,
      deviceInfo: 'Android App',
    });

    const { accessToken, refreshToken, user } = res.data.data;
    setInMemoryAccessToken(accessToken);
    await saveTokens({ accessToken, refreshToken });
    usePreferencesStore.getState().setLanguage(user.preferredLanguage);
    set({ user, isAuthenticated: true, isHydrated: true });
    registerExpoPushToken().catch(() => {});
  },

  signOut: async () => {
    try {
      await unregisterExpoPushToken();
      const tokens = await loadTokens();
      await apiClient.post('/auth/logout', { refreshToken: tokens?.refreshToken });
    } catch {
      // Proceed with local sign-out even if network unreachable
    } finally {
      await clearTokens();
      setInMemoryAccessToken(null);
      set({ user: null, isAuthenticated: false });
    }
  },

  refreshProfile: async () => {
    const res = await apiClient.get<{ data: UserProfile }>('/auth/me');
    set({ user: res.data.data });
  },
}));

registerUnauthorizedHandler(() => {
  clearTokens().catch(() => {});
  setInMemoryAccessToken(null);
  useAuthStore.setState({ user: null, isAuthenticated: false, isHydrated: true });
});
