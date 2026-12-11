import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { AdminModule } from './admin/admin.module';
import { AppController } from './app.controller';
import { AuthModule } from './auth/auth.module';
import { DatabaseModule } from './database/database.module';
import { GatewayModule } from './gateway/gateway.module';
import { IdentityWorkspaceModule } from './identity-workspace/identity-workspace.module';
import { PaymentsModule } from './payments/payments.module';
import { ProviderCapabilitiesModule } from './provider-capabilities/provider-capabilities.module';
import { SepayModule } from './sepay/sepay.module';
import { TestSupportModule } from './test-support/test-support.module';
import { TransfersModule } from './transfers/transfers.module';
import { WalletModule } from './wallet/wallet.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../.env'],
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 30,
      },
    ]),
    DatabaseModule,
    AuthModule,
    IdentityWorkspaceModule,
    WalletModule,
    PaymentsModule,
    TransfersModule,
    SepayModule,
    GatewayModule,
    ProviderCapabilitiesModule,
    AdminModule,
    TestSupportModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
