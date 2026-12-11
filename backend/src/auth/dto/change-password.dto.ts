import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({ example: 'FinGuard@2026' })
  @IsString()
  @Length(1, 72)
  currentPassword: string;

  @ApiProperty({ example: 'FinGuardNew@2026', minLength: 8 })
  @IsString()
  @Length(8, 72)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/, {
    message: 'newPassword must include uppercase, lowercase, number, and special character',
  })
  newPassword: string;
}
