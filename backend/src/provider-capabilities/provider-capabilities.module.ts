import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { ProviderCapabilitiesController } from './provider-capabilities.controller';
import { ProviderCapabilitiesService } from './provider-capabilities.service';

@Module({
  imports: [AdminModule],
  controllers: [ProviderCapabilitiesController],
  providers: [ProviderCapabilitiesService],
  exports: [ProviderCapabilitiesService],
})
export class ProviderCapabilitiesModule {}
