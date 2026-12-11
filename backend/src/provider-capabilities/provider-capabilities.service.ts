import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AccountStatus,
  AccountType,
  CapabilityCode,
  CapabilityStatus,
  ConnectionStatus,
  EnvironmentMode,
  OperationStatus,
  Prisma,
  ProviderFamily,
} from '@prisma/client';
import * as crypto from 'crypto';
import { throwApiError } from '../common/api-error';
import { PrismaService } from '../database/prisma.service';
import {
  CreateProviderConnectionDto,
  UpdateWorkspaceSettingsDto,
} from './dto/provider-capabilities.dto';
import {
  BLOCKED_CAPABILITY_DEFAULTS,
  G0Receipt,
} from './provider-capabilities.types';

const RECEIPT_TTL_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

@Injectable()
export class ProviderCapabilitiesService {
  private readonly logger = new Logger(ProviderCapabilitiesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  parseMode(mode: string): EnvironmentMode {
    const normalized = mode.trim().toLowerCase();
    if (normalized === 'sandbox') return EnvironmentMode.SANDBOX;
    if (normalized === 'live') return EnvironmentMode.LIVE;
    throwApiError(
      BadRequestException,
      'INVALID_ENVIRONMENT_MODE',
      'Route mode must be "sandbox" or "live"',
    );
  }

  private wrap(data: unknown, environment: EnvironmentMode) {
    return {
      data,
      meta: {
        requestId: crypto.randomUUID(),
        environment,
      },
    };
  }

  private assertHostMatchesMode(environment: EnvironmentMode, baseUrl: string) {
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

  private async safeFetch(url: string, init: RequestInit = {}) {
    const res = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const text = await res.text();
    let json: Record<string, unknown> | null = null;
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    } catch {
      json = null;
    }
    return {
      ok: res.ok,
      status: res.status,
      rateLimited: res.status === 429,
      retryAfter: res.headers.get('x-sepay-userapi-retry-after'),
      json,
    };
  }

  private async storeEvidence(params: {
    workspaceId: string;
    environment: EnvironmentMode;
    objectKey: string;
    receipt: G0Receipt;
    createdBy: string;
  }) {
    const sha256 = this.sha256(params.receipt);
    await this.prisma.evidenceObject.upsert({
      where: { objectKey: params.objectKey },
      update: {
        sha256,
        payloadJson: params.receipt as unknown as Prisma.InputJsonValue,
        createdBy: params.createdBy,
      },
      create: {
        workspaceId: params.workspaceId,
        environment: params.environment,
        objectKey: params.objectKey,
        sha256,
        mediaType: 'application/json',
        classification: 'REDACTED_G0_RECEIPT',
        payloadJson: params.receipt as unknown as Prisma.InputJsonValue,
        createdBy: params.createdBy,
      },
    });
    return params.objectKey;
  }

  private async upsertCapabilityRecord(params: {
    connectionId: string;
    workspaceId: string;
    environment: EnvironmentMode;
    capability: CapabilityCode;
    accountScopeKey: string;
    bankCode: string | null;
    accountType: AccountType;
    accountRef: string | null;
    availability: CapabilityStatus;
    receipt: G0Receipt;
    reason: string;
    verifiedAt: Date;
    expiresAt: Date | null;
    verifiedBy: string;
  }) {
    const objectKey = `g0/${params.workspaceId}/${params.environment.toLowerCase()}/${params.connectionId}/${params.capability.toLowerCase()}`;
    const evidenceRef = await this.storeEvidence({
      workspaceId: params.workspaceId,
      environment: params.environment,
      objectKey,
      receipt: params.receipt,
      createdBy: params.verifiedBy,
    });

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
        evidenceRef,
        receiptJson: params.receipt as unknown as Prisma.InputJsonValue,
        verifiedAt: params.verifiedAt,
        expiresAt: params.expiresAt,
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
        evidenceRef,
        receiptJson: params.receipt as unknown as Prisma.InputJsonValue,
        verifiedAt: params.verifiedAt,
        expiresAt: params.expiresAt,
        reason: params.reason,
        contractRevision: '2026-12-11',
      },
    });
  }

  // CFG-01: Get workspace settings for mode
  async getSettings(workspaceId: string, mode: string) {
    const environment = this.parseMode(mode);
    let settings = await this.prisma.workspaceSettings.findUnique({
      where: {
        workspaceId_environment: { workspaceId, environment },
      },
    });

    if (!settings) {
      settings = await this.prisma.workspaceSettings.create({
        data: { workspaceId, environment },
      });
    }

    return this.wrap(
      {
        settings: {
          ...settings,
          approvalLimitVnd: settings.approvalLimitVnd.toString(),
          liveCollectionCapVnd: settings.liveCollectionCapVnd.toString(),
        },
      },
      environment,
    );
  }

  // CFG-02: Update workspace settings with optimistic version & LIVE capability gate (BR-ENV-01)
  async updateSettings(
    workspaceId: string,
    mode: string,
    actorId: string,
    dto: UpdateWorkspaceSettingsDto,
  ) {
    const environment = this.parseMode(mode);

    const existing = await this.prisma.workspaceSettings.findUnique({
      where: {
        workspaceId_environment: { workspaceId, environment },
      },
    });

    if (!existing) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Workspace settings not found');
    }

    if (existing.policyVersion !== dto.expectedVersion) {
      throwApiError(
        ConflictException,
        'POLICY_VERSION_CONFLICT',
        `Expected policyVersion ${dto.expectedVersion}, actual is ${existing.policyVersion}`,
      );
    }

    if (dto.liveEnabled === true) {
      if (environment !== EnvironmentMode.LIVE) {
        throwApiError(
          BadRequestException,
          'LIVE_ENABLE_SANDBOX_FORBIDDEN',
          'Cannot set liveEnabled=true on SANDBOX settings',
        );
      }

      const now = new Date();
      const validLiveReceipt = await this.prisma.providerCapability.findFirst({
        where: {
          workspaceId,
          environment: EnvironmentMode.LIVE,
          availability: CapabilityStatus.ENABLED,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        select: { id: true },
      });

      if (!validLiveReceipt) {
        throwApiError(
          ForbiddenException,
          'LIVE_CAPABILITY_RECEIPT_REQUIRED',
          'Cannot enable LIVE mode without a valid, non-expired LIVE capability receipt',
        );
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.workspaceSettings.update({
        where: { id: existing.id },
        data: {
          orderExpirySeconds: dto.orderExpirySeconds ?? existing.orderExpirySeconds,
          approvalLimitVnd: dto.approvalLimitVnd
            ? BigInt(dto.approvalLimitVnd)
            : existing.approvalLimitVnd,
          liveCollectionCapVnd: dto.liveCollectionCapVnd
            ? BigInt(dto.liveCollectionCapVnd)
            : existing.liveCollectionCapVnd,
          liveEnabled: dto.liveEnabled ?? existing.liveEnabled,
          requireMfa: dto.requireMfa ?? existing.requireMfa,
          policyVersion: { increment: 1 },
        },
      });

      await tx.auditEvent.create({
        data: {
          workspaceId,
          environment,
          actorType: 'USER',
          actorId,
          action: 'WORKSPACE_SETTINGS_UPDATED',
          subjectType: 'WORKSPACE_SETTINGS',
          subjectId: saved.id,
          decision: 'ALLOWED',
          redactedMetadata: {
            previousPolicyVersion: existing.policyVersion,
            newPolicyVersion: saved.policyVersion,
            liveEnabled: saved.liveEnabled,
          },
        },
      });

      return saved;
    });

    return this.wrap(
      {
        settings: {
          ...updated,
          approvalLimitVnd: updated.approvalLimitVnd.toString(),
          liveCollectionCapVnd: updated.liveCollectionCapVnd.toString(),
        },
      },
      environment,
    );
  }

  // CFG-03: List redacted provider connections
  async listConnections(workspaceId: string, mode: string) {
    const environment = this.parseMode(mode);
    const items = await this.prisma.providerConnection.findMany({
      where: { workspaceId, environment },
      orderBy: [{ family: 'asc' }, { createdAt: 'asc' }],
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
    return this.wrap({ items }, environment);
  }

  // CFG-04: Create provider connection (vault reference only) + track operation
  async createConnection(
    workspaceId: string,
    mode: string,
    actorId: string,
    dto: CreateProviderConnectionDto,
  ) {
    const environment = this.parseMode(mode);
    if (!dto.credentialRef.startsWith('ENV:') && !dto.credentialRef.startsWith('VAULT:')) {
      throwApiError(
        BadRequestException,
        'INVALID_CREDENTIAL_REF',
        'credentialRef must be an opaque ENV: or VAULT: reference, never a raw secret',
      );
    }

    const existing = await this.prisma.providerConnection.findUnique({
      where: {
        workspaceId_environment_family_displayLabel: {
          workspaceId,
          environment,
          family: dto.family,
          displayLabel: dto.displayLabel.trim(),
        },
      },
    });

    if (existing) {
      throwApiError(
        ConflictException,
        'CONNECTION_ALREADY_EXISTS',
        'A connection with this family and displayLabel already exists in this scope',
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const connection = await tx.providerConnection.create({
        data: {
          workspaceId,
          environment,
          family: dto.family,
          displayLabel: dto.displayLabel.trim(),
          credentialRef: dto.credentialRef.trim(),
          vendorMerchantId: dto.vendorMerchantId?.trim() || null,
          status: ConnectionStatus.PENDING,
        },
      });

      const operation = await tx.providerOperation.create({
        data: {
          connectionId: connection.id,
          workspaceId,
          environment,
          operationCode: 'CFG_04_CREATE_CONNECTION',
          subjectType: 'PROVIDER_CONNECTION',
          subjectId: connection.id,
          operationKey: `cfg04:${connection.id}`,
          requestHash: this.sha256({
            family: dto.family,
            displayLabel: dto.displayLabel,
            credentialRef: dto.credentialRef,
          }),
          status: OperationStatus.SUCCEEDED,
        },
      });

      await tx.auditEvent.create({
        data: {
          workspaceId,
          environment,
          actorType: 'USER',
          actorId,
          action: 'PROVIDER_CONNECTION_CREATED',
          subjectType: 'PROVIDER_CONNECTION',
          subjectId: connection.id,
          decision: 'ALLOWED',
        },
      });

      return { connection, operation };
    });

    return this.wrap(
      {
        connection: result.connection,
        operationId: result.operation.id,
      },
      environment,
    );
  }

  // CFG-05: Read-only probe for a specific connection
  async verifyConnection(
    workspaceId: string,
    mode: string,
    connectionId: string,
    verifiedBy: string,
  ) {
    const environment = this.parseMode(mode);
    const connection = await this.prisma.providerConnection.findFirst({
      where: { id: connectionId, workspaceId, environment },
    });

    if (!connection) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Provider connection not found');
    }
    if (connection.status === ConnectionStatus.REVOKED) {
      throwApiError(
        ConflictException,
        'CONNECTION_REVOKED',
        'Revoked connections cannot be verified',
      );
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + RECEIPT_TTL_MS);

    const operation = await this.prisma.providerOperation.create({
      data: {
        connectionId: connection.id,
        workspaceId,
        environment,
        operationCode: 'CFG_05_VERIFY_CONNECTION',
        subjectType: 'PROVIDER_CONNECTION',
        subjectId: connection.id,
        operationKey: `cfg05:${connection.id}:${now.getTime()}`,
        requestHash: this.sha256({ connectionId: connection.id, environment }),
        status: OperationStatus.EXECUTING,
      },
    });

    let capabilities: Array<{ capability: CapabilityCode; availability: CapabilityStatus; reason: string }> = [];

    if (connection.family === ProviderFamily.BANKING_V2) {
      capabilities = await this.probeBankingV2Connection(
        connection,
        verifiedBy,
        now,
        expiresAt,
      );
    } else if (connection.family === ProviderFamily.PAYMENT_GATEWAY) {
      capabilities = await this.probePaymentGatewayConnection(
        connection,
        verifiedBy,
        now,
        expiresAt,
      );
    } else if (connection.family === ProviderFamily.BANK_HUB) {
      capabilities = await this.probeBankHubConnection(
        connection,
        verifiedBy,
        now,
        expiresAt,
      );
    } else if (connection.family === ProviderFamily.EINVOICE) {
      capabilities = await this.probeEinvoiceConnection(
        connection,
        verifiedBy,
        now,
        expiresAt,
      );
    } else {
      capabilities = await this.recordBlockedFamily(
        connection,
        verifiedBy,
        now,
      );
    }

    await this.prisma.providerOperation.update({
      where: { id: operation.id },
      data: {
        status: OperationStatus.SUCCEEDED,
        lastHttpStatus: 200,
      },
    });

    return this.wrap(
      {
        connectionId: connection.id,
        operationId: operation.id,
        capabilities,
      },
      environment,
    );
  }

  private async probeBankingV2Connection(
    connection: {
      id: string;
      workspaceId: string;
      environment: EnvironmentMode;
      vendorMerchantId: string | null;
      credentialRef: string;
    },
    verifiedBy: string,
    now: Date,
    expiresAt: Date,
  ) {
    const baseUrl = this.configService
      .get<string>('SEPAY_BASE_URL', 'https://userapi-sandbox.sepay.vn/v2')
      .trim()
      .replace(/\/$/, '');
    this.assertHostMatchesMode(connection.environment, baseUrl);

    const apiToken = this.configService.get<string>('SEPAY_API_TOKEN', '').trim();
    const webhookSecret = this.configService.get<string>('SEPAY_WEBHOOK_SECRET', '').trim();
    const configuredBankAccountId = (
      connection.vendorMerchantId ||
      this.configService.get<string>('SEPAY_BANK_ACCOUNT_ID', '') ||
      this.configService.get<string>('SEPAY_BANK_ACCOUNT_XID', '')
    ).trim();

    let bankReadOk = false;
    let txReadOk = false;
    let activeWebhookMatched = false;
    let rateLimited = false;
    let accounts: Array<Record<string, unknown>> = [];
    let matchedAccount: Record<string, unknown> | null = null;
    let bankReadHash = this.sha256('not-probed');

    if (apiToken) {
      try {
        const accRes = await this.safeFetch(`${baseUrl}/bank-accounts`, {
          headers: { Accept: 'application/json', Authorization: `Bearer ${apiToken}` },
        });
        if (accRes.rateLimited) {
          rateLimited = true;
        } else if (accRes.ok) {
          bankReadOk = true;
          const list = Array.isArray(accRes.json?.data)
            ? (accRes.json?.data as Array<Record<string, unknown>>)
            : Array.isArray(accRes.json)
              ? (accRes.json as unknown as Array<Record<string, unknown>>)
              : [];
          accounts = list;
          bankReadHash = this.sha256({
            status: accRes.status,
            count: list.length,
            keys: list[0] ? Object.keys(list[0]).sort() : [],
          });
          matchedAccount = configuredBankAccountId
            ? list.find((a) => a.id === configuredBankAccountId) ?? null
            : list[0] ?? null;

          // Sync masked ProviderAccount rows (BANK-01/02/03)
          for (const acc of accounts) {
            const vendorAccountId = String(acc.id ?? '');
            if (!vendorAccountId) continue;
            const bankCode = String(acc.bank_short_name ?? acc.bank_code ?? 'UNKNOWN');
            const maskedNumber = this.maskAccountNumber(acc.account_number) ?? '****';
            const accountType = this.mapAccountType(acc.account_type);
            await this.prisma.providerAccount.upsert({
              where: {
                connectionId_vendorAccountId: {
                  connectionId: connection.id,
                  vendorAccountId,
                },
              },
              update: {
                bankCode,
                accountType,
                maskedNumber,
                holderNameMasked: typeof acc.account_holder_name === 'string'
                  ? acc.account_holder_name
                  : null,
                status: AccountStatus.ACTIVE,
                lastSyncedAt: now,
              },
              create: {
                connectionId: connection.id,
                workspaceId: connection.workspaceId,
                environment: connection.environment,
                vendorAccountId,
                bankCode,
                accountType,
                maskedNumber,
                holderNameMasked: typeof acc.account_holder_name === 'string'
                  ? acc.account_holder_name
                  : null,
                status: AccountStatus.ACTIVE,
                lastSyncedAt: now,
              },
            });
          }
        }
      } catch (err) {
        this.logger.warn(
          `Banking v2 /bank-accounts probe failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }

      if (bankReadOk) {
        try {
          const txRes = await this.safeFetch(`${baseUrl}/transactions?limit=1`, {
            headers: { Accept: 'application/json', Authorization: `Bearer ${apiToken}` },
          });
          if (txRes.rateLimited) rateLimited = true;
          else txReadOk = txRes.ok;
        } catch {
          txReadOk = false;
        }

        try {
          const whRes = await this.safeFetch(`${baseUrl}/webhooks`, {
            headers: { Accept: 'application/json', Authorization: `Bearer ${apiToken}` },
          });
          if (whRes.rateLimited) {
            rateLimited = true;
          } else if (whRes.ok) {
            const whList = Array.isArray(whRes.json?.data)
              ? (whRes.json?.data as Array<Record<string, unknown>>)
              : Array.isArray(whRes.json)
                ? (whRes.json as unknown as Array<Record<string, unknown>>)
                : [];
            activeWebhookMatched = whList.some((w) => w.active === true);
          }
        } catch {
          activeWebhookMatched = false;
        }
      }
    }

    await this.prisma.providerConnection.update({
      where: { id: connection.id },
      data: {
        status: rateLimited
          ? ConnectionStatus.DEGRADED
          : bankReadOk
            ? ConnectionStatus.VERIFIED
            : apiToken
              ? ConnectionStatus.DEGRADED
              : ConnectionStatus.PENDING,
        lastVerifiedAt: bankReadOk ? now : null,
      },
    });

    const detectedBankCode =
      (matchedAccount?.bank_short_name as string | undefined) ||
      (matchedAccount?.bank_code as string | undefined) ||
      this.configService.get<string>('SEPAY_BANK_CODE', '').trim() ||
      null;
    const detectedAccountType = this.mapAccountType(matchedAccount?.account_type);
    const detectedAccountRef = this.maskAccountNumber(matchedAccount?.account_number);
    const scopeKey = configuredBankAccountId || 'default';
    const upperBank = (detectedBankCode ?? '').toUpperCase();

    const out: Array<{ capability: CapabilityCode; availability: CapabilityStatus; reason: string }> = [];

    const saveCap = async (
      capability: CapabilityCode,
      availability: CapabilityStatus,
      operation: string,
      source: string,
      reason: string,
    ) => {
      const receipt: G0Receipt = {
        family: ProviderFamily.BANKING_V2,
        capability,
        environment: connection.environment,
        accountType: detectedAccountType,
        bankCode: detectedBankCode,
        accountRef: detectedAccountRef,
        credentialScope: connection.credentialRef,
        source,
        operation,
        actualReceiptRef: `g0:${connection.environment.toLowerCase()}:banking_v2:${capability.toLowerCase()}`,
        actualResponseContractHash: bankReadHash,
        webhookAuthContract: webhookSecret ? 'HMAC-SHA256 / Apikey' : null,
        verifiedAt: now.toISOString(),
        expiresAt: availability === CapabilityStatus.ENABLED ? expiresAt.toISOString() : null,
        verifiedBy,
        limits: null,
        status: availability,
        reason,
      };
      await this.upsertCapabilityRecord({
        connectionId: connection.id,
        workspaceId: connection.workspaceId,
        environment: connection.environment,
        capability,
        accountScopeKey: scopeKey,
        bankCode: detectedBankCode,
        accountType: detectedAccountType,
        accountRef: detectedAccountRef,
        availability,
        receipt,
        reason,
        verifiedAt: now,
        expiresAt: availability === CapabilityStatus.ENABLED ? expiresAt : null,
        verifiedBy,
      });
      out.push({ capability, availability, reason });
    };

    await saveCap(
      CapabilityCode.BANK_ACCOUNT_READ,
      bankReadOk ? CapabilityStatus.ENABLED : CapabilityStatus.UNVERIFIED,
      'GET /v2/bank-accounts',
      'https://developer.sepay.vn/en/sepay-api/v2/gioi-thieu',
      bankReadOk
        ? `Verified read access (${accounts.length} account(s))`
        : rateLimited
          ? 'Rate limited (429) during probe'
          : 'Requires valid SEPAY_API_TOKEN',
    );

    await saveCap(
      CapabilityCode.BANK_TRANSACTION_READ,
      txReadOk ? CapabilityStatus.ENABLED : CapabilityStatus.UNVERIFIED,
      'GET /v2/transactions?limit=1',
      'https://developer.sepay.vn/en/sepay-api/v2/giao-dich/danh-sach',
      txReadOk
        ? 'Verified transaction-read scope via GET /transactions?limit=1'
        : 'Transaction-read probe did not succeed',
    );

    const webhookEnabled = bankReadOk && Boolean(webhookSecret) && activeWebhookMatched;
    await saveCap(
      CapabilityCode.BANK_WEBHOOK,
      webhookEnabled ? CapabilityStatus.ENABLED : CapabilityStatus.UNVERIFIED,
      'POST /webhooks/banking/{binding}',
      'https://developer.sepay.vn/en/sepay-webhooks/tich-hop-webhook',
      webhookEnabled
        ? 'Verified active webhook on SePay with local SEPAY_WEBHOOK_SECRET'
        : 'Requires successful API probe, SEPAY_WEBHOOK_SECRET, and at least one active webhook on SePay',
    );

    const directQrEnabled = bankReadOk && Boolean(detectedBankCode && detectedAccountRef);
    await saveCap(
      CapabilityCode.DIRECT_QR,
      directQrEnabled ? CapabilityStatus.ENABLED : CapabilityStatus.UNVERIFIED,
      'QR_UTILITY',
      'https://developer.sepay.vn/en/tien-ich-khac/tao-qr-code',
      directQrEnabled
        ? 'Verified receiving account and bank code for VietQR'
        : 'Requires verified bank account probe before enabling DIRECT_QR',
    );

    const isBlockedBankForOrderVa =
      upperBank.includes('ACB') ||
      (upperBank.includes('VCB') && detectedAccountType === AccountType.PERSONAL);

    await saveCap(
      CapabilityCode.ORDER_VA,
      isBlockedBankForOrderVa ? CapabilityStatus.BLOCKED : CapabilityStatus.UNVERIFIED,
      'POST /bank-accounts/{ba_xid}/orders',
      'https://developer.sepay.vn/vi/sepay-api/v2/don-hang/tao-don-hang',
      isBlockedBankForOrderVa
        ? 'Blocked: configured bank/account_type does not support Order VA'
        : 'Unverified write capability: requires actual Order VA write smoke receipt (read probe alone never enables ORDER_VA)',
    );

    await saveCap(
      CapabilityCode.BANK_REFUND,
      connection.environment === EnvironmentMode.LIVE &&
        !(upperBank.includes('VIETIN') && detectedAccountType === AccountType.ENTERPRISE)
        ? CapabilityStatus.BLOCKED
        : CapabilityStatus.UNVERIFIED,
      'POST /v2/refunds',
      'https://developer.sepay.vn/en/sepay-api/v2/hoan-tien',
      connection.environment === EnvironmentMode.LIVE
        ? 'Blocked in LIVE unless enabled VietinBank enterprise account'
        : 'Unverified in SANDBOX: requires S10 refund smoke receipt',
    );

    await saveCap(
      CapabilityCode.GENERAL_PAYOUT,
      CapabilityStatus.BLOCKED,
      'N/A',
      'docs/00-master_reference.md#03',
      'Blocked: no verified public general disbursement/chi ho sandbox contract',
    );

    return out;
  }

  private async probePaymentGatewayConnection(
    connection: {
      id: string;
      workspaceId: string;
      environment: EnvironmentMode;
      credentialRef: string;
    },
    verifiedBy: string,
    now: Date,
    expiresAt: Date,
  ) {
    const merchantId = this.configService.get<string>('SEPAY_PG_MERCHANT_ID', '').trim();
    const secretKey = this.configService.get<string>('SEPAY_PG_SECRET_KEY', '').trim();
    const pgBase =
      connection.environment === EnvironmentMode.LIVE
        ? 'https://pgapi.sepay.vn/v1'
        : 'https://pgapi-sandbox.sepay.vn/v1';

    let pgReadOk = false;
    let pgHash = this.sha256('pg-unprobed');

    if (merchantId && secretKey) {
      try {
        const auth = Buffer.from(`${merchantId}:${secretKey}`).toString('base64');
        const res = await this.safeFetch(`${pgBase}/order?per_page=1`, {
          headers: { Accept: 'application/json', Authorization: `Basic ${auth}` },
        });
        pgReadOk = res.ok;
        pgHash = this.sha256({ status: res.status, ok: res.ok });
      } catch {
        pgReadOk = false;
      }
    }

    await this.prisma.providerConnection.update({
      where: { id: connection.id },
      data: {
        status: pgReadOk
          ? ConnectionStatus.VERIFIED
          : merchantId
            ? ConnectionStatus.DEGRADED
            : ConnectionStatus.PENDING,
        lastVerifiedAt: pgReadOk ? now : null,
      },
    });

    const cardEnabled =
      this.configService.get<string>('SEPAY_PG_CARD_ENABLED', 'false').trim().toLowerCase() ===
      'true';

    const caps: Array<{
      cap: CapabilityCode;
      status: CapabilityStatus;
      op: string;
      reason: string;
    }> = [
      {
        cap: CapabilityCode.PG_ORDER_READ,
        status: pgReadOk ? CapabilityStatus.ENABLED : CapabilityStatus.UNVERIFIED,
        op: 'GET /order?per_page=1',
        reason: pgReadOk
          ? 'Verified PG order read access'
          : 'Requires valid SEPAY_PG_MERCHANT_ID and SEPAY_PG_SECRET_KEY',
      },
      {
        cap: CapabilityCode.PG_BANK_TRANSFER,
        status: CapabilityStatus.UNVERIFIED,
        op: 'POST /v1/checkout/init',
        reason: 'Requires hosted checkout smoke + IPN receipt',
      },
      {
        cap: CapabilityCode.PG_NAPAS,
        status: CapabilityStatus.UNVERIFIED,
        op: 'POST /v1/checkout/init',
        reason: 'Requires hosted checkout NAPAS smoke + IPN receipt',
      },
      {
        cap: CapabilityCode.PG_CARD,
        status: cardEnabled ? CapabilityStatus.UNVERIFIED : CapabilityStatus.BLOCKED,
        op: 'POST /v1/checkout/init',
        reason: cardEnabled
          ? 'Requires official sandbox card checkout receipt'
          : 'Blocked: PG_CARD disabled until official card contract is verified',
      },
    ];

    const out: Array<{ capability: CapabilityCode; availability: CapabilityStatus; reason: string }> = [];
    for (const item of caps) {
      const receipt: G0Receipt = {
        family: ProviderFamily.PAYMENT_GATEWAY,
        capability: item.cap,
        environment: connection.environment,
        accountType: AccountType.UNKNOWN,
        bankCode: null,
        accountRef: null,
        credentialScope: connection.credentialRef,
        source: 'https://developer.sepay.vn/en/cong-thanh-toan/gioi-thieu',
        operation: item.op,
        actualReceiptRef: `g0:${connection.environment.toLowerCase()}:pg:${item.cap.toLowerCase()}`,
        actualResponseContractHash: pgHash,
        webhookAuthContract: 'X-Secret-Key',
        verifiedAt: now.toISOString(),
        expiresAt: item.status === CapabilityStatus.ENABLED ? expiresAt.toISOString() : null,
        verifiedBy,
        limits: null,
        status: item.status,
        reason: item.reason,
      };
      await this.upsertCapabilityRecord({
        connectionId: connection.id,
        workspaceId: connection.workspaceId,
        environment: connection.environment,
        capability: item.cap,
        accountScopeKey: 'default',
        bankCode: null,
        accountType: AccountType.UNKNOWN,
        accountRef: null,
        availability: item.status,
        receipt,
        reason: item.reason,
        verifiedAt: now,
        expiresAt: item.status === CapabilityStatus.ENABLED ? expiresAt : null,
        verifiedBy,
      });
      out.push({ capability: item.cap, availability: item.status, reason: item.reason });
    }
    return out;
  }

  private async probeBankHubConnection(
    connection: {
      id: string;
      workspaceId: string;
      environment: EnvironmentMode;
      credentialRef: string;
    },
    verifiedBy: string,
    now: Date,
    expiresAt: Date,
  ) {
    const clientId = this.configService.get<string>('SEPAY_BANKHUB_CLIENT_ID', '').trim();
    const clientSecret = this.configService.get<string>('SEPAY_BANKHUB_CLIENT_SECRET', '').trim();
    const hubBase =
      connection.environment === EnvironmentMode.LIVE
        ? 'https://bankhub-api.sepay.vn/v1'
        : 'https://bankhub-api-sandbox.sepay.vn/v1';

    let companyReadOk = false;
    let hash = this.sha256('bankhub-unprobed');

    if (clientId && clientSecret) {
      try {
        const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
        const tokenRes = await this.safeFetch(`${hubBase}/token`, {
          method: 'POST',
          headers: { Accept: 'application/json', Authorization: `Basic ${auth}` },
        });
        const accessToken =
          typeof tokenRes.json?.access_token === 'string'
            ? tokenRes.json.access_token
            : null;
        if (tokenRes.ok && accessToken) {
          const compRes = await this.safeFetch(`${hubBase}/company`, {
            headers: { Accept: 'application/json', Authorization: `Bearer ${accessToken}` },
          });
          companyReadOk = compRes.ok;
          hash = this.sha256({ status: compRes.status, ok: compRes.ok });
        }
      } catch {
        companyReadOk = false;
      }
    }

    await this.prisma.providerConnection.update({
      where: { id: connection.id },
      data: {
        status: companyReadOk
          ? ConnectionStatus.VERIFIED
          : clientId
            ? ConnectionStatus.DEGRADED
            : ConnectionStatus.PENDING,
        lastVerifiedAt: companyReadOk ? now : null,
      },
    });

    const caps: Array<{ cap: CapabilityCode; status: CapabilityStatus; op: string; reason: string }> = [
      {
        cap: CapabilityCode.HUB_COMPANY,
        status: companyReadOk ? CapabilityStatus.ENABLED : CapabilityStatus.UNVERIFIED,
        op: 'GET /company',
        reason: companyReadOk ? 'Verified Bank Hub company access' : 'Requires Bank Hub partner credentials',
      },
      {
        cap: CapabilityCode.HUB_LINK,
        status: CapabilityStatus.UNVERIFIED,
        op: 'POST /link-token/create',
        reason: 'Requires hosted link smoke receipt',
      },
      {
        cap: CapabilityCode.HUB_TRANSACTION_READ,
        status: CapabilityStatus.UNVERIFIED,
        op: 'GET /transaction',
        reason: 'Requires linked Bank Hub account smoke receipt',
      },
      {
        cap: CapabilityCode.HUB_SANDBOX_SIMULATE,
        status:
          connection.environment === EnvironmentMode.LIVE
            ? CapabilityStatus.BLOCKED
            : CapabilityStatus.UNVERIFIED,
        op: 'POST /v1/transaction/create',
        reason:
          connection.environment === EnvironmentMode.LIVE
            ? 'Blocked in LIVE: simulator is sandbox-only'
            : 'Requires Bank Hub sandbox simulator smoke receipt',
      },
    ];

    const out: Array<{ capability: CapabilityCode; availability: CapabilityStatus; reason: string }> = [];
    for (const item of caps) {
      const receipt: G0Receipt = {
        family: ProviderFamily.BANK_HUB,
        capability: item.cap,
        environment: connection.environment,
        accountType: AccountType.UNKNOWN,
        bankCode: null,
        accountRef: null,
        credentialScope: connection.credentialRef,
        source: 'https://developer.sepay.vn/en/bankhub/api/tong-quan-api',
        operation: item.op,
        actualReceiptRef: `g0:${connection.environment.toLowerCase()}:hub:${item.cap.toLowerCase()}`,
        actualResponseContractHash: hash,
        webhookAuthContract: null,
        verifiedAt: now.toISOString(),
        expiresAt: item.status === CapabilityStatus.ENABLED ? expiresAt.toISOString() : null,
        verifiedBy,
        limits: null,
        status: item.status,
        reason: item.reason,
      };
      await this.upsertCapabilityRecord({
        connectionId: connection.id,
        workspaceId: connection.workspaceId,
        environment: connection.environment,
        capability: item.cap,
        accountScopeKey: 'default',
        bankCode: null,
        accountType: AccountType.UNKNOWN,
        accountRef: null,
        availability: item.status,
        receipt,
        reason: item.reason,
        verifiedAt: now,
        expiresAt: item.status === CapabilityStatus.ENABLED ? expiresAt : null,
        verifiedBy,
      });
      out.push({ capability: item.cap, availability: item.status, reason: item.reason });
    }
    return out;
  }

  private async probeEinvoiceConnection(
    connection: {
      id: string;
      workspaceId: string;
      environment: EnvironmentMode;
      credentialRef: string;
    },
    verifiedBy: string,
    now: Date,
    expiresAt: Date,
  ) {
    const clientId = this.configService.get<string>('SEPAY_EINVOICE_CLIENT_ID', '').trim();
    const clientSecret = this.configService.get<string>('SEPAY_EINVOICE_CLIENT_SECRET', '').trim();
    const einvBase =
      connection.environment === EnvironmentMode.LIVE
        ? 'https://einvoice-api.sepay.vn/v1'
        : 'https://einvoice-api-sandbox.sepay.vn/v1';

    let discoveryOk = false;
    let hash = this.sha256('einvoice-unprobed');

    if (clientId && clientSecret) {
      try {
        const tokenRes = await this.safeFetch(`${einvBase}/token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ client_id: clientId, client_secret: clientSecret }),
        });
        const accessToken =
          typeof tokenRes.json?.access_token === 'string'
            ? tokenRes.json.access_token
            : null;
        if (tokenRes.ok && accessToken) {
          const accRes = await this.safeFetch(`${einvBase}/accounts`, {
            headers: { Accept: 'application/json', Authorization: `Bearer ${accessToken}` },
          });
          discoveryOk = accRes.ok;
          hash = this.sha256({ status: accRes.status, ok: accRes.ok });
        }
      } catch {
        discoveryOk = false;
      }
    }

    await this.prisma.providerConnection.update({
      where: { id: connection.id },
      data: {
        status: discoveryOk
          ? ConnectionStatus.VERIFIED
          : clientId
            ? ConnectionStatus.DEGRADED
            : ConnectionStatus.PENDING,
        lastVerifiedAt: discoveryOk ? now : null,
      },
    });

    const caps: Array<{ cap: CapabilityCode; status: CapabilityStatus; op: string; reason: string }> = [
      {
        cap: CapabilityCode.INVOICE_DISCOVERY,
        status: discoveryOk ? CapabilityStatus.ENABLED : CapabilityStatus.UNVERIFIED,
        op: 'GET /v1/accounts',
        reason: discoveryOk ? 'Verified eInvoice provider discovery' : 'Requires eInvoice client credentials',
      },
      {
        cap: CapabilityCode.INVOICE_ISSUE,
        status: CapabilityStatus.UNVERIFIED,
        op: 'POST /invoices/create',
        reason: 'Requires eInvoice draft/issue smoke receipt',
      },
    ];

    const out: Array<{ capability: CapabilityCode; availability: CapabilityStatus; reason: string }> = [];
    for (const item of caps) {
      const receipt: G0Receipt = {
        family: ProviderFamily.EINVOICE,
        capability: item.cap,
        environment: connection.environment,
        accountType: AccountType.UNKNOWN,
        bankCode: null,
        accountRef: null,
        credentialScope: connection.credentialRef,
        source: 'https://developer.sepay.vn/en/einvoice-api/v1/tong-quan',
        operation: item.op,
        actualReceiptRef: `g0:${connection.environment.toLowerCase()}:einvoice:${item.cap.toLowerCase()}`,
        actualResponseContractHash: hash,
        webhookAuthContract: null,
        verifiedAt: now.toISOString(),
        expiresAt: item.status === CapabilityStatus.ENABLED ? expiresAt.toISOString() : null,
        verifiedBy,
        limits: null,
        status: item.status,
        reason: item.reason,
      };
      await this.upsertCapabilityRecord({
        connectionId: connection.id,
        workspaceId: connection.workspaceId,
        environment: connection.environment,
        capability: item.cap,
        accountScopeKey: 'default',
        bankCode: null,
        accountType: AccountType.UNKNOWN,
        accountRef: null,
        availability: item.status,
        receipt,
        reason: item.reason,
        verifiedAt: now,
        expiresAt: item.status === CapabilityStatus.ENABLED ? expiresAt : null,
        verifiedBy,
      });
      out.push({ capability: item.cap, availability: item.status, reason: item.reason });
    }
    return out;
  }

  private async recordBlockedFamily(
    connection: {
      id: string;
      workspaceId: string;
      environment: EnvironmentMode;
      family: ProviderFamily;
    },
    verifiedBy: string,
    now: Date,
  ) {
    const defaults = BLOCKED_CAPABILITY_DEFAULTS.filter(
      (b) => b.family === connection.family,
    );
    const out: Array<{ capability: CapabilityCode; availability: CapabilityStatus; reason: string }> = [];
    for (const item of defaults) {
      const receipt: G0Receipt = {
        family: item.family,
        capability: item.capability,
        environment: connection.environment,
        accountType: AccountType.UNKNOWN,
        bankCode: null,
        accountRef: null,
        credentialScope: 'NONE',
        source: item.source,
        operation: 'N/A',
        actualReceiptRef: `g0:${connection.environment.toLowerCase()}:blocked:${item.capability.toLowerCase()}`,
        actualResponseContractHash: this.sha256(item.reason),
        webhookAuthContract: null,
        verifiedAt: now.toISOString(),
        expiresAt: null,
        verifiedBy,
        limits: null,
        status: CapabilityStatus.BLOCKED,
        reason: item.reason,
      };
      await this.upsertCapabilityRecord({
        connectionId: connection.id,
        workspaceId: connection.workspaceId,
        environment: connection.environment,
        capability: item.capability,
        accountScopeKey: 'default',
        bankCode: null,
        accountType: AccountType.UNKNOWN,
        accountRef: null,
        availability: CapabilityStatus.BLOCKED,
        receipt,
        reason: item.reason,
        verifiedAt: now,
        expiresAt: null,
        verifiedBy,
      });
      out.push({
        capability: item.capability,
        availability: CapabilityStatus.BLOCKED,
        reason: item.reason,
      });
    }
    return out;
  }

  // CFG-06: Revoke provider connection (UC009)
  async revokeConnection(
    workspaceId: string,
    mode: string,
    connectionId: string,
    actorId: string,
  ) {
    const environment = this.parseMode(mode);
    const connection = await this.prisma.providerConnection.findFirst({
      where: { id: connectionId, workspaceId, environment },
    });

    if (!connection) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Provider connection not found');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.providerConnection.update({
        where: { id: connection.id },
        data: { status: ConnectionStatus.REVOKED },
      });

      await tx.providerCapability.updateMany({
        where: { connectionId: connection.id },
        data: {
          availability: CapabilityStatus.BLOCKED,
          reason: 'Connection revoked by workspace owner',
        },
      });

      await tx.auditEvent.create({
        data: {
          workspaceId,
          environment,
          actorType: 'USER',
          actorId,
          action: 'PROVIDER_CONNECTION_REVOKED',
          subjectType: 'PROVIDER_CONNECTION',
          subjectId: connection.id,
          decision: 'ALLOWED',
        },
      });

      return saved;
    });

    return this.wrap({ connection: updated }, environment);
  }

  // CFG-07: List capabilities for workspace & mode
  async listCapabilities(workspaceId: string, mode: string) {
    const environment = this.parseMode(mode);
    const items = await this.prisma.providerCapability.findMany({
      where: { workspaceId, environment },
      orderBy: [{ capability: 'asc' }],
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
    return this.wrap({ items }, environment);
  }

  // BANK-01 & BANK-03: Masked provider bank accounts
  async listBankAccounts(workspaceId: string, mode: string) {
    const environment = this.parseMode(mode);
    const items = await this.prisma.providerAccount.findMany({
      where: { workspaceId, environment },
      orderBy: { createdAt: 'asc' },
    });
    return this.wrap({ items }, environment);
  }

  async getBankAccount(workspaceId: string, mode: string, accountId: string) {
    const environment = this.parseMode(mode);
    const account = await this.prisma.providerAccount.findFirst({
      where: { id: accountId, workspaceId, environment },
    });
    if (!account) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Bank account not found');
    }
    return this.wrap({ account }, environment);
  }

  // BANK-06: Discover VCB terminals or Sacombank prefixes
  async getBankAccountVaOptions(
    workspaceId: string,
    mode: string,
    accountId: string,
  ) {
    const environment = this.parseMode(mode);
    const account = await this.prisma.providerAccount.findFirst({
      where: { id: accountId, workspaceId, environment },
    });
    if (!account) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Bank account not found');
    }

    const baseUrl = this.configService
      .get<string>('SEPAY_BASE_URL', 'https://userapi-sandbox.sepay.vn/v2')
      .trim()
      .replace(/\/$/, '');
    this.assertHostMatchesMode(environment, baseUrl);
    const apiToken = this.configService.get<string>('SEPAY_API_TOKEN', '').trim();
    const upperBank = account.bankCode.toUpperCase();

    if (!apiToken) {
      return this.wrap(
        {
          accountId: account.id,
          bankCode: account.bankCode,
          accountType: account.accountType,
          options: [],
          note: 'SEPAY_API_TOKEN not configured',
        },
        environment,
      );
    }

    let endpointPath: string | null = null;
    if (upperBank.includes('VCB') || upperBank.includes('VIETCOMBANK')) {
      endpointPath = `/bank-accounts/${account.vendorAccountId}/terminals`;
    } else if (upperBank.includes('STB') || upperBank.includes('SACOMBANK')) {
      endpointPath = `/bank-accounts/${account.vendorAccountId}/prefixes`;
    }

    if (!endpointPath) {
      return this.wrap(
        {
          accountId: account.id,
          bankCode: account.bankCode,
          accountType: account.accountType,
          options: [],
          note: 'Bank does not require terminal or prefix lookup',
        },
        environment,
      );
    }

    const res = await this.safeFetch(`${baseUrl}${endpointPath}`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${apiToken}` },
    });

    return this.wrap(
      {
        accountId: account.id,
        bankCode: account.bankCode,
        accountType: account.accountType,
        endpoint: endpointPath,
        httpStatus: res.status,
        options: res.ok ? res.json?.data ?? res.json ?? [] : [],
      },
      environment,
    );
  }

  // Runtime guard helper used by GatewayService / PaymentsService
  async isCapabilityEnabled(
    capability: CapabilityCode,
    environment: EnvironmentMode,
    workspaceId: string,
  ): Promise<boolean> {
    const now = new Date();
    const record = await this.prisma.providerCapability.findFirst({
      where: {
        workspaceId,
        environment,
        capability,
        availability: CapabilityStatus.ENABLED,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { id: true },
    });
    return Boolean(record);
  }
}
