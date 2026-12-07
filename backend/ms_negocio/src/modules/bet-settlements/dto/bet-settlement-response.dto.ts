import { MatchStatus } from '../../match-management/dto/match-status';
import { NotificationSummaryDto } from '../../match-management/dto/managed-match-response.dto';
import { BetSelection, BetStatus } from '../../bets/bets.constants';
import { SettlementReason } from '../bet-settlements.constants';

export class BetSettlementResponseDto {
  betId!: number;
  fanId!: number;
  matchId!: number;
  tournamentId!: number;
  homeTeamName!: string;
  awayTeamName!: string;
  scheduledAt!: string;
  matchStatus!: MatchStatus;
  selection!: BetSelection;
  stake!: number;
  /** Cuota registrada al apostar; la liquidacion siempre usa esta cuota. */
  odd!: number;
  /** Valor a recibir si la apuesta resulta ganadora (stake x odd). */
  potentialPayout!: number;
  status!: BetStatus;
  /** pendiente, ganada, perdida o anulada. */
  statusLabel!: string;
  /** true cuando la liquidacion ya esta almacenada (estado final). */
  settled!: boolean;
  reason!: SettlementReason | null;
  /** Resultado del partido segun el marcador; null si esta pendiente o se anulo. */
  outcome!: BetSelection | null;
  homeScore!: number | null;
  awayScore!: number | null;
  /** Valor pagado (ganada), cero (perdida) o devuelto (anulada); null mientras este pendiente. */
  payout!: number | null;
  settledAt!: string | null;
  /** true si la apuesta aun se puede cancelar: sin liquidar y partido sin iniciar. */
  cancellable!: boolean;
}

export class MatchSettlementSummaryDto {
  matchId!: number;
  matchStatus!: MatchStatus;
  /** Apuestas del partido. */
  total!: number;
  /** Apuestas liquidadas en esta operacion. */
  settled!: number;
  /** Apuestas que ya estaban liquidadas (no se vuelven a liquidar). */
  alreadySettled!: number;
  /** Apuestas que siguen pendientes porque el partido no finalizo con resultado ni fue cancelado. */
  pending!: number;
  /** Resumen del envio de correos de liquidacion; null cuando se envian en segundo plano. */
  notification!: NotificationSummaryDto | null;
}
