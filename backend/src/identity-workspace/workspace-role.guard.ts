import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { MembershipStatus, WorkspaceRole } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { throwApiError } from '../common/api-error';
import { PrismaService } from '../database/prisma.service';

export const WORKSPACE_ROLES_KEY = 'workspace_roles';

export const RequireWorkspaceRoles = (...roles: WorkspaceRole[]) =>
  SetMetadata(WORKSPACE_ROLES_KEY, roles);

@Injectable()
export class WorkspaceRoleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles =
      this.reflector.getAllAndOverride<WorkspaceRole[]>(WORKSPACE_ROLES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    const request = context.switchToHttp().getRequest<{
      user?: AuthenticatedUser;
      params?: { wid?: string };
      workspaceMembership?: unknown;
    }>();

    const userId = request.user?.id;
    const workspaceId = request.params?.wid;

    if (!userId || !workspaceId) {
      throwApiError(
        ForbiddenException,
        'WORKSPACE_ACCESS_DENIED',
        'Valid user session and workspace scope are required',
      );
    }

    const membership = await this.prisma.membership.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId,
          userId,
        },
      },
    });

    if (!membership || membership.status !== MembershipStatus.ACTIVE) {
      await this.recordDeniedAudit(workspaceId, userId, 'MEMBERSHIP_INACTIVE');
      throwApiError(
        ForbiddenException,
        'WORKSPACE_ACCESS_DENIED',
        'Active workspace membership is required',
      );
    }

    if (requiredRoles.length > 0) {
      const hasRole = requiredRoles.some((role) =>
        membership.roles.includes(role),
      );
      if (!hasRole) {
        await this.recordDeniedAudit(workspaceId, userId, 'WORKSPACE_ROLE_REQUIRED');
        throwApiError(
          ForbiddenException,
          'WORKSPACE_ROLE_REQUIRED',
          'Insufficient workspace role for this operation',
        );
      }
    }

    request.workspaceMembership = membership;
    return true;
  }

  private async recordDeniedAudit(
    workspaceId: string,
    actorId: string,
    reasonCode: string,
  ) {
    try {
      await this.prisma.auditEvent.create({
        data: {
          workspaceId,
          actorType: 'USER',
          actorId,
          action: 'WORKSPACE_ACCESS_CHECK',
          subjectType: 'WORKSPACE',
          subjectId: workspaceId,
          decision: 'DENIED',
          reasonCode,
        },
      });
    } catch {
      // Never mask the 403 error if audit logging fails
    }
  }
}
