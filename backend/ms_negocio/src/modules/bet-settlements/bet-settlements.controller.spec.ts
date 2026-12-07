import { BetSettlementsController } from './bet-settlements.controller';
import { BetSettlementsService } from './bet-settlements.service';

describe('BetSettlementsController', () => {
  const service = {
    findByFan: jest.fn(), findOne: jest.fn(), cancel: jest.fn(), findByMatch: jest.fn(), settleMatch: jest.fn(),
  };
  const controller = new BetSettlementsController(service as unknown as BetSettlementsService);

  beforeEach(() => { jest.resetAllMocks(); });

  it('delegates the fan queries and the cancellation with the caller token', async () => {
    service.findByFan.mockResolvedValue([]);
    service.findOne.mockResolvedValue({ betId: 7 });
    service.cancel.mockResolvedValue({ betId: 7 });
    await controller.findByFan(8, { matchId: 3 }, 'Bearer t');
    await controller.findOne(8, 7, 'Bearer t');
    await controller.cancel(8, 7, 'Bearer t');
    expect(service.findByFan).toHaveBeenCalledWith(8, { matchId: 3 }, 'Bearer t');
    expect(service.findOne).toHaveBeenCalledWith(8, 7, 'Bearer t');
    expect(service.cancel).toHaveBeenCalledWith(8, 7, 'Bearer t');
  });

  it('delegates the administrator operations', async () => {
    service.findByMatch.mockResolvedValue([]);
    service.settleMatch.mockResolvedValue({ matchId: 3 });
    await controller.findByMatch(3, { status: undefined }, 'Bearer t');
    await controller.settle(3, 'Bearer t');
    expect(service.findByMatch).toHaveBeenCalledWith(3, { status: undefined }, 'Bearer t');
    expect(service.settleMatch).toHaveBeenCalledWith(3, 'Bearer t');
  });
});
