import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SepayModule } from '../sepay/sepay.module';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { SepayWebhookController } from './sepay-webhook.controller';

@Module({
  imports: [AuthModule, SepayModule],
  controllers: [PaymentsController, SepayWebhookController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
