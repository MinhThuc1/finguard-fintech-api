import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { EnvironmentMode, V1UserProfile } from '../types';

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: V1UserProfile | null;
  activeWorkspaceId: string | null;
  environmentMode: EnvironmentMode;
  sessionExpired: boolean;
  setTokens: (accessToken: string, refreshToken?: string | null) => void;
  setSession: (accessToken: string, refreshToken: string, user: V1UserProfile) => void;
  setUser: (user: V1UserProfile) => void;
  setActiveWorkspaceId: (workspaceId: string | null) => void;
  setEnvironmentMode: (mode: EnvironmentMode) => void;
  clearSession: (expired?: boolean) => void;
  acknowledgeSessionExpired: () => void;
}

function resolveActiveWorkspaceId(
  user: V1UserProfile | null,
  currentId: string | null,
): string | null {
  if (!user) return null;
  const activeMemberships = user.memberships.filter((m) => m.status === 'ACTIVE');
  if (currentId && activeMemberships.some((m) => m.workspaceId === currentId)) {
    return currentId;
  }
  return activeMemberships[0]?.workspaceId ?? null;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      activeWorkspaceId: null,
      environmentMode: 'SANDBOX',
      sessionExpired: false,
      setTokens: (accessToken, refreshToken) =>
        set((state) => ({
          accessToken,
          refreshToken: refreshToken === undefined ? state.refreshToken : refreshToken,
          sessionExpired: false,
        })),
      setSession: (accessToken, refreshToken, user) =>
        set((state) => ({
          accessToken,
          refreshToken,
          user,
          activeWorkspaceId: resolveActiveWorkspaceId(user, state.activeWorkspaceId),
          sessionExpired: false,
        })),
      setUser: (user) =>
        set((state) => ({
          user,
          activeWorkspaceId: resolveActiveWorkspaceId(user, state.activeWorkspaceId),
        })),
      setActiveWorkspaceId: (workspaceId) => set({ activeWorkspaceId: workspaceId }),
      setEnvironmentMode: (mode) => set({ environmentMode: mode }),
      clearSession: (expired = false) =>
        set({
          accessToken: null,
          refreshToken: null,
          user: null,
          activeWorkspaceId: null,
          sessionExpired: expired,
        }),
      acknowledgeSessionExpired: () => {
        if (get().sessionExpired) {
          set({ sessionExpired: false });
        }
      },
    }),
    {
      name: 'flowguard-auth',
      partialize: ({
        accessToken,
        refreshToken,
        user,
        activeWorkspaceId,
        environmentMode,
      }) => ({
        accessToken,
        refreshToken,
        user,
        activeWorkspaceId,
        environmentMode,
      }),
    },
  ),
);
