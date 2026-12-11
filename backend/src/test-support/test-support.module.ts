import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module';
import { TestSupportController } from './test-support.controller';
import { TestSupportGuard } from './test-support.guard';
import { TestSupportService } from './test-support.service';

@Module({
  imports: [PaymentsModule],
  controllers: [TestSupportController],
  providers: [TestSupportService, TestSupportGuard],
})
export class TestSupportModule {}
