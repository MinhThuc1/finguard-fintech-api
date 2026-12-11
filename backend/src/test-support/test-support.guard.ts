import {
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { throwApiError } from '../common/api-error';

@Injectable()
export class TestSupportGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const appEnv = (
      this.configService.get<string>('APP_ENV') ??
      this.configService.get<string>('NODE_ENV', 'development')
    )
      .trim()
      .toLowerCase();

    const enabled =
      this.configService
        .get<string>('ENABLE_TEST_SUPPORT', 'false')
        .trim()
        .toLowerCase() === 'true';

    if (appEnv === 'production' || !enabled) {
      throwApiError(
        NotFoundException,
        'RESOURCE_NOT_FOUND',
        'Endpoint is not available in this environment',
      );
    }

    const expectedKey = this.configService
      .get<string>('TEST_SUPPORT_KEY', '')
      .trim();

    const request = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string | string[] | undefined> }>();
    const rawHeader = request.headers['x-test-support-key'];
    const providedKey = Array.isArray(rawHeader)
      ? rawHeader[0]?.trim()
      : rawHeader?.trim();

    if (!expectedKey || !providedKey) {
      throwApiError(
        UnauthorizedException,
        'INVALID_TEST_SUPPORT_KEY',
        'Valid X-Test-Support-Key header is required',
      );
    }

    const expectedBuf = Buffer.from(expectedKey, 'utf8');
    const providedBuf = Buffer.from(providedKey, 'utf8');
    if (
      expectedBuf.length !== providedBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, providedBuf)
    ) {
      throwApiError(
        UnauthorizedException,
        'INVALID_TEST_SUPPORT_KEY',
        'Valid X-Test-Support-Key header is required',
      );
    }

    return true;
  }
}
