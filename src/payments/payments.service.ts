import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Payment,
  PaymentStatus,
  Prisma,
  WalletStatus,
  WalletTransactionType,
} from '@prisma/client';
import * as crypto from 'crypto';
import { throwApiError } from '../common/api-error';
import { buildPaginationMeta } from '../common/pagination.dto';
import { getWalletLimitsConfig } from '../common/wallet-limits';
import { PrismaService } from '../database/prisma.service';
import { SepayService } from '../sepay/sepay.service';
import { CreateTopUpDto } from './dto/create-top-up.dto';
import { GetPaymentsQueryDto } from './dto/get-payments-query.dto';

const TOP_UP_EXPIRY_MS = 15 * 60 * 1000;
const MAX_CONCURRENT_PENDING_TOP_UPS = 3;

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly sepayService: SepayService,
  ) {}

  async createTopUp(userId: string, dto: CreateTopUpDto) {
    const amount = BigInt(dto.amount);
    const limits = getWalletLimitsConfig(this.configService);

    if (amount < limits.topUpMin || amount > limits.topUpMax) {
      throwApiError(
        UnprocessableEntityException,
        'AMOUNT_OUT_OF_BOUNDS',
        'Top-up amount is outside allowed limits',
        {
          min: limits.topUpMin.toString(),
          max: limits.topUpMax.toString(),
        },
      );
    }

    const existingByIdempotency = await this.prisma.payment.findUnique({
      where: { idempotencyKey: dto.idempotencyKey },
    });

    if (existingByIdempotency) {
      if (
        existingByIdempotency.userId !== userId ||
        existingByIdempotency.amount !== amount
      ) {
        throwApiError(
          ConflictException,
          'IDEMPOTENCY_KEY_CONFLICT',
          'Idempotency key was already used with different request parameters',
        );
      }

      return {
        payment: this.formatPayment(existingByIdempotency),
        idempotentReplay: true,
      };
    }

    const wallet = await this.prisma.wallet.findUnique({
      where: { userId },
    });

    if (!wallet) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Wallet not found');
    }

    if (wallet.status !== WalletStatus.ACTIVE) {
      throwApiError(
        ForbiddenException,
        'WALLET_FROZEN',
        'Wallet is frozen and cannot receive top-ups',
      );
    }

    const now = new Date();
    await this.expireOverduePaymentsForWallet(wallet.id, now);

    const activePendingCount = await this.prisma.payment.count({
      where: {
        walletId: wallet.id,
        status: { in: [PaymentStatus.CREATED, PaymentStatus.PENDING] },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    });

    if (activePendingCount >= MAX_CONCURRENT_PENDING_TOP_UPS) {
      throwApiError(
        ConflictException,
        'CONCURRENT_PENDING_LIMIT',
        'Too many active pending top-up orders; please complete or cancel an existing order',
      );
    }

    const orderCode = this.generateOrderCode(now);
    const expiresAt = new Date(now.getTime() + TOP_UP_EXPIRY_MS);

    let payment: Payment;
    try {
      payment = await this.prisma.payment.create({
        data: {
          userId,
          walletId: wallet.id,
          orderCode,
          idempotencyKey: dto.idempotencyKey,
          amount,
          currency: wallet.currency,
          status: PaymentStatus.PENDING,
          provider: 'SEPAY',
          expiresAt,
        },
      });
    } catch (error) {
      // Handle race condition on concurrent duplicate idempotencyKey submission.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const raced = await this.prisma.payment.findUnique({
          where: { idempotencyKey: dto.idempotencyKey },
        });
        if (raced) {
          if (raced.userId !== userId || raced.amount !== amount) {
            throwApiError(
              ConflictException,
              'IDEMPOTENCY_KEY_CONFLICT',
              'Idempotency key was already used with different request parameters',
            );
          }
          return {
            payment: this.formatPayment(raced),
            idempotentReplay: true,
          };
        }
      }
      throw error;
    }

    try {
      const provisioned = await this.sepayService.createTopUpOrder({
        orderCode: payment.orderCode,
        amount,
      });

      const updated = await this.prisma.payment.update({
        where: { id: payment.id },
        data: {
          providerOrderId: provisioned.providerOrderId,
          vaNumber: provisioned.vaNumber,
          bankName: provisioned.bankName,
          accountName: provisioned.accountName,
          qrCodeUrl: provisioned.qrCodeUrl,
        },
      });

      return {
        payment: this.formatPayment(updated, {
          bankName: provisioned.bankName,
          accountName: provisioned.accountName,
        }),
        idempotentReplay: false,
      };
    } catch (error) {
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: { status: PaymentStatus.FAILED },
      });
      throw error;
    }
  }

  async getPayments(userId: string, query: GetPaymentsQueryDto) {
    const now = new Date();
    await this.prisma.payment.updateMany({
      where: {
        userId,
        status: { in: [PaymentStatus.CREATED, PaymentStatus.PENDING] },
        expiresAt: { lte: now },
      },
      data: { status: PaymentStatus.EXPIRED },
    });

    const where: Prisma.PaymentWhereInput = {
      userId,
      ...(query.status ? { status: query.status } : {}),
    };

    const [payments, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.payment.count({ where }),
    ]);

    return {
      items: payments.map((payment) => this.formatPayment(payment)),
      pagination: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async getPaymentById(userId: string, paymentId: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, userId },
    });

    if (!payment) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Payment not found');
    }

    const now = new Date();
    let current = payment;

    if (
      (payment.status === PaymentStatus.CREATED ||
        payment.status === PaymentStatus.PENDING) &&
      payment.expiresAt &&
      payment.expiresAt <= now
    ) {
      await this.prisma.payment.updateMany({
        where: {
          id: payment.id,
          status: { in: [PaymentStatus.CREATED, PaymentStatus.PENDING] },
        },
        data: { status: PaymentStatus.EXPIRED },
      });

      const refreshed = await this.prisma.payment.findUnique({
        where: { id: payment.id },
      });
      if (refreshed) {
        current = refreshed;
      }
    }

    return {
      payment: this.formatPayment(current),
      serverTime: now.toISOString(),
    };
  }

  async cancelPayment(userId: string, paymentId: string) {
    return this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "Payment"
        WHERE id = ${paymentId} AND "userId" = ${userId}
        FOR UPDATE
      `;

      if (lockedRows.length === 0) {
        throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Payment not found');
      }

      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
      });

      if (!payment) {
        throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Payment not found');
      }

      if (payment.status === PaymentStatus.PAID) {
        throwApiError(
          ConflictException,
          'PAYMENT_ALREADY_PAID',
          'Payment has already been settled and cannot be cancelled',
          { payment: this.formatPayment(payment) },
        );
      }

      const now = new Date();
      if (
        payment.status === PaymentStatus.CREATED ||
        payment.status === PaymentStatus.PENDING
      ) {
        if (payment.expiresAt && payment.expiresAt <= now) {
          const expired = await tx.payment.update({
            where: { id: payment.id },
            data: { status: PaymentStatus.EXPIRED },
          });
          throwApiError(
            ConflictException,
            'PAYMENT_NOT_CANCELLABLE',
            'Payment has expired and cannot be cancelled',
            { payment: this.formatPayment(expired) },
          );
        }

        const cancelled = await tx.payment.update({
          where: { id: payment.id },
          data: { status: PaymentStatus.CANCELLED },
        });
        return { payment: this.formatPayment(cancelled) };
      }

      throwApiError(
        ConflictException,
        'PAYMENT_NOT_CANCELLABLE',
        `Payment in status ${payment.status} cannot be cancelled`,
        { payment: this.formatPayment(payment) },
      );
    });
  }

  async handleSepayWebhook(
    headers: Record<string, string | string[] | undefined>,
    rawBody: Buffer | undefined,
    payload: Record<string, unknown>,
  ) {
    if (!this.sepayService.verifyWebhookAuth(headers, rawBody)) {
      throwApiError(
        UnauthorizedException,
        'INVALID_WEBHOOK_SIGNATURE',
        'Invalid or missing SePay webhook signature',
      );
    }

    return this.processSepayWebhookPayload(payload);
  }

  async processSepayWebhookPayload(payload: Record<string, unknown>) {
    const parsed = this.sepayService.parseWebhookPayload(payload);
    if (!parsed) {
      throwApiError(
        BadRequestException,
        'INVALID_WEBHOOK_PAYLOAD',
        'Webhook payload is missing provider event identifier',
      );
    }

    if (parsed.transferType === 'out') {
      return { status: 'ignored_outgoing' };
    }

    if (!parsed.orderCode || !parsed.amount) {
      throwApiError(
        BadRequestException,
        'INVALID_WEBHOOK_PAYLOAD',
        'Webhook payload is missing orderCode or valid positive amount',
      );
    }

    const orderCode = parsed.orderCode;
    const webhookAmount = parsed.amount;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existingWebhook = await tx.processedWebhook.findUnique({
          where: {
            provider_providerEventId: {
              provider: 'SEPAY',
              providerEventId: parsed.providerEventId,
            },
          },
          select: { id: true },
        });

        if (existingWebhook) {
          return { status: 'duplicate_ignored' };
        }

        const lockedPayments = await tx.$queryRaw<
          Array<{
            id: string;
            walletId: string;
            orderCode: string;
            amount: bigint;
            status: PaymentStatus;
          }>
        >`
          SELECT id, "walletId", "orderCode", amount, status
          FROM "Payment"
          WHERE "orderCode" = ${orderCode}
          FOR UPDATE
        `;

        if (lockedPayments.length === 0) {
          throwApiError(
            NotFoundException,
            'RESOURCE_NOT_FOUND',
            `Payment with orderCode ${orderCode} not found`,
          );
        }

        const payment = lockedPayments[0];

        if (payment.status === PaymentStatus.PAID) {
          await tx.processedWebhook.create({
            data: {
              provider: 'SEPAY',
              providerEventId: parsed.providerEventId,
              payload: payload as Prisma.InputJsonValue,
            },
          });
          return { status: 'already_paid', paymentId: payment.id, orderCode: payment.orderCode };
        }

        if (
          payment.status !== PaymentStatus.CREATED &&
          payment.status !== PaymentStatus.PENDING
        ) {
          throwApiError(
            ConflictException,
            'PAYMENT_NOT_PAYABLE',
            `Payment in status ${payment.status} cannot be settled`,
          );
        }

        if (BigInt(payment.amount) !== webhookAmount) {
          throwApiError(
            UnprocessableEntityException,
            'AMOUNT_MISMATCH',
            'Webhook transfer amount does not match payment order amount',
          );
        }

        const lockedWallets = await tx.$queryRaw<Array<{ id: string; balance: bigint }>>`
          SELECT id, balance FROM "Wallet" WHERE id = ${payment.walletId} FOR UPDATE
        `;

        if (lockedWallets.length === 0) {
          throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Wallet not found');
        }

        const balanceBefore = BigInt(lockedWallets[0].balance);
        const creditAmount = BigInt(payment.amount);
        const balanceAfter = balanceBefore + creditAmount;

        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: PaymentStatus.PAID,
            paidAt: new Date(),
          },
        });

        await tx.wallet.update({
          where: { id: payment.walletId },
          data: { balance: balanceAfter },
        });

        await tx.walletTransaction.create({
          data: {
            walletId: payment.walletId,
            type: WalletTransactionType.TOP_UP,
            amount: creditAmount,
            balanceBefore,
            balanceAfter,
            referenceType: 'PAYMENT',
            referenceId: payment.id,
            description: `SePay top-up ${payment.orderCode}`,
          },
        });

        await tx.processedWebhook.create({
          data: {
            provider: 'SEPAY',
            providerEventId: parsed.providerEventId,
            payload: payload as Prisma.InputJsonValue,
          },
        });

        return {
          status: 'processed',
          paymentId: payment.id,
          orderCode: payment.orderCode,
        };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return { status: 'duplicate_ignored' };
      }
      throw error;
    }
  }

  private async expireOverduePaymentsForWallet(walletId: string, now: Date) {
    await this.prisma.payment.updateMany({
      where: {
        walletId,
        status: { in: [PaymentStatus.CREATED, PaymentStatus.PENDING] },
        expiresAt: { lte: now },
      },
      data: { status: PaymentStatus.EXPIRED },
    });
  }

  private generateOrderCode(now: Date): string {
    // Vietcombank and Shinhan Order VA codes are limited to 15 characters.
    const datePart = now.toISOString().slice(2, 10).replace(/-/g, '');
    const randomPart = crypto.randomBytes(4).toString('hex').slice(0, 7).toUpperCase();
    return `FG${datePart}${randomPart}`;
  }

  private formatPayment(
    payment: Payment,
    metadataOverride?: { bankName: string; accountName: string },
  ) {
    const metadata = metadataOverride ?? this.sepayService.getDisplayMetadata();
    return {
      id: payment.id,
      orderCode: payment.orderCode,
      amount: payment.amount.toString(),
      currency: payment.currency,
      status: payment.status,
      provider: payment.provider,
      vaNumber: payment.vaNumber,
      bankName: payment.bankName ?? metadata.bankName,
      accountName: payment.accountName ?? metadata.accountName,
      qrCodeUrl: payment.qrCodeUrl,
      expiresAt: payment.expiresAt?.toISOString() ?? null,
      paidAt: payment.paidAt?.toISOString() ?? null,
      createdAt: payment.createdAt.toISOString(),
    };
  }
}
