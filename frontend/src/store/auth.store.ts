import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuthUser } from '../types';

interface AuthState {
  accessToken: string | null;
  user: AuthUser | null;
  sessionExpired: boolean;
  setSession: (accessToken: string, user: AuthUser) => void;
  setUser: (user: AuthUser) => void;
  clearSession: (expired?: boolean) => void;
  acknowledgeSessionExpired: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      user: null,
      sessionExpired: false,
      setSession: (accessToken, user) =>
        set({ accessToken, user, sessionExpired: false }),
      setUser: (user) => set({ user }),
      clearSession: (expired = false) =>
        set({ accessToken: null, user: null, sessionExpired: expired }),
      acknowledgeSessionExpired: () => set({ sessionExpired: false }),
    }),
    {
      name: 'finguard-auth',
      partialize: ({ accessToken, user }) => ({
        accessToken,
        user,
      }),
    },
  ),
);
