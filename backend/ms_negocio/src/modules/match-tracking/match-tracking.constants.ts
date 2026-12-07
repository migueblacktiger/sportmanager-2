export const MAX_DATABASE_ID = 2147483647;

export enum TrackingSubject {
  Player = 'player',
  Ball = 'ball',
}

export enum TrackingStatus {
  Active = 'active',
  Finished = 'finished',
}

/** Estado que expone la pizarra; `not_started` aun no tiene fila en la base. */
export type BoardTrackingStatus = 'not_started' | TrackingStatus;

export const DEFAULT_BALL_NAME = 'Pelota oficial';
export const MAX_POSITIONS_PER_REQUEST = 100;
export const DEFAULT_HISTORY_LIMIT = 200;
export const MAX_HISTORY_LIMIT = 1000;

/** Colores sugeridos para diferenciar visualmente a los equipos y la pelota en la pizarra. */
export const HOME_COLOR = '#1565c0';
export const AWAY_COLOR = '#c62828';
export const BALL_COLOR = '#f9a825';
