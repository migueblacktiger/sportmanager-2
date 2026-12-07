import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { firstValueFrom, of } from 'rxjs';
import { BetSettlementEventsInterceptor, BetSettlementOverlayInterceptor } from './bet-settlements.interceptors';
import { BetSettlementsService } from './bet-settlements.service';

function context(method: string, path: string, type = 'http'): ExecutionContext {
  return {
    getType: () => type,
    switchToHttp: () => ({ getRequest: () => ({ method, path, headers: { authorization: 'Bearer t' } }) }),
  } as unknown as ExecutionContext;
}

const handler = (body: unknown): CallHandler => ({ handle: () => of(body) });
const flush = () => new Promise(resolve => setImmediate(resolve));

describe('BetSettlementEventsInterceptor', () => {
  const service = {
    persistBetRegistered: jest.fn(), emailBetRegistered: jest.fn(), settleMatch: jest.fn(), overlay: jest.fn(),
  };
  let interceptor: BetSettlementEventsInterceptor;
  const bet = { id: 7, fanId: 8, settlement: { settled: false } };

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    service.persistBetRegistered.mockResolvedValue(undefined);
    service.emailBetRegistered.mockResolvedValue({});
    service.settleMatch.mockResolvedValue({});
    interceptor = new BetSettlementEventsInterceptor(service as unknown as BetSettlementsService);
  });

  it('persists the in-app notice and emails the fan after a bet is registered', async () => {
    const result = await firstValueFrom(interceptor.intercept(context('POST', '/negocio/fans/8/bets'), handler(bet)));
    expect(result).toBe(bet);
    expect(service.persistBetRegistered).toHaveBeenCalledWith(bet);
    await flush();
    expect(service.emailBetRegistered).toHaveBeenCalledWith(bet, 'Bearer t');
  });

  it('does not notify when the response is not a bet', async () => {
    await firstValueFrom(interceptor.intercept(context('POST', '/negocio/fans/8/bets'), handler({ ok: true })));
    expect(service.persistBetRegistered).not.toHaveBeenCalled();
  });

  it.each([
    ['PATCH', '/negocio/tournaments/1/matches/3/status'],
    ['POST', '/negocio/tournaments/1/matches/3/result'],
    ['PATCH', '/negocio/tournaments/1/matches/3/result'],
  ])('settles the match bets after %s %s', async (method, path) => {
    const body = { id: 3 };
    const result = await firstValueFrom(interceptor.intercept(context(method, path), handler(body)));
    expect(result).toBe(body);
    expect(service.settleMatch).toHaveBeenCalledWith(3, 'Bearer t', { background: true });
  });

  it('never breaks the original operation when settling fails', async () => {
    service.settleMatch.mockRejectedValue(new Error('db down'));
    const body = { id: 3 };
    await expect(firstValueFrom(
      interceptor.intercept(context('PATCH', '/negocio/tournaments/1/matches/3/status'), handler(body)),
    )).resolves.toBe(body);
  });

  it.each([
    ['GET', '/negocio/tournaments/1/matches/3/status'],
    ['POST', '/negocio/tournaments/1/matches/3/status'],
    ['PATCH', '/negocio/tournaments/1/matches/3'],
    ['GET', '/negocio/fans/8/bets'],
    ['PATCH', '/negocio/fans/8/bets/7'],
    ['POST', '/negocio/matches/3/bets/settlement'],
  ])('ignores %s %s', async (method, path) => {
    await firstValueFrom(interceptor.intercept(context(method, path), handler({ id: 1 })));
    expect(service.settleMatch).not.toHaveBeenCalled();
    expect(service.persistBetRegistered).not.toHaveBeenCalled();
  });

  it('ignores non-http contexts', async () => {
    await firstValueFrom(interceptor.intercept(context('POST', '/negocio/fans/8/bets', 'rpc'), handler(bet)));
    expect(service.persistBetRegistered).not.toHaveBeenCalled();
  });
});

describe('BetSettlementOverlayInterceptor', () => {
  const service = { overlay: jest.fn() };
  let interceptor: BetSettlementOverlayInterceptor;
  const bet = { id: 7, matchId: 3, settlement: { settled: false } };

  beforeEach(() => {
    jest.resetAllMocks();
    service.overlay.mockImplementation(async (items: unknown[]) => items.map(item => ({ ...(item as object), overlaid: true })));
    interceptor = new BetSettlementOverlayInterceptor(service as unknown as BetSettlementsService);
  });

  it.each(['/negocio/fans/8/bets', '/negocio/matches/3/bets'])('overlays the list returned by GET %s', async path => {
    const result = await firstValueFrom(interceptor.intercept(context('GET', path), handler([bet, bet])));
    expect(service.overlay).toHaveBeenCalledWith([bet, bet], 'Bearer t');
    expect(result).toEqual([{ ...bet, overlaid: true }, { ...bet, overlaid: true }]);
  });

  it('overlays a single bet returned by GET /fans/:id/bets/:betId', async () => {
    const result = await firstValueFrom(interceptor.intercept(context('GET', '/negocio/fans/8/bets/7'), handler(bet)));
    expect(service.overlay).toHaveBeenCalledWith([bet], 'Bearer t');
    expect(result).toEqual({ ...bet, overlaid: true });
  });

  it('keeps an empty list as is', async () => {
    await expect(firstValueFrom(interceptor.intercept(context('GET', '/negocio/fans/8/bets'), handler([])))).resolves.toEqual([]);
  });

  it.each([
    ['GET', '/negocio/fans/8/bets/7/settlement'],
    ['GET', '/negocio/fans/8/bet-settlements'],
    ['GET', '/negocio/matches/3/bets/settlements'],
    ['GET', '/negocio/betting/matches'],
    ['POST', '/negocio/fans/8/bets'],
    ['PATCH', '/negocio/fans/8/bets/7'],
  ])('does not touch %s %s', async (method, path) => {
    const body = [bet];
    await expect(firstValueFrom(interceptor.intercept(context(method, path), handler(body)))).resolves.toBe(body);
    expect(service.overlay).not.toHaveBeenCalled();
  });
});
