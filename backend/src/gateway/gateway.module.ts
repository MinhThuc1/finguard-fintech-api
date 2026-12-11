import { Module } from '@nestjs/common';
import { IdentityWorkspaceModule } from '../identity-workspace/identity-workspace.module';
import { GatewayAdapter } from './gateway.adapter';
import {
  GatewayPublicCheckoutController,
  GatewayWebhookController,
  GatewayWorkspaceController,
} from './gateway.controller';
import { GatewayService } from './gateway.service';

@Module({
  imports: [IdentityWorkspaceModule],
  controllers: [
    GatewayWorkspaceController,
    GatewayPublicCheckoutController,
    GatewayWebhookController,
  ],
  providers: [GatewayAdapter, GatewayService],
  exports: [GatewayAdapter, GatewayService],
})
export class GatewayModule {}
