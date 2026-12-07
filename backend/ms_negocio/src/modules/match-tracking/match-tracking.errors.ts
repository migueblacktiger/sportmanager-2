import { HttpStatus } from '@nestjs/common';
import { MatchStatus } from '../match-management/dto/match-status';

/** Base de los errores del modulo; `status` es el codigo HTTP que usa el filtro. */
export abstract class MatchTrackingError extends Error {
  abstract readonly status: HttpStatus;

  protected constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class MatchTrackingInputInvalidError extends MatchTrackingError {
  readonly status = HttpStatus.BAD_REQUEST;
  constructor(message = 'La solicitud no es valida') { super(message); }
}

export class MatchTrackingTeamNotParticipantError extends MatchTrackingError {
  readonly status = HttpStatus.BAD_REQUEST;
  constructor(teamId: number, matchId: number) {
    super(`El equipo ${teamId} no participa en el partido ${matchId}`);
  }
}

export class MatchTrackingTournamentNotFoundError extends MatchTrackingError {
  readonly status = HttpStatus.NOT_FOUND;
  constructor(id: number) { super(`Torneo con id ${id} no encontrado`); }
}

export class MatchTrackingMatchNotFoundError extends MatchTrackingError {
  readonly status = HttpStatus.NOT_FOUND;
  constructor(id: number, tournamentId: number) {
    super(`Partido con id ${id} no encontrado en el torneo ${tournamentId}`);
  }
}

export class MatchTrackingMatchNotInProgressError extends MatchTrackingError {
  readonly status = HttpStatus.CONFLICT;
  constructor(matchId: number, status: MatchStatus) {
    super(`El partido ${matchId} esta en estado '${status}'; el seguimiento solo se inicia o actualiza con el partido en juego`);
  }
}

export class MatchTrackingAlreadyStartedError extends MatchTrackingError {
  readonly status = HttpStatus.CONFLICT;
  constructor(matchId: number) { super(`El seguimiento del partido ${matchId} ya fue iniciado`); }
}

export class MatchTrackingConfigurationLockedError extends MatchTrackingError {
  readonly status = HttpStatus.CONFLICT;
  constructor(matchId: number) {
    super(`La convocatoria y la pelota del partido ${matchId} no se pueden cambiar despues de iniciar el seguimiento`);
  }
}

export class MatchTrackingRosterRequiredError extends MatchTrackingError {
  readonly status = HttpStatus.CONFLICT;
  constructor(matchId: number) {
    super(`Configure la convocatoria de ambos equipos antes de iniciar el seguimiento del partido ${matchId}`);
  }
}

export class MatchTrackingBallRequiredError extends MatchTrackingError {
  readonly status = HttpStatus.CONFLICT;
  constructor(matchId: number) {
    super(`Asigne e identifique la pelota del partido ${matchId} antes de iniciar el seguimiento`);
  }
}

export class MatchTrackingParticipantInvalidError extends MatchTrackingError {
  readonly status = HttpStatus.CONFLICT;
  constructor(playerId: number, teamId: number, matchId: number) {
    super(`El jugador ${playerId} no tiene un contrato vigente con el equipo ${teamId} en la fecha del partido ${matchId}`);
  }
}

export class MatchTrackingNotStartedError extends MatchTrackingError {
  readonly status = HttpStatus.CONFLICT;
  constructor(matchId: number) { super(`El seguimiento del partido ${matchId} aun no ha sido iniciado`); }
}

export class MatchTrackingAlreadyFinishedError extends MatchTrackingError {
  readonly status = HttpStatus.CONFLICT;
  constructor(matchId: number) { super(`El seguimiento del partido ${matchId} ya fue finalizado`); }
}

export class MatchTrackingPlayerNotInMatchError extends MatchTrackingError {
  readonly status = HttpStatus.CONFLICT;
  constructor(playerId: number, matchId: number, teamId?: number) {
    super(teamId === undefined
      ? `El jugador ${playerId} no participa en el partido ${matchId}: no tiene contrato vigente con ninguno de sus equipos en su fecha`
      : `El jugador ${playerId} no participa con el equipo ${teamId} en el partido ${matchId}`);
  }
}

export class MatchTrackingPlayerTeamAmbiguousError extends MatchTrackingError {
  readonly status = HttpStatus.CONFLICT;
  constructor(playerId: number, matchId: number) {
    super(`El jugador ${playerId} pertenece a los dos equipos del partido ${matchId}; indique teamId`);
  }
}

export class MatchTrackingReferenceConflictError extends MatchTrackingError {
  readonly status = HttpStatus.CONFLICT;
  constructor() {
    super('El partido, un equipo o un jugador cambio durante la operacion; actualice los datos e intentelo nuevamente');
  }
}
