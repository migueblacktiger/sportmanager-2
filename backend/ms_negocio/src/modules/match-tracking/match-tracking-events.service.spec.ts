import { firstValueFrom, take, toArray } from 'rxjs';
import { MatchTrackingEventsService } from './match-tracking-events.service';

describe('MatchTrackingEventsService', () => {
  it('delivers only the events of the requested match', async () => {
    const service = new MatchTrackingEventsService();
    const received = firstValueFrom(service.stream(5, 60000).pipe(take(2), toArray()));
    service.emit({ matchId: 6, type: 'positions', data: { ignored: true } });
    service.emit({ matchId: 5, type: 'positions', data: { n: 1 } });
    service.emit({ matchId: 5, type: 'tracking', data: { status: 'finished' } });
    expect(await received).toEqual([
      { type: 'positions', data: { n: 1 } }, { type: 'tracking', data: { status: 'finished' } },
    ]);
  });

  it('sends heartbeats to keep the connection alive', async () => {
    const service = new MatchTrackingEventsService();
    expect(await firstValueFrom(service.stream(5, 5))).toEqual({ type: 'heartbeat', data: {} });
  });
});
