import { Module } from '@nestjs/common';
import { IdentityWorkspaceModule } from '../identity-workspace/identity-workspace.module';
import { ProviderCapabilitiesController } from './provider-capabilities.controller';
import { ProviderCapabilitiesService } from './provider-capabilities.service';

@Module({
  imports: [IdentityWorkspaceModule],
  controllers: [ProviderCapabilitiesController],
  providers: [ProviderCapabilitiesService],
  exports: [ProviderCapabilitiesService],
})
export class ProviderCapabilitiesModule {}
