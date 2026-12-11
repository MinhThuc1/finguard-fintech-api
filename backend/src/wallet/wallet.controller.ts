import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { GetTransactionsQueryDto } from './dto/get-transactions-query.dto';
import { WalletService } from './wallet.service';

@ApiTags('Wallet')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('wallet')
export class WalletController {
  constructor(private readonly walletService: WalletService) {}

  @Get()
  @ApiOperation({ summary: 'Get authenticated user wallet balance, status, and transaction limits' })
  @ApiOkResponse({ description: 'Wallet summary, env-configured limits, and active pending top-up' })
  @ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired JWT' })
  getWallet(@CurrentUser() user: AuthenticatedUser) {
    return this.walletService.getWalletSummary(user.id);
  }

  @Get('transactions')
  @ApiOperation({ summary: 'Get paginated wallet ledger transactions for the authenticated user' })
  @ApiOkResponse({ description: 'Paginated wallet transaction history with counterparties' })
  @ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired JWT' })
  getTransactions(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: GetTransactionsQueryDto,
  ) {
    return this.walletService.getTransactions(user.id, query);
  }

  @Get('transactions/:id')
  @ApiOperation({ summary: 'Get a single wallet transaction owned by the authenticated user' })
  @ApiOkResponse({ description: 'Wallet transaction detail' })
  @ApiNotFoundResponse({ description: 'Transaction not found or not owned by caller' })
  @ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired JWT' })
  getTransactionById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.walletService.getTransactionById(user.id, id);
  }
}
