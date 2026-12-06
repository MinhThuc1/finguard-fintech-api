import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { throwApiError } from '../common/api-error';

@Injectable()
export class AdminRoleGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    if (request.user?.role !== UserRole.ADMIN) {
      throwApiError(
        ForbiddenException,
        'ADMIN_REQUIRED',
        'Administrator privileges are required to access this resource',
      );
    }
    return true;
  }
}
