import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Prisma,
  TransferStatus,
  UserStatus,
  WalletStatus,
  WalletTransactionType,
} from '@prisma/client';
import { throwApiError } from '../common/api-error';
import { getStartOfDayHoChiMinhUtc, getWalletLimitsConfig } from '../common/wallet-limits';
import { PrismaService } from '../database/prisma.service';
import { CreateTransferDto } from './dto/create-transfer.dto';
import { RecipientLookupQueryDto } from './dto/recipient-lookup-query.dto';

const LOOKUP_WINDOW_MS = 60_000;
const LOOKUP_MAX_REQUESTS = 20;

interface LockedWalletRow {
  id: string;
  userId: string;
  balance: bigint;
  currency: string;
  status: WalletStatus;
}

@Injectable()
export class TransfersService {
  private readonly lookupTimestamps = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async recipientLookup(callerUserId: string, query: RecipientLookupQueryDto) {
    this.enforceLookupRateLimit(callerUserId);

    const hasEmail = Boolean(query.email);
    const hasWalletId = Boolean(query.walletId);
    if (hasEmail === hasWalletId) {
      throwApiError(
        BadRequestException,
        'VALIDATION_ERROR',
        'Provide exactly one of email or walletId',
      );
    }

    const callerWallet = await this.prisma.wallet.findUnique({
      where: { userId: callerUserId },
      select: { id: true },
    });

    if (!callerWallet) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Wallet not found');
    }

    const targetWallet = query.walletId
      ? await this.prisma.wallet.findUnique({
          where: { id: query.walletId },
          include: {
            user: {
              select: { id: true, email: true, fullName: true, status: true },
            },
          },
        })
      : await this.prisma.wallet.findFirst({
          where: { user: { email: query.email } },
          include: {
            user: {
              select: { id: true, email: true, fullName: true, status: true },
            },
          },
        });

    if (!targetWallet || targetWallet.user.status !== UserStatus.ACTIVE) {
      throwApiError(NotFoundException, 'RECIPIENT_NOT_FOUND', 'Recipient not found');
    }

    if (
      targetWallet.user.id === callerUserId ||
      targetWallet.id === callerWallet.id
    ) {
      throwApiError(
        BadRequestException,
        'SELF_TRANSFER_NOT_ALLOWED',
        'You cannot transfer money to your own wallet',
      );
    }

    if (targetWallet.status === WalletStatus.FROZEN) {
      throwApiError(
        UnprocessableEntityException,
        'RECIPIENT_UNAVAILABLE',
        'Recipient wallet cannot receive transfers right now',
      );
    }

    return {
      recipient: {
        walletId: targetWallet.id,
        fullName: targetWallet.user.fullName,
        email: targetWallet.user.email,
        walletStatus: targetWallet.status,
      },
    };
  }

  async createTransfer(callerUserId: string, dto: CreateTransferDto) {
    const amount = BigInt(dto.amount);
    const note = dto.note?.trim() || null;
    const limits = getWalletLimitsConfig(this.configService);

    const senderWallet = await this.prisma.wallet.findUnique({
      where: { userId: callerUserId },
      select: { id: true, balance: true, currency: true, status: true },
    });

    if (!senderWallet) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Wallet not found');
    }

    if (dto.receiverWalletId === senderWallet.id) {
      throwApiError(
        BadRequestException,
        'SELF_TRANSFER_NOT_ALLOWED',
        'You cannot transfer money to your own wallet',
      );
    }

    const existingTransfer = await this.prisma.transfer.findUnique({
      where: { idempotencyKey: dto.idempotencyKey },
      include: {
        receiverWallet: {
          include: {
            user: { select: { fullName: true, email: true } },
          },
        },
      },
    });

    if (existingTransfer) {
      if (
        existingTransfer.senderWalletId !== senderWallet.id ||
        existingTransfer.receiverWalletId !== dto.receiverWalletId ||
        existingTransfer.amount !== amount
      ) {
        throwApiError(
          ConflictException,
          'IDEMPOTENCY_KEY_CONFLICT',
          'Idempotency key was already used with different transfer parameters',
        );
      }

      const ledgerTx = await this.prisma.walletTransaction.findFirst({
        where: {
          walletId: senderWallet.id,
          type: WalletTransactionType.TRANSFER_OUT,
          referenceType: 'TRANSFER',
          referenceId: existingTransfer.id,
        },
        select: { balanceAfter: true, description: true },
      });

      if ((ledgerTx?.description ?? null) !== note) {
        throwApiError(
          ConflictException,
          'IDEMPOTENCY_KEY_CONFLICT',
          'Idempotency key was already used with a different transfer note',
        );
      }

      return {
        transfer: {
          id: existingTransfer.id,
          senderWalletId: existingTransfer.senderWalletId,
          receiverWalletId: existingTransfer.receiverWalletId,
          receiver: {
            fullName: existingTransfer.receiverWallet.user.fullName,
            email: existingTransfer.receiverWallet.user.email,
          },
          amount: existingTransfer.amount.toString(),
          currency: existingTransfer.currency,
          note: ledgerTx?.description ?? null,
          status: existingTransfer.status,
          balanceAfter: (ledgerTx?.balanceAfter ?? senderWallet.balance).toString(),
          completedAt: existingTransfer.completedAt?.toISOString() ?? null,
          createdAt: existingTransfer.createdAt.toISOString(),
        },
        idempotentReplay: true,
      };
    }

    if (amount < limits.transferMin || amount > limits.transferMaxPerTx) {
      throwApiError(
        UnprocessableEntityException,
        'AMOUNT_OUT_OF_BOUNDS',
        'Transfer amount is outside allowed per-transaction limits',
        {
          min: limits.transferMin.toString(),
          max: limits.transferMaxPerTx.toString(),
        },
      );
    }

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const orderedIds = [senderWallet.id, dto.receiverWalletId].sort();
        const lockedWallets = await tx.$queryRaw<LockedWalletRow[]>`
          SELECT id, "userId", balance, currency, status
          FROM "Wallet"
          WHERE id IN (${orderedIds[0]}, ${orderedIds[1]})
          ORDER BY id ASC
          FOR UPDATE
        `;

        const lockedSender = lockedWallets.find((w) => w.id === senderWallet.id);
        const lockedReceiver = lockedWallets.find((w) => w.id === dto.receiverWalletId);

        if (!lockedSender) {
          throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Sender wallet not found');
        }
        if (!lockedReceiver) {
          throwApiError(NotFoundException, 'RECIPIENT_NOT_FOUND', 'Recipient wallet not found');
        }

        const [senderUser, receiverUser] = await Promise.all([
          tx.user.findUnique({
            where: { id: lockedSender.userId },
            select: { id: true, status: true },
          }),
          tx.user.findUnique({
            where: { id: lockedReceiver.userId },
            select: { id: true, fullName: true, email: true, status: true },
          }),
        ]);

        if (!senderUser || senderUser.status !== UserStatus.ACTIVE) {
          throwApiError(UnauthorizedException, 'SESSION_INVALID', 'Session is no longer valid');
        }

        if (lockedSender.status !== WalletStatus.ACTIVE) {
          throwApiError(
            ForbiddenException,
            'WALLET_FROZEN',
            'Your wallet is frozen and cannot send transfers',
          );
        }

        if (!receiverUser || receiverUser.status !== UserStatus.ACTIVE) {
          throwApiError(NotFoundException, 'RECIPIENT_NOT_FOUND', 'Recipient not found');
        }

        if (lockedReceiver.status !== WalletStatus.ACTIVE) {
          throwApiError(
            UnprocessableEntityException,
            'RECIPIENT_UNAVAILABLE',
            'Recipient wallet cannot receive transfers right now',
          );
        }

        const now = new Date();
        const startOfTodayUtc = getStartOfDayHoChiMinhUtc(now);
        const dailyAgg = await tx.walletTransaction.aggregate({
          where: {
            walletId: lockedSender.id,
            type: WalletTransactionType.TRANSFER_OUT,
            createdAt: { gte: startOfTodayUtc },
          },
          _sum: { amount: true },
        });

        const usedToday = dailyAgg._sum.amount ?? 0n;
        if (usedToday + amount > limits.transferDailyLimit) {
          const remainingToday =
            limits.transferDailyLimit > usedToday
              ? limits.transferDailyLimit - usedToday
              : 0n;
          throwApiError(
            UnprocessableEntityException,
            'DAILY_LIMIT_EXCEEDED',
            'Transfer exceeds your remaining daily outgoing limit',
            {
              dailyLimit: limits.transferDailyLimit.toString(),
              usedToday: usedToday.toString(),
              remainingToday: remainingToday.toString(),
            },
          );
        }

        const senderBalanceBefore = BigInt(lockedSender.balance);
        if (senderBalanceBefore < amount) {
          throwApiError(
            UnprocessableEntityException,
            'INSUFFICIENT_BALANCE',
            'Insufficient wallet balance for this transfer',
            {
              availableBalance: senderBalanceBefore.toString(),
              requestedAmount: amount.toString(),
            },
          );
        }

        const senderBalanceAfter = senderBalanceBefore - amount;
        const receiverBalanceBefore = BigInt(lockedReceiver.balance);
        const receiverBalanceAfter = receiverBalanceBefore + amount;

        await Promise.all([
          tx.wallet.update({
            where: { id: lockedSender.id },
            data: { balance: senderBalanceAfter },
          }),
          tx.wallet.update({
            where: { id: lockedReceiver.id },
            data: { balance: receiverBalanceAfter },
          }),
        ]);

        const transfer = await tx.transfer.create({
          data: {
            senderWalletId: lockedSender.id,
            receiverWalletId: lockedReceiver.id,
            amount,
            currency: lockedSender.currency,
            status: TransferStatus.COMPLETED,
            idempotencyKey: dto.idempotencyKey,
            completedAt: now,
          },
        });

        await tx.walletTransaction.createMany({
          data: [
            {
              walletId: lockedSender.id,
              type: WalletTransactionType.TRANSFER_OUT,
              amount,
              balanceBefore: senderBalanceBefore,
              balanceAfter: senderBalanceAfter,
              referenceType: 'TRANSFER',
              referenceId: transfer.id,
              description: note,
            },
            {
              walletId: lockedReceiver.id,
              type: WalletTransactionType.TRANSFER_IN,
              amount,
              balanceBefore: receiverBalanceBefore,
              balanceAfter: receiverBalanceAfter,
              referenceType: 'TRANSFER',
              referenceId: transfer.id,
              description: note,
            },
          ],
        });

        return {
          transfer: {
            id: transfer.id,
            senderWalletId: transfer.senderWalletId,
            receiverWalletId: transfer.receiverWalletId,
            receiver: {
              fullName: receiverUser.fullName,
              email: receiverUser.email,
            },
            amount: transfer.amount.toString(),
            currency: transfer.currency,
            note,
            status: transfer.status,
            balanceAfter: senderBalanceAfter.toString(),
            completedAt: transfer.completedAt?.toISOString() ?? null,
            createdAt: transfer.createdAt.toISOString(),
          },
          idempotentReplay: false,
        };
      });

      return result;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const raced = await this.prisma.transfer.findUnique({
          where: { idempotencyKey: dto.idempotencyKey },
          include: {
            receiverWallet: {
              include: { user: { select: { fullName: true, email: true } } },
            },
          },
        });
        if (raced) {
          if (
            raced.senderWalletId !== senderWallet.id ||
            raced.receiverWalletId !== dto.receiverWalletId ||
            raced.amount !== amount
          ) {
            throwApiError(
              ConflictException,
              'IDEMPOTENCY_KEY_CONFLICT',
              'Idempotency key was already used with different transfer parameters',
            );
          }

          const ledgerTx = await this.prisma.walletTransaction.findFirst({
            where: {
              walletId: senderWallet.id,
              type: WalletTransactionType.TRANSFER_OUT,
              referenceType: 'TRANSFER',
              referenceId: raced.id,
            },
            select: { balanceAfter: true, description: true },
          });

          return {
            transfer: {
              id: raced.id,
              senderWalletId: raced.senderWalletId,
              receiverWalletId: raced.receiverWalletId,
              receiver: {
                fullName: raced.receiverWallet.user.fullName,
                email: raced.receiverWallet.user.email,
              },
              amount: raced.amount.toString(),
              currency: raced.currency,
              note: ledgerTx?.description ?? null,
              status: raced.status,
              balanceAfter: (ledgerTx?.balanceAfter ?? senderWallet.balance).toString(),
              completedAt: raced.completedAt?.toISOString() ?? null,
              createdAt: raced.createdAt.toISOString(),
            },
            idempotentReplay: true,
          };
        }
      }
      throw error;
    }
  }

  async getTransferById(callerUserId: string, transferId: string) {
    const callerWallet = await this.prisma.wallet.findUnique({
      where: { userId: callerUserId },
      select: { id: true },
    });

    if (!callerWallet) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Wallet not found');
    }

    const transfer = await this.prisma.transfer.findFirst({
      where: {
        id: transferId,
        OR: [
          { senderWalletId: callerWallet.id },
          { receiverWalletId: callerWallet.id },
        ],
      },
      include: {
        senderWallet: {
          include: { user: { select: { fullName: true, email: true } } },
        },
        receiverWallet: {
          include: { user: { select: { fullName: true, email: true } } },
        },
      },
    });

    if (!transfer) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Transfer not found');
    }

    const callerLedger = await this.prisma.walletTransaction.findFirst({
      where: {
        walletId: callerWallet.id,
        referenceType: 'TRANSFER',
        referenceId: transfer.id,
      },
      select: { description: true, balanceAfter: true },
    });

    return {
      transfer: {
        id: transfer.id,
        senderWalletId: transfer.senderWalletId,
        receiverWalletId: transfer.receiverWalletId,
        sender: {
          fullName: transfer.senderWallet.user.fullName,
          email: transfer.senderWallet.user.email,
        },
        receiver: {
          fullName: transfer.receiverWallet.user.fullName,
          email: transfer.receiverWallet.user.email,
        },
        amount: transfer.amount.toString(),
        currency: transfer.currency,
        note: callerLedger?.description ?? null,
        status: transfer.status,
        balanceAfter: callerLedger?.balanceAfter.toString() ?? null,
        completedAt: transfer.completedAt?.toISOString() ?? null,
        createdAt: transfer.createdAt.toISOString(),
      },
    };
  }

  private enforceLookupRateLimit(userId: string) {
    const now = Date.now();
    const recent = (this.lookupTimestamps.get(userId) ?? []).filter(
      (ts) => now - ts < LOOKUP_WINDOW_MS,
    );

    if (recent.length >= LOOKUP_MAX_REQUESTS) {
      throw new HttpException(
        {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many recipient lookup requests; please try again shortly',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    recent.push(now);
    this.lookupTimestamps.set(userId, recent);
  }
}
