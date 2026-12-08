import { ConfigService } from '@nestjs/config';
import { MatchTrackingEventsService } from './match-tracking-events.service';
import { MatchTrackingSimulatorService } from './match-tracking-simulator.service';
import { MatchTrackingService } from './match-tracking.service';
import { MatchTrackingRepository } from './repositories/match-tracking.repository';

describe('MatchTrackingSimulatorService', () => {
  it('starts Python for an active session and persists its generated coordinates', async () => {
    const board = {
      match: { status: 'in_progress' },
      tracking: { status: 'active' },
      players: [
        { playerId: 20, teamId: 10, side: 'home', position: null },
        { playerId: 21, teamId: 11, side: 'away', position: null },
      ],
      ball: { position: null },
    };
    const record = jest.fn().mockResolvedValue({ recorded: 3, positions: [] });
    const repository = {
      findActiveTrackingMatches: jest.fn().mockResolvedValue([]),
      findMatch: jest.fn().mockResolvedValue({ phase: { tournamentId: 1 } }),
    };
    const tracking = {
      getBoard: jest.fn().mockResolvedValue(board),
      record,
    };
    const events = new MatchTrackingEventsService();
    const service = new MatchTrackingSimulatorService(
      {
        get: (key: string) => key === 'MATCH_TRACKING_SIMULATOR_ENABLED' ? 'true' : undefined,
      } as unknown as ConfigService,
      repository as unknown as MatchTrackingRepository,
      tracking as unknown as MatchTrackingService,
      events,
    );

    try {
      await service.onApplicationBootstrap();
      events.emit({ matchId: 5, type: 'tracking', data: { status: 'active' } });
      await waitFor(() => expect(record).toHaveBeenCalledWith(1, 5, {
        positions: expect.arrayContaining([
          expect.objectContaining({ subject: 'player', playerId: 20 }),
          expect.objectContaining({ subject: 'player', playerId: 21 }),
          expect.objectContaining({ subject: 'ball' }),
        ]),
      }));
      events.emit({ matchId: 5, type: 'tracking', data: { status: 'finished' } });
    } finally {
      await service.onModuleDestroy();
    }
  });
});

async function waitFor(assertion: () => void): Promise<void> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    try {
      assertion();
      return;
    } catch {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }
  assertion();
}
