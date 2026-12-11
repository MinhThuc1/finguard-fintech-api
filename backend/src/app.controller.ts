import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

@ApiTags('system')
@Controller()
export class AppController {
  @Get('health')
  @ApiOperation({ summary: 'Check API health' })
  @ApiOkResponse({
    schema: {
      example: {
        status: 'ok',
        service: 'finguard-fintech-api',
      },
    },
  })
  health() {
    return {
      status: 'ok',
      service: 'finguard-fintech-api',
      timestamp: new Date().toISOString(),
    };
  }
}
