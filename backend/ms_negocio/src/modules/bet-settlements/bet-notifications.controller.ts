import { Controller, Get, Headers, Param, ParseIntPipe, Patch, UseFilters } from '@nestjs/common';
import type { BetNotificationResponseDto } from './dto/bet-notification-response.dto';
import { BetsHttpExceptionFilter } from '../bets/bets-http-exception.filter';
import { BetNotificationsService } from './bet-notifications.service';

@Controller('fans/:fanId/bet-notifications')
@UseFilters(BetsHttpExceptionFilter)
export class BetNotificationsController {
  constructor(private readonly service: BetNotificationsService) {}

  @Get()
  findByFan(
    @Param('fanId', ParseIntPipe) fanId: number,
    @Headers('authorization') authorization?: string,
  ): Promise<BetNotificationResponseDto[]> {
    return this.service.findByFan(fanId, authorization);
  }

  @Patch(':id/read')
  markRead(
    @Param('fanId', ParseIntPipe) fanId: number,
    @Param('id', ParseIntPipe) id: number,
    @Headers('authorization') authorization?: string,
  ): Promise<BetNotificationResponseDto> {
    return this.service.markRead(fanId, id, authorization);
  }
}
