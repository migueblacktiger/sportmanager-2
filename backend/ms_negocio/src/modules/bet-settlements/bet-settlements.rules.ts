import { MatchStatus } from '../match-management/dto/match-status';
import { BetSelection, BetStatus } from '../bets/bets.constants';
import { hasMatchStarted, settleBet } from '../bets/bets.rules';
import { SettlementReason } from './bet-settlements.constants';

/** Datos que se almacenan al liquidar una apuesta. Una liquidacion nunca queda pendiente. */
export interface SettlementDraft {
  status: BetStatus.Won | BetStatus.Lost | BetStatus.Void;
  reason: SettlementReason;
  outcome: BetSelection | null;
  homeScore: number | null;
  awayScore: number | null;
  /** Ganada: valor apostado x cuota registrada; perdida: 0; anulada: valor apostado. */
  payout: number;
}

/**
 * Liquidacion por el estado del partido: solo existe si el partido finalizo con resultado oficial
 * (ganada o perdida) o fue cancelado (anulada). En cualquier otro caso devuelve null (sigue pendiente).
 * Reutiliza `settleBet` de HU-GC-11, que usa la cuota registrada al apostar.
 */
export function draftSettlement(
  bet: { selection: BetSelection; stake: number; odd: number },
  matchStatus: MatchStatus,
  result: { homeScore: number; awayScore: number } | null,
): SettlementDraft | null {
  const settlement = settleBet(bet, matchStatus, result);
  if (!settlement.settled || settlement.payout === null) return null;
  const status = settlement.status;
  if (status === BetStatus.Pending) return null;
  return {
    status,
    reason: status === BetStatus.Void ? SettlementReason.MatchCancelled : SettlementReason.MatchFinished,
    outcome: settlement.outcome,
    homeScore: settlement.homeScore,
    awayScore: settlement.awayScore,
    payout: settlement.payout,
  };
}

/** Cancelacion por el aficionado: anulada y se devuelve el valor originalmente apostado. */
export function draftCancellation(bet: { stake: number }): SettlementDraft {
  return {
    status: BetStatus.Void, reason: SettlementReason.BetCancelled, outcome: null,
    homeScore: null, awayScore: null, payout: bet.stake,
  };
}

/** Una apuesta solo se cancela mientras el partido no haya iniciado (misma regla que modificarla). */
export function canCancelBet(matchStatus: MatchStatus, scheduledAt: Date, now: Date): boolean {
  return !hasMatchStarted(matchStatus, scheduledAt, now);
}

/** Un partido finalizado o cancelado es el unico que puede liquidar apuestas. */
export function isSettlementDue(matchStatus: MatchStatus): boolean {
  return matchStatus === MatchStatus.Finished || matchStatus === MatchStatus.Cancelled;
}
