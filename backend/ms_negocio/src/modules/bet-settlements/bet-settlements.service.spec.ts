import { Logger } from '@nestjs/common';
import { BetSelection, BetStatus } from '../bets/bets.constants';
import {
  BetNotFoundError, BetNotOwnedError, BetsFanNotRegisteredError, BetsMatchNotFoundError,
} from '../bets/bets.errors';
import type { BetResponseDto } from '../bets/dto/bet-response.dto';
import { Bet } from '../bets/entities/bet.entity';
import { MatchStatus } from '../match-management/dto/match-status';
import { FanRegistryClient } from '../payment-methods/fan-registry.client';
import { SettlementReason } from './bet-settlements.constants';
import { BetAlreadySettledError, BetCancellationNotAllowedError } from './bet-settlements.errors';
import { BetSettlementsService } from './bet-settlements.service';
import { BetSettlement } from './entities/bet-settlement.entity';
import { BetSettlementsMapper } from './mappers/bet-settlements.mapper';
import { BetNotificationService } from './notifications/bet-notification.service';
import { BetSettlementsRepository } from './repositories/bet-settlements.repository';

const NOW = new Date('2026-12-06T15:00:00.000Z');
const FUTURE = new Date('2026-12-07T15:00:00.000Z');
const PAST = new Date('2026-12-05T15:00:00.000Z');

function match(scheduledAt = FUTURE) {
  return {
    id: 3, phaseId: 2, homeTeamId: 10, awayTeamId: 11, scheduledAt,
    phase: { tournamentId: 1, name: 'Fase de grupos' },
    homeTeam: { name: 'Local' }, awayTeam: { name: 'Visitante' },
  };
}

function bet(overrides: Partial<Bet> = {}, scheduledAt = FUTURE): Bet {
  return Object.assign(new Bet(), {
    id: 7, fanId: 8, matchId: 3, paymentMethodId: 5, selection: BetSelection.Home, stake: 10000, odd: 1.85,
    createdAt: NOW, updatedAt: NOW, match: match(scheduledAt),
  }, overrides);
}

function stored(overrides: Partial<BetSettlement> = {}): BetSettlement {
  return Object.assign(new BetSettlement(), {
    id: 1, betId: 7, matchId: 3, fanId: 8, status: BetStatus.Won, reason: SettlementReason.MatchFinished,
    outcome: BetSelection.Home, homeScore: 2, awayScore: 1, stake: 10000, odd: 1.85, payout: 18500,
    settledAt: NOW, bet: bet(),
  }, overrides);
}

describe('BetSettlementsService', () => {
  const unitOfWork = {
    findMatchForShare: jest.fn(), statusOfForShare: jest.fn(), findResult: jest.fn(),
    findBetsForUpdate: jest.fn(), findBetForUpdate: jest.fn(), findSettledBetIds: jest.fn(),
    saveSettlements: jest.fn(),
  };
  const repository = {
    transaction: jest.fn(), findMatch: jest.fn(), findStatus: jest.fn(), findStatuses: jest.fn(),
    findBetById: jest.fn(), findBets: jest.fn(), countBets: jest.fn(), countUnsettledBets: jest.fn(),
    findSettlements: jest.fn(), findSettlementsForNotification: jest.fn(),
  };
  const registry = { isRegistered: jest.fn() };
  const notifications = {
    notifyBetRegistered: jest.fn(),
    persistBetsSettled: jest.fn(), emailBetsSettled: jest.fn(),
    persistBetRegistered: jest.fn(), emailBetRegistered: jest.fn(),
  };
  let service: BetSettlementsService;

  const flush = () => new Promise(resolve => setImmediate(resolve));

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    repository.transaction.mockImplementation((work: (tx: typeof unitOfWork) => Promise<unknown>) => work(unitOfWork));
    repository.findMatch.mockResolvedValue(match());
    repository.findStatus.mockResolvedValue(MatchStatus.Finished);
    repository.findStatuses.mockResolvedValue(new Map());
    repository.findSettlements.mockResolvedValue(new Map());
    repository.findSettlementsForNotification.mockResolvedValue([]);
    registry.isRegistered.mockResolvedValue(true);
    notifications.persistBetsSettled.mockResolvedValue(undefined);
    notifications.emailBetsSettled.mockResolvedValue({ recipients: 1, sent: 1, failed: 0, skipped: false });
    unitOfWork.findMatchForShare.mockResolvedValue(match());
    unitOfWork.statusOfForShare.mockResolvedValue(MatchStatus.Finished);
    unitOfWork.findResult.mockResolvedValue({ homeScore: 2, awayScore: 1 });
    unitOfWork.findSettledBetIds.mockResolvedValue(new Set());
    unitOfWork.saveSettlements.mockImplementation(async (list: BetSettlement[]) => list);
    service = new BetSettlementsService(
      repository as unknown as BetSettlementsRepository,
      new BetSettlementsMapper(),
      registry as unknown as FanRegistryClient,
      notifications as unknown as BetNotificationService,
    );
    jest.spyOn(service as unknown as { now(): Date }, 'now').mockReturnValue(NOW);
  });

  describe('settleMatch', () => {
    beforeEach(() => {
      repository.countBets.mockResolvedValue(3);
      repository.countUnsettledBets.mockResolvedValue(3);
    });

    it('settles every pending bet with the registered odd and stores the final state and payout', async () => {
      unitOfWork.findBetsForUpdate.mockResolvedValue([
        bet({ id: 1, selection: BetSelection.Home, stake: 10000, odd: 1.85 }),
        bet({ id: 2, selection: BetSelection.Draw, stake: 5000, odd: 3.2 }),
        bet({ id: 3, selection: BetSelection.Away, stake: 7000, odd: 4.5 }),
      ]);
      repository.findSettlementsForNotification.mockResolvedValue([stored()]);

      const summary = await service.settleMatch(3, 'Bearer t');

      const saved = unitOfWork.saveSettlements.mock.calls[0][0] as BetSettlement[];
      expect(saved.map(item => [item.betId, item.status, item.payout, item.odd])).toEqual([
        [1, 'won', 18500, 1.85], [2, 'lost', 0, 3.2], [3, 'lost', 0, 4.5],
      ]);
      expect(saved[0]).toMatchObject({
        fanId: 8, matchId: 3, reason: SettlementReason.MatchFinished, homeScore: 2, awayScore: 1,
        outcome: BetSelection.Home, stake: 10000, settledAt: NOW,
      });
      expect(summary).toMatchObject({
        matchId: 3, matchStatus: MatchStatus.Finished, total: 3, settled: 3, alreadySettled: 0, pending: 0,
        notification: { recipients: 1, sent: 1, failed: 0, skipped: false },
      });
      expect(notifications.emailBetsSettled).toHaveBeenCalledWith(
        [expect.objectContaining({ fanId: 8, status: BetStatus.Won, payout: 18500 })], 'Bearer t',
      );
    });

    it('never settles a bet twice: bets with a stored settlement are skipped and not notified again', async () => {
      unitOfWork.findBetsForUpdate.mockResolvedValue([bet({ id: 1 }), bet({ id: 2 })]);
      unitOfWork.findSettledBetIds.mockResolvedValue(new Set([1]));

      const summary = await service.settleMatch(3);

      const saved = unitOfWork.saveSettlements.mock.calls[0][0] as BetSettlement[];
      expect(saved.map(item => item.betId)).toEqual([2]);
      expect(summary).toMatchObject({ settled: 1, alreadySettled: 1, pending: 0 });
      expect(repository.findSettlementsForNotification).toHaveBeenCalledWith([2]);
    });

    it('does not open a transaction when every bet is already settled', async () => {
      repository.countUnsettledBets.mockResolvedValue(0);
      await expect(service.settleMatch(3)).resolves.toEqual({
        matchId: 3, matchStatus: MatchStatus.Finished, total: 3, settled: 0, alreadySettled: 3, pending: 0,
        notification: null,
      });
      expect(repository.transaction).not.toHaveBeenCalled();
      expect(notifications.emailBetsSettled).not.toHaveBeenCalled();
    });

    it('leaves bets pending until the match finishes with an official result', async () => {
      unitOfWork.statusOfForShare.mockResolvedValue(MatchStatus.InProgress);
      unitOfWork.findBetsForUpdate.mockResolvedValue([bet({ id: 1 }), bet({ id: 2 })]);
      const summary = await service.settleMatch(3);
      expect(unitOfWork.saveSettlements).not.toHaveBeenCalled();
      expect(summary).toMatchObject({ settled: 0, pending: 2, matchStatus: MatchStatus.InProgress });
      expect(notifications.emailBetsSettled).not.toHaveBeenCalled();
    });

    it('leaves bets pending when the match finished but has no official result yet', async () => {
      unitOfWork.findResult.mockResolvedValue(null);
      unitOfWork.findBetsForUpdate.mockResolvedValue([bet({ id: 1 })]);
      await expect(service.settleMatch(3)).resolves.toMatchObject({ settled: 0, pending: 1 });
    });

    it('voids the bets of a cancelled match and refunds the stake', async () => {
      unitOfWork.statusOfForShare.mockResolvedValue(MatchStatus.Cancelled);
      unitOfWork.findResult.mockResolvedValue(null);
      unitOfWork.findBetsForUpdate.mockResolvedValue([bet({ id: 1, stake: 4000 })]);
      await service.settleMatch(3);
      expect((unitOfWork.saveSettlements.mock.calls[0][0] as BetSettlement[])[0]).toMatchObject({
        status: BetStatus.Void, reason: SettlementReason.MatchCancelled, payout: 4000,
      });
    });

    it('sends the emails in the background without waiting for them', async () => {
      unitOfWork.findBetsForUpdate.mockResolvedValue([bet({ id: 1 })]);
      repository.findSettlementsForNotification.mockResolvedValue([stored()]);
      let release!: () => void;
      notifications.emailBetsSettled.mockReturnValue(new Promise(resolve => {
        release = () => resolve({ recipients: 1, sent: 1, failed: 0, skipped: false });
      }));
      const summary = await service.settleMatch(3, 'Bearer t', { background: true });
      expect(summary.notification).toBeNull();
      expect(summary.settled).toBe(1);
      release();
      await flush();
      expect(notifications.emailBetsSettled).toHaveBeenCalledTimes(1);
    });

    it('does not fail the settlement when preparing the notification fails', async () => {
      unitOfWork.findBetsForUpdate.mockResolvedValue([bet({ id: 1 })]);
      repository.findSettlementsForNotification.mockRejectedValue(new Error('db down'));
      const summary = await service.settleMatch(3);
      expect(summary.settled).toBe(1);
      expect(summary.notification).toMatchObject({
        reason: 'No fue posible guardar las notificaciones de liquidacion',
      });
    });

    it('rejects an unknown match and an invalid id', async () => {
      repository.findMatch.mockResolvedValue(null);
      await expect(service.settleMatch(99)).rejects.toBeInstanceOf(BetsMatchNotFoundError);
      await expect(service.settleMatch(0)).rejects.toThrow('identificador');
    });
  });

  describe('cancel', () => {
    beforeEach(() => {
      repository.findBetById.mockResolvedValue(bet());
      unitOfWork.statusOfForShare.mockResolvedValue(MatchStatus.Scheduled);
      unitOfWork.findBetForUpdate.mockResolvedValue(bet());
      repository.findSettlementsForNotification.mockResolvedValue([stored({
        status: BetStatus.Void, reason: SettlementReason.BetCancelled, outcome: null, homeScore: null,
        awayScore: null, payout: 10000,
      })]);
    });

    it('voids the bet before the match starts, refunding the original stake', async () => {
      repository.findSettlements.mockResolvedValue(new Map([[7, stored({
        status: BetStatus.Void, reason: SettlementReason.BetCancelled, outcome: null, homeScore: null,
        awayScore: null, payout: 10000,
      })]]));
      const response = await service.cancel(8, 7, 'Bearer t');
      expect(registry.isRegistered).toHaveBeenCalledWith(8, 'Bearer t');
      expect((unitOfWork.saveSettlements.mock.calls[0][0] as BetSettlement[])[0]).toMatchObject({
        betId: 7, fanId: 8, status: BetStatus.Void, reason: SettlementReason.BetCancelled, payout: 10000,
      });
      expect(response).toMatchObject({
        status: BetStatus.Void, statusLabel: 'anulada', settled: true, payout: 10000, cancellable: false,
        reason: SettlementReason.BetCancelled,
      });
      await flush();
      expect(notifications.emailBetsSettled).toHaveBeenCalledTimes(1);
    });

    it.each([MatchStatus.InProgress, MatchStatus.Finished, MatchStatus.Cancelled])(
      'rejects cancelling when the match is %s', async status => {
        unitOfWork.statusOfForShare.mockResolvedValue(status);
        await expect(service.cancel(8, 7)).rejects.toBeInstanceOf(BetCancellationNotAllowedError);
        expect(unitOfWork.saveSettlements).not.toHaveBeenCalled();
      },
    );

    it('rejects cancelling when the scheduled time has already arrived', async () => {
      unitOfWork.findMatchForShare.mockResolvedValue(match(PAST));
      await expect(service.cancel(8, 7)).rejects.toBeInstanceOf(BetCancellationNotAllowedError);
    });

    it('rejects a bet that already has a final settlement', async () => {
      unitOfWork.findSettledBetIds.mockResolvedValue(new Set([7]));
      await expect(service.cancel(8, 7)).rejects.toBeInstanceOf(BetAlreadySettledError);
      expect(unitOfWork.saveSettlements).not.toHaveBeenCalled();
    });

    it('rejects a bet of another fan, an unknown bet and an unregistered fan', async () => {
      await expect(service.cancel(9, 7)).rejects.toBeInstanceOf(BetNotOwnedError);
      repository.findBetById.mockResolvedValue(null);
      await expect(service.cancel(8, 7)).rejects.toBeInstanceOf(BetNotFoundError);
      registry.isRegistered.mockResolvedValue(false);
      await expect(service.cancel(8, 7)).rejects.toBeInstanceOf(BetsFanNotRegisteredError);
    });
  });

  describe('queries', () => {
    it('lets the fan read result and settlement, persisting due settlements first', async () => {
      repository.findBets.mockResolvedValue([bet({ id: 7 }), bet({ id: 8, selection: BetSelection.Away })]);
      repository.findStatuses.mockResolvedValue(new Map([[3, MatchStatus.Finished]]));
      repository.countBets.mockResolvedValue(2);
      repository.countUnsettledBets.mockResolvedValue(0);
      repository.findSettlements.mockResolvedValue(new Map([[7, stored()]]));

      const result = await service.findByFan(8, {}, 'Bearer t');

      expect(repository.countUnsettledBets).toHaveBeenCalledWith(3);
      expect(result.map(item => [item.betId, item.status, item.statusLabel, item.settled, item.payout])).toEqual([
        [7, 'won', 'ganada', true, 18500], [8, 'pending', 'pendiente', false, null],
      ]);
      expect(result[0]).toMatchObject({ outcome: 'home', homeScore: 2, awayScore: 1, cancellable: false });
    });

    it('filters by status and flags a pending bet of a future match as cancellable', async () => {
      repository.findBets.mockResolvedValue([bet({ id: 7 })]);
      repository.findStatuses.mockResolvedValue(new Map([[3, MatchStatus.Scheduled]]));
      const result = await service.findByFan(8, { status: BetStatus.Pending });
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({ cancellable: true, potentialPayout: 18500 });
      expect(await service.findByFan(8, { status: BetStatus.Won })).toEqual([]);
    });

    it('returns one bet with its settlement and refuses bets of another fan', async () => {
      repository.findBetById.mockResolvedValue(bet());
      repository.findStatuses.mockResolvedValue(new Map([[3, MatchStatus.Scheduled]]));
      await expect(service.findOne(8, 7)).resolves.toMatchObject({ betId: 7, status: 'pending' });
      await expect(service.findOne(9, 7)).rejects.toBeInstanceOf(BetNotOwnedError);
    });

    it('lists the settlements of a match for the sports administrator, oldest first', async () => {
      repository.findBets.mockResolvedValue([bet({ id: 9 }), bet({ id: 7 })]);
      repository.findStatuses.mockResolvedValue(new Map([[3, MatchStatus.Scheduled]]));
      const result = await service.findByMatch(3, {});
      expect(result.map(item => item.betId)).toEqual([7, 9]);
      repository.findMatch.mockResolvedValue(null);
      await expect(service.findByMatch(3, {})).rejects.toBeInstanceOf(BetsMatchNotFoundError);
    });
  });

  describe('overlay', () => {
    const item = {
      id: 7, fanId: 8, matchId: 3, status: BetStatus.Pending, modifiable: true,
      settlement: { settled: false, outcome: null, homeScore: null, awayScore: null, payout: null },
    } as unknown as BetResponseDto;

    it('replaces the derived settlement with the stored final one', async () => {
      repository.findSettlements.mockResolvedValue(new Map([[7, stored()]]));
      const [result] = await service.overlay([item]);
      expect(result).toMatchObject({
        status: BetStatus.Won, modifiable: false,
        settlement: { settled: true, outcome: 'home', homeScore: 2, awayScore: 1, payout: 18500 },
      });
    });

    it('keeps the stored settlement even if the score was corrected afterwards', async () => {
      repository.findSettlements.mockResolvedValue(new Map([[7, stored({ payout: 18500 })]]));
      const derivedAfterCorrection = {
        ...item, status: BetStatus.Lost,
        settlement: { settled: true, outcome: BetSelection.Away, homeScore: 0, awayScore: 1, payout: 0 },
      } as unknown as BetResponseDto;
      const [result] = await service.overlay([derivedAfterCorrection]);
      expect(result).toMatchObject({ status: BetStatus.Won, settlement: { payout: 18500 } });
    });

    it('returns the original items when the lookup fails', async () => {
      repository.findStatuses.mockRejectedValue(new Error('db down'));
      await expect(service.overlay([item])).resolves.toEqual([item]);
    });
  });

  describe('notifyBetRegistered', () => {
    it('maps the registered bet to the notification', async () => {
      notifications.notifyBetRegistered.mockResolvedValue({ recipients: 1, sent: 1, failed: 0, skipped: false });
      await service.notifyBetRegistered({
        id: 17,
        fanId: 8, homeTeamName: 'Local', awayTeamName: 'Visitante', scheduledAt: FUTURE.toISOString(),
        selection: BetSelection.Draw, stake: 2000, odd: 3.2, potentialPayout: 6400, paymentMethodName: 'Visa 4242',
      } as unknown as BetResponseDto, 'Bearer t');
      expect(notifications.notifyBetRegistered).toHaveBeenCalledWith({
        betId: 17, fanId: 8, homeTeamName: 'Local', awayTeamName: 'Visitante', scheduledAt: FUTURE,
        selection: 'draw', stake: 2000, odd: 3.2, potentialPayout: 6400, paymentMethodName: 'Visa 4242',
      }, 'Bearer t');
    });
  });
});
