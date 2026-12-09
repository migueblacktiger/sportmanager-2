import { MatchStatus } from '../match-management/dto/match-status';
import { PlayerTeam } from '../player-teams/entities/player-team.entity';
import { isContractEffectiveAt } from '../match-results/match-results.rules';
import { MAX_DATABASE_ID } from './match-tracking.constants';
import { MatchTrackingInputInvalidError } from './match-tracking.errors';

/** El seguimiento solo se inicia o se actualiza mientras el partido esta en juego. */
export const TRACKING_STATUSES: readonly MatchStatus[] = [MatchStatus.InProgress];

export function validateId(id: number): void {
  if (!Number.isSafeInteger(id) || id < 1 || id > MAX_DATABASE_ID) {
    throw new MatchTrackingInputInvalidError('El identificador debe ser un entero positivo de hasta 2147483647');
  }
}

/**
 * Jugadores que participan en el partido: los que tienen un contrato vigente en la fecha del partido
 * con el equipo local o el visitante (misma regla que las anotaciones de HU-GC-07). Sin duplicados por
 * jugador y equipo, ordenados con el local primero y luego por nombre.
 */
export function participantsOf(
  contracts: PlayerTeam[],
  homeTeamId: number,
  awayTeamId: number,
  instant: number,
): PlayerTeam[] {
  const seen = new Set<string>();
  const participants: PlayerTeam[] = [];
  for (const contract of contracts) {
    if (![homeTeamId, awayTeamId].includes(contract.teamId)) continue;
    if (!isContractEffectiveAt(contract, instant)) continue;
    const key = `${contract.playerId}:${contract.teamId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    participants.push(contract);
  }
  const rank = (contract: PlayerTeam): number => (contract.teamId === homeTeamId ? 0 : 1);
  return participants.sort((a, b) => rank(a) - rank(b)
    || (a.player?.name ?? '').localeCompare(b.player?.name ?? '', 'es') || a.playerId - b.playerId);
}
