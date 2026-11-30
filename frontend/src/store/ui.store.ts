import { create } from 'zustand';

export type ThemeMode = 'dark' | 'light';

const THEME_KEY = 'finguard-theme';
const HIDE_BAL_KEY = 'finguard-hide-balance';
const SIDEBAR_COLLAPSED_KEY = 'finguard-sidebar-collapsed';

function readInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  const stored = window.localStorage.getItem(THEME_KEY);
  return stored === 'light' ? 'light' : 'dark';
}

function readInitialHideBalance(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(HIDE_BAL_KEY) === 'true';
}

function readInitialSidebarCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
}

export function applyThemeToDocument(theme: ThemeMode) {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'light' ? '#f6f5f1' : '#09090b');
  }
}

interface UiState {
  theme: ThemeMode;
  hideBalance: boolean;
  sidebarCollapsed: boolean;
  toast: string | null;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  toggleHideBalance: () => void;
  toggleSidebarCollapsed: () => void;
  showToast: (message: string) => void;
  clearToast: () => void;
}

let toastTimeout: ReturnType<typeof setTimeout> | null = null;

export const useUiStore = create<UiState>((set, get) => ({
  theme: readInitialTheme(),
  hideBalance: readInitialHideBalance(),
  sidebarCollapsed: readInitialSidebarCollapsed(),
  toast: null,
  setTheme: (theme) => {
    window.localStorage.setItem(THEME_KEY, theme);
    applyThemeToDocument(theme);
    set({ theme });
  },
  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },
  toggleHideBalance: () => {
    const next = !get().hideBalance;
    window.localStorage.setItem(HIDE_BAL_KEY, String(next));
    set({ hideBalance: next });
  },
  toggleSidebarCollapsed: () => {
    const next = !get().sidebarCollapsed;
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
    set({ sidebarCollapsed: next });
  },
  showToast: (message) => {
    if (toastTimeout) clearTimeout(toastTimeout);
    set({ toast: message });
    toastTimeout = setTimeout(() => {
      set({ toast: null });
    }, 2400);
  },
  clearToast: () => {
    if (toastTimeout) clearTimeout(toastTimeout);
    set({ toast: null });
  },
}));
