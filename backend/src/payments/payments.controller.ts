import {
  Body,
  Controller,
  Get,
  HttpCode,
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
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateTopUpDto } from './dto/create-top-up.dto';
import { GetPaymentsQueryDto } from './dto/get-payments-query.dto';
import { PaymentsService } from './payments.service';

@ApiTags('Payments')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('top-up')
  @ApiOperation({ summary: 'Create a SePay VietQR/VA top-up payment order (idempotent)' })
  @ApiCreatedResponse({ description: 'Top-up payment order created' })
  @ApiOkResponse({ description: 'Idempotent replay returned existing top-up payment order' })
  @ApiConflictResponse({ description: 'Idempotency key conflict or concurrent pending limit reached' })
  @ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired JWT' })
  async createTopUp(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTopUpDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.paymentsService.createTopUp(user.id, dto);
    if (result.idempotentReplay) {
      res.status(200);
      res.setHeader('X-Idempotent-Replay', 'true');
      return { payment: result.payment, idempotentReplay: true };
    }

    res.status(201);
    return { payment: result.payment };
  }

  @Get()
  @ApiOperation({ summary: 'List top-up payment orders owned by the authenticated user' })
  @ApiOkResponse({ description: 'Paginated top-up payment orders (lazy-expired if overdue)' })
  @ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired JWT' })
  getPayments(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: GetPaymentsQueryDto,
  ) {
    return this.paymentsService.getPayments(user.id, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single top-up payment order for polling (lazy-expires if overdue)' })
  @ApiOkResponse({ description: 'Top-up payment order status and serverTime' })
  @ApiNotFoundResponse({ description: 'Payment not found or not owned by caller' })
  @ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired JWT' })
  getPaymentById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.paymentsService.getPaymentById(user.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cancel an unpaid pending top-up payment order' })
  @ApiOkResponse({ description: 'Payment cancelled' })
  @ApiConflictResponse({ description: 'Payment already paid or not cancellable' })
  @ApiNotFoundResponse({ description: 'Payment not found or not owned by caller' })
  @ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired JWT' })
  cancelPayment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.paymentsService.cancelPayment(user.id, id);
  }
}
