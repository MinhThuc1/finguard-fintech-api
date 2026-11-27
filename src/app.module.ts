import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AuthModule } from './auth/auth.module';
import { DatabaseModule } from './database/database.module';
import { PaymentsModule } from './payments/payments.module';
import { SepayModule } from './sepay/sepay.module';
import { TestSupportModule } from './test-support/test-support.module';
import { TransfersModule } from './transfers/transfers.module';
import { WalletModule } from './wallet/wallet.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    AuthModule,
    WalletModule,
    PaymentsModule,
    TransfersModule,
    SepayModule,
    TestSupportModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
