export type QrParseResult =
  | {
      ok: true;
      walletId: string;
      amount?: string;
      note?: string;
    }
  | {
      ok: false;
      code: 'EMPTY' | 'VIETQR_BANK' | 'INVALID_FORMAT' | 'INVALID_WALLET_ID' | 'SELF_QR' | 'INVALID_AMOUNT' | 'NOTE_TOO_LONG';
      message: string;
    };

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Strict FinGuard P2P QR parser implementing SCR-07 §3 & ADR-007.
 * Accepts:
 *   - finguard://pay?v=1&walletId=<uuid>[&amount=<int>][&note=<uri>]
 *   - Web payment link: <origin>/transfer?walletId=<uuid>[&amount=<int>][&note=<uri>]
 * Rejects EMVCo / VietQR bank payloads, self-wallet codes, malformed UUIDs, and invalid amounts.
 */
export function parseFinGuardQrPayload(
  rawInput: string,
  currentWalletId?: string | null,
): QrParseResult {
  const raw = rawInput.trim();
  if (!raw) {
    return {
      ok: false,
      code: 'EMPTY',
      message: 'Enter or scan a FinGuard payment QR code first.',
    };
  }

  // EMVCo / VietQR bank QR codes start with payload format indicator "000201"
  if (/^000201/.test(raw)) {
    return {
      ok: false,
      code: 'VIETQR_BANK',
      message:
        'External bank VietQR codes cannot be scanned here. To add money from your bank, go to Top Up.',
    };
  }

  let params: URLSearchParams | null = null;

  try {
    if (raw.toLowerCase().startsWith('finguard://')) {
      const parsed = new URL(raw);
      const target = `${parsed.hostname}${parsed.pathname}`.replace(/\/+$/, '').toLowerCase();
      if (target !== 'pay' || parsed.searchParams.get('v') !== '1') {
        return {
          ok: false,
          code: 'INVALID_FORMAT',
          message: 'This QR code is not a valid FinGuard v1 wallet QR.',
        };
      }
      params = parsed.searchParams;
    } else if (/^https?:\/\//i.test(raw) || raw.startsWith('/transfer?')) {
      const parsed = raw.startsWith('/') ? new URL(raw, 'https://finguard.local') : new URL(raw);
      if (parsed.pathname.replace(/\/+$/, '') !== '/transfer') {
        return {
          ok: false,
          code: 'INVALID_FORMAT',
          message: 'This link is not a valid FinGuard payment link.',
        };
      }
      params = parsed.searchParams;
    }
  } catch {
    return {
      ok: false,
      code: 'INVALID_FORMAT',
      message: 'This QR code is not a valid FinGuard wallet QR.',
    };
  }

  if (!params) {
    return {
      ok: false,
      code: 'INVALID_FORMAT',
      message: 'This QR code is not a valid FinGuard wallet QR.',
    };
  }

  const walletId = (params.get('walletId') ?? '').trim();
  if (!UUID_REGEX.test(walletId)) {
    return {
      ok: false,
      code: 'INVALID_WALLET_ID',
      message: 'This FinGuard QR is missing a valid Wallet ID.',
    };
  }

  if (currentWalletId && walletId.toLowerCase() === currentWalletId.toLowerCase()) {
    return {
      ok: false,
      code: 'SELF_QR',
      message: 'You cannot transfer to your own wallet.',
    };
  }

  const rawAmount = params.get('amount');
  let amount: string | undefined;
  if (rawAmount !== null && rawAmount !== '') {
    if (!/^\d+$/.test(rawAmount) || BigInt(rawAmount) <= 0n) {
      return {
        ok: false,
        code: 'INVALID_AMOUNT',
        message: 'The requested VND amount in this QR code is invalid.',
      };
    }
    amount = rawAmount;
  }

  const rawNote = params.get('note');
  let note: string | undefined;
  if (rawNote !== null && rawNote !== '') {
    const trimmed = rawNote.trim();
    if (trimmed.length > 140) {
      return {
        ok: false,
        code: 'NOTE_TOO_LONG',
        message: 'The memo inside this QR exceeds the 140-character limit.',
      };
    }
    note = trimmed;
  }

  return {
    ok: true,
    walletId,
    amount,
    note,
  };
}
