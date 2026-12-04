import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Match } from '../matches/entities/match.entity';
import { MatchDetail } from '../match-management/entities/match-detail.entity';
import { TournamentPhase } from '../tournament-phases/entities/tournament-phase.entity';
import { Tournament } from '../tournaments/entities/tournament.entity';
import { Venue } from '../venues/entities/venue.entity';
import { TournamentVenue } from './entities/tournament-venue.entity';
import { TournamentVenueMapper } from './mappers/tournament-venue.mapper';
import {
  TournamentVenuesController, VenueTournamentsController,
} from './tournament-venues.controller';
import { TournamentVenuesService } from './tournament-venues.service';
import { TournamentVenuesRepository } from './repositories/tournament-venues.repository';

@Module({
  imports: [TypeOrmModule.forFeature([
    TournamentVenue, Tournament, Venue, MatchDetail, Match, TournamentPhase,
  ])],
  controllers: [TournamentVenuesController, VenueTournamentsController],
  providers: [TournamentVenuesService, TournamentVenuesRepository, TournamentVenueMapper],
})
export class TournamentVenuesModule {}
