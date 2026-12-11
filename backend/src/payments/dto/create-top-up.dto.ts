import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, IsUUID, Matches } from 'class-validator';

export class CreateTopUpDto {
  @ApiProperty({
    example: '500000',
    description: 'Top-up amount in VND as a positive integer string (or integer)',
  })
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

  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Client-generated UUID v4 idempotency key',
  })
  @IsUUID('4')
  idempotencyKey!: string;
}
