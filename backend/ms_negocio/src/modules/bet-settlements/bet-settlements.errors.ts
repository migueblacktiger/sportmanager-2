import { HttpStatus } from '@nestjs/common';
import { BetsError } from '../bets/bets.errors';

/**
 * Errores del modulo. Extienden BetsError para que los traduzca el mismo filtro HTTP del modulo de
 * apuestas (`BetsHttpExceptionFilter`), que ya se reutiliza sin modificarlo.
 */
export class BetAlreadySettledError extends BetsError {
  readonly status = HttpStatus.CONFLICT;
  constructor(id: number) { super(`La apuesta ${id} ya fue liquidada o cancelada y no admite mas cambios`); }
}

export class BetCancellationNotAllowedError extends BetsError {
  readonly status = HttpStatus.CONFLICT;
  constructor(id: number, matchId: number) {
    super(`La apuesta ${id} no se puede cancelar: el partido ${matchId} ya inicio, termino o fue cancelado`);
  }
}
