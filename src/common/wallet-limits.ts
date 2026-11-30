import { ConfigService } from '@nestjs/config';

export interface WalletLimitsConfig {
  topUpMin: bigint;
  topUpMax: bigint;
  transferMin: bigint;
  transferMaxPerTx: bigint;
  transferDailyLimit: bigint;
  dailyResetTimezone: string;
}

const HCM_OFFSET_MS = 7 * 60 * 60 * 1000;

function parsePositiveBigInt(value: string | undefined, fallback: bigint): bigint {
  if (!value) {
    return fallback;
  }

  const trimmed = value.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) {
    return fallback;
  }

  return BigInt(trimmed);
}

export function getWalletLimitsConfig(configService: ConfigService): WalletLimitsConfig {
  return {
    topUpMin: parsePositiveBigInt(configService.get<string>('WALLET_TOPUP_MIN'), 10_000n),
    topUpMax: parsePositiveBigInt(configService.get<string>('WALLET_TOPUP_MAX'), 50_000_000n),
    transferMin: parsePositiveBigInt(configService.get<string>('WALLET_TRANSFER_MIN'), 1_000n),
    transferMaxPerTx: parsePositiveBigInt(
      configService.get<string>('WALLET_TRANSFER_MAX_PER_TX'),
      20_000_000n,
    ),
    transferDailyLimit: parsePositiveBigInt(
      configService.get<string>('WALLET_TRANSFER_DAILY_LIMIT'),
      100_000_000n,
    ),
    dailyResetTimezone: 'Asia/Ho_Chi_Minh',
  };
}

/**
 * Returns the UTC Date corresponding to 00:00:00.000 in Asia/Ho_Chi_Minh (UTC+7)
 * for the current day.
 */
export function getStartOfDayHoChiMinhUtc(now = new Date()): Date {
  const hcmNow = new Date(now.getTime() + HCM_OFFSET_MS);
  const startOfHcmDayUtcMs =
    Date.UTC(hcmNow.getUTCFullYear(), hcmNow.getUTCMonth(), hcmNow.getUTCDate()) - HCM_OFFSET_MS;
  return new Date(startOfHcmDayUtcMs);
}
