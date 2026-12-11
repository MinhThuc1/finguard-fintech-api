import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole, UserStatus, WalletStatus } from '@prisma/client';
import {
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination.dto';

export class GetAdminUsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Search by email, fullName, or walletId' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: UserStatus })
  @IsOptional()
  @IsEnum(UserStatus)
  userStatus?: UserStatus;

  @ApiPropertyOptional({ enum: WalletStatus })
  @IsOptional()
  @IsEnum(WalletStatus)
  walletStatus?: WalletStatus;

  @ApiPropertyOptional({ enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;
}

export class UpdateWalletStatusDto {
  @ApiProperty({ enum: WalletStatus })
  @IsEnum(WalletStatus)
  status!: WalletStatus;

  @ApiProperty({ minLength: 3, maxLength: 500 })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class UpdateUserStatusDto {
  @ApiProperty({ enum: UserStatus })
  @IsEnum(UserStatus)
  status!: UserStatus;

  @ApiProperty({ minLength: 3, maxLength: 500 })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class CreateWalletAdjustmentDto {
  @ApiProperty({ enum: ['REFUND', 'ADJUSTMENT'] })
  @IsIn(['REFUND', 'ADJUSTMENT'])
  type!: 'REFUND' | 'ADJUSTMENT';

  @ApiProperty({ enum: ['CREDIT', 'DEBIT'] })
  @IsIn(['CREDIT', 'DEBIT'])
  direction!: 'CREDIT' | 'DEBIT';

  @ApiProperty({ example: '50000', description: 'Positive integer VND string' })
  @IsString()
  @Matches(/^[1-9]\d*$/, { message: 'amount must be a positive integer VND string' })
  amount!: string;

  @ApiProperty({ example: 'SUPPORT_TICKET', maxLength: 50 })
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  referenceType!: string;

  @ApiProperty({ example: 'TICKET-2026-001', maxLength: 100 })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  referenceId!: string;

  @ApiProperty({ minLength: 3, maxLength: 500 })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  idempotencyKey!: string;
}
