import {
  AccountType,
  CapabilityStatus,
  EnvironmentMode,
  ProviderFamily,
} from '@prisma/client';

export interface G0Receipt {
  family: ProviderFamily;
  capability: string;
  environment: EnvironmentMode;
  accountType: AccountType;
  bankCode: string | null;
  accountRef: string | null;
  credentialScope: string;
  source: string;
  operation: string;
  actualReceiptRef: string;
  actualResponseContractHash: string;
  webhookAuthContract: string | null;
  verifiedAt: string;
  verifiedBy: string;
  limits: Record<string, unknown> | null;
  status: CapabilityStatus;
  reason: string;
}

export const BLOCKED_CAPABILITY_DEFAULTS: Array<{
  family: ProviderFamily;
  capability: string;
  source: string;
  reason: string;
}> = [
  {
    family: ProviderFamily.BANKING_V2,
    capability: 'GENERAL_PAYOUT',
    source: 'docs/00-master_reference.md#03',
    reason: 'Blocked: no verified public general disbursement/chi ho sandbox contract',
  },
  {
    family: ProviderFamily.OAUTH2,
    capability: 'OAUTH_DELEGATION',
    source: 'https://developer.sepay.vn/en/sepay-oauth2/tong-quan',
    reason: 'Blocked: requires approved OAuth2 application and user consent',
  },
  {
    family: ProviderFamily.SPEAKER,
    capability: 'SPEAKER_PAIR',
    source: 'https://developer.sepay.vn/en/speaker-api/tong-quan',
    reason: 'Blocked: requires SoundBox hardware and partner access',
  },
  {
    family: ProviderFamily.SPEAKER,
    capability: 'SPEAKER_NOTIFY',
    source: 'https://developer.sepay.vn/en/speaker-api/tong-quan',
    reason: 'Blocked: requires SoundBox hardware and partner access',
  },
];
