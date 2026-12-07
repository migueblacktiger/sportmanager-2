import { Injectable } from '@nestjs/common';
import { Match } from '../../matches/entities/match.entity';
import { MatchStatus } from '../../match-management/dto/match-status';
import { MatchResult } from '../../match-results/entities/match-result.entity';
import { displayNameOf } from '../../payment-methods/payment-methods.rules';
import { BetSelection, BettingStatus } from '../bets.constants';
import {
  acceptsNewBets, BettingConfig, hasMatchStarted, oddOf, payoutOf, settleBet,
} from '../bets.rules';
import { AvailableMatchDto, BetResponseDto, MatchBettingResponseDto } from '../dto/bet-response.dto';
import { Bet } from '../entities/bet.entity';
import { MatchBetting } from '../entities/match-betting.entity';

@Injectable()
export class BetsMapper {
  toBettingEntity(matchId: number, config: BettingConfig, now: Date): MatchBetting {
    const entity = new MatchBetting();
    entity.matchId = matchId;
    entity.createdAt = now;
    return this.mergeBetting(entity, config, now);
  }

  mergeBetting(entity: MatchBetting, config: BettingConfig, now: Date): MatchBetting {
    entity.homeOdd = config.homeOdd;
    entity.drawOdd = config.drawOdd;
    entity.awayOdd = config.awayOdd;
    entity.minStake = config.minStake;
    entity.maxStake = config.maxStake;
    entity.status = config.status;
    entity.updatedAt = now;
    return entity;
  }

  toBetEntity(
    fanId: number, matchId: number, paymentMethodId: number, selection: BetSelection,
    stake: number, betting: MatchBetting, now: Date,
  ): Bet {
    const entity = new Bet();
    entity.fanId = fanId;
    entity.matchId = matchId;
    entity.paymentMethodId = paymentMethodId;
    entity.selection = selection;
    entity.stake = stake;
    // La cuota se fija aqui, con la vigente, y no vuelve a cambiar.
    entity.odd = oddOf(betting, selection);
    entity.createdAt = now;
    entity.updatedAt = now;
    return entity;
  }

  mergeBet(entity: Bet, changes: { stake?: number; paymentMethodId?: number }, now: Date): Bet {
    if (changes.stake !== undefined) entity.stake = changes.stake;
    if (changes.paymentMethodId !== undefined) entity.paymentMethodId = changes.paymentMethodId;
    entity.updatedAt = now;
    return entity;
  }

  toBetResponse(
    bet: Bet, matchStatus: MatchStatus, result: Pick<MatchResult, 'homeScore' | 'awayScore'> | null, now: Date,
  ): BetResponseDto {
    const { match } = bet;
    const settlement = settleBet(bet, matchStatus, result);
    return {
      id: bet.id,
      fanId: bet.fanId,
      matchId: bet.matchId,
      tournamentId: match.phase.tournamentId,
      phaseId: match.phaseId,
      phaseName: match.phase.name,
      homeTeamId: match.homeTeamId,
      homeTeamName: match.homeTeam.name,
      awayTeamId: match.awayTeamId,
      awayTeamName: match.awayTeam.name,
      scheduledAt: match.scheduledAt.toISOString(),
      matchStatus,
      selection: bet.selection,
      stake: bet.stake,
      odd: bet.odd,
      potentialPayout: payoutOf(bet.stake, bet.odd),
      paymentMethodId: bet.paymentMethodId,
      paymentMethodName: displayNameOf(bet.paymentMethod),
      status: settlement.status,
      settlement: {
        settled: settlement.settled, outcome: settlement.outcome,
        homeScore: settlement.homeScore, awayScore: settlement.awayScore, payout: settlement.payout,
      },
      modifiable: !hasMatchStarted(matchStatus, match.scheduledAt, now),
      createdAt: bet.createdAt.toISOString(),
      updatedAt: bet.updatedAt.toISOString(),
    };
  }

  toBettingResponse(
    betting: MatchBetting, match: Match, matchStatus: MatchStatus, betsCount: number, now: Date,
  ): MatchBettingResponseDto {
    return {
      matchId: betting.matchId,
      tournamentId: match.phase.tournamentId,
      homeTeamName: match.homeTeam.name,
      awayTeamName: match.awayTeam.name,
      scheduledAt: match.scheduledAt.toISOString(),
      matchStatus,
      status: betting.status,
      homeOdd: betting.homeOdd,
      drawOdd: betting.drawOdd,
      awayOdd: betting.awayOdd,
      minStake: betting.minStake,
      maxStake: betting.maxStake,
      acceptingBets: betting.status === BettingStatus.Open && acceptsNewBets(matchStatus, match.scheduledAt, now),
      betsCount,
      createdAt: betting.createdAt.toISOString(),
      updatedAt: betting.updatedAt.toISOString(),
    };
  }

  toAvailableMatch(match: Match, betting: MatchBetting): AvailableMatchDto {
    return {
      matchId: match.id,
      tournamentId: match.phase.tournamentId,
      tournamentName: match.phase.tournament.name,
      phaseId: match.phaseId,
      phaseName: match.phase.name,
      homeTeamId: match.homeTeamId,
      homeTeamName: match.homeTeam.name,
      awayTeamId: match.awayTeamId,
      awayTeamName: match.awayTeam.name,
      scheduledAt: match.scheduledAt.toISOString(),
      odds: { home: betting.homeOdd, draw: betting.drawOdd, away: betting.awayOdd },
      minStake: betting.minStake,
      maxStake: betting.maxStake,
    };
  }
}
