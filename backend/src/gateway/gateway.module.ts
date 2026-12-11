import { Module } from '@nestjs/common';
import { IdentityWorkspaceModule } from '../identity-workspace/identity-workspace.module';
import { ProviderCapabilitiesModule } from '../provider-capabilities/provider-capabilities.module';
import { GatewayAdapter } from './gateway.adapter';
import {
  GatewayPublicCheckoutController,
  GatewayWebhookController,
  GatewayWorkspaceController,
} from './gateway.controller';
import { GatewayService } from './gateway.service';

@Module({
  imports: [IdentityWorkspaceModule, ProviderCapabilitiesModule],
  controllers: [
    GatewayWorkspaceController,
    GatewayPublicCheckoutController,
    GatewayWebhookController,
  ],
  providers: [GatewayAdapter, GatewayService],
  exports: [GatewayAdapter, GatewayService],
})
export class GatewayModule {}
