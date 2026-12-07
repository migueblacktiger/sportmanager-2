import { Injectable } from '@nestjs/common';
import type { MessageEvent } from '@nestjs/common';
import { Observable, Subject, filter, interval, map, merge } from 'rxjs';

export type TrackingEvent =
  | { matchId: number; type: 'positions'; data: unknown }
  | { matchId: number; type: 'tracking'; data: unknown };

export const HEARTBEAT_INTERVAL_MS = 25000;

/**
 * Bus en memoria que lleva los cambios de posicion a los clientes conectados por SSE. Se emite solo
 * despues de confirmar la transaccion. Con varias instancias del servicio, cada una notifica a sus
 * propios clientes; el cliente siempre puede recuperar los cambios con `positions?afterId=`.
 */
@Injectable()
export class MatchTrackingEventsService {
  private readonly events = new Subject<TrackingEvent>();

  emit(event: TrackingEvent): void {
    this.events.next(event);
  }

  stream(matchId: number, heartbeatMs = HEARTBEAT_INTERVAL_MS): Observable<MessageEvent> {
    const changes = this.events.pipe(
      filter(event => event.matchId === matchId),
      map((event): MessageEvent => ({ type: event.type, data: event.data as object })),
    );
    // Mantiene viva la conexion a traves de proxies; los clientes lo ignoran.
    const heartbeat = interval(heartbeatMs).pipe(map((): MessageEvent => ({ type: 'heartbeat', data: {} })));
    return merge(changes, heartbeat);
  }
}
