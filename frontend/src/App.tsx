import { MotionConfig } from 'motion/react';
import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell, GlobalToast } from './components/AppShell';
import { BrandSplash } from './components/BrandMark';
import ClickSpark from './components/react-bits/ClickSpark';
import { apiClient } from './lib/api-client';
import { ActivityPage } from './pages/ActivityPage';
import { AuthPage } from './pages/AuthPage';
import { MyQrPage } from './pages/MyQrPage';
import { ScanQrPage } from './pages/ScanQrPage';
import { SecurityPage } from './pages/SecurityPage';
import { TopUpPage } from './pages/TopUpPage';
import { TransferPage } from './pages/TransferPage';
import { WalletHomePage } from './pages/WalletHomePage';
import { useAuthStore } from './store/auth.store';
import { useUiStore } from './store/ui.store';
import type { AuthUser } from './types';

function AuthGuard({ children }: { children: React.ReactNode }) {
  const accessToken = useAuthStore((s) => s.accessToken);
  const user = useAuthStore((s) => s.user);
  const sessionExpired = useAuthStore((s) => s.sessionExpired);
  const location = useLocation();

  if (!accessToken || !user) {
    const params = new URLSearchParams();
    if (sessionExpired) {
      params.set('reason', 'session_expired');
    }
    const returnPath = `${location.pathname}${location.search}`;
    if (returnPath && returnPath !== '/' && !returnPath.startsWith('/auth')) {
      params.set('returnUrl', returnPath);
    }
    const qs = params.toString();
    return <Navigate to={qs ? `/auth?${qs}` : '/auth'} replace />;
  }

  return <>{children}</>;
}

function PublicOnlyGuard({ children }: { children: React.ReactNode }) {
  const accessToken = useAuthStore((s) => s.accessToken);
  const user = useAuthStore((s) => s.user);

  if (accessToken && user) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

export default function App() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const setUser = useAuthStore((s) => s.setUser);
  const clearSession = useAuthStore((s) => s.clearSession);
  const theme = useUiStore((s) => s.theme);
  const [checkingSession, setCheckingSession] = useState(Boolean(accessToken));

  useEffect(() => {
    if (!accessToken) {
      setCheckingSession(false);
      return;
    }

    let cancelled = false;
    apiClient
      .get<{ user: AuthUser }>('/auth/me')
      .then(({ data }) => {
        if (!cancelled) setUser(data.user);
      })
      .catch(() => {
        if (!cancelled) clearSession(true);
      })
      .finally(() => {
        if (!cancelled) setCheckingSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, [accessToken, clearSession, setUser]);

  if (checkingSession) {
    return <BrandSplash visible mode="loading" caption="Checking your session…" />;
  }

  return (
    <MotionConfig reducedMotion="user">
      <ClickSpark
        sparkColor={theme === 'dark' ? '#dfb45f' : '#8f6414'}
        sparkSize={7}
        sparkRadius={15}
        sparkCount={6}
        sparkWidth={1.5}
        duration={320}
        easing="ease-out"
        shape="line"
      >
        <Routes>
          <Route
            path="/auth"
            element={
              <PublicOnlyGuard>
                <AuthPage defaultMode="login" />
              </PublicOnlyGuard>
            }
          />
          <Route
            path="/login"
            element={
              <PublicOnlyGuard>
                <AuthPage defaultMode="login" />
              </PublicOnlyGuard>
            }
          />
          <Route
            path="/register"
            element={
              <PublicOnlyGuard>
                <AuthPage defaultMode="register" />
              </PublicOnlyGuard>
            }
          />
          <Route
            path="/verify-email"
            element={
              <PublicOnlyGuard>
                <AuthPage defaultMode="login" />
              </PublicOnlyGuard>
            }
          />

          <Route
            element={
              <AuthGuard>
                <AppShell />
              </AuthGuard>
            }
          >
            <Route path="/" element={<WalletHomePage />} />
            <Route path="/top-up" element={<TopUpPage />} />
            <Route path="/transfer" element={<TransferPage />} />
            <Route path="/qr/scan" element={<ScanQrPage />} />
            <Route path="/qr/receive" element={<MyQrPage />} />
            <Route path="/activity" element={<ActivityPage />} />
            <Route path="/me" element={<SecurityPage />} />
            <Route path="/security" element={<SecurityPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <GlobalToast />
      </ClickSpark>
    </MotionConfig>
  );
}
