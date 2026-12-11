import { MotionConfig } from 'motion/react';
import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell, GlobalToast } from './components/AppShell';
import { BrandSplash } from './components/BrandMark';
import ClickSpark from './components/react-bits/ClickSpark';
import { v1FetchMe } from './lib/flowguard-api';
import { AccountPage } from './pages/AccountPage';
import { AuthPage } from './pages/AuthPage';
import { CheckoutResultPage } from './pages/CheckoutResultPage';
import { CollectionsPage } from './pages/CollectionsPage';
import { IntegrationsPage } from './pages/IntegrationsPage';
import { PublicCheckoutPage } from './pages/PublicCheckoutPage';
import { TeamPage } from './pages/TeamPage';
import { WorkspaceOverviewPage } from './pages/WorkspaceOverviewPage';
import { useAuthStore } from './store/auth.store';
import { useUiStore } from './store/ui.store';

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
  const location = useLocation();

  if (accessToken && user) {
    const params = new URLSearchParams(location.search);
    const inviteWorkspace = params.get('inviteWorkspace');
    const inviteToken = params.get('inviteToken');
    if (inviteWorkspace && inviteToken) {
      return (
        <Navigate
          to={`/team?inviteWorkspace=${encodeURIComponent(inviteWorkspace)}&inviteToken=${encodeURIComponent(inviteToken)}`}
          replace
        />
      );
    }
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
    v1FetchMe()
      .then((profile) => {
        if (!cancelled) setUser(profile);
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
          {/* Public Customer Checkout Routes (no auth required) */}
          <Route path="/checkout/result" element={<CheckoutResultPage />} />
          <Route path="/checkout/:token" element={<PublicCheckoutPage />} />

          {/* Public Auth Routes */}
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

          {/* Protected FlowGuard Workspace Routes */}
          <Route
            element={
              <AuthGuard>
                <AppShell />
              </AuthGuard>
            }
          >
            <Route path="/" element={<WorkspaceOverviewPage />} />
            <Route path="/collections" element={<CollectionsPage />} />
            <Route path="/team" element={<TeamPage />} />
            <Route path="/setup" element={<IntegrationsPage />} />
            <Route path="/integrations" element={<IntegrationsPage />} />
            <Route path="/profile" element={<AccountPage />} />
            <Route path="/account" element={<AccountPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <GlobalToast />
      </ClickSpark>
    </MotionConfig>
  );
}
