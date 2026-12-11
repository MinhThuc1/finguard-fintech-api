import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { IdentityWorkspaceController } from './identity-workspace.controller';
import { IdentityWorkspaceService } from './identity-workspace.service';
import { WorkspaceRoleGuard } from './workspace-role.guard';

@Module({
  imports: [AuthModule],
  controllers: [IdentityWorkspaceController],
  providers: [IdentityWorkspaceService, WorkspaceRoleGuard],
  exports: [IdentityWorkspaceService, WorkspaceRoleGuard],
})
export class IdentityWorkspaceModule {}
