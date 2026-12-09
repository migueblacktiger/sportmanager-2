import { Injectable } from '@nestjs/common';
import { MatchStatus } from '../../match-management/dto/match-status';
import { BetStatus } from '../../bets/bets.constants';
import { payoutOf } from '../../bets/bets.rules';
import type { BetResponseDto } from '../../bets/dto/bet-response.dto';
import { Bet } from '../../bets/entities/bet.entity';
import { STATUS_LABELS } from '../bet-settlements.constants';
import { canCancelBet, SettlementDraft } from '../bet-settlements.rules';
import { BetSettlementResponseDto } from '../dto/bet-settlement-response.dto';
import { BetSettlement } from '../entities/bet-settlement.entity';
import type { SettledBetInfo } from '../notifications/bet-notification.service';

@Injectable()
export class BetSettlementsMapper {
  toSettlementEntity(bet: Bet, draft: SettlementDraft, now: Date): BetSettlement {
    const entity = new BetSettlement();
    entity.betId = bet.id;
    entity.matchId = bet.matchId;
    entity.fanId = bet.fanId;
    entity.status = draft.status;
    entity.reason = draft.reason;
    entity.outcome = draft.outcome;
    entity.homeScore = draft.homeScore;
    entity.awayScore = draft.awayScore;
    entity.stake = bet.stake;
    entity.odd = bet.odd;
    entity.payout = draft.payout;
    entity.settledAt = now;
    return entity;
  }

  /** Estado de la apuesta: la liquidacion almacenada si existe; si no, pendiente. */
  toResponse(
    bet: Bet, matchStatus: MatchStatus, stored: BetSettlement | null, now: Date,
  ): BetSettlementResponseDto {
    const { match } = bet;
    const status = stored?.status ?? BetStatus.Pending;
    return {
      betId: bet.id,
      fanId: bet.fanId,
      matchId: bet.matchId,
      tournamentId: match.phase.tournamentId,
      homeTeamName: match.homeTeam.name,
      awayTeamName: match.awayTeam.name,
      scheduledAt: match.scheduledAt.toISOString(),
      matchStatus,
      selection: bet.selection,
      stake: bet.stake,
      odd: bet.odd,
      potentialPayout: payoutOf(bet.stake, bet.odd),
      status,
      statusLabel: STATUS_LABELS[status],
      settled: stored !== null,
      reason: stored?.reason ?? null,
      outcome: stored?.outcome ?? null,
      homeScore: stored?.homeScore ?? null,
      awayScore: stored?.awayScore ?? null,
      payout: stored?.payout ?? null,
      settledAt: stored?.settledAt.toISOString() ?? null,
      cancellable: stored === null && canCancelBet(matchStatus, match.scheduledAt, now),
    };
  }

  /**
   * Superpone la liquidacion almacenada a la respuesta de HU-GC-11 (que la deriva del partido): asi el
   * estado final guardado es el que ven aficionado y administrador, sin modificar el modulo de apuestas.
   */
  overlay(item: BetResponseDto, stored: BetSettlement): BetResponseDto {
    return {
      ...item,
      status: stored.status,
      settlement: {
        settled: true, outcome: stored.outcome,
        homeScore: stored.homeScore, awayScore: stored.awayScore, payout: stored.payout,
      },
      modifiable: false,
    };
  }

  /** Requiere la apuesta cargada con partido y equipos. */
  toSettledInfo(stored: BetSettlement): SettledBetInfo {
    const { bet } = stored;
    return {
      betId: stored.betId,
      fanId: stored.fanId,
      homeTeamName: bet.match.homeTeam.name,
      awayTeamName: bet.match.awayTeam.name,
      scheduledAt: bet.match.scheduledAt,
      selection: bet.selection,
      stake: stored.stake,
      odd: stored.odd,
      status: stored.status,
      reason: stored.reason,
      homeScore: stored.homeScore,
      awayScore: stored.awayScore,
      payout: stored.payout,
    };
  }
}
