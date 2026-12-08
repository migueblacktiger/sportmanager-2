import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MatchDetail } from '../match-management/entities/match-detail.entity';
import { Match } from '../matches/entities/match.entity';
import { PlayerTeam } from '../player-teams/entities/player-team.entity';
import { Player } from '../players/entities/player.entity';
import { Sport } from '../sports/entities/sport.entity';
import { Team } from '../teams/entities/team.entity';
import { TournamentPhase } from '../tournament-phases/entities/tournament-phase.entity';
import { Tournament } from '../tournaments/entities/tournament.entity';
import { MatchPosition } from './entities/match-position.entity';
import { MatchBall } from './entities/match-ball.entity';
import { MatchBallAssignment } from './entities/match-ball-assignment.entity';
import { MatchTrackingSession } from './entities/match-tracking-session.entity';
import { MatchTrackingParticipant } from './entities/match-tracking-participant.entity';
import { MatchTrackingController } from './match-tracking.controller';
import { MatchTrackingEventsService } from './match-tracking-events.service';
import { MatchTrackingSimulatorService } from './match-tracking-simulator.service';
import { MatchTrackingSocketService } from './match-tracking-socket.service';
import { MatchTrackingService } from './match-tracking.service';
import { MatchTrackingMapper } from './mappers/match-tracking.mapper';
import { MatchTrackingRepository } from './repositories/match-tracking.repository';

@Module({
  imports: [TypeOrmModule.forFeature([
    MatchTrackingSession, MatchPosition, MatchBall, MatchBallAssignment, MatchTrackingParticipant,
    Match, MatchDetail, TournamentPhase, Tournament, Sport, Team, Player, PlayerTeam,
  ])],
  controllers: [MatchTrackingController],
  providers: [
    MatchTrackingService, MatchTrackingRepository, MatchTrackingMapper,
    MatchTrackingEventsService, MatchTrackingSocketService, MatchTrackingSimulatorService,
  ],
})
export class MatchTrackingModule {}
