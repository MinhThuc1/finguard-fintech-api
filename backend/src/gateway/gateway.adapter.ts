import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EnvironmentMode, PaymentRail } from '@prisma/client';
import * as crypto from 'crypto';
import { SePayPgClient } from 'sepay-pg-node';
import { throwApiError } from '../common/api-error';

export interface HostedCheckoutForm {
  action: string;
  method: 'POST';
  fields: Record<string, string | number>;
}

@Injectable()
export class GatewayAdapter {
  private readonly logger = new Logger(GatewayAdapter.name);
  private initializedEnv: 'sandbox' | 'production' | null = null;
  private cachedClient: SePayPgClient | null = null;

  constructor(private readonly configService: ConfigService) {}

  private toSdkEnv(env: EnvironmentMode): 'sandbox' | 'production' {
    return env === EnvironmentMode.LIVE ? 'production' : 'sandbox';
  }

  getClient(env: EnvironmentMode): SePayPgClient {
    const targetSdkEnv = this.toSdkEnv(env);
    const configuredEnv = this.configService
      .get<string>('SEPAY_ENV', 'sandbox')
      .trim()
      .toLowerCase();
    const expectedSdkEnv =
      configuredEnv === 'live' || configuredEnv === 'production'
        ? 'production'
        : 'sandbox';

    if (targetSdkEnv !== expectedSdkEnv) {
      throwApiError(
        BadRequestException,
        'ENVIRONMENT_MISMATCH',
        `Gateway environment ${env} does not match process SEPAY_ENV (${expectedSdkEnv})`,
      );
    }

    if (this.initializedEnv && this.initializedEnv !== targetSdkEnv) {
      throwApiError(
        BadRequestException,
        'ENVIRONMENT_ISOLATION_VIOLATION',
        'sepay-pg-node uses static base URLs and cannot mix sandbox and production in one process',
      );
    }

    const merchantId = this.configService
      .get<string>('SEPAY_PG_MERCHANT_ID', '')
      .trim();
    const secretKey = this.configService
      .get<string>('SEPAY_PG_SECRET_KEY', '')
      .trim();

    if (!merchantId || !secretKey) {
      throwApiError(
        BadGatewayException,
        'SEPAY_PG_NOT_CONFIGURED',
        'SEPAY_PG_MERCHANT_ID and SEPAY_PG_SECRET_KEY must be configured on the server',
      );
    }

    if (!this.cachedClient) {
      this.initializedEnv = targetSdkEnv;
      this.cachedClient = new SePayPgClient({
        env: targetSdkEnv,
        merchant_id: merchantId,
        secret_key: secretKey,
        api_version: 'v1',
        checkout_version: 'v1',
      });
    }

    return this.cachedClient;
  }

  buildHostedCheckoutForm(params: {
    environment: EnvironmentMode;
    rail: PaymentRail;
    invoiceNumber: string;
    amountVnd: bigint;
    description: string;
    checkoutToken: string;
  }): HostedCheckoutForm {
    if (params.rail === PaymentRail.PG_CARD) {
      const cardEnabled =
        this.configService
          .get<string>('SEPAY_PG_CARD_ENABLED', 'false')
          .trim()
          .toLowerCase() === 'true';
      if (!cardEnabled) {
        throwApiError(
          BadRequestException,
          'PG_CARD_NOT_ENABLED',
          'PG_CARD is disabled until official sandbox card contract is verified',
        );
      }
    }

    if (
      params.amountVnd <= 0n ||
      params.amountVnd > BigInt(Number.MAX_SAFE_INTEGER)
    ) {
      throwApiError(
        BadRequestException,
        'AMOUNT_OUT_OF_RANGE',
        'Order amount is outside safe integer VND range',
      );
    }

    const paymentMethod =
      params.rail === PaymentRail.PG_NAPAS
        ? 'NAPAS_BANK_TRANSFER'
        : 'BANK_TRANSFER';

    const frontendOrigin = this.configService
      .get<string>('CORS_ORIGIN', 'http://localhost:5173')
      .split(',')[0]
      .trim()
      .replace(/\/$/, '');

    const successUrl = `${frontendOrigin}/checkout/result?token=${encodeURIComponent(params.checkoutToken)}&outcome=success`;
    const errorUrl = `${frontendOrigin}/checkout/result?token=${encodeURIComponent(params.checkoutToken)}&outcome=error`;
    const cancelUrl = `${frontendOrigin}/checkout/result?token=${encodeURIComponent(params.checkoutToken)}&outcome=cancel`;

    const client = this.getClient(params.environment);
    const fields = client.checkout.initOneTimePaymentFields({
      operation: 'PURCHASE',
      payment_method: paymentMethod,
      order_invoice_number: params.invoiceNumber,
      order_amount: Number(params.amountVnd),
      currency: 'VND',
      order_description: params.description,
      success_url: successUrl,
      error_url: errorUrl,
      cancel_url: cancelUrl,
    });

    return {
      action: client.checkout.initCheckoutUrl(),
      method: 'POST',
      fields: fields as unknown as Record<string, string | number>,
    };
  }

  async retrieveOrder(env: EnvironmentMode, invoiceNumber: string) {
    const client = this.getClient(env);
    try {
      const response = await client.order.retrieve(invoiceNumber);
      return response.data as Record<string, unknown>;
    } catch (err) {
      this.logger.warn(
        `PG retrieveOrder failed for ${invoiceNumber}: ${err instanceof Error ? err.message : 'unknown error'}`,
      );
      throwApiError(
        BadGatewayException,
        'SEPAY_PG_UPSTREAM_ERROR',
        'Unable to retrieve order status from SePay Payment Gateway',
      );
    }
  }

  async cancelOrder(env: EnvironmentMode, invoiceNumber: string) {
    const client = this.getClient(env);
    try {
      const response = await client.order.cancel(invoiceNumber);
      return response.data as Record<string, unknown>;
    } catch (err) {
      this.logger.warn(
        `PG cancelOrder failed for ${invoiceNumber}: ${err instanceof Error ? err.message : 'unknown error'}`,
      );
      return null;
    }
  }

  async voidTransaction(env: EnvironmentMode, invoiceNumber: string) {
    const client = this.getClient(env);
    try {
      const response = await client.order.voidTransaction(invoiceNumber);
      return response.data as Record<string, unknown>;
    } catch (err) {
      this.logger.warn(
        `PG voidTransaction failed for ${invoiceNumber}: ${err instanceof Error ? err.message : 'unknown error'}`,
      );
      throwApiError(
        BadGatewayException,
        'SEPAY_PG_VOID_FAILED',
        'Unable to void transaction on SePay Payment Gateway',
      );
    }
  }

  verifyIpnSecret(headers: Record<string, string | string[] | undefined>): boolean {
    const expected = (
      this.configService.get<string>('SEPAY_PG_IPN_SECRET', '') ||
      this.configService.get<string>('SEPAY_PG_SECRET_KEY', '')
    ).trim();

    if (!expected) {
      return false;
    }

    const rawHeader = headers['x-secret-key'];
    const provided = Array.isArray(rawHeader)
      ? rawHeader[0]?.trim()
      : rawHeader?.trim();

    if (!provided) {
      return false;
    }

    const expectedBuf = Buffer.from(expected, 'utf8');
    const providedBuf = Buffer.from(provided, 'utf8');
    if (expectedBuf.length !== providedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(expectedBuf, providedBuf);
  }
}
