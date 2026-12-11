import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  RawBodyRequest,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { WorkspaceRole } from '@prisma/client';
import { Request, Response } from 'express';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  RequireWorkspaceRoles,
  WorkspaceRoleGuard,
} from '../identity-workspace/workspace-role.guard';
import { CreateGatewayIntentDto } from './dto/gateway.dto';
import { GatewayService } from './gateway.service';

@ApiTags('Gateway Payment Intents (Gate G3 - COL)')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, WorkspaceRoleGuard)
@Controller('api/v1/workspaces/:wid/:mode')
export class GatewayWorkspaceController {
  constructor(private readonly gatewayService: GatewayService) {}

  @Post('payment-intents')
  @HttpCode(202)
  @RequireWorkspaceRoles(
    WorkspaceRole.CASHIER,
    WorkspaceRole.FINANCE,
    WorkspaceRole.OWNER,
  )
  @ApiOperation({
    operationId: 'COL_01',
    summary: 'Create a SePay Payment Gateway intent for a sales order',
  })
  async createIntent(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @Param('mode') mode: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateGatewayIntentDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.gatewayService.createPaymentIntent(
      wid,
      mode,
      user.id,
      dto,
    );
    if (result.idempotentReplay) {
      res.status(HttpStatus.OK);
    }
    return result;
  }

  @Get('payment-intents/:id')
  @RequireWorkspaceRoles(
    WorkspaceRole.CASHIER,
    WorkspaceRole.FINANCE,
    WorkspaceRole.OWNER,
    WorkspaceRole.AUDITOR,
  )
  @ApiOperation({
    operationId: 'COL_02',
    summary: 'Get scoped payment intent detail',
  })
  getIntent(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @Param('mode') mode: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.gatewayService.getPaymentIntent(wid, mode, id);
  }

  @Post('payment-intents/:id/checkout-link')
  @HttpCode(200)
  @RequireWorkspaceRoles(
    WorkspaceRole.CASHIER,
    WorkspaceRole.FINANCE,
    WorkspaceRole.OWNER,
  )
  @ApiOperation({
    operationId: 'COL_03',
    summary: 'Generate public customer checkout token for READY payment intent',
  })
  createCheckoutLink(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @Param('mode') mode: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.gatewayService.createCheckoutLink(wid, mode, user.id, id);
  }

  @Post('payment-intents/:id/cancel')
  @HttpCode(202)
  @RequireWorkspaceRoles(WorkspaceRole.FINANCE, WorkspaceRole.OWNER)
  @ApiOperation({
    operationId: 'COL_04',
    summary: 'Cancel an unpaid gateway payment intent',
  })
  cancelIntent(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @Param('mode') mode: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.gatewayService.cancelPaymentIntent(wid, mode, user.id, id);
  }

  @Post('payment-intents/:id/refresh')
  @HttpCode(202)
  @RequireWorkspaceRoles(WorkspaceRole.FINANCE, WorkspaceRole.OWNER)
  @ApiOperation({
    operationId: 'COL_08',
    summary: 'Authoritatively refresh gateway order status from SePay PG API',
  })
  refreshIntent(
    @Param('wid', new ParseUUIDPipe()) wid: string,
    @Param('mode') mode: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.gatewayService.refreshPaymentIntent(wid, mode, id);
  }
}

@ApiTags('Public Customer Checkout (Gate G3 - PUB)')
@Controller('api/v1/checkout')
export class GatewayPublicCheckoutController {
  constructor(private readonly gatewayService: GatewayService) {}

  @Get(':token')
  @ApiOperation({
    operationId: 'PUB_01',
    summary: 'Get public minimal checkout details by checkout token',
  })
  getCheckout(@Param('token') token: string) {
    return this.gatewayService.getPublicCheckout(token);
  }

  @Get(':token/status')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @ApiOperation({
    operationId: 'PUB_02',
    summary: 'Poll public checkout progress by checkout token',
  })
  getCheckoutStatus(@Param('token') token: string) {
    return this.gatewayService.getPublicCheckout(token);
  }

  @Post(':token/start')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PUB_03',
    summary: 'Generate signed SePay hosted checkout form fields for browser POST',
  })
  @ApiOkResponse({ description: 'Signed form action, method POST, and fields' })
  startCheckout(@Param('token') token: string) {
    return this.gatewayService.startPublicCheckout(token);
  }
}

@ApiTags('Webhooks')
@Controller('api/v1/webhooks/gateway')
export class GatewayWebhookController {
  constructor(private readonly gatewayService: GatewayService) {}

  @Post(':binding')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'WH_02',
    summary: 'Receive SePay Payment Gateway IPN callback',
  })
  @ApiHeader({
    name: 'X-Secret-Key',
    required: true,
    description: 'Configured SePay PG IPN secret key',
  })
  @ApiUnauthorizedResponse({ description: 'Invalid or missing X-Secret-Key' })
  handleIpn(
    @Param('binding') binding: string,
    @Req() req: RawBodyRequest<Request>,
  ) {
    const body =
      req.body && typeof req.body === 'object'
        ? (req.body as Record<string, unknown>)
        : {};
    return this.gatewayService.handleGatewayIpn(
      binding,
      req.headers,
      req.rawBody,
      body,
    );
  }
}
