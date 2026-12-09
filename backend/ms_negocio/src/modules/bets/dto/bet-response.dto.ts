import { BetSelection, BetStatus, BettingStatus } from '../bets.constants';
import { MatchStatus } from '../../match-management/dto/match-status';

export class BetSettlementDto {
  /** true cuando el partido termino con resultado (o fue cancelado) y la apuesta ya tiene liquidacion. */
  settled!: boolean;
  /** Resultado del partido segun el marcador; null mientras no haya resultado. */
  outcome!: BetSelection | null;
  homeScore!: number | null;
  awayScore!: number | null;
  /** Ganada: valor apostado x cuota; anulada: se devuelve el valor apostado; perdida: 0; pendiente: null. */
  payout!: number | null;
}

export class BetResponseDto {
  id!: number;
  fanId!: number;
  matchId!: number;
  tournamentId!: number;
  phaseId!: number;
  phaseName!: string;
  homeTeamId!: number;
  homeTeamName!: string;
  awayTeamId!: number;
  awayTeamName!: string;
  scheduledAt!: string;
  matchStatus!: MatchStatus;
  selection!: BetSelection;
  stake!: number;
  /** Cuota vigente al momento de apostar. */
  odd!: number;
  /** Valor a recibir si la apuesta resulta ganadora (stake x odd). */
  potentialPayout!: number;
  paymentMethodId!: number;
  paymentMethodName!: string;
  status!: BetStatus;
  settlement!: BetSettlementDto;
  /** true mientras el partido no haya iniciado. */
  modifiable!: boolean;
  createdAt!: string;
  updatedAt!: string;
}

export class MatchBettingResponseDto {
  matchId!: number;
  tournamentId!: number;
  homeTeamName!: string;
  awayTeamName!: string;
  scheduledAt!: string;
  matchStatus!: MatchStatus;
  status!: BettingStatus;
  homeOdd!: number;
  drawOdd!: number;
  awayOdd!: number;
  minStake!: number;
  maxStake!: number;
  /** true si hoy se aceptan apuestas: abierto, partido programado y sin haber llegado su hora. */
  acceptingBets!: boolean;
  betsCount!: number;
  createdAt!: string;
  updatedAt!: string;
}

export class AvailableMatchDto {
  matchId!: number;
  tournamentId!: number;
  tournamentName!: string;
  phaseId!: number;
  phaseName!: string;
  homeTeamId!: number;
  homeTeamName!: string;
  awayTeamId!: number;
  awayTeamName!: string;
  scheduledAt!: string;
  odds!: { home: number; draw: number; away: number };
  minStake!: number;
  maxStake!: number;
}
