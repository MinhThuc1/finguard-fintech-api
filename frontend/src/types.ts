export type EnvironmentMode = 'SANDBOX' | 'LIVE';

export type WorkspaceRole = 'OWNER' | 'CASHIER' | 'FINANCE' | 'APPROVER' | 'AUDITOR';

export type MembershipStatus = 'INVITED' | 'ACTIVE' | 'REVOKED';

export type ProviderFamily =
  | 'BANKING_V2'
  | 'PAYMENT_GATEWAY'
  | 'BANK_HUB'
  | 'EINVOICE'
  | 'OAUTH2'
  | 'SPEAKER';

export type ConnectionStatus = 'PENDING' | 'VERIFIED' | 'DEGRADED' | 'REVOKED';

export type CapabilityStatus = 'UNVERIFIED' | 'ENABLED' | 'BLOCKED';

export type AccountType = 'PERSONAL' | 'HOUSEHOLD_BUSINESS' | 'ENTERPRISE' | 'UNKNOWN';

export type PaymentRail = 'PG_BANK_TRANSFER' | 'PG_NAPAS' | 'PG_CARD';

export type IntentStatus =
  | 'CREATED'
  | 'PROVISIONING'
  | 'READY'
  | 'AWAITING_CONFIRMATION'
  | 'CONFIRMED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'FAILED';

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  status: string;
  timezone: string;
}

export interface WorkspaceMembership {
  id: string;
  workspaceId: string;
  userId: string;
  status: MembershipStatus;
  roles: WorkspaceRole[];
  invitedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
  workspace: WorkspaceSummary;
}

export interface WorkspaceMemberRecord {
  id: string;
  workspaceId: string;
  userId: string;
  status: MembershipStatus;
  roles: WorkspaceRole[];
  invitedBy: string | null;
  createdAt: string;
  updatedAt: string;
  user: {
    id: string;
    email: string;
    fullName: string;
    status: string;
  };
}

export interface V1UserProfile {
  id: string;
  email: string;
  fullName: string;
  role: string;
  status: string;
  emailVerifiedAt: string | null;
  memberships: WorkspaceMembership[];
}

export interface V1LoginPayload {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  user: {
    id: string;
    email: string;
    fullName: string;
    role: string;
  };
}

export interface V1RegisterPayload {
  userId: string;
  email: string;
  status: string;
  emailDelivery?: 'smtp' | 'console-dev' | 'smtp-error';
  message: string;
  devVerificationToken?: string;
}

export interface V1ResendVerificationPayload {
  message: string;
  devVerificationToken?: string;
}

export interface V1WorkspaceCreatePayload {
  workspace: WorkspaceSummary;
  membership: Omit<WorkspaceMembership, 'workspace'>;
  settings: {
    id: string;
    workspaceId: string;
    environment: EnvironmentMode;
    currency: string;
    approvalLimitVnd: string;
    liveCollectionCapVnd: string;
    liveEnabled: boolean;
  };
}

export interface V1InviteMemberPayload {
  membership: Omit<WorkspaceMembership, 'workspace'>;
  devInvitationToken?: string;
}

export interface ProviderConnectionItem {
  id: string;
  workspaceId: string;
  environment: EnvironmentMode;
  family: ProviderFamily;
  credentialRef: string;
  vendorMerchantId: string | null;
  status: ConnectionStatus;
  displayLabel: string;
  lastVerifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderCapabilityItem {
  id: string;
  connectionId: string;
  workspaceId: string;
  environment: EnvironmentMode;
  capability: string;
  accountScopeKey: string;
  bankCode: string | null;
  accountType: AccountType;
  accountRef: string | null;
  availability: CapabilityStatus;
  verifiedAt: string | null;
  expiresAt: string | null;
  reason: string | null;
  contractRevision: string | null;
  connection?: {
    id: string;
    family: ProviderFamily;
    displayLabel: string;
    status: ConnectionStatus;
    credentialRef: string;
  };
}

export interface ProviderProbeResponse {
  environment: EnvironmentMode;
  verifiedAt: string;
  summary: {
    enabled: number;
    unverified: number;
    blocked: number;
  };
}

export interface GatewayPaymentIntent {
  id: string;
  workspaceId: string;
  environment: EnvironmentMode;
  orderId: string;
  rail: PaymentRail;
  attemptNo: number;
  requestCode: string;
  invoiceNumber: string;
  providerOrderId: string | null;
  status: IntentStatus;
  amountVnd: string;
  currency: string;
  description: string | null;
  expiresAt: string | null;
  checkoutExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScopedIntentRecord {
  id: string;
  orderId: string;
  invoiceNumber: string;
  amountVnd: string;
  rail: PaymentRail;
  status: IntentStatus;
  description: string | null;
  createdAt: string;
  expiresAt?: string | null;
  checkoutToken?: string | null;
  checkoutUrl?: string | null;
}

export interface PublicCheckoutDetails {
  invoiceNumber: string;
  rail: PaymentRail;
  amountVnd: string;
  currency: string;
  description: string | null;
  status: IntentStatus;
  expiresAt: string | null;
  environment: EnvironmentMode;
}

export interface HostedCheckoutFormPayload {
  action: string;
  method: 'POST';
  fields: Record<string, string | number>;
}
