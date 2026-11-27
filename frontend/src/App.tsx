import axios from 'axios';
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  LogOut,
  ShieldCheck,
  WalletCards,
} from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { apiClient } from './lib/api-client';
import { useAuthStore } from './store/auth.store';
import type { AuthResponse, AuthUser } from './types';

type Mode = 'login' | 'register';

function readApiError(error: unknown) {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.message;
    return Array.isArray(message) ? message[0] : (message ?? 'Không thể kết nối đến API.');
  }
  return 'Đã có lỗi xảy ra. Vui lòng thử lại.';
}

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <ShieldCheck size={20} strokeWidth={2.2} />
    </span>
  );
}

function ProductPanel() {
  return (
    <section className="product-panel" aria-labelledby="product-title">
      <div className="brand-row">
        <BrandMark />
        <span>FinGuard</span>
      </div>

      <div className="product-copy">
        <p className="eyebrow">JWT-protected fintech API</p>
        <h1 id="product-title">Tài khoản và ví cho luồng fintech thật.</h1>
        <p>Đăng nhập một lần để thử payment, transfer và các trạng thái giao dịch có xác thực.</p>
      </div>

      <div
        className="session-window"
        role="img"
        aria-label="Mô phỏng phiên đăng nhập và ví VND được bảo vệ"
      >
        <div className="window-bar">
          <span className="window-title">
            <Fingerprint size={16} /> Protected session
          </span>
          <span className="live-state">
            <i /> active
          </span>
        </div>
        <div className="window-body">
          <div className="wallet-balance">
            <span>Wallet balance</span>
            <strong>
              0 <small>VND</small>
            </strong>
          </div>
          <div className="security-flow">
            <div>
              <span>
                <KeyRound size={16} />
              </span>
              <p>
                <b>Bearer token</b>
                <small>JWT expires in 1 hour</small>
              </p>
              <Check size={16} />
            </div>
            <div>
              <span>
                <WalletCards size={16} />
              </span>
              <p>
                <b>VND wallet</b>
                <small>Created with the account</small>
              </p>
              <Check size={16} />
            </div>
            <div>
              <span>
                <ShieldCheck size={16} />
              </span>
              <p>
                <b>Auth guard</b>
                <small>Checks active user state</small>
              </p>
              <Check size={16} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function AccountView({ user }: { user: AuthUser }) {
  const clearSession = useAuthStore((state) => state.clearSession);
  const balance = Number(user.wallet?.balance ?? 0).toLocaleString('vi-VN');

  return (
    <main className="account-view">
      <div className="account-card">
        <div className="success-mark">
          <Check size={24} />
        </div>
        <p className="eyebrow">Phiên đã xác thực</p>
        <h1>Chào {user.fullName}</h1>
        <p className="account-email">{user.email}</p>
        <div className="account-wallet">
          <span>Số dư ví</span>
          <strong>
            {balance} <small>{user.wallet?.currency ?? 'VND'}</small>
          </strong>
          <em>{user.wallet?.status ?? 'ACTIVE'}</em>
        </div>
        <button className="secondary-button" type="button" onClick={clearSession}>
          <LogOut size={18} /> Đăng xuất
        </button>
      </div>
    </main>
  );
}

function AuthForm() {
  const [mode, setMode] = useState<Mode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const setSession = useAuthStore((state) => state.setSession);
  const setUser = useAuthStore((state) => state.setUser);

  const switchMode = (nextMode: Mode) => {
    setMode(nextMode);
    setError('');
    setPassword('');
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');

    if (mode === 'register' && password.length < 8) {
      setError('Mật khẩu cần ít nhất 8 ký tự.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = mode === 'register' ? '/auth/register' : '/auth/login';
      const payload = mode === 'register' ? { fullName, email, password } : { email, password };
      const { data } = await apiClient.post<AuthResponse>(endpoint, payload);
      setSession(data.accessToken, data.user);
      const profile = await apiClient.get<{ user: AuthUser }>('/auth/me', {
        headers: { Authorization: `Bearer ${data.accessToken}` },
      });
      setUser(profile.data.user);
    } catch (requestError) {
      setError(readApiError(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="auth-panel" aria-labelledby="auth-heading">
      <div className="mobile-brand">
        <BrandMark />
        <span>FinGuard</span>
      </div>
      <div className="auth-wrap">
        <div className="mode-switch" aria-label="Chọn hình thức xác thực">
          <button
            type="button"
            className={mode === 'login' ? 'is-active' : ''}
            onClick={() => switchMode('login')}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            className={mode === 'register' ? 'is-active' : ''}
            onClick={() => switchMode('register')}
          >
            Tạo tài khoản
          </button>
        </div>

        <div className="form-heading">
          <p className="eyebrow">
            {mode === 'login' ? 'Tiếp tục phiên làm việc' : 'Khởi tạo ví VND'}
          </p>
          <h2 id="auth-heading">
            {mode === 'login' ? 'Đăng nhập FinGuard' : 'Tạo tài khoản fintech'}
          </h2>
          <p>
            {mode === 'login'
              ? 'Nhập thông tin đã đăng ký để truy cập ví.'
              : 'Ví VND được tạo cùng tài khoản trong một transaction.'}
          </p>
        </div>

        <form onSubmit={submit} noValidate>
          {mode === 'register' && (
            <label className="field">
              <span>Họ và tên</span>
              <input
                autoComplete="name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                minLength={2}
                required
              />
            </label>
          )}

          <label className="field">
            <span>Email</span>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>

          <label className="field">
            <span>Mật khẩu</span>
            <span className="password-control">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={8}
                required
              />
              <button
                type="button"
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
            {mode === 'register' && (
              <small>Ít nhất 8 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt.</small>
            )}
          </label>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <button className="primary-button" type="submit" disabled={submitting}>
            {submitting
              ? 'Đang xử lý…'
              : mode === 'login'
                ? 'Đăng nhập tài khoản'
                : 'Tạo tài khoản'}
            {!submitting && <ArrowRight size={18} />}
          </button>
        </form>

        <p className="form-footnote">
          <ShieldCheck size={15} /> Mật khẩu được băm bằng bcrypt trước khi lưu.
        </p>
      </div>
    </section>
  );
}

export default function App() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const clearSession = useAuthStore((state) => state.clearSession);
  const [checkingSession, setCheckingSession] = useState(Boolean(accessToken));

  useEffect(() => {
    if (!accessToken) {
      setCheckingSession(false);
      return;
    }

    apiClient
      .get<{ user: AuthUser }>('/auth/me')
      .then(({ data }) => setUser(data.user))
      .catch(() => clearSession())
      .finally(() => setCheckingSession(false));
  }, [accessToken, clearSession, setUser]);

  if (checkingSession) {
    return (
      <main className="loading-view">
        <BrandMark />
        <p>Đang kiểm tra phiên…</p>
      </main>
    );
  }

  if (accessToken && user) {
    return <AccountView user={user} />;
  }

  return (
    <main className="auth-shell">
      <a className="skip-link" href="#auth-heading">
        Đến biểu mẫu đăng nhập
      </a>
      <ProductPanel />
      <AuthForm />
    </main>
  );
}
