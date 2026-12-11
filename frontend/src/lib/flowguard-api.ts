import type {
  EnvironmentMode,
  GatewayPaymentIntent,
  HostedCheckoutFormPayload,
  MembershipStatus,
  PaymentRail,
  ProviderCapabilityItem,
  ProviderConnectionItem,
  ProviderProbeResponse,
  PublicCheckoutDetails,
  V1InviteMemberPayload,
  V1LoginPayload,
  V1RegisterPayload,
  V1ResendVerificationPayload,
  V1UserProfile,
  V1WorkspaceCreatePayload,
  WorkspaceMemberRecord,
  WorkspaceRole,
} from '../types';
import { apiClient } from './api-client';

interface ApiEnvelope<T> {
  data: T;
  meta: {
    requestId: string;
    environment: EnvironmentMode;
  };
}

function modeSegment(mode: EnvironmentMode): 'sandbox' | 'live' {
  return mode === 'LIVE' ? 'live' : 'sandbox';
}

// ---------------------------------------------------------------------------
// Gate G1 — Identity, Sessions, Workspaces & Team
// ---------------------------------------------------------------------------

export async function v1Register(params: {
  email: string;
  password: string;
  fullName: string;
}): Promise<V1RegisterPayload> {
  const { data } = await apiClient.post<ApiEnvelope<V1RegisterPayload>>(
    '/api/v1/auth/register',
    params,
  );
  return data.data;
}

export async function v1VerifyEmail(params: {
  token: string;
}): Promise<{ user: { id: string; email: string; fullName: string; status: string } }> {
  const { data } = await apiClient.post<
    ApiEnvelope<{ user: { id: string; email: string; fullName: string; status: string } }>
  >('/api/v1/auth/verify-email', params);
  return data.data;
}

export async function v1ResendVerification(params: {
  email: string;
}): Promise<V1ResendVerificationPayload> {
  const { data } = await apiClient.post<ApiEnvelope<V1ResendVerificationPayload>>(
    '/api/v1/auth/resend-verification',
    params,
  );
  return data.data;
}

export async function v1Login(params: {
  email: string;
  password: string;
}): Promise<V1LoginPayload> {
  const { data } = await apiClient.post<ApiEnvelope<V1LoginPayload>>(
    '/api/v1/auth/login',
    params,
  );
  return data.data;
}

export async function v1Logout(refreshToken: string): Promise<void> {
  await apiClient.post('/api/v1/auth/logout', { refreshToken });
}

export async function v1FetchMe(): Promise<V1UserProfile> {
  const { data } = await apiClient.get<ApiEnvelope<{ user: V1UserProfile }>>('/api/v1/me');
  return data.data.user;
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

export async function v1CreateWorkspace(params: {
  name: string;
  slug?: string;
  timezone?: string;
}): Promise<V1WorkspaceCreatePayload> {
  const { data } = await apiClient.post<ApiEnvelope<V1WorkspaceCreatePayload>>(
    '/api/v1/workspaces',
    params,
  );
  return data.data;
}

export async function v1ListMembers(workspaceId: string): Promise<WorkspaceMemberRecord[]> {
  const { data } = await apiClient.get<ApiEnvelope<{ items: WorkspaceMemberRecord[] }>>(
    `/api/v1/workspaces/${workspaceId}/members`,
  );
  return data.data.items;
}

export async function v1InviteMember(
  workspaceId: string,
  params: { email: string; roles: WorkspaceRole[] },
): Promise<V1InviteMemberPayload> {
  const { data } = await apiClient.post<ApiEnvelope<V1InviteMemberPayload>>(
    `/api/v1/workspaces/${workspaceId}/members/invitations`,
    params,
  );
  return data.data;
}

export async function v1RedeemInvitation(
  workspaceId: string,
  token: string,
): Promise<void> {
  await apiClient.post(`/api/v1/workspaces/${workspaceId}/invitations/redeem`, { token });
}

export async function v1UpdateMember(
  workspaceId: string,
  memberId: string,
  params: { roles?: WorkspaceRole[]; status?: MembershipStatus },
): Promise<void> {
  await apiClient.patch(`/api/v1/workspaces/${workspaceId}/members/${memberId}`, params);
}

// ---------------------------------------------------------------------------
// Gate G0 — Provider Connections & Capabilities
// ---------------------------------------------------------------------------

export async function fetchProviderCapabilities(
  environment?: EnvironmentMode,
): Promise<ProviderCapabilityItem[]> {
  const { data } = await apiClient.get<{ items: ProviderCapabilityItem[] }>(
    '/provider-capabilities',
    { params: environment ? { environment } : undefined },
  );
  return data.items;
}

export async function fetchProviderConnections(
  environment?: EnvironmentMode,
): Promise<ProviderConnectionItem[]> {
  const { data } = await apiClient.get<{ items: ProviderConnectionItem[] }>(
    '/provider-capabilities/connections',
    { params: environment ? { environment } : undefined },
  );
  return data.items;
}

export async function probeProviderCapabilities(
  environment?: EnvironmentMode,
): Promise<ProviderProbeResponse> {
  const { data } = await apiClient.post<ProviderProbeResponse>(
    '/provider-capabilities/probe',
    undefined,
    { params: environment ? { environment } : undefined },
  );
  return data;
}

// ---------------------------------------------------------------------------
// Gate G3 — Payment Gateway Intents & Public Customer Checkout
// ---------------------------------------------------------------------------

export async function createGatewayPaymentIntent(
  workspaceId: string,
  mode: EnvironmentMode,
  params: {
    orderId: string;
    rail: PaymentRail;
    amountVnd: string;
    description?: string;
    idempotencyKey: string;
  },
): Promise<{ intent: GatewayPaymentIntent; idempotentReplay?: boolean }> {
  const { data } = await apiClient.post<
    ApiEnvelope<{ intent: GatewayPaymentIntent }> & { idempotentReplay?: boolean }
  >(`/api/v1/workspaces/${workspaceId}/${modeSegment(mode)}/payment-intents`, params);
  return {
    intent: data.data.intent,
    idempotentReplay: data.idempotentReplay,
  };
}

export async function fetchGatewayPaymentIntent(
  workspaceId: string,
  mode: EnvironmentMode,
  intentId: string,
): Promise<GatewayPaymentIntent> {
  const { data } = await apiClient.get<ApiEnvelope<{ intent: GatewayPaymentIntent }>>(
    `/api/v1/workspaces/${workspaceId}/${modeSegment(mode)}/payment-intents/${intentId}`,
  );
  return data.data.intent;
}

export async function issueCheckoutLink(
  workspaceId: string,
  mode: EnvironmentMode,
  intentId: string,
): Promise<{ checkoutToken: string; checkoutPath: string; expiresAt: string }> {
  const { data } = await apiClient.post<
    ApiEnvelope<{ checkoutToken: string; checkoutPath: string; expiresAt: string }>
  >(
    `/api/v1/workspaces/${workspaceId}/${modeSegment(mode)}/payment-intents/${intentId}/checkout-link`,
  );
  return data.data;
}

export async function cancelGatewayPaymentIntent(
  workspaceId: string,
  mode: EnvironmentMode,
  intentId: string,
): Promise<GatewayPaymentIntent> {
  const { data } = await apiClient.post<ApiEnvelope<{ intent: GatewayPaymentIntent }>>(
    `/api/v1/workspaces/${workspaceId}/${modeSegment(mode)}/payment-intents/${intentId}/cancel`,
  );
  return data.data.intent;
}

export async function refreshGatewayPaymentIntent(
  workspaceId: string,
  mode: EnvironmentMode,
  intentId: string,
): Promise<GatewayPaymentIntent> {
  const { data } = await apiClient.post<ApiEnvelope<{ intent: GatewayPaymentIntent }>>(
    `/api/v1/workspaces/${workspaceId}/${modeSegment(mode)}/payment-intents/${intentId}/refresh`,
  );
  return data.data.intent;
}

export async function fetchPublicCheckout(token: string): Promise<PublicCheckoutDetails> {
  const { data } = await apiClient.get<ApiEnvelope<Omit<PublicCheckoutDetails, 'environment'>>>(
    `/api/v1/checkout/${encodeURIComponent(token)}`,
  );
  return {
    ...data.data,
    environment: data.meta.environment,
  };
}

export async function fetchPublicCheckoutStatus(
  token: string,
): Promise<PublicCheckoutDetails> {
  const { data } = await apiClient.get<ApiEnvelope<Omit<PublicCheckoutDetails, 'environment'>>>(
    `/api/v1/checkout/${encodeURIComponent(token)}/status`,
  );
  return {
    ...data.data,
    environment: data.meta.environment,
  };
}

export async function startPublicCheckout(
  token: string,
): Promise<HostedCheckoutFormPayload> {
  const { data } = await apiClient.post<ApiEnvelope<HostedCheckoutFormPayload>>(
    `/api/v1/checkout/${encodeURIComponent(token)}/start`,
  );
  return data.data;
}
