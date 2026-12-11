import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import {
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  SeedTestSupportDto,
  SimulateSepayWebhookDto,
} from './dto/test-support.dto';
import { TestSupportGuard } from './test-support.guard';
import { TestSupportService } from './test-support.service';

@ApiTags('Test Support (Non-Prod Only)')
@ApiHeader({
  name: 'X-Test-Support-Key',
  required: true,
  description: 'Shared secret matching TEST_SUPPORT_KEY in non-production environments',
})
@UseGuards(TestSupportGuard)
@ApiNotFoundResponse({ description: 'Disabled in production or when ENABLE_TEST_SUPPORT != true' })
@ApiUnauthorizedResponse({ description: 'Missing or invalid X-Test-Support-Key' })
@Controller('test-support')
export class TestSupportController {
  constructor(private readonly testSupportService: TestSupportService) {}

  @Post('reset')
  @HttpCode(200)
  @ApiOperation({ summary: 'Truncate application tables for clean P2S episode replay' })
  @ApiOkResponse({ description: 'Database reset complete' })
  reset() {
    return this.testSupportService.resetDatabase();
  }

  @Post('seed')
  @HttpCode(200)
  @ApiOperation({ summary: 'Seed the 5 canonical FinGuard P2S test personas' })
  @ApiOkResponse({ description: 'Personas seeded deterministically' })
  seed(@Body() dto: SeedTestSupportDto) {
    return this.testSupportService.seedPersonas(dto);
  }

  @Post('webhooks/sepay/simulate')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Simulate a deterministic SePay webhook through the real settlement pipeline',
  })
  @ApiOkResponse({ description: 'Simulated webhook processed' })
  simulateSepayWebhook(@Body() dto: SimulateSepayWebhookDto) {
    return this.testSupportService.simulateSepayWebhook(dto);
  }
}
