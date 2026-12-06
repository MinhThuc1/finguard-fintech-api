import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Response } from 'express';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PaginationQueryDto } from '../common/pagination.dto';
import { AdminRoleGuard } from './admin-role.guard';
import { AdminService } from './admin.service';
import {
  CreateWalletAdjustmentDto,
  GetAdminUsersQueryDto,
  UpdateUserStatusDto,
  UpdateWalletStatusDto,
} from './dto/admin.dto';

@ApiTags('Admin')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, AdminRoleGuard)
@ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired JWT' })
@ApiForbiddenResponse({ description: 'Administrator role required or self/admin target forbidden' })
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('users')
  @ApiOperation({ summary: 'Search and list users with wallet summary (ADMIN only)' })
  @ApiOkResponse({ description: 'Paginated user and wallet list' })
  listUsers(@Query() query: GetAdminUsersQueryDto) {
    return this.adminService.listUsers(query);
  }

  @Get('users/:userId')
  @ApiOperation({ summary: 'Inspect user and wallet details (ADMIN only)' })
  @ApiOkResponse({ description: 'User and wallet detail' })
  @ApiNotFoundResponse({ description: 'User not found' })
  getUserDetail(@Param('userId', new ParseUUIDPipe()) userId: string) {
    return this.adminService.getUserDetail(userId);
  }

  @Get('users/:userId/audit-logs')
  @ApiOperation({ summary: 'List admin audit logs for a target user (ADMIN only)' })
  @ApiOkResponse({ description: 'Paginated admin audit logs' })
  getUserAuditLogs(
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.adminService.getUserAuditLogs(userId, query);
  }

  @Get('wallets/:walletId/transactions')
  @ApiOperation({ summary: 'Inspect ledger transactions of a target wallet (ADMIN only)' })
  @ApiOkResponse({ description: 'Paginated wallet transactions' })
  getWalletTransactions(
    @Param('walletId', new ParseUUIDPipe()) walletId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.adminService.getWalletTransactions(walletId, query);
  }

  @Get('wallets/:walletId/payments')
  @ApiOperation({ summary: 'Inspect top-up orders of a target wallet (ADMIN only)' })
  @ApiOkResponse({ description: 'Paginated wallet top-up orders' })
  getWalletPayments(
    @Param('walletId', new ParseUUIDPipe()) walletId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.adminService.getWalletPayments(walletId, query);
  }

  @Patch('wallets/:walletId/status')
  @ApiOperation({ summary: 'Freeze or unfreeze a user wallet with mandatory audit reason' })
  @ApiOkResponse({ description: 'Wallet status updated' })
  updateWalletStatus(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('walletId', new ParseUUIDPipe()) walletId: string,
    @Body() dto: UpdateWalletStatusDto,
  ) {
    return this.adminService.updateWalletStatus(admin.id, walletId, dto);
  }

  @Patch('users/:userId/status')
  @ApiOperation({ summary: 'Suspend or reactivate a user account with mandatory audit reason' })
  @ApiOkResponse({ description: 'User status updated' })
  updateUserStatus(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body() dto: UpdateUserStatusDto,
  ) {
    return this.adminService.updateUserStatus(admin.id, userId, dto);
  }

  @Post('wallets/:walletId/adjustments')
  @ApiOperation({ summary: 'Post an audited, idempotent REFUND or ADJUSTMENT to a wallet' })
  @ApiCreatedResponse({ description: 'Adjustment posted atomically' })
  @ApiOkResponse({ description: 'Idempotent replay returned existing transaction' })
  @ApiConflictResponse({ description: 'Idempotency key conflict' })
  async createWalletAdjustment(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('walletId', new ParseUUIDPipe()) walletId: string,
    @Body() dto: CreateWalletAdjustmentDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.adminService.createWalletAdjustment(
      admin.id,
      walletId,
      dto,
    );
    if (result.idempotentReplay) {
      res.status(HttpStatus.OK);
    }
    return result;
  }
}
