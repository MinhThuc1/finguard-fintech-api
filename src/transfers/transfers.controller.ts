import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Response } from 'express';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateTransferDto } from './dto/create-transfer.dto';
import { RecipientLookupQueryDto } from './dto/recipient-lookup-query.dto';
import { TransfersService } from './transfers.service';

@ApiTags('Transfers')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('transfers')
export class TransfersController {
  constructor(private readonly transfersService: TransfersService) {}

  @Get('recipient-lookup')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @ApiOperation({ summary: 'Look up an eligible P2P transfer recipient by email or walletId' })
  @ApiOkResponse({ description: 'Eligible recipient summary' })
  @ApiNotFoundResponse({ description: 'Recipient not found or inactive' })
  @ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired JWT' })
  recipientLookup(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: RecipientLookupQueryDto,
  ) {
    return this.transfersService.recipientLookup(user.id, query);
  }

  @Post()
  @ApiOperation({ summary: 'Execute an atomic, idempotent P2P wallet transfer' })
  @ApiCreatedResponse({ description: 'Transfer completed and both ledgers updated atomically' })
  @ApiOkResponse({ description: 'Idempotent replay returned existing transfer' })
  @ApiConflictResponse({ description: 'Idempotency key conflict' })
  @ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired JWT' })
  async createTransfer(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTransferDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.transfersService.createTransfer(user.id, dto);
    if (result.idempotentReplay) {
      res.status(200);
      res.setHeader('X-Idempotent-Replay', 'true');
      return { transfer: result.transfer, idempotentReplay: true };
    }

    res.status(201);
    return { transfer: result.transfer };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get details of a transfer where caller is sender or receiver' })
  @ApiOkResponse({ description: 'Transfer detail' })
  @ApiNotFoundResponse({ description: 'Transfer not found or not owned by caller' })
  @ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired JWT' })
  getTransferById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.transfersService.getTransferById(user.id, id);
  }
}
