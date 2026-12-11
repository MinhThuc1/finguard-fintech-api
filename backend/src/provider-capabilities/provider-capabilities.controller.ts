import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { WorkspaceRole } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  RequireWorkspaceRoles,
  WorkspaceRoleGuard,
} from '../identity-workspace/workspace-role.guard';
import {
  CreateProviderConnectionDto,
  UpdateWorkspaceSettingsDto,
} from './dto/provider-capabilities.dto';
import { ProviderCapabilitiesService } from './provider-capabilities.service';

@ApiTags('Workspace Config, Capabilities & Bank Accounts (G0 / CFG / BANK)')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, WorkspaceRoleGuard)
@ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired JWT' })
@ApiForbiddenResponse({ description: 'Insufficient workspace role or non-member' })
@Controller('api/v1/workspaces/:wid/:mode')
export class ProviderCapabilitiesController {
  constructor(
    private readonly capabilitiesService: ProviderCapabilitiesService,
  ) {}

  @Get('settings')
  @ApiOperation({
    operationId: 'CFG_01',
    summary: 'Get redacted workspace settings for selected mode',
  })
  @ApiOkResponse({ description: 'Workspace settings' })
  getSettings(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @Param('mode') mode: string,
  ) {
    return this.capabilitiesService.getSettings(wid, mode);
  }

  @Patch('settings')
  @RequireWorkspaceRoles(WorkspaceRole.OWNER)
  @ApiOperation({
    operationId: 'CFG_02',
    summary: 'Update workspace settings (requires valid LIVE receipt to enable LIVE)',
  })
  updateSettings(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @Param('mode') mode: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateWorkspaceSettingsDto,
  ) {
    return this.capabilitiesService.updateSettings(wid, mode, user.id, dto);
  }

  @Get('connections')
  @RequireWorkspaceRoles(
    WorkspaceRole.OWNER,
    WorkspaceRole.FINANCE,
    WorkspaceRole.AUDITOR,
  )
  @ApiOperation({
    operationId: 'CFG_03',
    summary: 'List redacted provider connections in workspace scope',
  })
  listConnections(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @Param('mode') mode: string,
  ) {
    return this.capabilitiesService.listConnections(wid, mode);
  }

  @Post('connections')
  @HttpCode(202)
  @RequireWorkspaceRoles(WorkspaceRole.OWNER)
  @ApiOperation({
    operationId: 'CFG_04',
    summary: 'Register a provider connection using an opaque vault/env reference',
  })
  createConnection(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @Param('mode') mode: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateProviderConnectionDto,
  ) {
    return this.capabilitiesService.createConnection(wid, mode, user.id, dto);
  }

  @Post('connections/:id/verify')
  @HttpCode(202)
  @RequireWorkspaceRoles(WorkspaceRole.OWNER)
  @ApiOperation({
    operationId: 'CFG_05',
    summary: 'Run read-only Gate G0 probe for a provider connection and persist receipts',
  })
  verifyConnection(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @Param('mode') mode: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.capabilitiesService.verifyConnection(wid, mode, id, user.email);
  }

  @Post('connections/:id/revoke')
  @HttpCode(202)
  @RequireWorkspaceRoles(WorkspaceRole.OWNER)
  @ApiOperation({
    operationId: 'CFG_06',
    summary: 'Revoke a provider connection and block its capabilities',
  })
  revokeConnection(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @Param('mode') mode: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.capabilitiesService.revokeConnection(wid, mode, id, user.id);
  }

  @Get('capabilities')
  @ApiOperation({
    operationId: 'CFG_07',
    summary: 'List verified provider capabilities and G0 receipts in workspace scope',
  })
  listCapabilities(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @Param('mode') mode: string,
  ) {
    return this.capabilitiesService.listCapabilities(wid, mode);
  }

  @Get('bank-accounts')
  @RequireWorkspaceRoles(
    WorkspaceRole.FINANCE,
    WorkspaceRole.OWNER,
    WorkspaceRole.AUDITOR,
  )
  @ApiOperation({
    operationId: 'BANK_01',
    summary: 'List masked provider bank accounts synced in workspace scope',
  })
  listBankAccounts(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @Param('mode') mode: string,
  ) {
    return this.capabilitiesService.listBankAccounts(wid, mode);
  }

  @Get('bank-accounts/:id')
  @RequireWorkspaceRoles(
    WorkspaceRole.FINANCE,
    WorkspaceRole.OWNER,
    WorkspaceRole.AUDITOR,
  )
  @ApiOperation({
    operationId: 'BANK_03',
    summary: 'Get masked provider bank account detail',
  })
  getBankAccount(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @Param('mode') mode: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.capabilitiesService.getBankAccount(wid, mode, id);
  }

  @Get('bank-accounts/:id/va-options')
  @RequireWorkspaceRoles(WorkspaceRole.FINANCE, WorkspaceRole.OWNER)
  @ApiOperation({
    operationId: 'BANK_06',
    summary: 'Discover bank-specific VCB terminals or Sacombank VA prefixes',
  })
  getVaOptions(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @Param('mode') mode: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.capabilitiesService.getBankAccountVaOptions(wid, mode, id);
  }
}
