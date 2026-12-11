import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentRail } from '@prisma/client';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateGatewayIntentDto {
  @ApiProperty({ format: 'uuid', description: 'Sales order UUID' })
  @IsUUID('4')
  orderId!: string;

  @ApiProperty({
    enum: [
      PaymentRail.PG_BANK_TRANSFER,
      PaymentRail.PG_NAPAS,
      PaymentRail.PG_CARD,
    ],
    default: PaymentRail.PG_BANK_TRANSFER,
  })
  @IsIn([
    PaymentRail.PG_BANK_TRANSFER,
    PaymentRail.PG_NAPAS,
    PaymentRail.PG_CARD,
  ])
  rail!: PaymentRail;

  @ApiProperty({ example: '150000', description: 'Positive integer VND string' })
  @IsString()
  @Matches(/^[1-9]\d*$/, { message: 'amountVnd must be a positive integer VND string' })
  amountVnd!: string;

  @ApiPropertyOptional({ maxLength: 140, example: 'Order #SO-2026-001' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(140)
  description?: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  idempotencyKey!: string;
}
