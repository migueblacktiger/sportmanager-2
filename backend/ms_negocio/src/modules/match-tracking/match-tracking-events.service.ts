import { Injectable } from '@nestjs/common';
import { Observable, Subject, filter } from 'rxjs';

export type TrackingEvent =
  | { matchId: number; type: 'positions'; data: unknown }
  | { matchId: number; type: 'tracking'; data: unknown };

/**
 * Bus en memoria para difundir cambios confirmados a las conexiones WebSocket de cada instancia.
 * Los clientes recuperan los cambios perdidos con `positions?afterId=`.
 */
@Injectable()
export class MatchTrackingEventsService {
  private readonly events = new Subject<TrackingEvent>();

  emit(event: TrackingEvent): void {
    this.events.next(event);
  }

  subscribe(matchId: number): Observable<TrackingEvent> {
    return this.events.pipe(filter(event => event.matchId === matchId));
  }

  subscribeAll(): Observable<TrackingEvent> {
    return this.events.asObservable();
  }
}
