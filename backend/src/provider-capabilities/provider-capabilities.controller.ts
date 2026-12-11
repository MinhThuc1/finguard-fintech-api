import {
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { EnvironmentMode } from '@prisma/client';
import { AdminRoleGuard } from '../admin/admin-role.guard';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ProviderCapabilitiesService } from './provider-capabilities.service';

@ApiTags('Provider Capabilities (Gate G0)')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired JWT' })
@Controller('provider-capabilities')
export class ProviderCapabilitiesController {
  constructor(
    private readonly capabilitiesService: ProviderCapabilitiesService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List verified SePay provider capabilities and G0 receipts' })
  @ApiQuery({ name: 'environment', enum: EnvironmentMode, required: false })
  @ApiOkResponse({ description: 'Provider capability matrix' })
  listCapabilities(@Query('environment') environment?: EnvironmentMode) {
    return this.capabilitiesService.listCapabilities(environment);
  }

  @Get('connections')
  @ApiOperation({ summary: 'List redacted provider connections (no raw secrets)' })
  @ApiQuery({ name: 'environment', enum: EnvironmentMode, required: false })
  @ApiOkResponse({ description: 'Redacted provider connections' })
  listConnections(@Query('environment') environment?: EnvironmentMode) {
    return this.capabilitiesService.listConnections(environment);
  }

  @Post('probe')
  @HttpCode(200)
  @UseGuards(AdminRoleGuard)
  @ApiOperation({
    summary: 'Run read-only Gate G0 probe against configured SePay credentials and persist receipts',
  })
  @ApiQuery({ name: 'environment', enum: EnvironmentMode, required: false })
  @ApiOkResponse({ description: 'G0 capability probe completed and receipts stored' })
  @ApiForbiddenResponse({ description: 'Administrator privileges required' })
  probeCapabilities(
    @CurrentUser() user: AuthenticatedUser,
    @Query('environment') environment?: EnvironmentMode,
  ) {
    return this.capabilitiesService.probeAndSyncCapabilities(user.email, environment);
  }
}
