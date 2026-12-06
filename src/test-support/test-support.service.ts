import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  PaymentStatus,
  UserRole,
  UserStatus,
  WalletStatus,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { throwApiError } from '../common/api-error';
import { PrismaService } from '../database/prisma.service';
import { PaymentsService } from '../payments/payments.service';
import {
  SeedTestSupportDto,
  SimulateSepayWebhookDto,
} from './dto/test-support.dto';

interface PersonaSeedSpec {
  key: string;
  email: string;
  fullName: string;
  role: UserRole;
  userStatus: UserStatus;
  walletStatus: WalletStatus;
  balance: bigint;
}

const CANONICAL_PERSONAS: PersonaSeedSpec[] = [
  {
    key: 'userA',
    email: 'user.a@finguard.test',
    fullName: 'Alice Nguyen (User A)',
    role: UserRole.USER,
    userStatus: UserStatus.ACTIVE,
    walletStatus: WalletStatus.ACTIVE,
    balance: 5_000_000n,
  },
  {
    key: 'userB',
    email: 'user.b@finguard.test',
    fullName: 'Bob Tran (User B)',
    role: UserRole.USER,
    userStatus: UserStatus.ACTIVE,
    walletStatus: WalletStatus.ACTIVE,
    balance: 1_000_000n,
  },
  {
    key: 'userC',
    email: 'user.frozen@finguard.test',
    fullName: 'Charlie Le (Frozen)',
    role: UserRole.USER,
    userStatus: UserStatus.ACTIVE,
    walletStatus: WalletStatus.FROZEN,
    balance: 2_000_000n,
  },
  {
    key: 'userD',
    email: 'user.suspended@finguard.test',
    fullName: 'David Pham (Suspended)',
    role: UserRole.USER,
    userStatus: UserStatus.SUSPENDED,
    walletStatus: WalletStatus.ACTIVE,
    balance: 500_000n,
  },
  {
    key: 'admin',
    email: 'admin@finguard.test',
    fullName: 'FinGuard Admin',
    role: UserRole.ADMIN,
    userStatus: UserStatus.ACTIVE,
    walletStatus: WalletStatus.ACTIVE,
    balance: 0n,
  },
];

@Injectable()
export class TestSupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly paymentsService: PaymentsService,
  ) {}

  async resetDatabase() {
    await this.prisma.$transaction([
      this.prisma.adminAuditLog.deleteMany(),
      this.prisma.processedWebhook.deleteMany(),
      this.prisma.walletTransaction.deleteMany(),
      this.prisma.transfer.deleteMany(),
      this.prisma.payment.deleteMany(),
      this.prisma.wallet.deleteMany(),
      this.prisma.user.deleteMany(),
    ]);

    return {
      status: 'reset_complete',
      timestamp: new Date().toISOString(),
    };
  }

  async seedPersonas(dto: SeedTestSupportDto) {
    if (dto.resetFirst) {
      await this.resetDatabase();
    }

    const password =
      dto.password ??
      this.configService.get<string>('TEST_SUPPORT_SEED_PASSWORD', 'FinGuardTest!123');
    const passwordHash = await bcrypt.hash(password, 10);

    const seeded: Record<string, unknown> = {};

    await this.prisma.$transaction(async (tx) => {
      for (const spec of CANONICAL_PERSONAS) {
        const existing = await tx.user.findUnique({
          where: { email: spec.email },
          include: { wallet: true },
        });

        if (existing) {
          const user = await tx.user.update({
            where: { id: existing.id },
            data: {
              passwordHash,
              fullName: spec.fullName,
              role: spec.role,
              status: spec.userStatus,
            },
          });

          const wallet = existing.wallet
            ? await tx.wallet.update({
                where: { id: existing.wallet.id },
                data: {
                  balance: spec.balance,
                  status: spec.walletStatus,
                },
              })
            : await tx.wallet.create({
                data: {
                  userId: user.id,
                  balance: spec.balance,
                  currency: 'VND',
                  status: spec.walletStatus,
                },
              });

          seeded[spec.key] = {
            userId: user.id,
            email: user.email,
            role: user.role,
            status: user.status,
            walletId: wallet.id,
            walletStatus: wallet.status,
            balance: wallet.balance.toString(),
          };
          continue;
        }

        const user = await tx.user.create({
          data: {
            email: spec.email,
            passwordHash,
            fullName: spec.fullName,
            role: spec.role,
            status: spec.userStatus,
          },
        });

        const wallet = await tx.wallet.create({
          data: {
            userId: user.id,
            balance: spec.balance,
            currency: 'VND',
            status: spec.walletStatus,
          },
        });

        seeded[spec.key] = {
          userId: user.id,
          email: user.email,
          role: user.role,
          status: user.status,
          walletId: wallet.id,
          walletStatus: wallet.status,
          balance: wallet.balance.toString(),
        };
      }
    });

    return {
      status: 'seeded',
      personas: seeded,
    };
  }

  async simulateSepayWebhook(dto: SimulateSepayWebhookDto) {
    const outcome = dto.outcome ?? 'PAID';

    if (outcome === 'FAILED') {
      const payment = await this.prisma.payment.findUnique({
        where: { orderCode: dto.orderCode },
      });
      if (!payment) {
        throwApiError(
          NotFoundException,
          'RESOURCE_NOT_FOUND',
          'Payment order not found',
        );
      }
      if (
        payment.status === PaymentStatus.CREATED ||
        payment.status === PaymentStatus.PENDING
      ) {
        const updated = await this.prisma.payment.update({
          where: { id: payment.id },
          data: { status: PaymentStatus.FAILED },
        });
        return {
          status: 'simulated_failed',
          payment: updated,
        };
      }
      return {
        status: 'ignored_terminal_payment',
        payment,
      };
    }

    const providerEventId =
      dto.providerEventId?.trim() || `sim-${dto.orderCode}-${crypto.randomUUID()}`;

    const payload: Record<string, unknown> = {
      id: providerEventId,
      gateway: 'MBBank',
      transactionDate: new Date().toISOString(),
      transferType: 'in',
      transferAmount: Number(dto.amount),
      code: dto.orderCode,
      content: `FinGuard ${dto.orderCode}`,
      referenceCode: providerEventId,
    };

    return this.paymentsService.processSepayWebhookPayload(payload);
  }
}
