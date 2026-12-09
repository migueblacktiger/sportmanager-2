import { MatchStatus } from '../match-management/dto/match-status';
import { BetSelection, BetStatus, BettingStatus } from './bets.constants';
import { BetStakeOutOfRangeError, BetsInputInvalidError } from './bets.errors';
import {
  acceptsNewBets, assertStakeWithinLimits, canConfigureBetting, hasMatchStarted, mergeBettingConfig,
  normalizeCreateBetting, outcomeOf, payoutOf, settleBet, validateId,
} from './bets.rules';

const NOW = new Date('2026-12-06T15:00:00.000Z');
const FUTURE = new Date('2026-12-07T15:00:00.000Z');
const PAST = new Date('2026-12-05T15:00:00.000Z');

describe('bets rules', () => {
  it('validates identifiers', () => {
    expect(() => validateId(1)).not.toThrow();
    for (const id of [0, -1, 1.5, 2147483648, Number.NaN]) {
      expect(() => validateId(id)).toThrow(BetsInputInvalidError);
    }
  });

  it('computes the payout in cents without floating point drift', () => {
    expect(payoutOf(10000, 1.85)).toBe(18500);
    expect(payoutOf(0.1, 3)).toBe(0.3);
    expect(payoutOf(33.33, 2.5)).toBe(83.33);
  });

  describe('match timing', () => {
    it('only a scheduled match whose time has not come accepts new bets', () => {
      expect(acceptsNewBets(MatchStatus.Scheduled, FUTURE, NOW)).toBe(true);
      expect(acceptsNewBets(MatchStatus.Scheduled, PAST, NOW)).toBe(false);
      expect(acceptsNewBets(MatchStatus.Scheduled, NOW, NOW)).toBe(false);
      for (const status of [MatchStatus.InProgress, MatchStatus.Finished, MatchStatus.Cancelled, MatchStatus.Postponed]) {
        expect(acceptsNewBets(status, FUTURE, NOW)).toBe(false);
      }
    });

    it('a match has started when in progress, finished, cancelled or past its scheduled time', () => {
      expect(hasMatchStarted(MatchStatus.InProgress, FUTURE, NOW)).toBe(true);
      expect(hasMatchStarted(MatchStatus.Finished, FUTURE, NOW)).toBe(true);
      expect(hasMatchStarted(MatchStatus.Cancelled, FUTURE, NOW)).toBe(true);
      expect(hasMatchStarted(MatchStatus.Scheduled, PAST, NOW)).toBe(true);
      expect(hasMatchStarted(MatchStatus.Scheduled, FUTURE, NOW)).toBe(false);
      expect(hasMatchStarted(MatchStatus.Postponed, PAST, NOW)).toBe(false);
    });

    it('betting can be configured for scheduled or postponed matches that have not started', () => {
      expect(canConfigureBetting(MatchStatus.Scheduled, FUTURE, NOW)).toBe(true);
      expect(canConfigureBetting(MatchStatus.Postponed, PAST, NOW)).toBe(true);
      expect(canConfigureBetting(MatchStatus.Scheduled, PAST, NOW)).toBe(false);
      expect(canConfigureBetting(MatchStatus.InProgress, FUTURE, NOW)).toBe(false);
    });
  });

  describe('stake limits', () => {
    const limits = { minStake: 1000, maxStake: 50000 };
    it('accepts values inside the limits, both ends included', () => {
      expect(() => assertStakeWithinLimits(1000, limits)).not.toThrow();
      expect(() => assertStakeWithinLimits(50000, limits)).not.toThrow();
    });
    it('rejects values outside the limits', () => {
      expect(() => assertStakeWithinLimits(999.99, limits)).toThrow(BetStakeOutOfRangeError);
      expect(() => assertStakeWithinLimits(50000.01, limits)).toThrow(BetStakeOutOfRangeError);
    });
  });

  describe('settlement', () => {
    const bet = { selection: BetSelection.Home, stake: 10000, odd: 1.85 };

    it('derives the outcome from the score', () => {
      expect(outcomeOf(2, 1)).toBe(BetSelection.Home);
      expect(outcomeOf(1, 1)).toBe(BetSelection.Draw);
      expect(outcomeOf(0, 3)).toBe(BetSelection.Away);
    });

    it('stays pending until the match is finished with a result', () => {
      expect(settleBet(bet, MatchStatus.Scheduled, null)).toMatchObject({ status: BetStatus.Pending, settled: false, payout: null });
      expect(settleBet(bet, MatchStatus.InProgress, { homeScore: 1, awayScore: 0 }))
        .toMatchObject({ status: BetStatus.Pending, payout: null });
      expect(settleBet(bet, MatchStatus.Finished, null)).toMatchObject({ status: BetStatus.Pending, payout: null });
    });

    it('pays stake x odd when the selection wins', () => {
      expect(settleBet(bet, MatchStatus.Finished, { homeScore: 2, awayScore: 0 }))
        .toMatchObject({ status: BetStatus.Won, settled: true, outcome: 'home', payout: 18500 });
    });

    it('pays nothing when the selection loses', () => {
      expect(settleBet(bet, MatchStatus.Finished, { homeScore: 0, awayScore: 0 }))
        .toMatchObject({ status: BetStatus.Lost, outcome: 'draw', payout: 0 });
    });

    it('refunds the stake when the match is cancelled', () => {
      expect(settleBet(bet, MatchStatus.Cancelled, null))
        .toMatchObject({ status: BetStatus.Void, settled: true, payout: 10000 });
    });
  });

  describe('betting configuration', () => {
    const dto = { homeOdd: 1.5, drawOdd: 3, awayOdd: 4.2 };

    it('applies default limits and opens by default', () => {
      expect(normalizeCreateBetting(dto)).toMatchObject({ minStake: 1000, maxStake: 5000000, status: BettingStatus.Open });
    });

    it('rejects a minimum above the maximum', () => {
      expect(() => normalizeCreateBetting({ ...dto, minStake: 500, maxStake: 100 })).toThrow(BetsInputInvalidError);
    });

    it('merges partial updates and validates limits against the stored values', () => {
      const current = normalizeCreateBetting({ ...dto, minStake: 1000, maxStake: 2000 });
      expect(mergeBettingConfig(current, { status: BettingStatus.Closed })).toMatchObject({ status: 'closed', maxStake: 2000 });
      expect(() => mergeBettingConfig(current, { minStake: 3000 })).toThrow(BetsInputInvalidError);
    });
  });
});
