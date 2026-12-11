import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MembershipStatus, WorkspaceRole } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class V1RegisterDto {
  @ApiProperty({ example: 'owner@flowguard.local' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email!: string;

  @ApiProperty({ minLength: 8, maxLength: 72, example: 'FlowGuard!2026' })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password!: string;

  @ApiProperty({ minLength: 2, maxLength: 100, example: 'FlowGuard Owner' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  fullName!: string;
}

export class VerifyEmailDto {
  @ApiProperty({ description: 'Single-use email verification token' })
  @IsString()
  @MinLength(16)
  @MaxLength(256)
  token!: string;
}

export class ResendVerificationDto {
  @ApiProperty({ example: 'owner@flowguard.local' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email!: string;
}

export class V1LoginDto {
  @ApiProperty({ example: 'owner@flowguard.local' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'FlowGuard!2026' })
  @IsString()
  @MinLength(1)
  @MaxLength(72)
  password!: string;
}

export class RefreshSessionDto {
  @ApiProperty({ description: 'Opaque refresh token issued on login/refresh' })
  @IsString()
  @MinLength(16)
  @MaxLength(512)
  refreshToken!: string;
}

export class LogoutSessionDto {
  @ApiProperty({ description: 'Refresh token to revoke' })
  @IsString()
  @MinLength(16)
  @MaxLength(512)
  refreshToken!: string;
}

export class CreateWorkspaceDto {
  @ApiProperty({ minLength: 2, maxLength: 80, example: 'Saigon Coffee Roasters' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @ApiPropertyOptional({ example: 'saigon-coffee' })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'slug must be lowercase alphanumeric with hyphens',
  })
  @MaxLength(60)
  slug?: string;

  @ApiPropertyOptional({ default: 'Asia/Ho_Chi_Minh' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}

export class InviteMemberDto {
  @ApiProperty({ example: 'finance@flowguard.local' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email!: string;

  @ApiProperty({ enum: WorkspaceRole, isArray: true, example: ['FINANCE'] })
  @IsArray()
  @ArrayNotEmpty()
  @IsEnum(WorkspaceRole, { each: true })
  roles!: WorkspaceRole[];
}

export class RedeemInvitationDto {
  @ApiProperty({ description: 'Single-use workspace invitation token' })
  @IsString()
  @MinLength(16)
  @MaxLength(256)
  token!: string;
}

export class UpdateMemberDto {
  @ApiPropertyOptional({ enum: WorkspaceRole, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @IsEnum(WorkspaceRole, { each: true })
  roles?: WorkspaceRole[];

  @ApiPropertyOptional({ enum: [MembershipStatus.ACTIVE, MembershipStatus.REVOKED] })
  @IsOptional()
  @IsEnum(MembershipStatus)
  status?: MembershipStatus;
}
