import { MatchStatus } from '../match-management/dto/match-status';
import {
  BetSelection, BetStatus, BettingStatus, DEFAULT_MAX_STAKE, DEFAULT_MIN_STAKE, MAX_DATABASE_ID,
} from './bets.constants';
import { BetStakeOutOfRangeError, BetsInputInvalidError } from './bets.errors';
import type { CreateMatchBettingDto } from './dto/create-match-betting.dto';
import type { UpdateMatchBettingDto } from './dto/update-match-betting.dto';

export function validateId(id: number): void {
  if (!Number.isSafeInteger(id) || id < 1 || id > MAX_DATABASE_ID) {
    throw new BetsInputInvalidError('El identificador debe ser un entero positivo de hasta 2147483647');
  }
}

/** Importes en centavos enteros para no acumular errores de punto flotante. */
export function toCents(amount: number): number {
  return Math.round(amount * 100);
}

/** Valor a recibir si gana: valor apostado x cuota, redondeado al centavo. */
export function payoutOf(stake: number, odd: number): number {
  return Math.round(toCents(stake) * Math.round(odd * 100) / 100) / 100;
}

/**
 * El partido "ya inicio" cuando esta en juego, termino o se cancelo, o cuando siendo programado ya llego
 * su hora. Un partido aplazado aun no inicio.
 */
export function hasMatchStarted(status: MatchStatus, scheduledAt: Date, now: Date): boolean {
  if (status === MatchStatus.Scheduled) return scheduledAt.getTime() <= now.getTime();
  return status !== MatchStatus.Postponed;
}

/** Solo un partido programado cuya hora no ha llegado recibe apuestas nuevas (decision propia). */
export function acceptsNewBets(status: MatchStatus, scheduledAt: Date, now: Date): boolean {
  return status === MatchStatus.Scheduled && scheduledAt.getTime() > now.getTime();
}

/** El administrador puede configurar un partido programado o aplazado que aun no inicia. */
export function canConfigureBetting(status: MatchStatus, scheduledAt: Date, now: Date): boolean {
  return status === MatchStatus.Postponed || acceptsNewBets(status, scheduledAt, now);
}

export interface StakeLimits {
  minStake: number;
  maxStake: number;
}

export function assertStakeWithinLimits(stake: number, limits: StakeLimits): void {
  const cents = toCents(stake);
  if (cents < toCents(limits.minStake) || cents > toCents(limits.maxStake)) {
    throw new BetStakeOutOfRangeError(limits.minStake, limits.maxStake);
  }
}

export function oddOf(
  betting: { homeOdd: number; drawOdd: number; awayOdd: number }, selection: BetSelection,
): number {
  switch (selection) {
    case BetSelection.Home: return betting.homeOdd;
    case BetSelection.Draw: return betting.drawOdd;
    case BetSelection.Away: return betting.awayOdd;
  }
}

export function outcomeOf(homeScore: number, awayScore: number): BetSelection {
  if (homeScore > awayScore) return BetSelection.Home;
  if (homeScore < awayScore) return BetSelection.Away;
  return BetSelection.Draw;
}

export interface Settlement {
  status: BetStatus;
  settled: boolean;
  outcome: BetSelection | null;
  homeScore: number | null;
  awayScore: number | null;
  payout: number | null;
}

/**
 * Liquidacion derivada del estado del partido y de su resultado (no se persiste, asi siempre refleja
 * el marcador vigente): cancelado -> anulada (devuelve el valor apostado); finalizado con resultado ->
 * ganada o perdida; en cualquier otro caso queda pendiente.
 */
export function settleBet(
  bet: { selection: BetSelection; stake: number; odd: number },
  matchStatus: MatchStatus,
  result: { homeScore: number; awayScore: number } | null,
): Settlement {
  if (matchStatus === MatchStatus.Cancelled) {
    return {
      status: BetStatus.Void, settled: true, outcome: null,
      homeScore: result?.homeScore ?? null, awayScore: result?.awayScore ?? null, payout: bet.stake,
    };
  }
  if (matchStatus !== MatchStatus.Finished || result === null) {
    return {
      status: BetStatus.Pending, settled: false, outcome: null,
      homeScore: result?.homeScore ?? null, awayScore: result?.awayScore ?? null, payout: null,
    };
  }
  const outcome = outcomeOf(result.homeScore, result.awayScore);
  const won = outcome === bet.selection;
  return {
    status: won ? BetStatus.Won : BetStatus.Lost, settled: true, outcome,
    homeScore: result.homeScore, awayScore: result.awayScore,
    payout: won ? payoutOf(bet.stake, bet.odd) : 0,
  };
}

export interface BettingConfig {
  homeOdd: number;
  drawOdd: number;
  awayOdd: number;
  minStake: number;
  maxStake: number;
  status: BettingStatus;
}

function assertLimits(minStake: number, maxStake: number): void {
  if (toCents(minStake) > toCents(maxStake)) {
    throw new BetsInputInvalidError('El valor minimo de apuesta no puede superar al maximo');
  }
}

export function normalizeCreateBetting(dto: CreateMatchBettingDto): BettingConfig {
  const minStake = dto.minStake ?? DEFAULT_MIN_STAKE;
  const maxStake = dto.maxStake ?? DEFAULT_MAX_STAKE;
  assertLimits(minStake, maxStake);
  return {
    homeOdd: dto.homeOdd, drawOdd: dto.drawOdd, awayOdd: dto.awayOdd,
    minStake, maxStake, status: dto.status ?? BettingStatus.Open,
  };
}

export function hasBettingUpdateFields(dto: UpdateMatchBettingDto): boolean {
  return Object.values(dto).some(value => value !== undefined);
}

export function mergeBettingConfig(current: BettingConfig, dto: UpdateMatchBettingDto): BettingConfig {
  const merged: BettingConfig = {
    homeOdd: dto.homeOdd ?? current.homeOdd,
    drawOdd: dto.drawOdd ?? current.drawOdd,
    awayOdd: dto.awayOdd ?? current.awayOdd,
    minStake: dto.minStake ?? current.minStake,
    maxStake: dto.maxStake ?? current.maxStake,
    status: dto.status ?? current.status,
  };
  assertLimits(merged.minStake, merged.maxStake);
  return merged;
}
