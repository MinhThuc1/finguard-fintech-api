import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  CapabilityCode,
  EnvironmentMode,
  IntentStatus,
  PaymentRail,
  Prisma,
  ProviderFamily,
  WebhookInboxStatus,
} from '@prisma/client';
import * as crypto from 'crypto';
import { throwApiError } from '../common/api-error';
import { PrismaService } from '../database/prisma.service';
import { ProviderCapabilitiesService } from '../provider-capabilities/provider-capabilities.service';
import { CreateGatewayIntentDto } from './dto/gateway.dto';
import { GatewayAdapter } from './gateway.adapter';

const ACTIVE_INTENT_STATUSES: IntentStatus[] = [
  IntentStatus.CREATED,
  IntentStatus.PROVISIONING,
  IntentStatus.READY,
  IntentStatus.AWAITING_CONFIRMATION,
];

@Injectable()
export class GatewayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gatewayAdapter: GatewayAdapter,
    @Optional()
    private readonly capabilitiesService?: ProviderCapabilitiesService,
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

  private sha256(value: string): string {
    return crypto.createHash('sha256').update(value).digest('hex');
  }

  private formatIntent(intent: {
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
    amountVnd: bigint;
    currency: string;
    description: string | null;
    expiresAt: Date | null;
    checkoutExpiresAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: intent.id,
      workspaceId: intent.workspaceId,
      environment: intent.environment,
      orderId: intent.orderId,
      rail: intent.rail,
      attemptNo: intent.attemptNo,
      requestCode: intent.requestCode,
      invoiceNumber: intent.invoiceNumber,
      providerOrderId: intent.providerOrderId,
      status: intent.status,
      amountVnd: intent.amountVnd.toString(),
      currency: intent.currency,
      description: intent.description,
      expiresAt: intent.expiresAt?.toISOString() ?? null,
      checkoutExpiresAt: intent.checkoutExpiresAt?.toISOString() ?? null,
      createdAt: intent.createdAt.toISOString(),
      updatedAt: intent.updatedAt.toISOString(),
    };
  }

  // COL-01: Create payment intent for hosted gateway
  async createPaymentIntent(
    workspaceId: string,
    mode: string,
    userId: string,
    dto: CreateGatewayIntentDto,
  ) {
    const environment = this.parseMode(mode);
    const amountVnd = BigInt(dto.amountVnd);

    // Ensure process env matches route mode before creating intent
    this.gatewayAdapter.getClient(environment);

    const enforceCaps =
      environment === EnvironmentMode.LIVE ||
      process.env.ENFORCE_PROVIDER_CAPABILITIES === 'true';
    if (enforceCaps && this.capabilitiesService) {
      const capabilityMap: Partial<Record<PaymentRail, CapabilityCode>> = {
        [PaymentRail.PG_BANK_TRANSFER]: CapabilityCode.PG_BANK_TRANSFER,
        [PaymentRail.PG_NAPAS]: CapabilityCode.PG_NAPAS,
        [PaymentRail.PG_CARD]: CapabilityCode.PG_CARD,
      };
      const requiredCap = capabilityMap[dto.rail];
      if (requiredCap) {
        const enabled = await this.capabilitiesService.isCapabilityEnabled(
          requiredCap,
          environment,
          workspaceId,
        );
        if (!enabled) {
          throwApiError(
            ForbiddenException,
            'CAPABILITY_NOT_ENABLED',
            `Capability ${requiredCap} is not enabled or has expired in ${environment}`,
          );
        }
      }
    }

    const existingReplay = await this.prisma.gatewayPaymentIntent.findUnique({
      where: {
        workspaceId_environment_idempotencyKey: {
          workspaceId,
          environment,
          idempotencyKey: dto.idempotencyKey,
        },
      },
    });

    if (existingReplay) {
      const matches =
        existingReplay.orderId === dto.orderId &&
        existingReplay.rail === dto.rail &&
        existingReplay.amountVnd === amountVnd;

      if (!matches) {
        throwApiError(
          ConflictException,
          'IDEMPOTENCY_KEY_CONFLICT',
          'Idempotency key was already used with a different payment intent payload',
        );
      }

      return {
        ...this.wrap({ intent: this.formatIntent(existingReplay) }, environment),
        idempotentReplay: true,
      };
    }

    const activeExisting = await this.prisma.gatewayPaymentIntent.findFirst({
      where: {
        workspaceId,
        environment,
        orderId: dto.orderId,
        status: { in: ACTIVE_INTENT_STATUSES },
      },
      select: { id: true, status: true },
    });

    if (activeExisting) {
      throwApiError(
        ConflictException,
        'ACTIVE_INTENT_EXISTS',
        'An active payment intent already exists for this order',
        { existingIntentId: activeExisting.id, status: activeExisting.status },
      );
    }

    const previousAttempts = await this.prisma.gatewayPaymentIntent.count({
      where: { orderId: dto.orderId },
    });

    const randomHex = crypto.randomBytes(4).toString('hex').toUpperCase();
    const requestCode = `REQ-${Date.now()}-${randomHex}`;
    const invoiceNumber = `FGPG${new Date().toISOString().slice(0, 10).replace(/-/g, '')}${randomHex}`;
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    const intent = await this.prisma.gatewayPaymentIntent.create({
      data: {
        workspaceId,
        environment,
        orderId: dto.orderId,
        rail: dto.rail,
        attemptNo: previousAttempts + 1,
        requestCode,
        invoiceNumber,
        status: IntentStatus.READY,
        amountVnd,
        currency: 'VND',
        description: dto.description?.trim() || `FlowGuard order ${invoiceNumber}`,
        expiresAt,
        idempotencyKey: dto.idempotencyKey,
        requestedBy: userId,
      },
    });

    return {
      ...this.wrap({ intent: this.formatIntent(intent) }, environment),
      idempotentReplay: false,
    };
  }

  // COL-02: Get scoped payment intent
  async getPaymentIntent(workspaceId: string, mode: string, intentId: string) {
    const environment = this.parseMode(mode);
    const intent = await this.prisma.gatewayPaymentIntent.findFirst({
      where: { id: intentId, workspaceId, environment },
    });
    if (!intent) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Payment intent not found');
    }
    return this.wrap({ intent: this.formatIntent(intent) }, environment);
  }

  // COL-03: Generate public checkout token
  async createCheckoutLink(
    workspaceId: string,
    mode: string,
    actorId: string,
    intentId: string,
  ) {
    const environment = this.parseMode(mode);
    const intent = await this.prisma.gatewayPaymentIntent.findFirst({
      where: { id: intentId, workspaceId, environment },
    });

    if (!intent) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Payment intent not found');
    }
    if (intent.status !== IntentStatus.READY) {
      throwApiError(
        ConflictException,
        'INTENT_NOT_READY',
        `Cannot issue checkout link for intent in status ${intent.status}`,
      );
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = this.sha256(rawToken);
    const checkoutExpiresAt =
      intent.expiresAt ?? new Date(Date.now() + 15 * 60 * 1000);

    await this.prisma.$transaction(async (tx) => {
      await tx.gatewayPaymentIntent.update({
        where: { id: intent.id },
        data: {
          checkoutTokenHash: tokenHash,
          checkoutExpiresAt,
        },
      });

      await tx.auditEvent.create({
        data: {
          workspaceId,
          environment,
          actorType: 'USER',
          actorId,
          action: 'CHECKOUT_LINK_ISSUED',
          subjectType: 'PAYMENT_INTENT',
          subjectId: intent.id,
          decision: 'ALLOWED',
        },
      });
    });

    return this.wrap(
      {
        checkoutToken: rawToken,
        checkoutPath: `/api/v1/checkout/${rawToken}`,
        expiresAt: checkoutExpiresAt.toISOString(),
      },
      environment,
    );
  }

  // COL-04: Cancel unpaid gateway payment intent (MF-14)
  async cancelPaymentIntent(
    workspaceId: string,
    mode: string,
    actorId: string,
    intentId: string,
  ) {
    const environment = this.parseMode(mode);
    const intent = await this.prisma.gatewayPaymentIntent.findFirst({
      where: { id: intentId, workspaceId, environment },
    });

    if (!intent) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Payment intent not found');
    }
    if (intent.status === IntentStatus.CONFIRMED) {
      throwApiError(
        ConflictException,
        'INTENT_ALREADY_CONFIRMED',
        'Confirmed payment intents cannot be cancelled',
      );
    }
    if (intent.status === IntentStatus.CANCELLED) {
      return this.wrap({ intent: this.formatIntent(intent) }, environment);
    }

    if (intent.status === IntentStatus.AWAITING_CONFIRMATION) {
      await this.gatewayAdapter.cancelOrder(environment, intent.invoiceNumber);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.gatewayPaymentIntent.update({
        where: { id: intent.id },
        data: { status: IntentStatus.CANCELLED },
      });

      await tx.auditEvent.create({
        data: {
          workspaceId,
          environment,
          actorType: 'USER',
          actorId,
          action: 'PAYMENT_INTENT_CANCELLED',
          subjectType: 'PAYMENT_INTENT',
          subjectId: intent.id,
          decision: 'ALLOWED',
        },
      });

      return saved;
    });

    return this.wrap({ intent: this.formatIntent(updated) }, environment);
  }

  // COL-08: Authoritative refresh from SePay Gateway API
  async refreshPaymentIntent(
    workspaceId: string,
    mode: string,
    intentId: string,
  ) {
    const environment = this.parseMode(mode);
    const intent = await this.prisma.gatewayPaymentIntent.findFirst({
      where: { id: intentId, workspaceId, environment },
    });

    if (!intent) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Payment intent not found');
    }

    const upstream = await this.gatewayAdapter.retrieveOrder(
      environment,
      intent.invoiceNumber,
    );
    const orderData = (upstream.data ?? upstream) as Record<string, unknown>;
    const rawStatus = String(
      orderData.order_status ?? orderData.status ?? '',
    ).toUpperCase();

    let nextStatus = intent.status;
    if (rawStatus === 'CAPTURED' || rawStatus === 'PAID') {
      nextStatus = IntentStatus.CONFIRMED;
    } else if (rawStatus === 'CANCELLED') {
      nextStatus = IntentStatus.CANCELLED;
    }

    const updated = await this.prisma.gatewayPaymentIntent.update({
      where: { id: intent.id },
      data: {
        status: nextStatus,
        providerOrderId:
          typeof orderData.id === 'string'
            ? orderData.id
            : intent.providerOrderId,
        providerSnapshot: orderData as Prisma.InputJsonValue,
      },
    });

    return this.wrap({ intent: this.formatIntent(updated) }, environment);
  }

  // PUB-01 / PUB-02: Public checkout display & status
  async getPublicCheckout(token: string) {
    const tokenHash = this.sha256(token.trim());
    const intent = await this.prisma.gatewayPaymentIntent.findUnique({
      where: { checkoutTokenHash: tokenHash },
    });

    if (!intent) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Checkout session not found');
    }

    const now = new Date();
    let currentStatus = intent.status;
    if (
      (currentStatus === IntentStatus.READY ||
        currentStatus === IntentStatus.CREATED) &&
      intent.checkoutExpiresAt &&
      intent.checkoutExpiresAt <= now
    ) {
      const expired = await this.prisma.gatewayPaymentIntent.update({
        where: { id: intent.id },
        data: { status: IntentStatus.EXPIRED },
      });
      currentStatus = expired.status;
    }

    return this.wrap(
      {
        invoiceNumber: intent.invoiceNumber,
        rail: intent.rail,
        amountVnd: intent.amountVnd.toString(),
        currency: intent.currency,
        description: intent.description,
        status: currentStatus,
        expiresAt: intent.checkoutExpiresAt?.toISOString() ?? null,
      },
      intent.environment,
    );
  }

  // PUB-03: Generate signed hosted checkout form POST fields
  async startPublicCheckout(token: string) {
    const tokenHash = this.sha256(token.trim());
    const intent = await this.prisma.gatewayPaymentIntent.findUnique({
      where: { checkoutTokenHash: tokenHash },
    });

    if (!intent) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Checkout session not found');
    }

    const now = new Date();
    if (intent.checkoutExpiresAt && intent.checkoutExpiresAt <= now) {
      await this.prisma.gatewayPaymentIntent.update({
        where: { id: intent.id },
        data: { status: IntentStatus.EXPIRED },
      });
      throwApiError(
        ConflictException,
        'CHECKOUT_EXPIRED',
        'Checkout session has expired',
      );
    }

    if (
      intent.status !== IntentStatus.READY &&
      intent.status !== IntentStatus.AWAITING_CONFIRMATION
    ) {
      throwApiError(
        ConflictException,
        'CHECKOUT_NOT_STARTABLE',
        `Cannot start checkout in status ${intent.status}`,
      );
    }

    const form = this.gatewayAdapter.buildHostedCheckoutForm({
      environment: intent.environment,
      rail: intent.rail,
      invoiceNumber: intent.invoiceNumber,
      amountVnd: intent.amountVnd,
      description: intent.description || `FlowGuard order ${intent.invoiceNumber}`,
      checkoutToken: token.trim(),
    });

    await this.prisma.gatewayPaymentIntent.update({
      where: { id: intent.id },
      data: { status: IntentStatus.AWAITING_CONFIRMATION },
    });

    return this.wrap(form, intent.environment);
  }

  // WH-02: Gateway IPN receiver
  async handleGatewayIpn(
    binding: string,
    headers: Record<string, string | string[] | undefined>,
    rawBody: Buffer | undefined,
    payload: Record<string, unknown>,
  ) {
    if (!this.gatewayAdapter.verifyIpnSecret(headers)) {
      throwApiError(
        UnauthorizedException,
        'INVALID_IPN_SECRET',
        'Invalid or missing SePay PG X-Secret-Key',
      );
    }

    const notificationType = String(payload.notification_type ?? 'UNKNOWN').toUpperCase();
    const orderObj =
      payload.order && typeof payload.order === 'object'
        ? (payload.order as Record<string, unknown>)
        : {};
    const txObj =
      payload.transaction && typeof payload.transaction === 'object'
        ? (payload.transaction as Record<string, unknown>)
        : {};

    const invoiceNumber = String(
      orderObj.order_invoice_number ?? payload.order_invoice_number ?? '',
    ).trim();
    const providerOrderId =
      typeof orderObj.id === 'string' ? orderObj.id : null;
    const eventKey = String(
      txObj.id ??
        payload.id ??
        `${notificationType}:${invoiceNumber}:${String(payload.timestamp ?? '')}`,
    ).trim();

    if (!eventKey) {
      throwApiError(
        BadRequestException,
        'INVALID_IPN_PAYLOAD',
        'Gateway IPN payload missing event identifier',
      );
    }

    const payloadHash = this.sha256(
      rawBody ? rawBody.toString('utf8') : JSON.stringify(payload),
    );
    const connectionId = `pg:${binding}`;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existingInbox = await tx.webhookInbox.findUnique({
          where: {
            connectionId_eventKey: { connectionId, eventKey },
          },
          select: { id: true },
        });

        if (existingInbox) {
          return { success: true, status: 'duplicate_ignored' };
        }

        const inbox = await tx.webhookInbox.create({
          data: {
            connectionId,
            family: ProviderFamily.PAYMENT_GATEWAY,
            eventKey,
            authResult: 'VERIFIED',
            payloadHash,
            payloadJson: payload as Prisma.InputJsonValue,
            state: WebhookInboxStatus.VERIFIED,
            attemptCount: 1,
          },
        });

        if (!invoiceNumber) {
          await tx.webhookInbox.update({
            where: { id: inbox.id },
            data: { state: WebhookInboxStatus.PROCESSED },
          });
          return { success: true, status: 'retained_no_invoice' };
        }

        const intent = await tx.gatewayPaymentIntent.findFirst({
          where: { invoiceNumber },
        });

        if (!intent) {
          await tx.webhookInbox.update({
            where: { id: inbox.id },
            data: { state: WebhookInboxStatus.PROCESSED },
          });
          return { success: true, status: 'retained_unknown_order' };
        }

        const rawAmount = orderObj.order_amount ?? payload.order_amount;
        if (rawAmount !== undefined && rawAmount !== null) {
          const parsedAmount = BigInt(Math.round(Number(rawAmount)));
          if (parsedAmount !== intent.amountVnd) {
            throwApiError(
              UnprocessableEntityException,
              'AMOUNT_MISMATCH',
              'IPN order_amount does not match GatewayPaymentIntent amountVnd',
            );
          }
        }

        if (notificationType === 'ORDER_PAID') {
          await tx.gatewayPaymentIntent.update({
            where: { id: intent.id },
            data: {
              status: IntentStatus.CONFIRMED,
              providerOrderId: providerOrderId ?? intent.providerOrderId,
              providerSnapshot: payload as Prisma.InputJsonValue,
            },
          });
        } else if (
          notificationType === 'TRANSACTION_VOID' ||
          notificationType === 'ORDER_CANCELLED'
        ) {
          await tx.gatewayPaymentIntent.update({
            where: { id: intent.id },
            data: {
              status: IntentStatus.CANCELLED,
              providerOrderId: providerOrderId ?? intent.providerOrderId,
              providerSnapshot: payload as Prisma.InputJsonValue,
            },
          });
        }

        await tx.webhookInbox.update({
          where: { id: inbox.id },
          data: { state: WebhookInboxStatus.PROCESSED },
        });

        return {
          success: true,
          status: 'processed',
          intentId: intent.id,
          notificationType,
        };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return { success: true, status: 'duplicate_ignored' };
      }
      throw error;
    }
  }
}
