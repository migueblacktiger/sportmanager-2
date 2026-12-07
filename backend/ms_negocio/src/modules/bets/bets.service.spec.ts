import { MatchStatus } from '../match-management/dto/match-status';
import { PaymentMethodNotOwnedError } from '../payment-methods/payment-methods.errors';
import { FanRegistryClient } from '../payment-methods/fan-registry.client';
import { PaymentMethodsService } from '../payment-methods/payment-methods.service';
import { BetSelection, BetStatus, BettingStatus } from './bets.constants';
import {
  BetNotFoundError, BetNotOwnedError, BetStakeOutOfRangeError, BetsFanNotRegisteredError,
  BetsInputInvalidError, BetsMatchNotFoundError, MatchBettingClosedError, MatchBettingNotEnabledError,
  MatchBettingStartedError,
} from './bets.errors';
import { BetsService } from './bets.service';
import { Bet } from './entities/bet.entity';
import { MatchBetting } from './entities/match-betting.entity';
import { BetsMapper } from './mappers/bets.mapper';
import { BetsRepository } from './repositories/bets.repository';

const NOW = new Date('2026-12-06T15:00:00.000Z');
const FUTURE = new Date('2026-12-07T15:00:00.000Z');

const match = { id: 3, phaseId: 2, homeTeamId: 10, awayTeamId: 11, scheduledAt: FUTURE,
  phase: { tournamentId: 1, name: 'Fase de grupos' }, homeTeam: { name: 'Local' }, awayTeam: { name: 'Visitante' } };
const paymentMethod = { type: 'credit_card', brand: 'visa', lastDigits: '4242', bankName: null, walletProvider: null, phoneNumber: null };

function betting(overrides: Partial<MatchBetting> = {}): MatchBetting {
  return Object.assign(new MatchBetting(), {
    id: 1, matchId: 3, homeOdd: 1.85, drawOdd: 3.2, awayOdd: 4.5, minStake: 1000, maxStake: 50000,
    status: BettingStatus.Open, createdAt: NOW, updatedAt: NOW,
  }, overrides);
}

function bet(overrides: Partial<Bet> = {}): Bet {
  return Object.assign(new Bet(), {
    id: 7, fanId: 8, matchId: 3, paymentMethodId: 5, selection: BetSelection.Home, stake: 10000, odd: 1.85,
    createdAt: NOW, updatedAt: NOW, match, paymentMethod,
  }, overrides);
}

describe('BetsService', () => {
  const unitOfWork = {
    findMatchForShare: jest.fn(), statusOfForShare: jest.fn(), findBettingForShare: jest.fn(),
    findBetForUpdate: jest.fn(), saveBet: jest.fn(),
  };
  const repository = {
    transaction: jest.fn(), findMatch: jest.fn(), findBetById: jest.fn(), findBets: jest.fn(),
    findStatuses: jest.fn(), findResults: jest.fn(),
  };
  const registry = { isRegistered: jest.fn() };
  const paymentMethods = { assertUsable: jest.fn() };
  let service: BetsService;

  beforeEach(() => {
    jest.resetAllMocks();
    repository.transaction.mockImplementation((work: (tx: typeof unitOfWork) => Promise<unknown>) => work(unitOfWork));
    registry.isRegistered.mockResolvedValue(true);
    paymentMethods.assertUsable.mockResolvedValue({ id: 5 });
    unitOfWork.findMatchForShare.mockResolvedValue(match);
    unitOfWork.statusOfForShare.mockResolvedValue(MatchStatus.Scheduled);
    unitOfWork.findBettingForShare.mockResolvedValue(betting());
    unitOfWork.saveBet.mockImplementation(async (entity: Bet) => Object.assign(entity, { id: entity.id ?? 7 }));
    repository.findStatuses.mockResolvedValue(new Map());
    repository.findResults.mockResolvedValue(new Map());
    service = new BetsService(
      repository as unknown as BetsRepository,
      new BetsMapper(),
      registry as unknown as FanRegistryClient,
      paymentMethods as unknown as PaymentMethodsService,
    );
    jest.spyOn(service as unknown as { now(): Date }, 'now').mockReturnValue(NOW);
  });

  describe('create', () => {
    const dto = { matchId: 3, selection: BetSelection.Draw, stake: 20000, paymentMethodId: 5 };

    it('stores the bet with the current odd of the selection and returns the stored row', async () => {
      repository.findBetById.mockResolvedValue(bet({ selection: BetSelection.Draw, stake: 20000, odd: 3.2 }));
      const result = await service.create(8, dto, 'Bearer t');
      expect(registry.isRegistered).toHaveBeenCalledWith(8, 'Bearer t');
      expect(paymentMethods.assertUsable).toHaveBeenCalledWith(8, 5);
      expect(unitOfWork.saveBet).toHaveBeenCalledWith(expect.objectContaining({
        fanId: 8, matchId: 3, paymentMethodId: 5, selection: 'draw', stake: 20000, odd: 3.2,
      }));
      expect(result).toMatchObject({
        id: 7, odd: 3.2, stake: 20000, potentialPayout: 64000, status: BetStatus.Pending, modifiable: true,
        homeTeamName: 'Local', awayTeamName: 'Visitante', paymentMethodName: 'visa **** 4242',
      });
    });

    it('rejects a fan that is not registered', async () => {
      registry.isRegistered.mockResolvedValue(false);
      await expect(service.create(8, dto)).rejects.toBeInstanceOf(BetsFanNotRegisteredError);
      expect(unitOfWork.saveBet).not.toHaveBeenCalled();
    });

    it('rejects a payment method that belongs to another fan', async () => {
      paymentMethods.assertUsable.mockRejectedValue(new PaymentMethodNotOwnedError(5, 8));
      await expect(service.create(8, dto)).rejects.toBeInstanceOf(PaymentMethodNotOwnedError);
      expect(unitOfWork.saveBet).not.toHaveBeenCalled();
    });

    it('rejects an unknown match', async () => {
      unitOfWork.findMatchForShare.mockResolvedValue(null);
      await expect(service.create(8, dto)).rejects.toBeInstanceOf(BetsMatchNotFoundError);
    });

    it('rejects a match that is not enabled for betting', async () => {
      unitOfWork.findBettingForShare.mockResolvedValue(null);
      await expect(service.create(8, dto)).rejects.toBeInstanceOf(MatchBettingNotEnabledError);
    });

    it.each([MatchStatus.InProgress, MatchStatus.Finished, MatchStatus.Cancelled, MatchStatus.Postponed])(
      'rejects a match in status %s', async status => {
        unitOfWork.statusOfForShare.mockResolvedValue(status);
        await expect(service.create(8, dto)).rejects.toBeInstanceOf(MatchBettingStartedError);
        expect(unitOfWork.saveBet).not.toHaveBeenCalled();
      },
    );

    it('rejects a scheduled match whose time has already come', async () => {
      unitOfWork.findMatchForShare.mockResolvedValue({ ...match, scheduledAt: new Date('2026-12-06T14:00:00.000Z') });
      await expect(service.create(8, dto)).rejects.toBeInstanceOf(MatchBettingStartedError);
    });

    it('rejects when betting is closed', async () => {
      unitOfWork.findBettingForShare.mockResolvedValue(betting({ status: BettingStatus.Closed }));
      await expect(service.create(8, dto)).rejects.toBeInstanceOf(MatchBettingClosedError);
    });

    it.each([999, 50001])('rejects a stake of %s outside the limits', async stake => {
      await expect(service.create(8, { ...dto, stake })).rejects.toBeInstanceOf(BetStakeOutOfRangeError);
      expect(unitOfWork.saveBet).not.toHaveBeenCalled();
    });

    it('rejects invalid identifiers', async () => {
      await expect(service.create(0, dto)).rejects.toBeInstanceOf(BetsInputInvalidError);
    });
  });

  describe('queries', () => {
    it('lists the bets of a fan with their settlement and filters by status', async () => {
      repository.findBets.mockResolvedValue([bet({ id: 9 }), bet({ id: 7, selection: BetSelection.Away })]);
      repository.findStatuses.mockResolvedValue(new Map([[3, MatchStatus.Finished]]));
      repository.findResults.mockResolvedValue(new Map([[3, { homeScore: 2, awayScore: 1 }]]));
      const all = await service.findByFan(8, {});
      expect(repository.findBets).toHaveBeenCalledWith({ fanId: 8, matchId: undefined });
      expect(all.map(item => [item.id, item.status])).toEqual([[9, 'won'], [7, 'lost']]);
      expect(all[0]).toMatchObject({ settlement: { settled: true, outcome: 'home', payout: 18500 }, modifiable: false });
      const won = await service.findByFan(8, { status: BetStatus.Won });
      expect(won.map(item => item.id)).toEqual([9]);
    });

    it('refuses to show a bet of another fan and reports a missing bet', async () => {
      repository.findBetById.mockResolvedValueOnce(bet({ fanId: 99 })).mockResolvedValueOnce(null);
      await expect(service.findOne(8, 7)).rejects.toBeInstanceOf(BetNotOwnedError);
      await expect(service.findOne(8, 7)).rejects.toBeInstanceOf(BetNotFoundError);
    });

    it('lets the administrator list the bets of a match, oldest first', async () => {
      repository.findMatch.mockResolvedValue(match);
      repository.findBets.mockResolvedValue([bet({ id: 9 }), bet({ id: 7 })]);
      const result = await service.findByMatch(3, {});
      expect(repository.findBets).toHaveBeenCalledWith({ matchId: 3 });
      expect(result.map(item => item.id)).toEqual([7, 9]);
      repository.findMatch.mockResolvedValue(null);
      await expect(service.findByMatch(3, {})).rejects.toBeInstanceOf(BetsMatchNotFoundError);
    });
  });

  describe('update', () => {
    beforeEach(() => {
      repository.findBetById.mockResolvedValue(bet());
      unitOfWork.findBetForUpdate.mockResolvedValue(bet());
    });

    it('changes the stake and the payment method but keeps selection and odd', async () => {
      await service.update(8, 7, { stake: 30000, paymentMethodId: 6 }, 'Bearer t');
      expect(paymentMethods.assertUsable).toHaveBeenCalledWith(8, 6);
      expect(unitOfWork.saveBet).toHaveBeenCalledWith(expect.objectContaining({
        stake: 30000, paymentMethodId: 6, selection: BetSelection.Home, odd: 1.85,
      }));
    });

    it('requires at least one field', async () => {
      await expect(service.update(8, 7, {})).rejects.toBeInstanceOf(BetsInputInvalidError);
    });

    it('does not allow modifying a bet of another fan', async () => {
      repository.findBetById.mockResolvedValue(bet({ fanId: 99 }));
      await expect(service.update(8, 7, { stake: 2000 })).rejects.toBeInstanceOf(BetNotOwnedError);
    });

    it.each([MatchStatus.InProgress, MatchStatus.Finished, MatchStatus.Cancelled])(
      'does not allow modifying once the match is %s', async status => {
        unitOfWork.statusOfForShare.mockResolvedValue(status);
        await expect(service.update(8, 7, { stake: 2000 })).rejects.toBeInstanceOf(MatchBettingStartedError);
        expect(unitOfWork.saveBet).not.toHaveBeenCalled();
      },
    );

    it('validates the new stake against the current limits', async () => {
      await expect(service.update(8, 7, { stake: 10 })).rejects.toBeInstanceOf(BetStakeOutOfRangeError);
    });
  });
});
