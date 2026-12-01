import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuthUser } from '../types';

function createStubJwt(expiresInSeconds = 3600): string {
  const encode = (obj: Record<string, unknown>) =>
    window
      .btoa(JSON.stringify(obj))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: 'none', typ: 'JWT' });
  const payload = encode({
    sub: '00000000-0000-4000-8000-000000000001',
    email: 'demo@finguard.local',
    iat: now,
    exp: now + expiresInSeconds,
    stub: true,
  });
  return `${header}.${payload}.stub`;
}

export const STUB_DEMO_USER: AuthUser = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'demo@finguard.local',
  fullName: 'Alex Vu',
  role: 'USER',
  wallet: {
    id: '550e8400-e29b-41d4-a716-446655440000',
    balance: '1250000',
    currency: 'VND',
    status: 'ACTIVE',
  },
};

interface AuthState {
  accessToken: string | null;
  user: AuthUser | null;
  isStubSession: boolean;
  sessionExpired: boolean;
  setSession: (accessToken: string, user: AuthUser) => void;
  startStubSession: () => void;
  setUser: (user: AuthUser) => void;
  clearSession: (expired?: boolean) => void;
  acknowledgeSessionExpired: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      user: null,
      isStubSession: false,
      sessionExpired: false,
      setSession: (accessToken, user) =>
        set({ accessToken, user, isStubSession: false, sessionExpired: false }),
      startStubSession: () =>
        set({
          accessToken: createStubJwt(3600),
          user: STUB_DEMO_USER,
          isStubSession: true,
          sessionExpired: false,
        }),
      setUser: (user) => set({ user }),
      clearSession: (expired = false) =>
        set({ accessToken: null, user: null, isStubSession: false, sessionExpired: expired }),
      acknowledgeSessionExpired: () => set({ sessionExpired: false }),
    }),
    {
      name: 'finguard-auth',
      partialize: ({ accessToken, user, isStubSession }) => ({
        accessToken,
        user,
        isStubSession,
      }),
    },
  ),
);
