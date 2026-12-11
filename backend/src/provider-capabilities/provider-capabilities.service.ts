import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AccountType,
  CapabilityStatus,
  ConnectionStatus,
  EnvironmentMode,
  Prisma,
  ProviderFamily,
} from '@prisma/client';
import * as crypto from 'crypto';
import { throwApiError } from '../common/api-error';
import { PrismaService } from '../database/prisma.service';
import {
  BLOCKED_CAPABILITY_DEFAULTS,
  G0Receipt,
} from './provider-capabilities.types';

export interface ProbeResultItem {
  connectionId: string;
  family: ProviderFamily;
  capability: string;
  availability: CapabilityStatus;
  receipt: G0Receipt;
}

@Injectable()
export class ProviderCapabilitiesService {
  private readonly logger = new Logger(ProviderCapabilitiesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  resolveConfiguredEnvironment(requested?: EnvironmentMode): EnvironmentMode {
    const rawEnv = this.configService
      .get<string>('SEPAY_ENV', 'sandbox')
      .trim()
      .toLowerCase();
    const configured =
      rawEnv === 'live' || rawEnv === 'production'
        ? EnvironmentMode.LIVE
        : EnvironmentMode.SANDBOX;

    if (requested && requested !== configured) {
      throwApiError(
        BadRequestException,
        'ENVIRONMENT_MISMATCH',
        `Requested environment ${requested} does not match configured SEPAY_ENV (${configured})`,
      );
    }

    return requested ?? configured;
  }

  private mapAccountType(rawType: unknown): AccountType {
    const normalized = String(rawType ?? '')
      .trim()
      .toLowerCase();
    if (normalized === 'personal') return AccountType.PERSONAL;
    if (
      normalized === 'business_household' ||
      normalized === 'household' ||
      normalized === 'household_business'
    ) {
      return AccountType.HOUSEHOLD_BUSINESS;
    }
    if (normalized === 'enterprise') return AccountType.ENTERPRISE;
    return AccountType.UNKNOWN;
  }

  private maskAccountNumber(raw: unknown): string | null {
    const str = String(raw ?? '').trim();
    if (!str) return null;
    if (str.length <= 4) return `***${str}`;
    return `***${str.slice(-4)}`;
  }

  private sha256(value: unknown): string {
    return crypto
      .createHash('sha256')
      .update(typeof value === 'string' ? value : JSON.stringify(value))
      .digest('hex');
  }

  private async upsertCapabilityRecord(params: {
    connectionId: string;
    workspaceId: string;
    environment: EnvironmentMode;
    capability: string;
    accountScopeKey: string;
    bankCode: string | null;
    accountType: AccountType;
    accountRef: string | null;
    availability: CapabilityStatus;
    receipt: G0Receipt;
    reason: string;
    verifiedAt: Date;
  }) {
    return this.prisma.providerCapability.upsert({
      where: {
        connectionId_capability_accountScopeKey: {
          connectionId: params.connectionId,
          capability: params.capability,
          accountScopeKey: params.accountScopeKey,
        },
      },
      update: {
        bankCode: params.bankCode,
        accountType: params.accountType,
        accountRef: params.accountRef,
        availability: params.availability,
        evidenceRef: params.receipt as unknown as Prisma.InputJsonValue,
        verifiedAt: params.verifiedAt,
        reason: params.reason,
        contractRevision: '2026-12-11',
      },
      create: {
        connectionId: params.connectionId,
        workspaceId: params.workspaceId,
        environment: params.environment,
        capability: params.capability,
        accountScopeKey: params.accountScopeKey,
        bankCode: params.bankCode,
        accountType: params.accountType,
        accountRef: params.accountRef,
        availability: params.availability,
        evidenceRef: params.receipt as unknown as Prisma.InputJsonValue,
        verifiedAt: params.verifiedAt,
        reason: params.reason,
        contractRevision: '2026-12-11',
      },
    });
  }

  async probeAndSyncCapabilities(
    verifiedBy: string,
    requestedEnv?: EnvironmentMode,
  ) {
    const environment = this.resolveConfiguredEnvironment(requestedEnv);
    const workspaceId = 'default-workspace';
    const now = new Date();
    const verifiedAtIso = now.toISOString();

    const baseUrl = this.configService
      .get<string>('SEPAY_BASE_URL', 'https://userapi-sandbox.sepay.vn/v2')
      .trim()
      .replace(/\/$/, '');

    const isSandboxHost = baseUrl.includes('sandbox');
    if (environment === EnvironmentMode.LIVE && isSandboxHost) {
      throwApiError(
        BadRequestException,
        'ENVIRONMENT_HOST_MISMATCH',
        'LIVE environment cannot point SEPAY_BASE_URL to a sandbox host',
      );
    }
    if (environment === EnvironmentMode.SANDBOX && !isSandboxHost) {
      throwApiError(
        BadRequestException,
        'ENVIRONMENT_HOST_MISMATCH',
        'SANDBOX environment cannot point SEPAY_BASE_URL to a production host',
      );
    }

    const apiToken = this.configService.get<string>('SEPAY_API_TOKEN', '').trim();
    const webhookSecret = this.configService
      .get<string>('SEPAY_WEBHOOK_SECRET', '')
      .trim();
    const bankAccountId = (
      this.configService.get<string>('SEPAY_BANK_ACCOUNT_ID', '') ||
      this.configService.get<string>('SEPAY_BANK_ACCOUNT_XID', '')
    ).trim();
    const paymentMode = this.configService
      .get<string>('SEPAY_PAYMENT_MODE', 'static_qr')
      .trim()
      .toLowerCase();
    const configuredBankCode =
      this.configService.get<string>('SEPAY_BANK_CODE', '').trim() || null;
    const configuredAccountNumber = this.configService
      .get<string>('SEPAY_ACCOUNT_NUMBER', '')
      .trim();
    const terminalId = this.configService
      .get<string>('SEPAY_TERMINAL_ID', '')
      .trim();
    const vaPrefix = this.configService
      .get<string>('SEPAY_VA_PREFIX', '')
      .trim();

    // 1. Banking v2 probe
    let bankingStatus: ConnectionStatus = ConnectionStatus.PENDING;
    let matchedAccount: Record<string, unknown> | null = null;
    let bankReadOk = false;
    let bankReadHash = this.sha256('not-probed');
    let webhooksCount = 0;

    if (apiToken) {
      try {
        const res = await fetch(`${baseUrl}/bank-accounts`, {
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${apiToken}`,
          },
        });
        const bodyText = await res.text();
        if (res.ok) {
          bankReadOk = true;
          bankingStatus = ConnectionStatus.VERIFIED;
          const parsed = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : {};
          const list = Array.isArray(parsed.data)
            ? (parsed.data as Array<Record<string, unknown>>)
            : Array.isArray(parsed)
              ? (parsed as Array<Record<string, unknown>>)
              : [];
          bankReadHash = this.sha256({
            status: res.status,
            count: list.length,
            keys: list[0] ? Object.keys(list[0]).sort() : [],
          });
          matchedAccount =
            list.find((a) => a.id === bankAccountId) ?? list[0] ?? null;
        } else {
          bankingStatus = ConnectionStatus.DEGRADED;
          bankReadHash = this.sha256({ status: res.status });
        }
      } catch (err) {
        bankingStatus = ConnectionStatus.DEGRADED;
        this.logger.warn(
          `G0 Banking v2 probe failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }

      if (bankReadOk) {
        try {
          const whRes = await fetch(`${baseUrl}/webhooks`, {
            headers: {
              Accept: 'application/json',
              Authorization: `Bearer ${apiToken}`,
            },
          });
          if (whRes.ok) {
            const whJson = (await whRes.json()) as Record<string, unknown>;
            const whList = Array.isArray(whJson.data)
              ? whJson.data
              : Array.isArray(whJson)
                ? whJson
                : [];
            webhooksCount = whList.length;
          }
        } catch {
          // non-fatal for G0 read probe
        }
      }
    }

    const bankingConn = await this.prisma.providerConnection.upsert({
      where: {
        workspaceId_environment_family_displayLabel: {
          workspaceId,
          environment,
          family: ProviderFamily.BANKING_V2,
          displayLabel: 'sepay-banking-v2',
        },
      },
      update: {
        credentialRef: apiToken ? 'ENV:SEPAY_API_TOKEN' : 'UNCONFIGURED',
        vendorMerchantId: bankAccountId || null,
        status: bankingStatus,
        lastVerifiedAt: bankReadOk ? now : null,
      },
      create: {
        workspaceId,
        environment,
        family: ProviderFamily.BANKING_V2,
        credentialRef: apiToken ? 'ENV:SEPAY_API_TOKEN' : 'UNCONFIGURED',
        vendorMerchantId: bankAccountId || null,
        status: bankingStatus,
        displayLabel: 'sepay-banking-v2',
        lastVerifiedAt: bankReadOk ? now : null,
      },
    });

    const detectedBankCode =
      (matchedAccount?.bank_short_name as string | undefined) ||
      (matchedAccount?.bank_code as string | undefined) ||
      configuredBankCode;
    const detectedAccountType = this.mapAccountType(matchedAccount?.account_type);
    const detectedAccountRef =
      this.maskAccountNumber(matchedAccount?.account_number) ??
      this.maskAccountNumber(configuredAccountNumber);

    const results: ProbeResultItem[] = [];

    const recordBankingCap = async (
      capability: string,
      availability: CapabilityStatus,
      operation: string,
      source: string,
      reason: string,
      hash = bankReadHash,
    ) => {
      const receipt: G0Receipt = {
        family: ProviderFamily.BANKING_V2,
        capability,
        environment,
        accountType: detectedAccountType,
        bankCode: detectedBankCode ?? null,
        accountRef: detectedAccountRef,
        credentialScope: apiToken ? 'ENV:SEPAY_API_TOKEN' : 'UNCONFIGURED',
        source,
        operation,
        actualReceiptRef: `g0:${environment.toLowerCase()}:banking_v2:${capability.toLowerCase()}`,
        actualResponseContractHash: hash,
        webhookAuthContract: webhookSecret ? 'HMAC-SHA256 / Apikey' : null,
        verifiedAt: verifiedAtIso,
        verifiedBy,
        limits: null,
        status: availability,
        reason,
      };
      await this.upsertCapabilityRecord({
        connectionId: bankingConn.id,
        workspaceId,
        environment,
        capability,
        accountScopeKey: bankAccountId || 'default',
        bankCode: detectedBankCode ?? null,
        accountType: detectedAccountType,
        accountRef: detectedAccountRef,
        availability,
        receipt,
        reason,
        verifiedAt: now,
      });
      results.push({
        connectionId: bankingConn.id,
        family: ProviderFamily.BANKING_V2,
        capability,
        availability,
        receipt,
      });
    };

    await recordBankingCap(
      'BANK_ACCOUNT_READ',
      bankReadOk ? CapabilityStatus.ENABLED : CapabilityStatus.UNVERIFIED,
      'GET /v2/bank-accounts',
      'https://developer.sepay.vn/en/sepay-api/v2/gioi-thieu',
      bankReadOk
        ? 'Verified read access via GET /v2/bank-accounts'
        : 'Pending valid SEPAY_API_TOKEN probe',
    );

    await recordBankingCap(
      'BANK_TRANSACTION_READ',
      bankReadOk ? CapabilityStatus.ENABLED : CapabilityStatus.UNVERIFIED,
      'GET /v2/transactions',
      'https://developer.sepay.vn/en/sepay-api/v2/giao-dich/danh-sach',
      bankReadOk
        ? 'Banking v2 token verified; transaction read eligible'
        : 'Pending valid SEPAY_API_TOKEN probe',
    );

    const webhookEnabled = Boolean(webhookSecret) && (bankReadOk ? webhooksCount > 0 : true);
    await recordBankingCap(
      'BANK_WEBHOOK',
      webhookSecret
        ? webhookEnabled
          ? CapabilityStatus.ENABLED
          : CapabilityStatus.UNVERIFIED
        : CapabilityStatus.UNVERIFIED,
      'POST /webhooks/sepay',
      'https://developer.sepay.vn/en/sepay-webhooks/tich-hop-webhook',
      webhookSecret
        ? `Webhook secret configured; ${webhooksCount} active webhook(s) observed`
        : 'SEPAY_WEBHOOK_SECRET not configured',
    );

    const directQrEnabled = Boolean(detectedBankCode && detectedAccountRef);
    await recordBankingCap(
      'DIRECT_QR',
      directQrEnabled ? CapabilityStatus.ENABLED : CapabilityStatus.UNVERIFIED,
      'QR_UTILITY',
      'https://developer.sepay.vn/en/tien-ich-khac/tao-qr-code',
      directQrEnabled
        ? 'Bank code and receiving account configured for VietQR generation'
        : 'Missing bank code or receiving account number',
    );

    const upperBank = (detectedBankCode ?? '').toUpperCase();
    const orderVaConfigReady =
      paymentMode === 'order_va' &&
      bankReadOk &&
      Boolean(bankAccountId) &&
      (!upperBank.includes('VCB') || Boolean(terminalId)) &&
      (!upperBank.includes('STB') || Boolean(vaPrefix));

    await recordBankingCap(
      'ORDER_VA',
      orderVaConfigReady ? CapabilityStatus.ENABLED : CapabilityStatus.UNVERIFIED,
      'POST /v2/va',
      'https://developer.sepay.vn/vi/sepay-api/v2/don-hang/tao-don-hang',
      orderVaConfigReady
        ? `Order VA prerequisites verified for ${detectedBankCode ?? 'bank'}`
        : 'Order VA not enabled (requires SEPAY_PAYMENT_MODE=order_va, bank support, and terminal/prefix)',
    );

    const refundStatus =
      environment === EnvironmentMode.LIVE &&
      !(upperBank.includes('VIETIN') && detectedAccountType === AccountType.ENTERPRISE)
        ? CapabilityStatus.BLOCKED
        : CapabilityStatus.UNVERIFIED;
    await recordBankingCap(
      'BANK_REFUND',
      refundStatus,
      'POST /v2/refunds',
      'https://developer.sepay.vn/en/sepay-api/v2/hoan-tien',
      refundStatus === CapabilityStatus.BLOCKED
        ? 'Blocked in LIVE: only documented for enabled VietinBank enterprise accounts'
        : 'Unverified in SANDBOX: requires normal S10 refund smoke receipt',
    );

    // 2. Payment Gateway, Bank Hub, eInvoice connection stubs (honest UNVERIFIED until credentials configured)
    const familyConfigs: Array<{
      family: ProviderFamily;
      displayLabel: string;
      credRef: string;
      configured: boolean;
      capabilities: Array<{ code: string; source: string; op: string }>;
    }> = [
      {
        family: ProviderFamily.PAYMENT_GATEWAY,
        displayLabel: 'sepay-payment-gateway',
        credRef: 'ENV:SEPAY_PG_MERCHANT_ID',
        configured: Boolean(
          this.configService.get<string>('SEPAY_PG_MERCHANT_ID', '').trim() &&
            this.configService.get<string>('SEPAY_PG_SECRET_KEY', '').trim(),
        ),
        capabilities: [
          {
            code: 'PG_BANK_TRANSFER',
            source: 'https://developer.sepay.vn/en/cong-thanh-toan/gioi-thieu',
            op: 'POST /v1/checkout/init',
          },
          {
            code: 'PG_NAPAS',
            source: 'https://developer.sepay.vn/en/cong-thanh-toan/gioi-thieu',
            op: 'POST /v1/checkout/init',
          },
          {
            code: 'PG_CARD',
            source: 'https://developer.sepay.vn/en/cong-thanh-toan/gioi-thieu',
            op: 'POST /v1/checkout/init',
          },
        ],
      },
      {
        family: ProviderFamily.BANK_HUB,
        displayLabel: 'sepay-bank-hub',
        credRef: 'ENV:SEPAY_BANKHUB_CLIENT_ID',
        configured: Boolean(
          this.configService.get<string>('SEPAY_BANKHUB_CLIENT_ID', '').trim() &&
            this.configService.get<string>('SEPAY_BANKHUB_CLIENT_SECRET', '').trim(),
        ),
        capabilities: [
          {
            code: 'HUB_LINK',
            source: 'https://developer.sepay.vn/en/bankhub/api/link-token/tao-link-token',
            op: 'POST /v1/link-tokens',
          },
          {
            code: 'HUB_TRANSACTION_READ',
            source: 'https://developer.sepay.vn/en/bankhub/api/tong-quan-api',
            op: 'GET /v1/transactions',
          },
          {
            code: 'HUB_SANDBOX_SIMULATE',
            source: 'https://developer.sepay.vn/en/bankhub/api/api-giao-dich/gia-lap-giao-dich',
            op: 'POST /v1/transaction/create',
          },
        ],
      },
      {
        family: ProviderFamily.EINVOICE,
        displayLabel: 'sepay-einvoice',
        credRef: 'ENV:SEPAY_EINVOICE_CLIENT_ID',
        configured: Boolean(
          this.configService.get<string>('SEPAY_EINVOICE_CLIENT_ID', '').trim() &&
            this.configService.get<string>('SEPAY_EINVOICE_CLIENT_SECRET', '').trim(),
        ),
        capabilities: [
          {
            code: 'INVOICE_DISCOVERY',
            source: 'https://developer.sepay.vn/en/einvoice-api/v1/tong-quan',
            op: 'GET /v1/accounts',
          },
          {
            code: 'INVOICE_ISSUE',
            source: 'https://developer.sepay.vn/en/einvoice-api/v1/bat-dau-nhanh',
            op: 'POST /v1/invoices',
          },
        ],
      },
    ];

    for (const fam of familyConfigs) {
      const conn = await this.prisma.providerConnection.upsert({
        where: {
          workspaceId_environment_family_displayLabel: {
            workspaceId,
            environment,
            family: fam.family,
            displayLabel: fam.displayLabel,
          },
        },
        update: {
          credentialRef: fam.configured ? fam.credRef : 'UNCONFIGURED',
          status: fam.configured ? ConnectionStatus.PENDING : ConnectionStatus.PENDING,
        },
        create: {
          workspaceId,
          environment,
          family: fam.family,
          credentialRef: fam.configured ? fam.credRef : 'UNCONFIGURED',
          status: ConnectionStatus.PENDING,
          displayLabel: fam.displayLabel,
        },
      });

      for (const cap of fam.capabilities) {
        const blockedInLive =
          cap.code === 'HUB_SANDBOX_SIMULATE' && environment === EnvironmentMode.LIVE;
        const status = blockedInLive
          ? CapabilityStatus.BLOCKED
          : CapabilityStatus.UNVERIFIED;
        const reason = blockedInLive
          ? 'Blocked in LIVE: Bank Hub simulator is sandbox-only'
          : fam.configured
            ? 'Credentials present; awaiting dedicated smoke receipt'
            : `Unconfigured: ${fam.credRef} not set`;

        const receipt: G0Receipt = {
          family: fam.family,
          capability: cap.code,
          environment,
          accountType: AccountType.UNKNOWN,
          bankCode: null,
          accountRef: null,
          credentialScope: fam.configured ? fam.credRef : 'UNCONFIGURED',
          source: cap.source,
          operation: cap.op,
          actualReceiptRef: `g0:${environment.toLowerCase()}:${fam.family.toLowerCase()}:${cap.code.toLowerCase()}`,
          actualResponseContractHash: this.sha256(`${fam.family}:${cap.code}:pending`),
          webhookAuthContract: null,
          verifiedAt: verifiedAtIso,
          verifiedBy,
          limits: null,
          status,
          reason,
        };

        await this.upsertCapabilityRecord({
          connectionId: conn.id,
          workspaceId,
          environment,
          capability: cap.code,
          accountScopeKey: 'default',
          bankCode: null,
          accountType: AccountType.UNKNOWN,
          accountRef: null,
          availability: status,
          receipt,
          reason,
          verifiedAt: now,
        });

        results.push({
          connectionId: conn.id,
          family: fam.family,
          capability: cap.code,
          availability: status,
          receipt,
        });
      }
    }

    // 3. Always-blocked capabilities per 00-master_reference & 06-enum-domains
    for (const blocked of BLOCKED_CAPABILITY_DEFAULTS) {
      const conn =
        blocked.family === ProviderFamily.BANKING_V2
          ? bankingConn
          : await this.prisma.providerConnection.upsert({
              where: {
                workspaceId_environment_family_displayLabel: {
                  workspaceId,
                  environment,
                  family: blocked.family,
                  displayLabel: `sepay-${blocked.family.toLowerCase()}`,
                },
              },
              update: { status: ConnectionStatus.PENDING },
              create: {
                workspaceId,
                environment,
                family: blocked.family,
                credentialRef: 'BLOCKED',
                status: ConnectionStatus.PENDING,
                displayLabel: `sepay-${blocked.family.toLowerCase()}`,
              },
            });

      const receipt: G0Receipt = {
        family: blocked.family,
        capability: blocked.capability,
        environment,
        accountType: AccountType.UNKNOWN,
        bankCode: null,
        accountRef: null,
        credentialScope: 'NONE',
        source: blocked.source,
        operation: 'N/A',
        actualReceiptRef: `g0:${environment.toLowerCase()}:blocked:${blocked.capability.toLowerCase()}`,
        actualResponseContractHash: this.sha256(blocked.reason),
        webhookAuthContract: null,
        verifiedAt: verifiedAtIso,
        verifiedBy,
        limits: null,
        status: CapabilityStatus.BLOCKED,
        reason: blocked.reason,
      };

      await this.upsertCapabilityRecord({
        connectionId: conn.id,
        workspaceId,
        environment,
        capability: blocked.capability,
        accountScopeKey: 'default',
        bankCode: null,
        accountType: AccountType.UNKNOWN,
        accountRef: null,
        availability: CapabilityStatus.BLOCKED,
        receipt,
        reason: blocked.reason,
        verifiedAt: now,
      });

      results.push({
        connectionId: conn.id,
        family: blocked.family,
        capability: blocked.capability,
        availability: CapabilityStatus.BLOCKED,
        receipt,
      });
    }

    return {
      environment,
      verifiedAt: verifiedAtIso,
      summary: {
        enabled: results.filter((r) => r.availability === CapabilityStatus.ENABLED).length,
        unverified: results.filter((r) => r.availability === CapabilityStatus.UNVERIFIED).length,
        blocked: results.filter((r) => r.availability === CapabilityStatus.BLOCKED).length,
      },
      capabilities: results,
    };
  }

  async listCapabilities(environment?: EnvironmentMode) {
    const where: Prisma.ProviderCapabilityWhereInput = {};
    if (environment) {
      where.environment = environment;
    }
    const items = await this.prisma.providerCapability.findMany({
      where,
      orderBy: [{ environment: 'asc' }, { capability: 'asc' }],
      include: {
        connection: {
          select: {
            id: true,
            family: true,
            displayLabel: true,
            status: true,
            credentialRef: true,
          },
        },
      },
    });
    return { items };
  }

  async listConnections(environment?: EnvironmentMode) {
    const where: Prisma.ProviderConnectionWhereInput = {};
    if (environment) {
      where.environment = environment;
    }
    const items = await this.prisma.providerConnection.findMany({
      where,
      orderBy: [{ environment: 'asc' }, { family: 'asc' }],
      select: {
        id: true,
        workspaceId: true,
        environment: true,
        family: true,
        credentialRef: true,
        vendorMerchantId: true,
        status: true,
        displayLabel: true,
        lastVerifiedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    return { items };
  }

  async isCapabilityEnabled(
    capability: string,
    environment: EnvironmentMode,
    workspaceId = 'default-workspace',
  ): Promise<boolean> {
    const record = await this.prisma.providerCapability.findFirst({
      where: {
        workspaceId,
        environment,
        capability,
        availability: CapabilityStatus.ENABLED,
      },
      select: { id: true },
    });
    return Boolean(record);
  }
}
