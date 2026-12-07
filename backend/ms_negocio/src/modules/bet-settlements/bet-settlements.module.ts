import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Bet } from '../bets/entities/bet.entity';
import { MatchDetail } from '../match-management/entities/match-detail.entity';
import { FanDirectoryClient } from '../match-management/notifications/fan-directory.client';
import { MailSenderClient } from '../match-management/notifications/mail-sender.client';
import { MatchResult } from '../match-results/entities/match-result.entity';
import { Match } from '../matches/entities/match.entity';
import { FanRegistryClient } from '../payment-methods/fan-registry.client';
import { BetSettlementsController } from './bet-settlements.controller';
import { BetSettlementEventsInterceptor, BetSettlementOverlayInterceptor } from './bet-settlements.interceptors';
import { BetNotificationsController } from './bet-notifications.controller';
import { BetNotificationsService } from './bet-notifications.service';
import { BetSettlementsService } from './bet-settlements.service';
import { BetSettlement } from './entities/bet-settlement.entity';
import { BetNotification } from './entities/bet-notification.entity';
import { BetSettlementsMapper } from './mappers/bet-settlements.mapper';
import { BetNotificationService } from './notifications/bet-notification.service';
import { BetSettlementsRepository } from './repositories/bet-settlements.repository';
import { BetNotificationsRepository } from './repositories/bet-notifications.repository';
import { SettledBetUpdateGuard } from './settled-bet-update.guard';

@Module({
  imports: [TypeOrmModule.forFeature([BetSettlement, BetNotification, Bet, Match, MatchDetail, MatchResult])],
  controllers: [BetSettlementsController, BetNotificationsController],
  providers: [
    BetSettlementsService,
    BetSettlementsRepository,
    BetNotificationsRepository,
    BetNotificationsService,
    BetSettlementsMapper,
    BetNotificationService,
    // Adaptadores existentes reutilizados tal cual (sin modificarlos): aficionados y correo.
    FanRegistryClient,
    FanDirectoryClient,
    MailSenderClient,
    { provide: APP_GUARD, useClass: SettledBetUpdateGuard },
    { provide: APP_INTERCEPTOR, useClass: BetSettlementEventsInterceptor },
    { provide: APP_INTERCEPTOR, useClass: BetSettlementOverlayInterceptor },
  ],
})
export class BetSettlementsModule {}
