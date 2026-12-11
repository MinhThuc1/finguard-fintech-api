import axios, { type InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '../store/auth.store';
import type { V1LoginPayload } from '../types';
import { createSingleFlightRefresher } from './refresh-coordinator';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3001';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 12_000,
});

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

function isPublicRoute(url: string): boolean {
  return (
    url.includes('/api/v1/checkout/') ||
    url.includes('/api/v1/auth/login') ||
    url.includes('/api/v1/auth/register') ||
    url.includes('/api/v1/auth/verify-email') ||
    url.includes('/api/v1/auth/resend-verification') ||
    url.includes('/api/v1/auth/refresh') ||
    url.includes('/api/v1/auth/logout')
  );
}

const singleFlightRefresh = createSingleFlightRefresher<string>(async () => {
  const refreshToken = useAuthStore.getState().refreshToken;
  if (!refreshToken) {
    throw new Error('No refresh token available');
  }
  const { data } = await axios.post<{ data: V1LoginPayload }>(
    `${API_BASE_URL}/api/v1/auth/refresh`,
    { refreshToken },
    {
      headers: { 'Content-Type': 'application/json' },
      timeout: 10_000,
    },
  );
  const rotated = data.data;
  useAuthStore.getState().setTokens(rotated.accessToken, rotated.refreshToken);
  return rotated.accessToken;
});

apiClient.interceptors.request.use((config) => {
  const url = config.url ?? '';
  if (!isPublicRoute(url)) {
    const token = useAuthStore.getState().accessToken;
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalConfig = error.config as RetryableRequestConfig | undefined;
    const url = originalConfig?.url ?? '';

    const isPasswordCheckFail =
      url.includes('/auth/password') &&
      (error.response?.data?.code === 'INVALID_CREDENTIALS' ||
        error.response?.data?.errorCode === 'INVALID_CREDENTIALS');

    if (
      error.response?.status === 401 &&
      originalConfig &&
      !originalConfig._retry &&
      !isPublicRoute(url) &&
      !isPasswordCheckFail
    ) {
      const hasRefresh = Boolean(useAuthStore.getState().refreshToken);
      if (hasRefresh) {
        originalConfig._retry = true;
        try {
          const nextAccessToken = await singleFlightRefresh();
          originalConfig.headers.Authorization = `Bearer ${nextAccessToken}`;
          return apiClient(originalConfig);
        } catch {
          useAuthStore.getState().clearSession(true);
          return Promise.reject(error);
        }
      }
      useAuthStore.getState().clearSession(true);
    }

    return Promise.reject(error);
  },
);
