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

export const DEFAULT_VND_LIMITS = {
  topUpMin: 10_000n,
  topUpMax: 50_000_000n,
  transferMin: 1_000n,
  transferMaxPerTx: 20_000_000n,
  transferDailyLimit: 100_000_000n,
} as const;
