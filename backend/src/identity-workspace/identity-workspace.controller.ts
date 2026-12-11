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
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { WorkspaceRole } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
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
import { IdentityWorkspaceService } from './identity-workspace.service';
import {
  RequireWorkspaceRoles,
  WorkspaceRoleGuard,
} from './workspace-role.guard';

@ApiTags('MF-01 Identity, Workspace & Roles (v1)')
@Controller('api/v1')
export class IdentityWorkspaceController {
  constructor(private readonly service: IdentityWorkspaceService) {}

  @Post('auth/register')
  @HttpCode(202)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  @ApiOperation({ operationId: 'AUTH_01', summary: 'Register pending user and queue email verification' })
  @ApiOkResponse({ description: 'Registration accepted (202)' })
  @ApiConflictResponse({ description: 'Email already registered' })
  register(@Body() dto: V1RegisterDto) {
    return this.service.register(dto);
  }

  @Post('auth/verify-email')
  @HttpCode(200)
  @ApiOperation({ operationId: 'AUTH_02', summary: 'Verify email with single-use challenge token' })
  @ApiOkResponse({ description: 'User activated' })
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.service.verifyEmail(dto);
  }

  @Post('auth/resend-verification')
  @HttpCode(202)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @ApiOperation({ operationId: 'AUTH_11', summary: 'Resend verification challenge (rate-limited)' })
  resendVerification(@Body() dto: ResendVerificationDto) {
    return this.service.resendVerification(dto);
  }

  @Post('auth/login')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @ApiOperation({ operationId: 'AUTH_03', summary: 'Login active verified user and issue refresh session' })
  @ApiOkResponse({ description: 'Access JWT and refresh token issued' })
  @ApiUnauthorizedResponse({ description: 'Invalid credentials or inactive account' })
  login(@Body() dto: V1LoginDto) {
    return this.service.login(dto);
  }

  @Post('auth/refresh')
  @HttpCode(200)
  @ApiOperation({ operationId: 'AUTH_04', summary: 'Rotate refresh token (revokes all sessions on reuse)' })
  @ApiOkResponse({ description: 'New access JWT and rotated refresh token issued' })
  refresh(@Body() dto: RefreshSessionDto) {
    return this.service.refreshSession(dto);
  }

  @Post('auth/logout')
  @HttpCode(204)
  @ApiOperation({ operationId: 'AUTH_05', summary: 'Revoke refresh session' })
  @ApiNoContentResponse({ description: 'Session revoked' })
  logout(@Body() dto: LogoutSessionDto) {
    return this.service.logout(dto);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT')
  @ApiOperation({ operationId: 'AUTH_06', summary: 'Get authenticated user identity and workspace memberships' })
  @ApiOkResponse({ description: 'User profile and memberships' })
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getMe(user.id);
  }

  @Post('workspaces')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT')
  @ApiOperation({ operationId: 'AUTH_07', summary: 'Create workspace, OWNER membership, and SANDBOX settings' })
  @ApiCreatedResponse({ description: 'Workspace created atomically' })
  createWorkspace(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateWorkspaceDto,
  ) {
    return this.service.createWorkspace(user.id, dto);
  }

  @Get('workspaces/:wid/members')
  @UseGuards(JwtAuthGuard, WorkspaceRoleGuard)
  @RequireWorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.AUDITOR)
  @ApiBearerAuth('JWT')
  @ApiOperation({ operationId: 'AUTH_08', summary: 'List workspace members (OWNER or AUDITOR)' })
  @ApiForbiddenResponse({ description: 'Insufficient workspace role or non-member' })
  listMembers(@Param('wid', new ParseUUIDPipe()) wid: string) {
    return this.service.listMembers(wid);
  }

  @Post('workspaces/:wid/members/invitations')
  @HttpCode(202)
  @UseGuards(JwtAuthGuard, WorkspaceRoleGuard)
  @RequireWorkspaceRoles(WorkspaceRole.OWNER)
  @ApiBearerAuth('JWT')
  @ApiOperation({ operationId: 'AUTH_09', summary: 'Invite a user to workspace with specific roles (OWNER)' })
  inviteMember(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: InviteMemberDto,
  ) {
    return this.service.inviteMember(wid, user.id, dto);
  }

  @Post('workspaces/:wid/invitations/redeem')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT')
  @ApiOperation({ operationId: 'AUTH_12', summary: 'Redeem single-use workspace invitation token' })
  redeemInvitation(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RedeemInvitationDto,
  ) {
    return this.service.redeemInvitation(wid, user.id, dto);
  }

  @Patch('workspaces/:wid/members/:memberId')
  @UseGuards(JwtAuthGuard, WorkspaceRoleGuard)
  @RequireWorkspaceRoles(WorkspaceRole.OWNER)
  @ApiBearerAuth('JWT')
  @ApiOperation({ operationId: 'AUTH_10', summary: 'Update or revoke workspace member roles (OWNER)' })
  @ApiConflictResponse({ description: 'Cannot remove or revoke last active OWNER' })
  updateMember(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @Param('memberId', new ParseUUIDPipe()) memberId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateMemberDto,
  ) {
    return this.service.updateMember(wid, user.id, memberId, dto);
  }
}
