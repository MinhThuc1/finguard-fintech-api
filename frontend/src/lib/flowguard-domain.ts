import type {
  CapabilityStatus,
  ConnectionStatus,
  EnvironmentMode,
  IntentStatus,
  PaymentRail,
  ProviderCapabilityItem,
  ProviderFamily,
  ScopedIntentRecord,
  WorkspaceRole,
} from '../types';

const ALLOWED_SEPAY_CHECKOUT_HOSTS = new Set([
  'pay-sandbox.sepay.vn',
  'pay.sepay.vn',
]);

const ERROR_CODE_MESSAGES: Record<string, string> = {
  EMAIL_ALREADY_REGISTERED: 'An account with this email already exists. Try signing in instead.',
  INVALID_CREDENTIALS: 'Your email or password is incorrect.',
  PASSWORD_UNCHANGED: 'New password must be different from your current password.',
  ACCOUNT_NOT_ACTIVE: 'Please verify your email address before signing in.',
  INVALID_OR_EXPIRED_CHALLENGE: 'This verification code is invalid or has expired. Request a new code.',
  INVALID_OR_EXPIRED_INVITATION: 'This workspace invitation is invalid, expired, or belongs to another account.',
  INVALID_REFRESH_TOKEN: 'Your session has ended. Please sign in again.',
  REFRESH_TOKEN_REUSED: 'Your session was signed out for security. Please sign in again.',
  SESSION_EXPIRED: 'Your session expired. Please sign in again.',
  SESSION_INVALID: 'Your session is no longer active. Please sign in again.',
  WORKSPACE_SLUG_CONFLICT: 'That workspace handle is already taken. Try a slightly different name.',
  USER_NOT_FOUND: 'No FlowGuard account was found for that email address. Ask them to create an account first.',
  MEMBER_ALREADY_ACTIVE: 'That person is already an active member of this workspace.',
  LAST_OWNER_REQUIRED: 'Every workspace must keep at least one active Owner.',
  ENVIRONMENT_MISMATCH:
    'This server is currently configured for a different mode. Switch between Sandbox and Live mode to match your server setup.',
  ENVIRONMENT_HOST_MISMATCH:
    'The server payment host does not match the selected Sandbox or Live mode.',
  ENVIRONMENT_ISOLATION_VIOLATION:
    'Sandbox and Live payment channels cannot be mixed on the same server.',
  SEPAY_PG_NOT_CONFIGURED:
    'Hosted checkout is not yet configured on this server. Check your SePay integration settings.',
  PG_CARD_NOT_ENABLED: 'Card checkout is not enabled for this workspace yet.',
  SEPAY_PG_UPSTREAM_ERROR: 'Could not reach SePay right now. Please try checking status again shortly.',
  ACTIVE_INTENT_EXISTS: 'An active payment request already exists for this order.',
  IDEMPOTENCY_KEY_CONFLICT: 'A conflicting payment request was already submitted. Start a fresh request.',
  INTENT_NOT_READY: 'A payment link can only be generated when the request is ready to pay.',
  INTENT_ALREADY_CONFIRMED: 'This payment has already been confirmed and cannot be cancelled.',
  CHECKOUT_EXPIRED: 'This payment link has expired. Ask the merchant for a new link.',
  CHECKOUT_NOT_STARTABLE: 'This payment link is no longer open for checkout.',
  RESOURCE_NOT_FOUND: 'We could not find the record you requested.',
  ADMIN_REQUIRED: 'Only platform administrators can run a live connection check.',
  FORBIDDEN_ROLE: 'Your role in this workspace does not allow this action.',
  NOT_A_WORKSPACE_MEMBER: 'You do not have access to this workspace.',
};

const TECHNICAL_TERMS_PATTERN =
  /\b(JWT|bcrypt|Swagger|OpenAPI|BigInt|ADR-\d+|URI|UUID|SEPAY_[A-Z0-9_]+|X-Secret-Key|HTTP \d+|POST|PATCH|GET|DELETE)\b/i;

export function toFriendlyErrorMessage(error: unknown, fallback: string): string {
  const err = error as {
    response?: {
      status?: number;
      data?: {
        errorCode?: string;
        code?: string;
        message?: string | string[];
      };
    };
  };

  const data = err?.response?.data;
  const code = data?.errorCode ?? data?.code;
  if (code && ERROR_CODE_MESSAGES[code]) {
    return ERROR_CODE_MESSAGES[code];
  }

  const status = err?.response?.status;
  if (!err?.response) {
    return 'Unable to reach the server right now. Check your connection and try again.';
  }
  if (status === 429) {
    return 'Too many attempts in a short time. Please wait a moment and try again.';
  }
  if (status === 403) {
    return 'You do not have permission to perform this action in this workspace.';
  }

  const rawMsg = data?.message;
  const candidate =
    Array.isArray(rawMsg) && rawMsg.length > 0
      ? String(rawMsg[0])
      : typeof rawMsg === 'string'
        ? rawMsg.trim()
        : '';

  if (candidate && !TECHNICAL_TERMS_PATTERN.test(candidate)) {
    return candidate;
  }

  return fallback;
}

export function getRoleLabel(role: WorkspaceRole): string {
  switch (role) {
    case 'OWNER':
      return 'Owner';
    case 'CASHIER':
      return 'Cashier';
    case 'FINANCE':
      return 'Finance';
    case 'APPROVER':
      return 'Approver';
    case 'AUDITOR':
      return 'Auditor';
  }
}

export function getRoleDescription(role: WorkspaceRole): string {
  switch (role) {
    case 'OWNER':
      return 'Manage workspace settings, team roles, and payment collection';
    case 'CASHIER':
      return 'Create payment requests and share customer checkout links';
    case 'FINANCE':
      return 'Create, refresh, and cancel payment requests';
    case 'APPROVER':
      return 'Independently review and approve sensitive financial actions';
    case 'AUDITOR':
      return 'Read-only access to workspace roster and payment records';
  }
}

export function getRolePermissions(roles: WorkspaceRole[], platformRole?: string) {
  const roleSet = new Set(roles);
  const isOwner = roleSet.has('OWNER');
  const isFinance = roleSet.has('FINANCE');
  const isCashier = roleSet.has('CASHIER');
  const isAuditor = roleSet.has('AUDITOR');

  return {
    canViewTeam: isOwner || isAuditor,
    canManageTeam: isOwner,
    canCreateIntent: isOwner || isFinance || isCashier,
    canViewCollections: isOwner || isFinance || isCashier || isAuditor,
    canManageIntent: isOwner || isFinance,
    canRunProviderProbe: platformRole === 'ADMIN',
  };
}

export function getFamilyLabel(family: ProviderFamily): string {
  switch (family) {
    case 'BANKING_V2':
      return 'Bank Accounts & QR';
    case 'PAYMENT_GATEWAY':
      return 'Hosted Checkout';
    case 'BANK_HUB':
      return 'Bank Hub Sync';
    case 'EINVOICE':
      return 'Electronic Invoices';
    case 'OAUTH2':
      return 'Delegated Account Access';
    case 'SPEAKER':
      return 'Payment Speaker';
  }
}

export function getConnectionStatusPresentation(status: ConnectionStatus): {
  label: string;
  tone: 'neutral' | 'warning' | 'success' | 'danger';
} {
  switch (status) {
    case 'VERIFIED':
      return { label: 'Verified', tone: 'success' };
    case 'PENDING':
      return { label: 'Pending setup', tone: 'warning' };
    case 'DEGRADED':
      return { label: 'Needs attention', tone: 'danger' };
    case 'REVOKED':
      return { label: 'Disconnected', tone: 'neutral' };
  }
}

export function getCapabilityPresentation(code: string): { label: string; group: string } {
  const map: Record<string, { label: string; group: string }> = {
    BANK_ACCOUNT_READ: { label: 'Read bank accounts', group: 'Bank Accounts & QR' },
    BANK_TRANSACTION_READ: { label: 'Read bank transactions', group: 'Bank Accounts & QR' },
    BANK_WEBHOOK: { label: 'Instant transfer alerts', group: 'Bank Accounts & QR' },
    DIRECT_QR: { label: 'Direct bank transfer QR', group: 'Bank Accounts & QR' },
    ORDER_VA: { label: 'Order virtual accounts', group: 'Bank Accounts & QR' },
    BANK_REFUND: { label: 'Original-payment refunds', group: 'Bank Accounts & QR' },
    GENERAL_PAYOUT: { label: 'Supplier payouts', group: 'Bank Accounts & QR' },
    PG_BANK_TRANSFER: { label: 'Bank Transfer Checkout', group: 'Hosted Checkout' },
    PG_NAPAS: { label: 'NAPAS Bank Checkout', group: 'Hosted Checkout' },
    PG_CARD: { label: 'Card Checkout', group: 'Hosted Checkout' },
    HUB_LINK: { label: 'Link bank accounts', group: 'Bank Hub Sync' },
    HUB_TRANSACTION_READ: { label: 'Sync bank feed', group: 'Bank Hub Sync' },
    HUB_SANDBOX_SIMULATE: { label: 'Sandbox transfer simulator', group: 'Bank Hub Sync' },
    INVOICE_DISCOVERY: { label: 'Invoice template lookup', group: 'Electronic Invoices' },
    INVOICE_ISSUE: { label: 'Issue electronic invoices', group: 'Electronic Invoices' },
    OAUTH_DELEGATION: { label: 'Delegated sign-in', group: 'Optional Add-ons' },
    SPEAKER_PAIR: { label: 'Pair payment speaker', group: 'Optional Add-ons' },
    SPEAKER_NOTIFY: { label: 'Speaker voice alerts', group: 'Optional Add-ons' },
  };
  return map[code] ?? { label: code.replace(/_/g, ' ').toLowerCase(), group: 'Other Services' };
}

export function getCapabilityStatusPresentation(status: CapabilityStatus): {
  label: string;
  tone: 'success' | 'warning' | 'neutral';
} {
  switch (status) {
    case 'ENABLED':
      return { label: 'Enabled', tone: 'success' };
    case 'UNVERIFIED':
      return { label: 'Needs verification', tone: 'warning' };
    case 'BLOCKED':
      return { label: 'Unavailable', tone: 'neutral' };
  }
}

export function toFriendlyCapabilityReason(
  capability: string,
  status: CapabilityStatus,
  rawReason: string | null,
): string {
  if (status === 'BLOCKED') {
    if (capability === 'GENERAL_PAYOUT') {
      return 'General supplier payouts are unavailable until SePay provides an official disbursement sandbox.';
    }
    if (capability === 'OAUTH_DELEGATION') {
      return 'Requires separate SePay partner app approval before activation.';
    }
    if (capability === 'SPEAKER_PAIR' || capability === 'SPEAKER_NOTIFY') {
      return 'Requires a paired SePay payment speaker and partner access.';
    }
    if (capability === 'HUB_SANDBOX_SIMULATE') {
      return 'Transaction simulation is only available in Sandbox mode.';
    }
    if (capability === 'BANK_REFUND') {
      return 'Live bank refunds are restricted to eligible enterprise bank accounts.';
    }
    return 'Not currently available in this environment.';
  }

  if (status === 'UNVERIFIED') {
    if (capability.startsWith('PG_')) {
      return 'Configured for hosted checkout; awaiting a completed test checkout check.';
    }
    if (capability === 'ORDER_VA') {
      return 'Requires an eligible receiving bank account configured for order virtual accounts.';
    }
    return 'Waiting for a verified connection check in this mode.';
  }

  if (rawReason && !TECHNICAL_TERMS_PATTERN.test(rawReason)) {
    return rawReason;
  }
  return 'Verified and ready to use in this mode.';
}

export function getPaymentRailLabel(rail: PaymentRail): string {
  switch (rail) {
    case 'PG_BANK_TRANSFER':
      return 'Bank Transfer Checkout';
    case 'PG_NAPAS':
      return 'NAPAS Bank Checkout';
    case 'PG_CARD':
      return 'Card Checkout';
  }
}

export function getPaymentRailAvailability(
  rail: PaymentRail,
  capabilities: ProviderCapabilityItem[],
): {
  selectable: boolean;
  status: CapabilityStatus | 'UNKNOWN';
  note: string | null;
} {
  const match = capabilities.find((item) => item.capability === rail);
  const status: CapabilityStatus | 'UNKNOWN' = match?.availability ?? 'UNKNOWN';

  if (status === 'BLOCKED') {
    return {
      selectable: false,
      status,
      note: 'Unavailable in this mode.',
    };
  }

  if (rail === 'PG_CARD') {
    if (status === 'ENABLED') {
      return { selectable: true, status, note: null };
    }
    return {
      selectable: false,
      status,
      note: 'Card checkout is unavailable until verified with SePay.',
    };
  }

  if (status === 'ENABLED') {
    return { selectable: true, status, note: null };
  }

  return {
    selectable: true,
    status,
    note: 'Not yet verified on this server — requires active SePay checkout credentials.',
  };
}

export function getIntentStatusPresentation(status: IntentStatus): {
  label: string;
  tone: 'neutral' | 'warning' | 'success' | 'danger';
} {
  switch (status) {
    case 'CREATED':
    case 'PROVISIONING':
      return { label: 'Preparing', tone: 'neutral' };
    case 'READY':
      return { label: 'Ready to pay', tone: 'warning' };
    case 'AWAITING_CONFIRMATION':
      return { label: 'Waiting for confirmation', tone: 'warning' };
    case 'CONFIRMED':
      return { label: 'Paid', tone: 'success' };
    case 'CANCELLED':
      return { label: 'Cancelled', tone: 'neutral' };
    case 'EXPIRED':
      return { label: 'Expired', tone: 'danger' };
    case 'FAILED':
      return { label: 'Failed', tone: 'danger' };
  }
}

export function isAllowedSePayCheckoutUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && ALLOWED_SEPAY_CHECKOUT_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

export function resolveCheckoutResultViewState(
  status: IntentStatus | null,
  outcomeParam: string | null,
  pollTimedOut: boolean,
): {
  state: 'confirmed' | 'waiting' | 'cancelled' | 'expired' | 'failed';
  headline: string;
  detail: string;
} {
  if (status === 'CONFIRMED') {
    return {
      state: 'confirmed',
      headline: 'Payment confirmed',
      detail: 'SePay has confirmed your payment and the merchant record has been updated.',
    };
  }

  if (status === 'CANCELLED') {
    return {
      state: 'cancelled',
      headline: 'Payment cancelled',
      detail: 'This payment request was cancelled and no charge was completed.',
    };
  }

  if (status === 'EXPIRED') {
    return {
      state: 'expired',
      headline: 'Payment link expired',
      detail: 'This checkout link has passed its expiry time. Ask the merchant for a fresh link.',
    };
  }

  if (status === 'FAILED') {
    return {
      state: 'failed',
      headline: 'Payment did not complete',
      detail: 'The payment could not be completed. Return to the merchant to try again.',
    };
  }

  if (outcomeParam === 'cancel') {
    return {
      state: 'waiting',
      headline: 'Checkout returned before completion',
      detail:
        'You returned from SePay checkout before completion. We are checking the latest payment status from the merchant.',
    };
  }

  if (outcomeParam === 'error') {
    return {
      state: 'waiting',
      headline: 'Checking payment status',
      detail:
        'SePay reported an issue during checkout. We are verifying the final payment status before updating this page.',
    };
  }

  if (pollTimedOut) {
    return {
      state: 'waiting',
      headline: 'Still waiting for confirmation',
      detail:
        'We have not received final confirmation from SePay yet. Check again in a moment — do not transfer twice unless the merchant asks you to.',
    };
  }

  return {
    state: 'waiting',
    headline: 'Waiting for payment confirmation',
    detail:
      'Returning from checkout does not confirm a payment on its own. We are checking directly with SePay now.',
  };
}

const SCOPED_INTENTS_PREFIX = 'flowguard-intents';
const MAX_SCOPED_INTENTS = 25;

function scopedIntentsKey(workspaceId: string, mode: EnvironmentMode): string {
  return `${SCOPED_INTENTS_PREFIX}:${workspaceId}:${mode}`;
}

export function readScopedIntents(
  storage: Pick<Storage, 'getItem'>,
  workspaceId: string,
  mode: EnvironmentMode,
): ScopedIntentRecord[] {
  if (!workspaceId) return [];
  try {
    const raw = storage.getItem(scopedIntentsKey(workspaceId, mode));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ScopedIntentRecord[]) : [];
  } catch {
    return [];
  }
}

export function upsertScopedIntent(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  workspaceId: string,
  mode: EnvironmentMode,
  record: ScopedIntentRecord,
): ScopedIntentRecord[] {
  if (!workspaceId) return [];
  const current = readScopedIntents(storage, workspaceId, mode);
  const existing = current.find((item) => item.id === record.id);
  const merged: ScopedIntentRecord = {
    ...existing,
    ...record,
    checkoutToken: record.checkoutToken ?? existing?.checkoutToken ?? null,
    checkoutUrl: record.checkoutUrl ?? existing?.checkoutUrl ?? null,
  };
  const next = [merged, ...current.filter((item) => item.id !== record.id)].slice(
    0,
    MAX_SCOPED_INTENTS,
  );
  try {
    storage.setItem(scopedIntentsKey(workspaceId, mode), JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export interface PasswordStrengthResult {
  score: number;
  total: number;
  percent: number;
  barColor: string;
  hint: string;
  isStrong: boolean;
  meetsConstraints: boolean;
  checks: Array<{ ok: boolean; label: string }>;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const checks = [
    { ok: password.length >= 8 && password.length <= 72, label: '8+ chars' },
    { ok: /[A-Z]/.test(password), label: 'uppercase' },
    { ok: /[a-z]/.test(password), label: 'lowercase' },
    { ok: /\d/.test(password), label: 'number' },
    { ok: /[^A-Za-z0-9]/.test(password), label: 'symbol' },
  ];
  const score = checks.filter((c) => c.ok).length;
  const missing = checks.filter((c) => !c.ok).map((c) => c.label);
  const percent = (score / checks.length) * 100;
  const barColor =
    score === 5
      ? 'bg-success'
      : score >= 3
        ? 'bg-warning'
        : score >= 1
          ? 'bg-danger'
          : 'bg-line-strong';
  const hint =
    password.length > 72
      ? 'Password must be 72 characters or fewer.'
      : score === 5
        ? 'Strong password'
        : password.length === 0
          ? 'Use 8+ chars with uppercase, lowercase, number, and symbol.'
          : `Add ${missing.join(', ')}.`;

  return {
    score,
    total: checks.length,
    percent,
    barColor,
    hint,
    isStrong: score === 5,
    meetsConstraints: score === 5,
    checks,
  };
}
