import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProviderFamily } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class UpdateWorkspaceSettingsDto {
  @ApiProperty({ example: 1, description: 'Optimistic concurrency policyVersion' })
  @IsInt()
  @Min(1)
  expectedVersion!: number;

  @ApiPropertyOptional({ minimum: 60, maximum: 86400 })
  @IsOptional()
  @IsInt()
  @Min(60)
  @Max(86400)
  orderExpirySeconds?: number;

  @ApiPropertyOptional({ example: '50000000' })
  @IsOptional()
  @IsString()
  @Matches(/^[1-9]\d*$/)
  approvalLimitVnd?: string;

  @ApiPropertyOptional({ example: '10000000' })
  @IsOptional()
  @IsString()
  @Matches(/^[1-9]\d*$/)
  liveCollectionCapVnd?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  liveEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requireMfa?: boolean;
}

export class CreateProviderConnectionDto {
  @ApiProperty({ enum: ProviderFamily })
  @IsEnum(ProviderFamily)
  family!: ProviderFamily;

  @ApiProperty({ example: 'sepay-banking-v2', minLength: 2, maxLength: 80 })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  displayLabel!: string;

  @ApiProperty({
    example: 'ENV:SEPAY_API_TOKEN',
    description: 'Server-managed vault/env reference (never raw secret)',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  credentialRef!: string;

  @ApiPropertyOptional({ example: '4825c3ac-f2e4-11f1-8895-0afffe87053b' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  vendorMerchantId?: string;
}
