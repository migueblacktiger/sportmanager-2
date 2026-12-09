import { HttpStatus } from '@nestjs/common';

/** Base de los errores del modulo; `status` es el codigo HTTP que usa el filtro. */
export abstract class BetsError extends Error {
  abstract readonly status: HttpStatus;

  protected constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class BetsInputInvalidError extends BetsError {
  readonly status = HttpStatus.BAD_REQUEST;
  constructor(message = 'La solicitud no es valida') { super(message); }
}

export class BetsFanNotRegisteredError extends BetsError {
  readonly status = HttpStatus.NOT_FOUND;
  constructor(fanId: number) { super(`El aficionado ${fanId} no esta registrado en el sistema`); }
}

export class BetsMatchNotFoundError extends BetsError {
  readonly status = HttpStatus.NOT_FOUND;
  constructor(matchId: number) { super(`Partido con id ${matchId} no encontrado`); }
}

export class BetNotFoundError extends BetsError {
  readonly status = HttpStatus.NOT_FOUND;
  constructor(id: number) { super(`Apuesta con id ${id} no encontrada`); }
}

export class BetNotOwnedError extends BetsError {
  readonly status = HttpStatus.FORBIDDEN;
  constructor(id: number, fanId: number) { super(`La apuesta ${id} no pertenece al aficionado ${fanId}`); }
}

export class BetNotificationNotFoundError extends BetsError {
  readonly status = HttpStatus.NOT_FOUND;
  constructor(id: number) { super(`Notificacion con id ${id} no encontrada`); }
}

export class MatchBettingNotEnabledError extends BetsError {
  readonly status = HttpStatus.CONFLICT;
  constructor(matchId: number) { super(`El partido ${matchId} no esta habilitado para recibir apuestas`); }
}

export class MatchBettingNotFoundError extends BetsError {
  readonly status = HttpStatus.NOT_FOUND;
  constructor(matchId: number) { super(`El partido ${matchId} no tiene apuestas habilitadas`); }
}

export class MatchBettingAlreadyEnabledError extends BetsError {
  readonly status = HttpStatus.CONFLICT;
  constructor(matchId: number) { super(`El partido ${matchId} ya esta habilitado para apuestas`); }
}

export class MatchBettingClosedError extends BetsError {
  readonly status = HttpStatus.CONFLICT;
  constructor(matchId: number) { super(`Las apuestas del partido ${matchId} se encuentran cerradas`); }
}

/** El partido ya inicio, termino o fue cancelado, o su hora programada ya llego. */
export class MatchBettingStartedError extends BetsError {
  readonly status = HttpStatus.CONFLICT;
  constructor(matchId: number, detail = 'ya inicio o no esta programado') {
    super(`El partido ${matchId} ${detail}; no admite apuestas ni cambios en ellas`);
  }
}

export class BetStakeOutOfRangeError extends BetsError {
  readonly status = HttpStatus.BAD_REQUEST;
  constructor(min: number, max: number) {
    super(`El valor apostado debe estar entre ${min.toFixed(2)} y ${max.toFixed(2)} para este partido`);
  }
}

export class BetsConcurrentChangeError extends BetsError {
  readonly status = HttpStatus.CONFLICT;
  constructor() { super('La informacion cambio durante la operacion; intente de nuevo'); }
}
