import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { IdentityMailService } from './identity-mail.service';
import { IdentityWorkspaceController } from './identity-workspace.controller';
import { IdentityWorkspaceService } from './identity-workspace.service';
import { WorkspaceRoleGuard } from './workspace-role.guard';

@Module({
  imports: [AuthModule],
  controllers: [IdentityWorkspaceController],
  providers: [IdentityMailService, IdentityWorkspaceService, WorkspaceRoleGuard],
  exports: [IdentityMailService, IdentityWorkspaceService, WorkspaceRoleGuard],
})
export class IdentityWorkspaceModule {}
