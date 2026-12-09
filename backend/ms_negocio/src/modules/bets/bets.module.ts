import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MatchDetail } from '../match-management/entities/match-detail.entity';
import { MatchResult } from '../match-results/entities/match-result.entity';
import { Match } from '../matches/entities/match.entity';
import { PaymentMethod } from '../payment-methods/entities/payment-method.entity';
import { FanRegistryClient } from '../payment-methods/fan-registry.client';
import { PaymentMethodsModule } from '../payment-methods/payment-methods.module';
import { BetsController } from './bets.controller';
import { BetsService } from './bets.service';
import { Bet } from './entities/bet.entity';
import { MatchBetting } from './entities/match-betting.entity';
import { BetsMapper } from './mappers/bets.mapper';
import { MatchBettingController } from './match-betting.controller';
import { MatchBettingService } from './match-betting.service';
import { BetsRepository } from './repositories/bets.repository';

@Module({
  imports: [
    TypeOrmModule.forFeature([Bet, MatchBetting, Match, MatchDetail, MatchResult, PaymentMethod]),
    PaymentMethodsModule,
  ],
  controllers: [BetsController, MatchBettingController],
  providers: [BetsService, MatchBettingService, BetsRepository, BetsMapper, FanRegistryClient],
})
export class BetsModule {}
