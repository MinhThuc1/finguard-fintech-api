import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class SeedTestSupportDto {
  @ApiPropertyOptional({
    default: false,
    description: 'Reset existing data before seeding the 5 canonical personas',
  })
  @IsOptional()
  @IsBoolean()
  resetFirst?: boolean;

  @ApiPropertyOptional({
    default: 'FinGuardTest!123',
    description: 'Optional override password for seeded test personas',
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password?: string;
}

export class SimulateSepayWebhookDto {
  @ApiProperty({ example: 'FG20261206000001' })
  @IsString()
  @MinLength(4)
  @MaxLength(64)
  orderCode!: string;

  @ApiProperty({ example: '250000', description: 'Positive integer VND string' })
  @IsString()
  @Matches(/^[1-9]\d*$/, { message: 'amount must be a positive integer VND string' })
  amount!: string;

  @ApiPropertyOptional({
    example: 'sim-evt-001',
    description: 'Deterministic providerEventId for idempotency testing',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  providerEventId?: string;

  @ApiPropertyOptional({ enum: ['PAID', 'FAILED'], default: 'PAID' })
  @IsOptional()
  @IsIn(['PAID', 'FAILED'])
  outcome?: 'PAID' | 'FAILED';
}
