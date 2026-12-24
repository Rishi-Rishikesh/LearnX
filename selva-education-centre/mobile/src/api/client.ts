import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { clearTokens, loadTokens, saveTokens } from '../utils/secureStorage';
import { usePreferencesStore } from '../store/preferencesStore';

let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function registerUnauthorizedHandler(handler: () => void): void {
  onUnauthorizedHandler = handler;
}

export function setInMemoryAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getInMemoryAccessToken(): string | null {
  return inMemoryAccessToken;
}

export const apiClient = axios.create({
  timeout: 20000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function normalizeApiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return 'http://192.168.1.1:4000/api/v1';
  return trimmed.endsWith('/api/v1') ? trimmed : `${trimmed}/api/v1`;
}

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const { apiBaseUrl, language } = usePreferencesStore.getState();
  config.baseURL = normalizeApiBaseUrl(apiBaseUrl);
  config.headers['Accept-Language'] = language === 'TA' ? 'ta' : 'en';
  if (inMemoryAccessToken) {
    config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }
  return config;
});

async function refreshAccessTokenSingleFlight(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const tokens = await loadTokens();
        if (!tokens?.refreshToken) return null;
        const { apiBaseUrl } = usePreferencesStore.getState();
        const res = await axios.post<{ data: { accessToken: string; refreshToken: string } }>(
          `${normalizeApiBaseUrl(apiBaseUrl)}/auth/refresh`,
          { refreshToken: tokens.refreshToken },
        );
        const nextTokens = res.data.data;
        inMemoryAccessToken = nextTokens.accessToken;
        await saveTokens(nextTokens);
        return nextTokens.accessToken;
      } catch {
        inMemoryAccessToken = null;
        await clearTokens();
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    if (error.response?.status === 401 && original && !original._retry && !original.url?.includes('/auth/refresh')) {
      original._retry = true;
      const newToken = await refreshAccessTokenSingleFlight();
      if (newToken) {
        original.headers.Authorization = `Bearer ${newToken}`;
        return apiClient(original);
      }
      onUnauthorizedHandler?.();
    }
    return Promise.reject(error);
  },
);
