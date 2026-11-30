/**
 * Exact BigInt VND formatting utilities (NFR-FIN-01: never use IEEE-754 float math on VND).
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
 * Validates internal returnUrl to prevent open redirects (SCR-01).
 */
export function getSafeReturnUrl(raw: string | null): string {
  if (!raw) return '/';
  if (raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/auth')) {
    return raw;
  }
  return '/';
}

/**
 * Single-identifier FinGuard P2P QR payload (ADR-007).
 */
export function buildReceiveQrPayload(
  walletId: string,
  options?: { amount?: string; note?: string },
): string {
  const base = `finguard://pay?v=1&walletId=${encodeURIComponent(walletId)}`;
  const params: string[] = [];
  const cleanAmount = (options?.amount ?? '').replace(/\D/g, '');
  if (cleanAmount && BigInt(cleanAmount) > 0n) {
    params.push(`amount=${cleanAmount}`);
  }
  const cleanNote = (options?.note ?? '').trim();
  if (cleanNote) {
    params.push(`note=${encodeURIComponent(cleanNote)}`);
  }
  return params.length ? `${base}&${params.join('&')}` : base;
}

/**
 * Shareable web payment link (ADR-013) routed through AuthGuard + server recipient-lookup.
 */
export function buildWebPaymentLink(
  walletId: string,
  options?: { amount?: string; note?: string },
): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';
  const params = new URLSearchParams({ walletId });
  const cleanAmount = (options?.amount ?? '').replace(/\D/g, '');
  if (cleanAmount && BigInt(cleanAmount) > 0n) {
    params.set('amount', cleanAmount);
  }
  const cleanNote = (options?.note ?? '').trim();
  if (cleanNote) {
    params.set('note', cleanNote);
  }
  return `${origin}/transfer?${params.toString()}`;
}

/**
 * Decodes JWT `exp` claim client-side to surface a proactive expiry warning (< 5 min, ADR-013).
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

export const DEFAULT_VND_LIMITS = {
  topUpMin: 10_000n,
  topUpMax: 50_000_000n,
  transferMin: 1_000n,
  transferMaxPerTx: 20_000_000n,
  transferDailyLimit: 100_000_000n,
} as const;
