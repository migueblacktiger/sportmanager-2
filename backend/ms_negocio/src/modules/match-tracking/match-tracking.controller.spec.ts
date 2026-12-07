import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { MatchTrackingController } from './match-tracking.controller';
import { MatchTrackingService } from './match-tracking.service';

describe('MatchTrackingController', () => {
  const service = {
    start: jest.fn(), getBoard: jest.fn(), eligiblePlayers: jest.fn(), configureParticipants: jest.fn(),
    assignBall: jest.fn(), record: jest.fn(), findPositions: jest.fn(), finish: jest.fn(), stream: jest.fn(),
  };
  const controller = new MatchTrackingController(service as unknown as MatchTrackingService);

  beforeEach(() => jest.resetAllMocks());

  it('delegates every operation to the service', async () => {
    await controller.start(1, 5);
    await controller.getBoard(1, 5);
    await controller.eligiblePlayers(1, 5);
    await controller.configureParticipants(1, 5, { participants: [{ playerId: 20, teamId: 10 }] });
    await controller.assignBall(1, 5, { identifier: 'BALL-1', name: 'Official' });
    await controller.record(1, 5, { positions: [] });
    await controller.findPositions(1, 5, { afterId: 3 });
    await controller.finish(1, 5);
    await controller.stream(1, 5);
    expect(service.start).toHaveBeenCalledWith(1, 5);
    expect(service.getBoard).toHaveBeenCalledWith(1, 5);
    expect(service.eligiblePlayers).toHaveBeenCalledWith(1, 5);
    expect(service.configureParticipants).toHaveBeenCalledWith(1, 5, { participants: [{ playerId: 20, teamId: 10 }] });
    expect(service.assignBall).toHaveBeenCalledWith(1, 5, { identifier: 'BALL-1', name: 'Official' });
    expect(service.record).toHaveBeenCalledWith(1, 5, { positions: [] });
    expect(service.findPositions).toHaveBeenCalledWith(1, 5, { afterId: 3 });
    expect(service.finish).toHaveBeenCalledWith(1, 5);
    expect(service.stream).toHaveBeenCalledWith(1, 5);
  });

  it('exposes the expected protected routes', () => {
    const route = (name: string) => {
      const handler = (controller as unknown as Record<string, object>)[name];
      return [Reflect.getMetadata(METHOD_METADATA, handler), Reflect.getMetadata(PATH_METADATA, handler)];
    };
    expect(Reflect.getMetadata(PATH_METADATA, MatchTrackingController))
      .toBe('tournaments/:tournamentId/matches/:matchId/tracking');
    expect(route('start')).toEqual([RequestMethod.POST, '/']);
    expect(route('getBoard')).toEqual([RequestMethod.GET, '/']);
    expect(route('eligiblePlayers')).toEqual([RequestMethod.GET, 'eligible-players']);
    expect(route('configureParticipants')).toEqual([RequestMethod.PUT, 'participants']);
    expect(route('assignBall')).toEqual([RequestMethod.PUT, 'ball']);
    expect(route('record')).toEqual([RequestMethod.POST, 'positions']);
    expect(route('findPositions')).toEqual([RequestMethod.GET, 'positions']);
    expect(route('stream')).toEqual([RequestMethod.GET, 'stream']);
    expect(route('finish')).toEqual([RequestMethod.PATCH, 'finish']);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, MatchTrackingController)).toBeUndefined();
  });
});
