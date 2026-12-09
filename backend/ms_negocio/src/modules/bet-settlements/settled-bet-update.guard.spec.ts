import type { ExecutionContext } from '@nestjs/common';
import { BetAlreadySettledError } from './bet-settlements.errors';
import { BetSettlementsRepository } from './repositories/bet-settlements.repository';
import { SettledBetUpdateGuard } from './settled-bet-update.guard';

function context(method: string, path: string, type = 'http'): ExecutionContext {
  return { getType: () => type, switchToHttp: () => ({ getRequest: () => ({ method, path }) }) } as unknown as ExecutionContext;
}

describe('SettledBetUpdateGuard', () => {
  const repository = { findSettlements: jest.fn() };
  let guard: SettledBetUpdateGuard;

  beforeEach(() => {
    jest.resetAllMocks();
    repository.findSettlements.mockResolvedValue(new Map());
    guard = new SettledBetUpdateGuard(repository as unknown as BetSettlementsRepository);
  });

  it('lets an unsettled bet be updated', async () => {
    await expect(guard.canActivate(context('PATCH', '/negocio/fans/8/bets/7'))).resolves.toBe(true);
    expect(repository.findSettlements).toHaveBeenCalledWith([7]);
  });

  it('rejects updating a bet that is already settled or cancelled', async () => {
    repository.findSettlements.mockResolvedValue(new Map([[7, {}]]));
    await expect(guard.canActivate(context('PATCH', '/negocio/fans/8/bets/7'))).rejects.toBeInstanceOf(BetAlreadySettledError);
  });

  it.each([
    ['GET', '/negocio/fans/8/bets/7'],
    ['PATCH', '/negocio/fans/8/bets/7/cancel'],
    ['PATCH', '/negocio/fans/8/payment-methods/7'],
    ['PATCH', '/negocio/matches/3/betting'],
  ])('does not query anything for %s %s', async (method, path) => {
    await expect(guard.canActivate(context(method, path))).resolves.toBe(true);
    expect(repository.findSettlements).not.toHaveBeenCalled();
  });

  it('ignores non-http contexts and out-of-range ids', async () => {
    await expect(guard.canActivate(context('PATCH', '/negocio/fans/8/bets/7', 'rpc'))).resolves.toBe(true);
    await expect(guard.canActivate(context('PATCH', '/negocio/fans/8/bets/99999999999'))).resolves.toBe(true);
    expect(repository.findSettlements).not.toHaveBeenCalled();
  });
});
