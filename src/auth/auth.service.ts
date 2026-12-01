import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { User, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { throwApiError } from '../common/api-error';
import { PrismaService } from '../database/prisma.service';
import { JwtPayload } from './auth.types';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

@Injectable()
export class AuthService {
  private readonly passwordSaltRounds = 12;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true },
    });

    if (existingUser) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, this.passwordSaltRounds);

    const user = await this.prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email: dto.email,
          fullName: dto.fullName,
          passwordHash,
        },
      });

      await tx.wallet.create({
        data: { userId: createdUser.id },
      });

      return createdUser;
    });

    return this.createSession(user);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Email or password is incorrect');
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('This account is not active');
    }

    return this.createSession(user);
  }

  async findActiveUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
        wallet: {
          select: {
            id: true,
            balance: true,
            currency: true,
            status: true,
          },
        },
      },
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Session is no longer valid');
    }

    const { status: _status, wallet, ...safeUser } = user;
    return {
      ...safeUser,
      wallet: wallet
        ? {
            ...wallet,
            balance: wallet.balance.toString(),
          }
        : null,
    };
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      throwApiError(UnauthorizedException, 'SESSION_INVALID', 'Session is no longer valid');
    }

    const isCurrentValid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!isCurrentValid) {
      throwApiError(
        UnauthorizedException,
        'INVALID_CREDENTIALS',
        'Current password is incorrect',
      );
    }

    if (dto.newPassword === dto.currentPassword) {
      throwApiError(
        BadRequestException,
        'PASSWORD_UNCHANGED',
        'New password must be different from your current password',
      );
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, this.passwordSaltRounds);
    const updatedUser = await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    const session = await this.createSession(updatedUser);
    return {
      accessToken: session.accessToken,
      tokenType: session.tokenType,
      passwordUpdatedAt: updatedUser.updatedAt.toISOString(),
    };
  }

  private async createSession(user: User) {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    return {
      accessToken: await this.jwtService.signAsync(payload),
      tokenType: 'Bearer',
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
      },
    };
  }
}
