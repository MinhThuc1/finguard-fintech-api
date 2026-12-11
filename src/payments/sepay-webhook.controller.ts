import { Controller, HttpCode, Post, RawBodyRequest, Req } from '@nestjs/common';
import {
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Request } from 'express';
import { PaymentsService } from './payments.service';

@ApiTags('Webhooks')
@Controller('webhooks')
export class SepayWebhookController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('sepay')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Receive authenticated SePay payment webhook and atomically credit wallet',
  })
  @ApiHeader({
    name: 'x-sepay-signature',
    required: false,
    description: 'HMAC-SHA256 hex signature of the raw request body using SEPAY_WEBHOOK_SECRET',
  })
  @ApiHeader({
    name: 'authorization',
    required: false,
    description: 'Optional SePay Apikey <SEPAY_WEBHOOK_SECRET> header',
  })
  @ApiOkResponse({ description: 'Webhook processed or duplicate ignored idempotently' })
  @ApiUnauthorizedResponse({ description: 'Invalid or missing webhook signature/secret' })
  async handleSepayWebhook(@Req() req: RawBodyRequest<Request>) {
    const body =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const result = await this.paymentsService.handleSepayWebhook(req.headers, req.rawBody, body);
    return { success: true, ...result };
  }
}
