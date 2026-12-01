import type {
  PaginationMeta,
  PaymentOrder,
  TransferRecipient,
  TransferResult,
  WalletSummaryResponse,
  WalletTransactionItem,
} from '../types';
import { apiClient } from './api-client';

export function extractApiErrorMessage(error: unknown, fallback: string): string {
  const err = error as {
    response?: { data?: { message?: string | string[] } };
    message?: string;
  };
  const msg = err.response?.data?.message;
  if (Array.isArray(msg) && msg.length > 0) {
    return msg[0];
  }
  if (typeof msg === 'string' && msg.trim()) {
    return msg;
  }
  return fallback;
}

export async function fetchWalletSummary(): Promise<WalletSummaryResponse> {
  const { data } = await apiClient.get<WalletSummaryResponse>('/wallet');
  return data;
}

export async function fetchWalletTransactions(params: {
  page?: number;
  limit?: number;
  type?: string;
  search?: string;
}): Promise<{ items: WalletTransactionItem[]; pagination: PaginationMeta }> {
  const { data } = await apiClient.get<{
    items: WalletTransactionItem[];
    pagination: PaginationMeta;
  }>('/wallet/transactions', { params });
  return data;
}

export async function createTopUpOrder(params: {
  amount: string;
  idempotencyKey: string;
}): Promise<{ payment: PaymentOrder; idempotentReplay?: boolean }> {
  const { data } = await apiClient.post<{
    payment: PaymentOrder;
    idempotentReplay?: boolean;
  }>('/payments/top-up', params);
  return data;
}

export async function fetchPayments(params: {
  page?: number;
  limit?: number;
  status?: string;
}): Promise<{ items: PaymentOrder[]; pagination: PaginationMeta }> {
  const { data } = await apiClient.get<{
    items: PaymentOrder[];
    pagination: PaginationMeta;
  }>('/payments', { params });
  return data;
}

export async function fetchPaymentById(
  id: string,
): Promise<{ payment: PaymentOrder; serverTime: string }> {
  const { data } = await apiClient.get<{ payment: PaymentOrder; serverTime: string }>(
    `/payments/${id}`,
  );
  return data;
}

export async function cancelPaymentOrder(id: string): Promise<{ payment: PaymentOrder }> {
  const { data } = await apiClient.post<{ payment: PaymentOrder }>(`/payments/${id}/cancel`);
  return data;
}

export async function lookupTransferRecipient(params: {
  email?: string;
  walletId?: string;
}): Promise<{ recipient: TransferRecipient }> {
  const { data } = await apiClient.get<{ recipient: TransferRecipient }>(
    '/transfers/recipient-lookup',
    { params },
  );
  return data;
}

export async function executeTransfer(params: {
  receiverWalletId: string;
  amount: string;
  note?: string;
  idempotencyKey: string;
}): Promise<{ transfer: TransferResult; idempotentReplay?: boolean }> {
  const { data } = await apiClient.post<{
    transfer: TransferResult;
    idempotentReplay?: boolean;
  }>('/transfers', params);
  return data;
}

export async function changeAccountPassword(params: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ accessToken: string; tokenType: string; passwordUpdatedAt: string }> {
  const { data } = await apiClient.patch<{
    accessToken: string;
    tokenType: string;
    passwordUpdatedAt: string;
  }>('/auth/password', params);
  return data;
}
