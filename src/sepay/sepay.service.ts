import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { throwApiError } from '../common/api-error';

export interface SepayTopUpProvisionResult {
  providerOrderId: string;
  vaNumber: string;
  qrCodeUrl: string;
  bankName: string;
  accountName: string;
}

export interface ParsedSepayWebhook {
  providerEventId: string;
  orderCode: string | null;
  amount: bigint | null;
  transferType: string | null;
}

@Injectable()
export class SepayService {
  private readonly logger = new Logger(SepayService.name);

  constructor(private readonly configService: ConfigService) {}

  getDisplayMetadata() {
    return {
      bankName: this.configService.get<string>('SEPAY_BANK_NAME', 'MB Bank'),
      bankCode: this.configService.get<string>('SEPAY_BANK_CODE', 'MB'),
      accountNumber: this.configService.get<string>('SEPAY_ACCOUNT_NUMBER', '0000000000'),
      accountName: this.configService.get<string>('SEPAY_ACCOUNT_NAME', 'FINGUARD JSC'),
    };
  }

  async createTopUpOrder(params: {
    orderCode: string;
    amount: bigint;
  }): Promise<SepayTopUpProvisionResult> {
    const apiToken = this.configService.get<string>('SEPAY_API_TOKEN', '').trim();
    const bankAccountXid = this.configService.get<string>('SEPAY_BANK_ACCOUNT_XID', '').trim();
    const baseUrl = this.configService
      .get<string>('SEPAY_BASE_URL', 'https://userapi-sandbox.sepay.vn/v2')
      .replace(/\/$/, '');
    const display = this.getDisplayMetadata();

    if (!apiToken || !bankAccountXid) {
      return this.buildSandboxFallback(params.orderCode, params.amount, display);
    }

    try {
      const response = await fetch(`${baseUrl}/va`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiToken}`,
        },
        body: JSON.stringify({
          bank_account_xid: bankAccountXid,
          amount: Number(params.amount),
          order_code: params.orderCode,
          description: params.orderCode,
        }),
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        this.logger.warn(
          `SePay upstream returned status ${response.status} for order ${params.orderCode}`,
        );
        throwApiError(
          BadGatewayException,
          'SEPAY_UPSTREAM_ERROR',
          'Failed to provision SePay virtual account',
        );
      }

      const data = (await response.json()) as Record<string, unknown>;
      const nested =
        data.data && typeof data.data === 'object'
          ? (data.data as Record<string, unknown>)
          : data;

      const vaNumber =
        this.asNonEmptyString(nested.va_number) ??
        this.asNonEmptyString(nested.account_number) ??
        `VQR${params.orderCode}`;
      const providerOrderId =
        this.asNonEmptyString(nested.id) ??
        this.asNonEmptyString(nested.order_id) ??
        `sp_${params.orderCode}`;
      const qrCodeUrl =
        this.asNonEmptyString(nested.qr_code_url) ??
        this.asNonEmptyString(nested.qr_url) ??
        this.buildVietQrUrl(vaNumber, display.bankCode, params.amount, params.orderCode);

      return {
        providerOrderId,
        vaNumber,
        qrCodeUrl,
        bankName: this.asNonEmptyString(nested.bank_name) ?? display.bankName,
        accountName: this.asNonEmptyString(nested.account_name) ?? display.accountName,
      };
    } catch (error) {
      if (error instanceof BadGatewayException) {
        throw error;
      }

      this.logger.warn(
        `SePay upstream request failed for order ${params.orderCode}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      throwApiError(
        BadGatewayException,
        'SEPAY_UPSTREAM_ERROR',
        'SePay sandbox service is temporarily unavailable',
      );
    }
  }

  verifyWebhookAuth(
    headers: Record<string, string | string[] | undefined>,
    rawBody: Buffer | undefined,
  ): boolean {
    const secret = this.configService.get<string>('SEPAY_WEBHOOK_SECRET', '').trim();
    if (!secret) {
      return false;
    }

    const signatureHeader =
      this.getSingleHeader(headers, 'x-sepay-signature') ??
      this.getSingleHeader(headers, 'x-signature');

    if (signatureHeader && rawBody) {
      const normalizedSig = signatureHeader.trim().replace(/^sha256=/i, '').toLowerCase();
      if (/^[0-9a-f]{64}$/.test(normalizedSig)) {
        const expectedHex = crypto
          .createHmac('sha256', secret)
          .update(rawBody)
          .digest('hex');

        const providedBuf = Buffer.from(normalizedSig, 'hex');
        const expectedBuf = Buffer.from(expectedHex, 'hex');
        if (
          providedBuf.length === expectedBuf.length &&
          crypto.timingSafeEqual(providedBuf, expectedBuf)
        ) {
          return true;
        }
      }
    }

    const authHeader = this.getSingleHeader(headers, 'authorization');
    if (authHeader) {
      const match = /^(?:Apikey|Bearer)\s+(.+)$/i.exec(authHeader.trim());
      if (match) {
        const providedSecret = match[1].trim();
        if (this.timingSafeEqualStrings(providedSecret, secret)) {
          return true;
        }
      }
    }

    return false;
  }

  parseWebhookPayload(payload: Record<string, unknown>): ParsedSepayWebhook | null {
    const rawEventId = payload.id ?? payload.eventId ?? payload.referenceCode;
    const providerEventId = this.asNonEmptyString(rawEventId);
    if (!providerEventId) {
      return null;
    }

    const transferType = this.asNonEmptyString(payload.transferType)?.toLowerCase() ?? null;

    let orderCode =
      this.asNonEmptyString(payload.orderCode) ?? this.asNonEmptyString(payload.code);

    if (!orderCode) {
      const textSource =
        this.asNonEmptyString(payload.content) ?? this.asNonEmptyString(payload.description);
      if (textSource) {
        const match = /\b(FG\d{8}[A-Z0-9]{6})\b/i.exec(textSource);
        if (match) {
          orderCode = match[1].toUpperCase();
        }
      }
    } else {
      orderCode = orderCode.toUpperCase();
    }

    const rawAmount = payload.transferAmount ?? payload.amount;
    let amount: bigint | null = null;
    if (typeof rawAmount === 'number' && Number.isInteger(rawAmount) && rawAmount > 0) {
      amount = BigInt(rawAmount);
    } else if (typeof rawAmount === 'string' && /^[1-9]\d*$/.test(rawAmount.trim())) {
      amount = BigInt(rawAmount.trim());
    }

    return {
      providerEventId,
      orderCode,
      amount,
      transferType,
    };
  }

  private buildSandboxFallback(
    orderCode: string,
    amount: bigint,
    display: ReturnType<SepayService['getDisplayMetadata']>,
  ): SepayTopUpProvisionResult {
    const vaNumber = `VQR${orderCode}`;
    return {
      providerOrderId: `sp_${orderCode}`,
      vaNumber,
      qrCodeUrl: this.buildVietQrUrl(display.accountNumber, display.bankCode, amount, orderCode),
      bankName: display.bankName,
      accountName: display.accountName,
    };
  }

  private buildVietQrUrl(
    accountNumber: string,
    bankCode: string,
    amount: bigint,
    orderCode: string,
  ): string {
    return (
      `https://qr.sepay.vn/img?acc=${encodeURIComponent(accountNumber)}` +
      `&bank=${encodeURIComponent(bankCode)}` +
      `&amount=${amount.toString()}` +
      `&des=${encodeURIComponent(orderCode)}`
    );
  }

  private getSingleHeader(
    headers: Record<string, string | string[] | undefined>,
    name: string,
  ): string | undefined {
    const value = headers[name.toLowerCase()];
    if (Array.isArray(value)) {
      return value[0];
    }
    return value;
  }

  private timingSafeEqualStrings(a: string, b: string): boolean {
    const hashA = crypto.createHash('sha256').update(a).digest();
    const hashB = crypto.createHash('sha256').update(b).digest();
    return crypto.timingSafeEqual(hashA, hashB);
  }

  private asNonEmptyString(value: unknown): string | null {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
    return null;
  }
}
