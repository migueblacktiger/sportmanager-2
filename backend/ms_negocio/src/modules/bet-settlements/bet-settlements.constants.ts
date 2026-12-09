/** Prefijo global del servicio; el guard de seguridad lo conserva al validar permisos. */
export const GLOBAL_PREFIX = '/negocio';

/** Motivo por el que una apuesta quedo liquidada. */
export enum SettlementReason {
  /** El partido finalizo con resultado oficial: ganada o perdida. */
  MatchFinished = 'match_finished',
  /** El partido fue cancelado: anulada y se devuelve el valor apostado. */
  MatchCancelled = 'match_cancelled',
  /** El aficionado cancelo la apuesta antes de que iniciara el partido: anulada. */
  BetCancelled = 'bet_cancelled',
}

/** Etiqueta en espanol de cada estado (los codigos del API siguen siendo los de HU-GC-11). */
export const STATUS_LABELS = {
  pending: 'pendiente',
  won: 'ganada',
  lost: 'perdida',
  void: 'anulada',
} as const;
