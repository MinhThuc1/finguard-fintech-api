import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  Prisma,
  UserRole,
  WalletTransactionType,
} from '@prisma/client';
import { throwApiError } from '../common/api-error';
import {
  buildPaginationMeta,
  PaginationQueryDto,
} from '../common/pagination.dto';
import { PrismaService } from '../database/prisma.service';
import {
  CreateWalletAdjustmentDto,
  GetAdminUsersQueryDto,
  UpdateUserStatusDto,
  UpdateWalletStatusDto,
} from './dto/admin.dto';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  private assertCanMutateTarget(
    adminUserId: string,
    targetUser: { id: string; role: UserRole },
  ) {
    if (adminUserId === targetUser.id) {
      throwApiError(
        ForbiddenException,
        'ADMIN_SELF_ACTION_FORBIDDEN',
        'Administrators cannot perform this action on their own account or wallet',
      );
    }
    if (targetUser.role === UserRole.ADMIN) {
      throwApiError(
        ForbiddenException,
        'ADMIN_TARGET_FORBIDDEN',
        'Administrators cannot perform this action on another administrator account',
      );
    }
  }

  async listUsers(query: GetAdminUsersQueryDto) {
    const { page, limit, search, userStatus, walletStatus, role } = query;
    const where: Prisma.UserWhereInput = {};

    if (userStatus) {
      where.status = userStatus;
    }
    if (role) {
      where.role = role;
    }
    if (walletStatus) {
      where.wallet = { is: { status: walletStatus } };
    }
    if (search?.trim()) {
      const q = search.trim();
      where.OR = [
        { email: { contains: q, mode: 'insensitive' } },
        { fullName: { contains: q, mode: 'insensitive' } },
        { wallet: { is: { id: { equals: q } } } },
      ];
    }

    const [total, users] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          wallet: {
            select: {
              id: true,
              balance: true,
              currency: true,
              status: true,
              createdAt: true,
              updatedAt: true,
            },
          },
        },
      }),
    ]);

    return {
      items: users,
      pagination: buildPaginationMeta(page, limit, total),
    };
  }

  async getUserDetail(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        wallet: {
          select: {
            id: true,
            balance: true,
            currency: true,
            status: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    if (!user) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'User not found');
    }

    return { user };
  }

  async getWalletTransactions(walletId: string, query: PaginationQueryDto) {
    const wallet = await this.prisma.wallet.findUnique({
      where: { id: walletId },
      select: { id: true },
    });
    if (!wallet) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Wallet not found');
    }

    const { page, limit } = query;
    const where: Prisma.WalletTransactionWhereInput = { walletId };
    const [total, items] = await Promise.all([
      this.prisma.walletTransaction.count({ where }),
      this.prisma.walletTransaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      items,
      pagination: buildPaginationMeta(page, limit, total),
    };
  }

  async getWalletPayments(walletId: string, query: PaginationQueryDto) {
    const wallet = await this.prisma.wallet.findUnique({
      where: { id: walletId },
      select: { id: true },
    });
    if (!wallet) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Wallet not found');
    }

    const { page, limit } = query;
    const where: Prisma.PaymentWhereInput = { walletId };
    const [total, items] = await Promise.all([
      this.prisma.payment.count({ where }),
      this.prisma.payment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      items,
      pagination: buildPaginationMeta(page, limit, total),
    };
  }

  async getUserAuditLogs(userId: string, query: PaginationQueryDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!user) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'User not found');
    }

    const { page, limit } = query;
    const where: Prisma.AdminAuditLogWhereInput = { targetUserId: userId };
    const [total, items] = await Promise.all([
      this.prisma.adminAuditLog.count({ where }),
      this.prisma.adminAuditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      items,
      pagination: buildPaginationMeta(page, limit, total),
    };
  }

  async updateWalletStatus(
    adminUserId: string,
    walletId: string,
    dto: UpdateWalletStatusDto,
  ) {
    const existing = await this.prisma.wallet.findUnique({
      where: { id: walletId },
      include: { user: { select: { id: true, role: true } } },
    });

    if (!existing) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Wallet not found');
    }

    this.assertCanMutateTarget(adminUserId, existing.user);

    const reason = dto.reason.trim();
    const action = dto.status === 'FROZEN' ? 'WALLET_FREEZE' : 'WALLET_UNFREEZE';

    const wallet = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.wallet.update({
        where: { id: walletId },
        data: { status: dto.status },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId,
          targetUserId: existing.user.id,
          action,
          reason,
          metadata: {
            walletId,
            previousStatus: existing.status,
            newStatus: dto.status,
          },
        },
      });

      return updated;
    });

    return { wallet };
  }

  async updateUserStatus(
    adminUserId: string,
    userId: string,
    dto: UpdateUserStatusDto,
  ) {
    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, status: true },
    });

    if (!existing) {
      throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'User not found');
    }

    this.assertCanMutateTarget(adminUserId, existing);

    const reason = dto.reason.trim();
    const action = dto.status === 'SUSPENDED' ? 'USER_SUSPEND' : 'USER_REACTIVATE';

    const user = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: userId },
        data: { status: dto.status },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          status: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId,
          targetUserId: userId,
          action,
          reason,
          metadata: {
            previousStatus: existing.status,
            newStatus: dto.status,
          },
        },
      });

      return updated;
    });

    return { user };
  }

  async createWalletAdjustment(
    adminUserId: string,
    walletId: string,
    dto: CreateWalletAdjustmentDto,
  ) {
    if (dto.type === 'REFUND' && dto.direction === 'DEBIT') {
      throwApiError(
        BadRequestException,
        'VALIDATION_ERROR',
        'REFUND adjustment must use CREDIT direction',
      );
    }

    const amount = BigInt(dto.amount);
    const txType: WalletTransactionType =
      dto.type === 'REFUND'
        ? WalletTransactionType.REFUND
        : WalletTransactionType.ADJUSTMENT;

    const existingReplay = await this.prisma.walletTransaction.findUnique({
      where: { idempotencyKey: dto.idempotencyKey },
    });

    if (existingReplay) {
      const existingDirection =
        existingReplay.balanceAfter >= existingReplay.balanceBefore
          ? 'CREDIT'
          : 'DEBIT';
      const matches =
        existingReplay.walletId === walletId &&
        existingReplay.type === txType &&
        existingReplay.amount === amount &&
        existingDirection === dto.direction &&
        existingReplay.referenceType === dto.referenceType.trim() &&
        existingReplay.referenceId === dto.referenceId.trim();

      if (!matches) {
        throwApiError(
          ConflictException,
          'IDEMPOTENCY_KEY_CONFLICT',
          'Idempotency key was already used for a different adjustment payload',
        );
      }

      return { transaction: existingReplay, idempotentReplay: true };
    }

    const reason = dto.reason.trim();
    const referenceType = dto.referenceType.trim();
    const referenceId = dto.referenceId.trim();

    const transaction = await this.prisma.$transaction(async (tx) => {
      const lockedWallets = await tx.$queryRaw<
        Array<{ id: string; userId: string; balance: bigint }>
      >`
        SELECT id, "userId", balance
        FROM "Wallet"
        WHERE id = ${walletId}
        FOR UPDATE
      `;

      const lockedWallet = lockedWallets[0];
      if (!lockedWallet) {
        throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Wallet not found');
      }

      const targetUser = await tx.user.findUnique({
        where: { id: lockedWallet.userId },
        select: { id: true, role: true },
      });
      if (!targetUser) {
        throwApiError(NotFoundException, 'RESOURCE_NOT_FOUND', 'Target user not found');
      }

      this.assertCanMutateTarget(adminUserId, targetUser);

      const balanceBefore = lockedWallet.balance;
      const balanceAfter =
        dto.direction === 'CREDIT'
          ? balanceBefore + amount
          : balanceBefore - amount;

      if (balanceAfter < 0n) {
        throwApiError(
          UnprocessableEntityException,
          'INSUFFICIENT_BALANCE',
          'Wallet balance is insufficient for this debit adjustment',
          {
            availableBalance: balanceBefore.toString(),
            requestedAmount: amount.toString(),
          },
        );
      }

      await tx.wallet.update({
        where: { id: walletId },
        data: { balance: balanceAfter },
      });

      const createdTx = await tx.walletTransaction.create({
        data: {
          walletId,
          type: txType,
          amount,
          balanceBefore,
          balanceAfter,
          referenceType,
          referenceId,
          description: reason,
          idempotencyKey: dto.idempotencyKey,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId,
          targetUserId: targetUser.id,
          action: dto.type === 'REFUND' ? 'MANUAL_REFUND' : 'MANUAL_ADJUSTMENT',
          reason,
          metadata: {
            walletId,
            transactionId: createdTx.id,
            direction: dto.direction,
            amount: amount.toString(),
            referenceType,
            referenceId,
            idempotencyKey: dto.idempotencyKey,
          },
        },
      });

      return createdTx;
    });

    return { transaction, idempotentReplay: false };
  }
}
