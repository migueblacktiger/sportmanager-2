import {
  Controller, INestApplication, Param, ParseIntPipe, Patch, ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { BetSelection, BetStatus } from '../bets/bets.constants';
import { BetsController } from '../bets/bets.controller';
import { BetsService } from '../bets/bets.service';
import { Bet } from '../bets/entities/bet.entity';
import { MatchStatus } from '../match-management/dto/match-status';
import { FanRegistryClient } from '../payment-methods/fan-registry.client';
import { BetSettlementsController } from './bet-settlements.controller';
import { BetSettlementEventsInterceptor, BetSettlementOverlayInterceptor } from './bet-settlements.interceptors';
import { BetSettlementsService } from './bet-settlements.service';
import { BetSettlement } from './entities/bet-settlement.entity';
import { BetSettlementsMapper } from './mappers/bet-settlements.mapper';
import { BetNotificationService } from './notifications/bet-notification.service';
import { BetSettlementsRepository } from './repositories/bet-settlements.repository';
import { SettledBetUpdateGuard } from './settled-bet-update.guard';

/** Simula el cambio de estado de match-management (modulo existente, no se carga aqui). */
@Controller('tournaments/:tournamentId/matches/:id')
class FakeMatchStatusController {
  static status = MatchStatus.Scheduled;
  static result: { homeScore: number; awayScore: number } | null = null;

  @Patch('status')
  changeStatus(@Param('id', ParseIntPipe) id: number) {
    return { id, status: FakeMatchStatusController.status };
  }
}

/**
 * Flujo HTTP real (guard, interceptores, filtro, controllers) sobre un repositorio en memoria: apuesta
 * registrada y notificada, cancelacion, liquidacion automatica al finalizar el partido e idempotencia.
 */
describe('bet settlements over HTTP', () => {
  const future = new Date('2099-01-10T20:00:00.000Z');
  const match = {
    id: 3, phaseId: 2, homeTeamId: 10, awayTeamId: 11, scheduledAt: future,
    phase: { tournamentId: 1, name: 'Grupos' }, homeTeam: { name: 'Rojos' }, awayTeam: { name: 'Azules' },
  };
  const paymentMethod = { type: 'credit_card', brand: 'visa', lastDigits: '4242' };
  let app: INestApplication;
  let base: string;
  let bets: Bet[];
  let settlements: BetSettlement[];
  const notifications = {
    persistBetsSettled: jest.fn(), emailBetsSettled: jest.fn(),
    persistBetRegistered: jest.fn(), emailBetRegistered: jest.fn(),
  };
  const flush = () => new Promise(resolve => setTimeout(resolve, 20));

  const unitOfWork = {
    findMatchForShare: async () => match,
    statusOfForShare: async () => FakeMatchStatusController.status,
    findResult: async () => FakeMatchStatusController.result,
    findBetsForUpdate: async (matchId: number) => bets.filter(bet => bet.matchId === matchId),
    findBetForUpdate: async (id: number) => bets.find(bet => bet.id === id) ?? null,
    findSettledBetIds: async (ids: number[]) => new Set(settlements.filter(s => ids.includes(s.betId)).map(s => s.betId)),
    saveSettlements: async (list: BetSettlement[]) => {
      for (const item of list) {
        if (settlements.some(s => s.betId === item.betId)) throw new Error('duplicate settlement');
        settlements.push(Object.assign(item, { id: settlements.length + 1 }));
      }
      return list;
    },
  };
  const withBet = (bet: Bet) => Object.assign(bet, { match, paymentMethod });
  const repository = {
    transaction: <T>(work: (tx: typeof unitOfWork) => Promise<T>) => work(unitOfWork),
    findMatch: async () => match,
    findStatus: async () => FakeMatchStatusController.status,
    findStatuses: async () => new Map([[3, FakeMatchStatusController.status]]),
    findBetById: async (id: number) => bets.find(bet => bet.id === id) ?? null,
    findBets: async (filters: { fanId?: number; matchId?: number }) => bets.filter(bet =>
      (filters.fanId === undefined || bet.fanId === filters.fanId)
      && (filters.matchId === undefined || bet.matchId === filters.matchId)),
    countBets: async (matchId: number) => bets.filter(bet => bet.matchId === matchId).length,
    countUnsettledBets: async (matchId: number) => bets
      .filter(bet => bet.matchId === matchId && !settlements.some(s => s.betId === bet.id)).length,
    findSettlements: async (ids: number[]) => new Map(settlements.filter(s => ids.includes(s.betId)).map(s => [s.betId, s])),
    findSettlementsForNotification: async (ids: number[]) => settlements
      .filter(s => ids.includes(s.betId)).map(s => Object.assign(s, { bet: bets.find(bet => bet.id === s.betId) })),
  };
  // Respuesta de HU-GC-11 (derivada) que devuelve el modulo existente; el modulo nuevo la completa.
  const derived = (bet: Bet) => ({
    id: bet.id, fanId: bet.fanId, matchId: bet.matchId, selection: bet.selection, stake: bet.stake, odd: bet.odd,
    status: 'pending', modifiable: true,
    settlement: { settled: false, outcome: null, homeScore: null, awayScore: null, payout: null },
    homeTeamName: 'Rojos', awayTeamName: 'Azules', scheduledAt: future.toISOString(), potentialPayout: 18500,
    paymentMethodName: 'Visa 4242',
  });
  const existingBets = {
    create: async (fanId: number) => {
      const bet = withBet(Object.assign(new Bet(), {
        id: bets.length + 1, fanId, matchId: 3, paymentMethodId: 5, selection: BetSelection.Home, stake: 10000,
        odd: 1.85, createdAt: new Date(), updatedAt: new Date(),
      }));
      bets.push(bet);
      return derived(bet);
    },
    findByFan: async (fanId: number) => bets.filter(bet => bet.fanId === fanId).map(derived),
    findOne: async (_fanId: number, id: number) => derived(bets.find(bet => bet.id === id) as Bet),
    update: async (_fanId: number, id: number) => derived(bets.find(bet => bet.id === id) as Bet),
  };

  const call = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer t' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() as Record<string, unknown> & Array<Record<string, unknown>> };
  };

  const placeBet = () => call('POST', '/fans/8/bets', {
    matchId: 3, selection: 'home', stake: 10000, paymentMethodId: 5,
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [BetSettlementsController, BetsController, FakeMatchStatusController],
      providers: [
        BetSettlementsService, BetSettlementsMapper,
        { provide: BetSettlementsRepository, useValue: repository },
        { provide: FanRegistryClient, useValue: { isRegistered: async () => true } },
        { provide: BetNotificationService, useValue: notifications },
        { provide: BetsService, useValue: existingBets },
        { provide: APP_GUARD, useClass: SettledBetUpdateGuard },
        { provide: APP_INTERCEPTOR, useClass: BetSettlementEventsInterceptor },
        { provide: APP_INTERCEPTOR, useClass: BetSettlementOverlayInterceptor },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('negocio');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0, '127.0.0.1');
    base = `${await app.getUrl()}/negocio`;
  });

  afterAll(async () => { await app.close(); });

  beforeEach(() => {
    jest.clearAllMocks();
    bets = [];
    settlements = [];
    FakeMatchStatusController.status = MatchStatus.Scheduled;
    FakeMatchStatusController.result = null;
    notifications.persistBetsSettled.mockResolvedValue(undefined);
    notifications.emailBetsSettled.mockResolvedValue({ recipients: 1, sent: 1, failed: 0, skipped: false });
    notifications.persistBetRegistered.mockResolvedValue(undefined);
    notifications.emailBetRegistered.mockResolvedValue({ recipients: 1, sent: 1, failed: 0, skipped: false });
  });

  it('persists an in-app notice and emails the fan when a bet is registered', async () => {
    const created = await placeBet();
    expect(created.status).toBe(201);
    await flush();
    expect(notifications.persistBetRegistered).toHaveBeenCalledWith(
      expect.objectContaining({ fanId: 8, homeTeamName: 'Rojos', potentialPayout: 18500 }),
    );
    expect(notifications.emailBetRegistered).toHaveBeenCalledWith(
      expect.objectContaining({ fanId: 8, homeTeamName: 'Rojos', potentialPayout: 18500 }), 'Bearer t',
    );
  });

  it('cancels a bet before the match starts, refunds the stake, notifies and freezes the bet', async () => {
    await placeBet();
    const cancelled = await call('PATCH', '/fans/8/bets/1/cancel');
    expect(cancelled.status).toBe(200);
    expect(cancelled.body).toMatchObject({
      betId: 1, status: BetStatus.Void, statusLabel: 'anulada', settled: true, payout: 10000, cancellable: false,
    });
    await flush();
    expect(notifications.persistBetsSettled).toHaveBeenCalledTimes(1);
    expect(notifications.emailBetsSettled).toHaveBeenCalledTimes(1);

    // No admite mas cambios ni una segunda cancelacion.
    expect((await call('PATCH', '/fans/8/bets/1', { stake: 2000 })).status).toBe(409);
    expect((await call('PATCH', '/fans/8/bets/1/cancel')).status).toBe(409);

    // Las consultas de HU-GC-11 reflejan la liquidacion almacenada.
    const list = await call('GET', '/fans/8/bets');
    expect(list.body[0]).toMatchObject({
      status: 'void', modifiable: false, settlement: { settled: true, payout: 10000 },
    });
  });

  it('settles automatically when the match is finished with a result, once, and the fan sees the payout', async () => {
    await placeBet();
    FakeMatchStatusController.status = MatchStatus.Finished;
    FakeMatchStatusController.result = { homeScore: 2, awayScore: 0 };
    expect((await call('PATCH', '/tournaments/1/matches/3/status')).status).toBe(200);
    await flush();
    expect(settlements).toHaveLength(1);
    expect(settlements[0]).toMatchObject({ betId: 1, status: 'won', payout: 18500, odd: 1.85 });
    expect(notifications.persistBetsSettled).toHaveBeenCalledTimes(1);
    expect(notifications.emailBetsSettled).toHaveBeenCalledTimes(1);

    const detail = await call('GET', '/fans/8/bets/1/settlement');
    expect(detail.body).toMatchObject({
      status: 'won', statusLabel: 'ganada', settled: true, payout: 18500, outcome: 'home', homeScore: 2, awayScore: 0,
    });
    const overlaid = await call('GET', '/fans/8/bets/1');
    expect(overlaid.body).toMatchObject({ status: 'won', settlement: { settled: true, payout: 18500 } });

    // Una segunda liquidacion no vuelve a liquidar ni a notificar.
    const again = await call('POST', '/matches/3/bets/settlement');
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ settled: 0, alreadySettled: 1, pending: 0 });
    expect(settlements).toHaveLength(1);
    expect(notifications.persistBetsSettled).toHaveBeenCalledTimes(1);
    expect(notifications.emailBetsSettled).toHaveBeenCalledTimes(1);
  });

  it('keeps bets pending while the match has not finished and rejects cancelling once it started', async () => {
    await placeBet();
    const summary = await call('POST', '/matches/3/bets/settlement');
    expect(summary.body).toMatchObject({ settled: 0, pending: 1, matchStatus: 'scheduled' });
    FakeMatchStatusController.status = MatchStatus.InProgress;
    expect((await call('PATCH', '/fans/8/bets/1/cancel')).status).toBe(409);
    const detail = await call('GET', '/fans/8/bets/1/settlement');
    expect(detail.body).toMatchObject({ status: 'pending', statusLabel: 'pendiente', settled: false, payout: null });
  });

  it('voids and refunds every bet when the match is cancelled', async () => {
    await placeBet();
    FakeMatchStatusController.status = MatchStatus.Cancelled;
    await call('PATCH', '/tournaments/1/matches/3/status');
    await flush();
    expect(settlements[0]).toMatchObject({ status: 'void', reason: 'match_cancelled', payout: 10000 });
    const list = await call('GET', '/fans/8/bet-settlements?status=void');
    expect(list.body).toHaveLength(1);
  });

  it('validates the query filters with the global pipe', async () => {
    expect((await call('GET', '/fans/8/bet-settlements?status=otro')).status).toBe(400);
  });
});
