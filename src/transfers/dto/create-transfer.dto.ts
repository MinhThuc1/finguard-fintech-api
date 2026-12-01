import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

export class CreateTransferDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  @IsUUID('4')
  receiverWalletId!: string;

  @ApiProperty({ example: '250000' })
  @Transform(({ value }) => {
    if (typeof value === 'number' && Number.isInteger(value)) {
      return String(value);
    }
    if (typeof value === 'string') {
      return value.trim();
    }
    return value;
  })
  @IsString()
  @Matches(/^[1-9]\d*$/, { message: 'amount must be a positive integer VND value' })
  amount!: string;

  @ApiPropertyOptional({ example: 'Lunch split', maxLength: 140 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MaxLength(140)
  note?: string;

  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  @IsUUID('4')
  idempotencyKey!: string;

  @ApiPropertyOptional({ example: '123456' })
  @IsOptional()
  @IsString()
  @MaxLength(12)
  transactionPin?: string;
}
