import type { MarkingShape } from '../match-tracking.field';
import type { BoardTrackingStatus, TrackingSubject } from '../match-tracking.constants';

export interface PositionResponseDto {
  id: number;
  matchId: number;
  subject: TrackingSubject;
  playerId: number | null;
  teamId: number | null;
  x: number;
  y: number;
  recordedAt: string;
}

export interface RecordedPositionsResponseDto {
  recorded: number;
  positions: PositionResponseDto[];
}

export interface FieldResponseDto {
  key: string;
  name: string;
  /** Dimensiones reales aproximadas del campo, en metros. */
  length: number;
  width: number;
  unit: 'm';
  /** Marcas de la cancha en porcentajes 0-100, en el mismo sistema de coordenadas de las posiciones. */
  markings: MarkingShape[];
}

export interface BoardPositionDto {
  positionId: number;
  x: number;
  y: number;
  recordedAt: string;
}

export interface BoardTeamDto {
  id: number;
  name: string;
  side: 'home' | 'away';
  color: string;
}

export interface BoardPlayerDto {
  playerId: number;
  name: string;
  /** Iniciales para identificar visualmente al jugador dentro de la pizarra. */
  label: string;
  teamId: number;
  teamName: string;
  side: 'home' | 'away';
  color: string;
  /** Ultima posicion registrada; null si todavia no se ha registrado ninguna. */
  position: BoardPositionDto | null;
}

export interface BoardBallDto {
  id: number;
  identifier: string | null;
  name: string;
  color: string;
  position: BoardPositionDto | null;
}

export interface EligiblePlayerDto {
  playerId: number;
  teamId: number;
  name: string;
  teamName: string;
  side: 'home' | 'away';
  selected: boolean;
}

export interface MatchTrackingBoardResponseDto {
  match: {
    id: number;
    tournamentId: number;
    phaseId: number;
    phaseName: string;
    status: string;
    scheduledAt: string;
    homeTeam: { id: number; name: string };
    awayTeam: { id: number; name: string };
  };
  field: FieldResponseDto;
  tracking: {
    status: BoardTrackingStatus;
    startedAt: string | null;
    finishedAt: string | null;
    /** Mayor id de posicion registrado; usarlo como `afterId` para pedir solo los cambios nuevos. */
    lastPositionId: number;
  };
  teams: BoardTeamDto[];
  /** Solo los jugadores incluidos en la convocatoria del partido seleccionado. */
  players: BoardPlayerDto[];
  /** Pelota asignada al partido, mostrada independientemente de los jugadores. */
  ball: BoardBallDto | null;
}
