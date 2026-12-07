import { BetSelection, BetStatus } from '../bets/bets.constants';
import { MatchStatus } from '../match-management/dto/match-status';
import { SettlementReason } from './bet-settlements.constants';
import {
  canCancelBet, draftCancellation, draftSettlement, isSettlementDue,
} from './bet-settlements.rules';

const bet = { selection: BetSelection.Home, stake: 10000, odd: 1.85 };
const FUTURE = new Date('2026-12-07T15:00:00.000Z');
const PAST = new Date('2026-12-05T15:00:00.000Z');
const NOW = new Date('2026-12-06T15:00:00.000Z');

describe('draftSettlement', () => {
  it('pays stake x registered odd when the selection matches the official result', () => {
    expect(draftSettlement(bet, MatchStatus.Finished, { homeScore: 2, awayScore: 1 })).toEqual({
      status: BetStatus.Won, reason: SettlementReason.MatchFinished, outcome: BetSelection.Home,
      homeScore: 2, awayScore: 1, payout: 18500,
    });
  });

  it('settles as lost with zero payout when the selection does not match', () => {
    expect(draftSettlement(bet, MatchStatus.Finished, { homeScore: 0, awayScore: 0 })).toEqual({
      status: BetStatus.Lost, reason: SettlementReason.MatchFinished, outcome: BetSelection.Draw,
      homeScore: 0, awayScore: 0, payout: 0,
    });
  });

  it('voids the bet and refunds the stake when the match is cancelled', () => {
    expect(draftSettlement(bet, MatchStatus.Cancelled, null)).toEqual({
      status: BetStatus.Void, reason: SettlementReason.MatchCancelled, outcome: null,
      homeScore: null, awayScore: null, payout: 10000,
    });
  });

  it.each([MatchStatus.Scheduled, MatchStatus.InProgress, MatchStatus.Postponed])(
    'does not settle while the match is %s', status => {
      expect(draftSettlement(bet, status, { homeScore: 1, awayScore: 0 })).toBeNull();
    },
  );

  it('does not settle a finished match without an official result', () => {
    expect(draftSettlement(bet, MatchStatus.Finished, null)).toBeNull();
  });
});

describe('draftCancellation', () => {
  it('voids the bet and returns the originally staked value', () => {
    expect(draftCancellation({ stake: 2500.5 })).toEqual({
      status: BetStatus.Void, reason: SettlementReason.BetCancelled, outcome: null,
      homeScore: null, awayScore: null, payout: 2500.5,
    });
  });
});

describe('canCancelBet', () => {
  it('allows cancelling while the match has not started', () => {
    expect(canCancelBet(MatchStatus.Scheduled, FUTURE, NOW)).toBe(true);
    expect(canCancelBet(MatchStatus.Postponed, PAST, NOW)).toBe(true);
  });

  it.each([MatchStatus.InProgress, MatchStatus.Finished, MatchStatus.Cancelled])(
    'rejects a %s match', status => {
      expect(canCancelBet(status, FUTURE, NOW)).toBe(false);
    },
  );

  it('rejects a scheduled match whose time has already arrived', () => {
    expect(canCancelBet(MatchStatus.Scheduled, PAST, NOW)).toBe(false);
  });
});

describe('isSettlementDue', () => {
  it('only finished and cancelled matches can settle bets', () => {
    expect(isSettlementDue(MatchStatus.Finished)).toBe(true);
    expect(isSettlementDue(MatchStatus.Cancelled)).toBe(true);
    expect(isSettlementDue(MatchStatus.InProgress)).toBe(false);
    expect(isSettlementDue(MatchStatus.Scheduled)).toBe(false);
  });
});
