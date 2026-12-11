/**
 * Exact integer VND formatting utilities (never use floating-point math on VND).
 */
export function formatVndNumber(raw: string | bigint | null | undefined): string {
  try {
    const value = typeof raw === 'bigint' ? raw : BigInt(raw ?? '0');
    const str = value.toString();
    const neg = str.startsWith('-');
    const digits = neg ? str.slice(1) : str;
    const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return `${neg ? '-' : ''}${grouped}`;
  } catch {
    return '0';
  }
}

export function formatVnd(raw: string | bigint | null | undefined): string {
  return `${formatVndNumber(raw)} VND`;
}

export function getInitials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'FG';
  return parts
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
}

/**
 * Validates internal returnUrl to prevent open redirects.
 */
export function getSafeReturnUrl(raw: string | null): string {
  if (!raw) return '/';
  if (raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/auth')) {
    return raw;
  }
  return '/';
}

/**
 * Decodes token expiry claim client-side to surface a proactive session expiry notice.
 */
export function getJwtSecondsRemaining(token: string | null): number | null {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(window.atob(padded)) as { exp?: number };
    if (typeof payload.exp !== 'number') return null;
    return Math.floor(payload.exp - Date.now() / 1000);
  } catch {
    return null;
  }
}

export function formatCountdown(expiresAtIso: string | null, nowMs = Date.now()): string {
  if (!expiresAtIso) return 'No expiry set';
  const target = Date.parse(expiresAtIso);
  if (Number.isNaN(target)) return 'No expiry set';
  const diffSec = Math.max(0, Math.floor((target - nowMs) / 1000));
  if (diffSec === 0) return 'Expired';
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Not yet recorded';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Not yet recorded';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
