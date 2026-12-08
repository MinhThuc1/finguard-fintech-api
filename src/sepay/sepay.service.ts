import { BadGatewayException, BadRequestException, Injectable, Logger } from '@nestjs/common';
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
      bankName: this.configService.get<string>('SEPAY_BANK_NAME', ''),
      bankCode: this.configService.get<string>('SEPAY_BANK_CODE', ''),
      accountNumber: this.configService.get<string>('SEPAY_ACCOUNT_NUMBER', ''),
      accountName: this.configService.get<string>('SEPAY_ACCOUNT_NAME', ''),
    };
  }

  async createTopUpOrder(params: {
    orderCode: string;
    amount: bigint;
  }): Promise<SepayTopUpProvisionResult> {
    const mode = this.configService
      .get<string>('SEPAY_PAYMENT_MODE', 'static_qr')
      .trim()
      .toLowerCase();
    const display = this.getDisplayMetadata();

    if (mode === 'static_qr') {
      return this.createStaticQrOrder(params, display);
    }

    if (mode !== 'order_va') {
      throwApiError(
        BadRequestException,
        'INVALID_SEPAY_PAYMENT_MODE',
        'SEPAY_PAYMENT_MODE must be static_qr or order_va',
      );
    }

    const apiToken = this.configService.get<string>('SEPAY_API_TOKEN', '').trim();
    const bankAccountId = (
      this.configService.get<string>('SEPAY_BANK_ACCOUNT_ID', '') ||
      this.configService.get<string>('SEPAY_BANK_ACCOUNT_XID', '')
    ).trim();
    const baseUrl = this.configService
      .get<string>('SEPAY_BASE_URL', 'https://userapi-sandbox.sepay.vn/v2')
      .replace(/\/$/, '');

    if (!apiToken || !bankAccountId) {
      throwApiError(
        BadGatewayException,
        'SEPAY_CONFIG_INCOMPLETE',
        'SePay Order VA mode requires an API token and bank account ID',
      );
    }

    const bankIdentifiers = [display.bankCode, display.bankName]
      .map((value) => value.trim().toUpperCase().replace(/[^A-Z]/g, ''))
      .filter(Boolean);
    const matchesBank = (...aliases: string[]) =>
      bankIdentifiers.some((value) => aliases.includes(value));

    if (matchesBank('ACB', 'ASIA COMMERCIAL BANK')) {
      throwApiError(
        BadRequestException,
        'SEPAY_ORDER_VA_UNSUPPORTED_BANK',
        'ACB does not support SePay Order VA. Use static_qr mode or select a supported bank.',
      );
    }

    const isVietcombank = matchesBank('VCB', 'VIETCOMBANK');
    const isSacombank = matchesBank('STB', 'SACOMBANK');
    const isSupportedOrderVaBank =
      isVietcombank ||
      isSacombank ||
      matchesBank('BIDV', 'VIETINBANK', 'SHINHAN', 'SHINHANBANK');

    if (!isSupportedOrderVaBank) {
      throwApiError(
        BadRequestException,
        'SEPAY_ORDER_VA_UNSUPPORTED_BANK',
        'Order VA is not supported for the configured bank. Check SEPAY_BANK_CODE and SePay Order VA bank support.',
      );
    }

    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(bankAccountId)) {
      throwApiError(
        BadRequestException,
        'SEPAY_BANK_ACCOUNT_ID_INVALID',
        'SEPAY_BANK_ACCOUNT_ID must be the UUID returned for the selected SePay bank account.',
      );
    }

    const requestBody: Record<string, string | number> = {
      amount: Number(params.amount),
      order_code: params.orderCode,
      with_qrcode: '1',
    };
    const terminalId = this.configService.get<string>('SEPAY_TERMINAL_ID', '').trim();
    const vaPrefix = this.configService.get<string>('SEPAY_VA_PREFIX', '').trim();

    if (isVietcombank) {
      if (!terminalId) {
        throwApiError(
          BadRequestException,
          'SEPAY_TERMINAL_ID_REQUIRED',
          'Vietcombank Order VA requires its raw Terminal ID in SEPAY_TERMINAL_ID',
        );
      }
      requestBody.tid = terminalId;
    }
    if (isSacombank) {
      if (!vaPrefix) {
        throwApiError(
          BadRequestException,
          'SEPAY_VA_PREFIX_REQUIRED',
          'Sacombank Order VA requires SEPAY_VA_PREFIX',
        );
      }
      requestBody.va_prefix = vaPrefix;
    }

    try {
      const response = await fetch(
        `${baseUrl}/bank-accounts/${encodeURIComponent(bankAccountId)}/orders`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiToken}`,
          },
          body: JSON.stringify(requestBody),
          signal: AbortSignal.timeout(10_000),
        },
      );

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
        data.data && typeof data.data === 'object' ? (data.data as Record<string, unknown>) : data;

      const vaNumber =
        this.asNonEmptyString(nested.va_number) ?? this.asNonEmptyString(nested.account_number);
      const providerOrderId =
        this.asNonEmptyString(nested.id) ?? this.asNonEmptyString(nested.order_id);
      const qrCodeUrl =
        this.asNonEmptyString(nested.qr_code_url) ??
        this.asNonEmptyString(nested.qr_url) ??
        this.asNonEmptyString(nested.qr_code) ??
        (vaNumber
          ? this.buildVietQrUrl(vaNumber, display.bankCode, params.amount, params.orderCode)
          : null);

      if (!vaNumber || !providerOrderId || !qrCodeUrl) {
        this.logger.warn(`SePay returned an incomplete Order VA response for ${params.orderCode}`);
        throwApiError(
          BadGatewayException,
          'SEPAY_INVALID_RESPONSE',
          'SePay did not return the required payment details',
        );
      }

      return {
        providerOrderId,
        vaNumber,
        qrCodeUrl,
        bankName: this.asNonEmptyString(nested.bank_name) ?? display.bankName,
        accountName:
          this.asNonEmptyString(nested.account_holder_name) ??
          this.asNonEmptyString(nested.va_holder_name) ??
          this.asNonEmptyString(nested.account_name) ??
          display.accountName,
      };
    } catch (error) {
      if (error instanceof BadGatewayException) {
        throw error;
      }

      this.logger.warn(
        `SePay Order VA request failed for order ${params.orderCode}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      throwApiError(
        BadGatewayException,
        'SEPAY_UPSTREAM_ERROR',
        'SePay could not create the virtual account order',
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
      const normalizedSig = signatureHeader
        .trim()
        .replace(/^sha256=/i, '')
        .toLowerCase();
      if (/^[0-9a-f]{64}$/.test(normalizedSig)) {
        const expectedHex = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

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

    let orderCode = this.asNonEmptyString(payload.orderCode) ?? this.asNonEmptyString(payload.code);

    if (!orderCode) {
      const textSource =
        this.asNonEmptyString(payload.content) ?? this.asNonEmptyString(payload.description);
      if (textSource) {
        const match = /\b(FG(?:\d{8}[A-Z0-9]{6}|\d{6}[A-Z0-9]{7}))\b/i.exec(textSource);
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

  private createStaticQrOrder(
    params: { orderCode: string; amount: bigint },
    display: ReturnType<SepayService['getDisplayMetadata']>,
  ): SepayTopUpProvisionResult {
    if (!display.accountNumber || !display.bankCode) {
      throwApiError(
        BadGatewayException,
        'SEPAY_STATIC_ACCOUNT_REQUIRED',
        'Set SEPAY_ACCOUNT_NUMBER and SEPAY_BANK_CODE to the account that receives sandbox transfers',
      );
    }

    return {
      providerOrderId: `static_${params.orderCode}`,
      vaNumber: display.accountNumber,
      qrCodeUrl: this.buildVietQrUrl(
        display.accountNumber,
        display.bankCode,
        params.amount,
        params.orderCode,
      ),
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
