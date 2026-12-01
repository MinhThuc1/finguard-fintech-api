export interface WalletSummary {
  id: string;
  balance: string;
  currency: string;
  status: string;
  createdAt?: string;
}

export interface WalletLimits {
  topUpMin: string;
  topUpMax: string;
  transferMin: string;
  transferMaxPerTx: string;
  transferDailyLimit: string;
  transferDailyUsed: string;
  transferDailyRemaining: string;
  dailyResetTimezone: string;
}

export interface ActivePendingPaymentSummary {
  id: string;
  orderCode: string;
  amount: string;
  status: string;
  expiresAt: string | null;
}

export interface WalletSummaryResponse {
  wallet: WalletSummary;
  limits: WalletLimits;
  security: {
    hasTransactionPin: boolean;
    pinLockedUntil: string | null;
  };
  activePendingPayment: ActivePendingPaymentSummary | null;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
}

export interface WalletTransactionItem {
  id: string;
  type: 'TOP_UP' | 'TRANSFER_IN' | 'TRANSFER_OUT' | 'REFUND' | 'ADJUSTMENT';
  direction: 'CREDIT' | 'DEBIT';
  amount: string;
  balanceBefore: string;
  balanceAfter: string;
  referenceType: string;
  referenceId: string;
  description: string | null;
  counterparty: {
    walletId: string;
    fullName: string;
    email: string;
  } | null;
  createdAt: string;
}

export interface PaymentOrder {
  id: string;
  orderCode: string;
  amount: string;
  currency: string;
  status: 'CREATED' | 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED' | 'EXPIRED';
  provider: string;
  vaNumber: string | null;
  bankName: string;
  accountName: string;
  qrCodeUrl: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface TransferRecipient {
  walletId: string;
  fullName: string;
  email: string;
  walletStatus: string;
}

export interface TransferResult {
  id: string;
  senderWalletId: string;
  receiverWalletId: string;
  receiver: {
    fullName: string;
    email: string;
  };
  amount: string;
  currency: string;
  note: string | null;
  status: string;
  balanceAfter: string;
  completedAt: string | null;
  createdAt: string;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  wallet?: WalletSummary | null;
}

export interface AuthResponse {
  accessToken: string;
  tokenType: 'Bearer';
  user: AuthUser;
}
