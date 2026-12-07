export const MAX_DATABASE_ID = 2147483647;

/** Limites por defecto del valor apostado cuando el administrador no define otros (decision propia). */
export const DEFAULT_MIN_STAKE = 1000;
export const DEFAULT_MAX_STAKE = 5_000_000;

/** Tope tecnico de los importes (decimal(14,2)) y de las cuotas (decimal(8,2)). */
export const MAX_AMOUNT = 999_999_999_999;
export const MIN_ODD = 1.01;
export const MAX_ODD = 1000;

/** Resultado sobre el que se apuesta: gana el local, empate o gana el visitante. */
export enum BetSelection {
  Home = 'home',
  Draw = 'draw',
  Away = 'away',
}

export enum BettingStatus {
  Open = 'open',
  Closed = 'closed',
}

/** Estado de liquidacion: `void` = partido cancelado, se devuelve el valor apostado. */
export enum BetStatus {
  Pending = 'pending',
  Won = 'won',
  Lost = 'lost',
  Void = 'void',
}
