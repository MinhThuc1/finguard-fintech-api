import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ChallengePurpose,
  EnvironmentMode,
  MembershipStatus,
  UserRole,
  UserStatus,
  WorkspaceRole,
  WorkspaceStatus,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { throwApiError } from '../common/api-error';
import { PrismaService } from '../database/prisma.service';
import { IdentityMailService } from './identity-mail.service';
import {
  CreateWorkspaceDto,
  InviteMemberDto,
  LogoutSessionDto,
  RedeemInvitationDto,
  RefreshSessionDto,
  ResendVerificationDto,
  UpdateMemberDto,
  V1LoginDto,
  V1RegisterDto,
  VerifyEmailDto,
} from './dto/identity-workspace.dto';

@Injectable()
export class IdentityWorkspaceService {
  private readonly passwordSaltRounds = 12;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Optional() private readonly mailService?: IdentityMailService,
  ) {}

  private wrap(data: unknown, environment: EnvironmentMode = EnvironmentMode.SANDBOX) {
    return {
      data,
      meta: {
        requestId: crypto.randomUUID(),
        environment,
      },
    };
  }

  private sha256(raw: string): string {
    return crypto.createHash('sha256').update(raw).digest('hex');
  }

  private isNonProd(): boolean {
    const appEnv = (
      this.configService.get<string>('APP_ENV') ??
      this.configService.get<string>('NODE_ENV', 'development')
    )
      .trim()
      .toLowerCase();
    return appEnv !== 'production';
  }

  private buildSlug(name: string, explicitSlug?: string): string {
    if (explicitSlug) return explicitSlug;
    const base = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    const suffix = crypto.randomBytes(3).toString('hex');
    return `${base || 'workspace'}-${suffix}`;
  }

  // AUTH-01: Register pending user + email verification challenge
  async register(dto: V1RegisterDto) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, status: true },
    });

    if (existing) {
      // Generic 202 semantics on duplicate or conflict? Spec AUTH-01 says "Valid unique email; pending verification; 202".
      throwApiError(
        ConflictException,
        'EMAIL_ALREADY_REGISTERED',
        'An account with this email already exists',
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, this.passwordSaltRounds);
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.sha256(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const outboxEventId = crypto.randomUUID();
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: dto.email,
          fullName: dto.fullName,
          passwordHash,
          status: UserStatus.PENDING,
        },
      });

      await tx.identityChallenge.create({
        data: {
          userId: created.id,
          purpose: ChallengePurpose.EMAIL_VERIFY,
          tokenHash,
          expiresAt,
        },
      });

      await tx.identityOutbox.create({
        data: {
          eventId: outboxEventId,
          userId: created.id,
          eventType: 'IDENTITY_EMAIL_VERIFICATION_REQUESTED',
          payloadJson: {
            userId: created.id,
            purpose: ChallengePurpose.EMAIL_VERIFY,
            expiresAt: expiresAt.toISOString(),
          },
        },
      });

      return created;
    });

    const delivery = this.mailService
      ? await this.mailService.sendVerificationEmail({
          to: user.email,
          fullName: user.fullName,
          token: rawToken,
          expiresAt,
        })
      : { delivered: false, transport: 'console-dev' as const };

    if (delivery.delivered && this.prisma.identityOutbox?.update) {
      await this.prisma.identityOutbox
        .update({
          where: { eventId: outboxEventId },
          data: { publishedAt: new Date() },
        })
        .catch(() => undefined);
    }

    return this.wrap({
      userId: user.id,
      email: user.email,
      status: user.status,
      emailDelivery: delivery.transport,
      message: 'Registration accepted. Please verify your email.',
      ...(this.isNonProd() ? { devVerificationToken: rawToken } : {}),
    });
  }

  // AUTH-02: Single-use email verification
  async verifyEmail(dto: VerifyEmailDto) {
    const tokenHash = this.sha256(dto.token.trim());
    const now = new Date();

    const user = await this.prisma.$transaction(async (tx) => {
      const challenge = await tx.identityChallenge.findUnique({
        where: { tokenHash },
      });

      if (
        !challenge ||
        challenge.purpose !== ChallengePurpose.EMAIL_VERIFY ||
        challenge.consumedAt !== null ||
        challenge.expiresAt <= now
      ) {
        throwApiError(
          BadRequestException,
          'INVALID_OR_EXPIRED_CHALLENGE',
          'Verification token is invalid or has expired',
        );
      }

      const updatedChallenge = await tx.identityChallenge.updateMany({
        where: {
          id: challenge.id,
          consumedAt: null,
        },
        data: {
          consumedAt: now,
          attemptCount: { increment: 1 },
        },
      });

      if (updatedChallenge.count !== 1) {
        throwApiError(
          BadRequestException,
          'INVALID_OR_EXPIRED_CHALLENGE',
          'Verification token has already been consumed',
        );
      }

      const updatedUser = await tx.user.update({
        where: { id: challenge.userId },
        data: {
          status: UserStatus.ACTIVE,
          emailVerifiedAt: now,
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          status: true,
          emailVerifiedAt: true,
        },
      });

      if (tx.wallet?.upsert) {
        await tx.wallet.upsert({
          where: { userId: updatedUser.id },
          update: {},
          create: { userId: updatedUser.id },
        });
      }

      return updatedUser;
    });

    return this.wrap({ user });
  }

  // AUTH-11: Rate-limited generic resend verification
  async resendVerification(dto: ResendVerificationDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, email: true, fullName: true, status: true },
    });

    let devToken: string | undefined;

    if (user && user.status === UserStatus.PENDING) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = this.sha256(rawToken);
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const outboxEventId = crypto.randomUUID();

      await this.prisma.$transaction(async (tx) => {
        await tx.identityChallenge.create({
          data: {
            userId: user.id,
            purpose: ChallengePurpose.EMAIL_VERIFY,
            tokenHash,
            expiresAt,
          },
        });
        await tx.identityOutbox.create({
          data: {
            eventId: outboxEventId,
            userId: user.id,
            eventType: 'IDENTITY_EMAIL_VERIFICATION_RESENT',
            payloadJson: {
              userId: user.id,
              expiresAt: expiresAt.toISOString(),
            },
          },
        });
      });

      const delivery = this.mailService
        ? await this.mailService.sendVerificationEmail({
            to: user.email ?? dto.email,
            fullName: user.fullName ?? 'FinGuard User',
            token: rawToken,
            expiresAt,
          })
        : { delivered: false, transport: 'console-dev' as const };

      if (delivery.delivered && this.prisma.identityOutbox?.update) {
        await this.prisma.identityOutbox
          .update({
            where: { eventId: outboxEventId },
            data: { publishedAt: new Date() },
          })
          .catch(() => undefined);
      }

      if (this.isNonProd()) {
        devToken = rawToken;
      }
    }

    return this.wrap({
      message: 'If the account is pending verification, a new challenge has been queued.',
      ...(devToken ? { devVerificationToken: devToken } : {}),
    });
  }

  // AUTH-03: Login + issue JWT + AuthSession refresh token
  async login(dto: V1LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throwApiError(
        UnauthorizedException,
        'INVALID_CREDENTIALS',
        'Email or password is incorrect',
      );
    }

    if (user.status !== UserStatus.ACTIVE) {
      throwApiError(
        UnauthorizedException,
        'ACCOUNT_NOT_ACTIVE',
        `Account is ${user.status} and cannot sign in`,
      );
    }

    return this.issueSessionTokens(user);
  }

  private async issueSessionTokens(
    user: { id: string; email: string; fullName: string; role: UserRole },
    rotatedFrom?: string,
  ) {
    const rawRefresh = crypto.randomBytes(32).toString('hex');
    const refreshHash = this.sha256(rawRefresh);
    const refreshExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await this.prisma.authSession.create({
      data: {
        userId: user.id,
        refreshHash,
        expiresAt: refreshExpiresAt,
        rotatedFrom: rotatedFrom ?? null,
      },
    });

    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      email: user.email,
      role: user.role,
    });

    return this.wrap({
      accessToken,
      refreshToken: rawRefresh,
      tokenType: 'Bearer',
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
      },
    });
  }

  // AUTH-04: Refresh token rotation with reuse detection
  async refreshSession(dto: RefreshSessionDto) {
    const refreshHash = this.sha256(dto.refreshToken.trim());
    const now = new Date();

    const session = await this.prisma.authSession.findUnique({
      where: { refreshHash },
      include: { user: true },
    });

    if (!session) {
      throwApiError(
        UnauthorizedException,
        'INVALID_REFRESH_TOKEN',
        'Refresh token is invalid',
      );
    }

    if (session.revokedAt !== null) {
      // Reuse detected: revoke all active sessions for this user
      await this.prisma.authSession.updateMany({
        where: { userId: session.userId, revokedAt: null },
        data: { revokedAt: now },
      });
      throwApiError(
        UnauthorizedException,
        'REFRESH_TOKEN_REUSED',
        'Refresh token reuse detected; all sessions have been revoked',
      );
    }

    if (session.expiresAt <= now || session.user.status !== UserStatus.ACTIVE) {
      await this.prisma.authSession.update({
        where: { id: session.id },
        data: { revokedAt: now },
      });
      throwApiError(
        UnauthorizedException,
        'SESSION_EXPIRED',
        'Refresh session has expired or user is inactive',
      );
    }

    await this.prisma.authSession.update({
      where: { id: session.id },
      data: { revokedAt: now },
    });

    return this.issueSessionTokens(session.user, session.id);
  }

  // AUTH-05: Logout (revoke refresh session)
  async logout(dto: LogoutSessionDto) {
    const refreshHash = this.sha256(dto.refreshToken.trim());
    await this.prisma.authSession.updateMany({
      where: { refreshHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  // AUTH-06: Get own identity + workspace memberships
  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
        emailVerifiedAt: true,
        memberships: {
          where: { status: { in: [MembershipStatus.ACTIVE, MembershipStatus.INVITED] } },
          include: {
            workspace: {
              select: {
                id: true,
                name: true,
                slug: true,
                status: true,
                timezone: true,
              },
            },
          },
        },
      },
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      throwApiError(UnauthorizedException, 'SESSION_INVALID', 'Session is no longer valid');
    }

    return this.wrap({ user });
  }

  // AUTH-07: Create workspace + OWNER membership + SANDBOX settings atomically
  async createWorkspace(userId: string, dto: CreateWorkspaceDto) {
    const slug = this.buildSlug(dto.name, dto.slug);

    if (dto.slug) {
      const existingSlug = await this.prisma.workspace.findUnique({
        where: { slug },
        select: { id: true },
      });
      if (existingSlug) {
        throwApiError(
          ConflictException,
          'WORKSPACE_SLUG_CONFLICT',
          'Workspace slug is already in use',
        );
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: {
          name: dto.name,
          slug,
          status: WorkspaceStatus.ACTIVE,
          ownerUserId: userId,
          timezone: dto.timezone?.trim() || 'Asia/Ho_Chi_Minh',
        },
      });

      const membership = await tx.membership.create({
        data: {
          workspaceId: workspace.id,
          userId,
          status: MembershipStatus.ACTIVE,
          roles: [WorkspaceRole.OWNER],
        },
      });

      const settings = await tx.workspaceSettings.create({
        data: {
          workspaceId: workspace.id,
          environment: EnvironmentMode.SANDBOX,
        },
      });

      return { workspace, membership, settings };
    });

    return this.wrap({
      workspace: created.workspace,
      membership: created.membership,
      settings: {
        ...created.settings,
        approvalLimitVnd: created.settings.approvalLimitVnd.toString(),
        liveCollectionCapVnd: created.settings.liveCollectionCapVnd.toString(),
      },
    });
  }

  // AUTH-08: List workspace members (OWNER / AUDITOR)
  async listMembers(workspaceId: string) {
    const members = await this.prisma.membership.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'asc' },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            status: true,
          },
        },
      },
    });

    return this.wrap({ items: members });
  }

  // AUTH-09: Invite member to workspace (OWNER only)
  async inviteMember(
    workspaceId: string,
    ownerUserId: string,
    dto: InviteMemberDto,
  ) {
    const invitee = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, email: true, status: true },
    });

    if (!invitee) {
      throwApiError(
        NotFoundException,
        'USER_NOT_FOUND',
        'No registered user found with that email',
      );
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.sha256(rawToken);
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);

    const membership = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.membership.findUnique({
        where: {
          workspaceId_userId: { workspaceId, userId: invitee.id },
        },
      });

      if (existing && existing.status === MembershipStatus.ACTIVE) {
        throwApiError(
          ConflictException,
          'MEMBER_ALREADY_ACTIVE',
          'User is already an active member of this workspace',
        );
      }

      const upserted = existing
        ? await tx.membership.update({
            where: { id: existing.id },
            data: {
              status: MembershipStatus.INVITED,
              roles: dto.roles,
              invitedBy: ownerUserId,
            },
          })
        : await tx.membership.create({
            data: {
              workspaceId,
              userId: invitee.id,
              status: MembershipStatus.INVITED,
              roles: dto.roles,
              invitedBy: ownerUserId,
            },
          });

      await tx.identityChallenge.create({
        data: {
          userId: invitee.id,
          purpose: ChallengePurpose.WORKSPACE_INVITE,
          tokenHash,
          workspaceId,
          expiresAt,
        },
      });

      await tx.identityOutbox.create({
        data: {
          eventId: crypto.randomUUID(),
          userId: invitee.id,
          workspaceId,
          eventType: 'WORKSPACE_INVITATION_ISSUED',
          payloadJson: {
            workspaceId,
            inviteeUserId: invitee.id,
            roles: dto.roles,
            expiresAt: expiresAt.toISOString(),
          },
        },
      });

      return upserted;
    });

    return this.wrap({
      membership,
      ...(this.isNonProd() ? { devInvitationToken: rawToken } : {}),
    });
  }

  // AUTH-12: Redeem workspace invitation
  async redeemInvitation(
    workspaceId: string,
    userId: string,
    dto: RedeemInvitationDto,
  ) {
    const tokenHash = this.sha256(dto.token.trim());
    const now = new Date();

    const membership = await this.prisma.$transaction(async (tx) => {
      const challenge = await tx.identityChallenge.findUnique({
        where: { tokenHash },
      });

      if (
        !challenge ||
        challenge.purpose !== ChallengePurpose.WORKSPACE_INVITE ||
        challenge.userId !== userId ||
        challenge.workspaceId !== workspaceId ||
        challenge.consumedAt !== null ||
        challenge.expiresAt <= now
      ) {
        throwApiError(
          BadRequestException,
          'INVALID_OR_EXPIRED_INVITATION',
          'Invitation token is invalid, expired, or belongs to another account',
        );
      }

      const consumed = await tx.identityChallenge.updateMany({
        where: { id: challenge.id, consumedAt: null },
        data: { consumedAt: now, attemptCount: { increment: 1 } },
      });

      if (consumed.count !== 1) {
        throwApiError(
          BadRequestException,
          'INVALID_OR_EXPIRED_INVITATION',
          'Invitation token has already been redeemed',
        );
      }

      return tx.membership.update({
        where: {
          workspaceId_userId: { workspaceId, userId },
        },
        data: {
          status: MembershipStatus.ACTIVE,
        },
      });
    });

    return this.wrap({ membership });
  }

  // AUTH-10: Update/revoke member roles (blocks removing last OWNER)
  async updateMember(
    workspaceId: string,
    actorUserId: string,
    memberId: string,
    dto: UpdateMemberDto,
  ) {
    if (!dto.roles && !dto.status) {
      throwApiError(
        BadRequestException,
        'VALIDATION_ERROR',
        'At least one of roles or status must be provided',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const target = await tx.membership.findFirst({
        where: { id: memberId, workspaceId },
      });

      if (!target) {
        throwApiError(
          NotFoundException,
          'RESOURCE_NOT_FOUND',
          'Workspace member not found',
        );
      }

      const nextRoles = dto.roles ?? target.roles;
      const nextStatus = dto.status ?? target.status;

      const wasActiveOwner =
        target.status === MembershipStatus.ACTIVE &&
        target.roles.includes(WorkspaceRole.OWNER);
      const remainsActiveOwner =
        nextStatus === MembershipStatus.ACTIVE &&
        nextRoles.includes(WorkspaceRole.OWNER);

      if (wasActiveOwner && !remainsActiveOwner) {
        const otherActiveOwners = await tx.membership.count({
          where: {
            workspaceId,
            id: { not: target.id },
            status: MembershipStatus.ACTIVE,
            roles: { has: WorkspaceRole.OWNER },
          },
        });

        if (otherActiveOwners === 0) {
          throwApiError(
            ConflictException,
            'LAST_OWNER_REQUIRED',
            'Cannot remove or revoke the last active OWNER of the workspace',
          );
        }
      }

      const saved = await tx.membership.update({
        where: { id: target.id },
        data: {
          roles: nextRoles,
          status: nextStatus,
        },
      });

      await tx.auditEvent.create({
        data: {
          workspaceId,
          actorType: 'USER',
          actorId: actorUserId,
          action: 'MEMBERSHIP_UPDATED',
          subjectType: 'MEMBERSHIP',
          subjectId: target.id,
          decision: 'ALLOWED',
          redactedMetadata: {
            previousRoles: target.roles,
            nextRoles,
            previousStatus: target.status,
            nextStatus,
          },
        },
      });

      return saved;
    });

    return this.wrap({ membership: updated });
  }
}
