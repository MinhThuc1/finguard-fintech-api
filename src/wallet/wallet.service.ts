import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentStatus, Prisma, WalletTransaction, WalletTransactionType } from '@prisma/client';
import { throwApiError } from '../common/api-error';
import { buildPaginationMeta } from '../common/pagination.dto';
import { getStartOfDayHoChiMinhUtc, getWalletLimitsConfig } from '../common/wallet-limits';
import { PrismaService } from '../database/prisma.service';
import { GetTransactionsQueryDto } from './dto/get-transactions-query.dto';

export interface CounterpartySummary {
  walletId: string;
  fullName: string;
  email: string;
}

@Injectable()
export class WalletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async getWalletSummary(userId: string) {
    const wallet = await this.findWalletByUserIdOrThrow(userId);
    const now = new Date();
    const limitsConfig = getWalletLimitsConfig(this.configService);
    const startOfTodayUtc = getStartOfDayHoChiMinhUtc(now);

    // Lazily expire overdue pending top-ups for this wallet before reading activePendingPayment.
    await this.prisma.payment.updateMany({
      where: {
        walletId: wallet.id,
        status: { in: [PaymentStatus.CREATED, PaymentStatus.PENDING] },
        expiresAt: { lte: now },
      },
      data: { status: PaymentStatus.EXPIRED },
    });

    const [dailyAggregate, activePendingPayment] = await Promise.all([
      this.prisma.walletTransaction.aggregate({
        where: {
          walletId: wallet.id,
          type: WalletTransactionType.TRANSFER_OUT,
          createdAt: { gte: startOfTodayUtc },
        },
        _sum: { amount: true },
      }),
      this.prisma.payment.findFirst({
        where: {
          walletId: wallet.id,
          status: { in: [PaymentStatus.CREATED, PaymentStatus.PENDING] },
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          orderCode: true,
          amount: true,
          status: true,
          expiresAt: true,
        },
      }),
    ]);

    const transferDailyUsed = dailyAggregate._sum.amount ?? 0n;
    const transferDailyRemaining =
      limitsConfig.transferDailyLimit > transferDailyUsed
        ? limitsConfig.transferDailyLimit - transferDailyUsed
        : 0n;

    return {
      wallet: {
        id: wallet.id,
        balance: wallet.balance.toString(),
        currency: wallet.currency,
        status: wallet.status,
        createdAt: wallet.createdAt.toISOString(),
      },
      limits: {
        topUpMin: limitsConfig.topUpMin.toString(),
        topUpMax: limitsConfig.topUpMax.toString(),
        transferMin: limitsConfig.transferMin.toString(),
        transferMaxPerTx: limitsConfig.transferMaxPerTx.toString(),
        transferDailyLimit: limitsConfig.transferDailyLimit.toString(),
        transferDailyUsed: transferDailyUsed.toString(),
        transferDailyRemaining: transferDailyRemaining.toString(),
        dailyResetTimezone: limitsConfig.dailyResetTimezone,
      },
      security: {
        hasTransactionPin: false,
        pinLockedUntil: null,
      },
      activePendingPayment: activePendingPayment
        ? {
            id: activePendingPayment.id,
            orderCode: activePendingPayment.orderCode,
            amount: activePendingPayment.amount.toString(),
            status: activePendingPayment.status,
            expiresAt: activePendingPayment.expiresAt?.toISOString() ?? null,
          }
        : null,
    };
  }

  async getTransactions(userId: string, query: GetTransactionsQueryDto) {
    const wallet = await this.findWalletByUserIdOrThrow(userId);
    const { page, limit, type, from, to, search } = query;

    const where: Prisma.WalletTransactionWhereInput = {
      walletId: wallet.id,
    };

    if (type) {
      where.type = type;
    }

    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: new Date(from) } : {}),
        ...(to ? { lte: new Date(to) } : {}),
      };
    }

    const trimmedSearch = search?.trim();
    if (trimmedSearch) {
      where.OR = [
        { referenceId: { contains: trimmedSearch, mode: 'insensitive' } },
        { description: { contains: trimmedSearch, mode: 'insensitive' } },
      ];
    }

    const [transactions, total] = await Promise.all([
      this.prisma.walletTransaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.walletTransaction.count({ where }),
    ]);

    const counterpartyByTransferId = await this.resolveTransferCounterparties(transactions);

    return {
      items: transactions.map((tx) =>
        this.formatTransaction(tx, counterpartyByTransferId.get(tx.referenceId) ?? null),
      ),
      pagination: buildPaginationMeta(page, limit, total),
    };
  }

  async getTransactionById(userId: string, transactionId: string) {
    const wallet = await this.findWalletByUserIdOrThrow(userId);

    const transaction = await this.prisma.walletTransaction.findFirst({
      where: {
        id: transactionId,
        walletId: wallet.id,
      },
    });

    if (!transaction) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Transaction not found');
    }

    const counterpartyByTransferId = await this.resolveTransferCounterparties([transaction]);
    let orderCode: string | null = null;

    if (transaction.referenceType === 'PAYMENT') {
      const payment = await this.prisma.payment.findFirst({
        where: { id: transaction.referenceId, walletId: wallet.id },
        select: { orderCode: true },
      });
      orderCode = payment?.orderCode ?? null;
    }

    return {
      ...this.formatTransaction(
        transaction,
        counterpartyByTransferId.get(transaction.referenceId) ?? null,
      ),
      currency: wallet.currency,
      ...(orderCode ? { orderCode } : {}),
    };
  }

  private async findWalletByUserIdOrThrow(userId: string) {
    const wallet = await this.prisma.wallet.findUnique({
      where: { userId },
    });

    if (!wallet) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Wallet not found');
    }

    return wallet;
  }

  private async resolveTransferCounterparties(
    transactions: WalletTransaction[],
  ): Promise<Map<string, CounterpartySummary>> {
    const transferIds = Array.from(
      new Set(
        transactions
          .filter(
            (tx) =>
              tx.referenceType === 'TRANSFER' &&
              (tx.type === WalletTransactionType.TRANSFER_IN ||
                tx.type === WalletTransactionType.TRANSFER_OUT),
          )
          .map((tx) => tx.referenceId),
      ),
    );

    const result = new Map<string, CounterpartySummary>();
    if (transferIds.length === 0) {
      return result;
    }

    const transfers = await this.prisma.transfer.findMany({
      where: { id: { in: transferIds } },
      select: {
        id: true,
        senderWalletId: true,
        receiverWalletId: true,
        senderWallet: {
          select: {
            id: true,
            user: { select: { fullName: true, email: true } },
          },
        },
        receiverWallet: {
          select: {
            id: true,
            user: { select: { fullName: true, email: true } },
          },
        },
      },
    });

    const transferById = new Map(transfers.map((transfer) => [transfer.id, transfer]));

    for (const tx of transactions) {
      if (tx.referenceType !== 'TRANSFER') {
        continue;
      }

      const transfer = transferById.get(tx.referenceId);
      if (!transfer) {
        continue;
      }

      const counterpartyWallet =
        tx.type === WalletTransactionType.TRANSFER_OUT
          ? transfer.receiverWallet
          : transfer.senderWallet;

      result.set(tx.referenceId, {
        walletId: counterpartyWallet.id,
        fullName: counterpartyWallet.user.fullName,
        email: counterpartyWallet.user.email,
      });
    }

    return result;
  }

  private formatTransaction(
    tx: WalletTransaction,
    counterparty: CounterpartySummary | null,
  ) {
    const absoluteAmount = tx.amount < 0n ? -tx.amount : tx.amount;

    return {
      id: tx.id,
      type: tx.type,
      direction: tx.balanceAfter >= tx.balanceBefore ? 'CREDIT' : 'DEBIT',
      amount: absoluteAmount.toString(),
      balanceBefore: tx.balanceBefore.toString(),
      balanceAfter: tx.balanceAfter.toString(),
      referenceType: tx.referenceType,
      referenceId: tx.referenceId,
      description: tx.description,
      counterparty,
      createdAt: tx.createdAt.toISOString(),
    };
  }
}
