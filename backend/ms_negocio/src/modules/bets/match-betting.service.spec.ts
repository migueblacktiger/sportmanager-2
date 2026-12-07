import { MatchStatus } from '../match-management/dto/match-status';
import { BettingStatus } from './bets.constants';
import {
  BetsInputInvalidError, BetsMatchNotFoundError, MatchBettingAlreadyEnabledError,
  MatchBettingNotFoundError, MatchBettingStartedError,
} from './bets.errors';
import { MatchBetting } from './entities/match-betting.entity';
import { BetsMapper } from './mappers/bets.mapper';
import { MatchBettingService } from './match-betting.service';
import { BetsRepository } from './repositories/bets.repository';

const NOW = new Date('2026-12-06T15:00:00.000Z');
const FUTURE = new Date('2026-12-07T15:00:00.000Z');
const match = { id: 3, phaseId: 2, homeTeamId: 10, awayTeamId: 11, scheduledAt: FUTURE,
  phase: { tournamentId: 1, name: 'Fase', tournament: { name: 'Copa' } }, homeTeam: { name: 'Local' }, awayTeam: { name: 'Visitante' } };

function betting(overrides: Partial<MatchBetting> = {}): MatchBetting {
  return Object.assign(new MatchBetting(), {
    id: 1, matchId: 3, homeOdd: 1.85, drawOdd: 3.2, awayOdd: 4.5, minStake: 1000, maxStake: 50000,
    status: BettingStatus.Open, createdAt: NOW, updatedAt: NOW,
  }, overrides);
}

describe('MatchBettingService', () => {
  const unitOfWork = {
    findMatchForShare: jest.fn(), statusOfForShare: jest.fn(), findBettingForUpdate: jest.fn(), saveBetting: jest.fn(),
  };
  const repository = {
    transaction: jest.fn(), findMatch: jest.fn(), findStatus: jest.fn(), findBetting: jest.fn(), countBets: jest.fn(),
    findAvailableMatches: jest.fn(), findBettings: jest.fn(),
  };
  let service: MatchBettingService;

  beforeEach(() => {
    jest.resetAllMocks();
    repository.transaction.mockImplementation((work: (tx: typeof unitOfWork) => Promise<unknown>) => work(unitOfWork));
    unitOfWork.findMatchForShare.mockResolvedValue(match);
    unitOfWork.statusOfForShare.mockResolvedValue(MatchStatus.Scheduled);
    unitOfWork.findBettingForUpdate.mockResolvedValue(null);
    unitOfWork.saveBetting.mockImplementation(async (entity: MatchBetting) => entity);
    repository.findMatch.mockResolvedValue(match);
    repository.findStatus.mockResolvedValue(MatchStatus.Scheduled);
    repository.findBetting.mockResolvedValue(betting());
    repository.countBets.mockResolvedValue(2);
    service = new MatchBettingService(repository as unknown as BetsRepository, new BetsMapper());
    jest.spyOn(service as unknown as { now(): Date }, 'now').mockReturnValue(NOW);
  });

  it('enables a scheduled match with default limits', async () => {
    const result = await service.enable(3, { homeOdd: 1.85, drawOdd: 3.2, awayOdd: 4.5 });
    expect(unitOfWork.saveBetting).toHaveBeenCalledWith(expect.objectContaining({
      matchId: 3, homeOdd: 1.85, minStake: 1000, maxStake: 5000000, status: 'open',
    }));
    expect(result).toMatchObject({ matchId: 3, acceptingBets: true, betsCount: 2, homeTeamName: 'Local' });
  });

  it('rejects an unknown match, an already enabled match and a started match', async () => {
    const dto = { homeOdd: 1.85, drawOdd: 3.2, awayOdd: 4.5 };
    unitOfWork.findMatchForShare.mockResolvedValueOnce(null);
    await expect(service.enable(3, dto)).rejects.toBeInstanceOf(BetsMatchNotFoundError);
    unitOfWork.findBettingForUpdate.mockResolvedValueOnce(betting());
    await expect(service.enable(3, dto)).rejects.toBeInstanceOf(MatchBettingAlreadyEnabledError);
    unitOfWork.statusOfForShare.mockResolvedValueOnce(MatchStatus.InProgress);
    await expect(service.enable(3, dto)).rejects.toBeInstanceOf(MatchBettingStartedError);
  });

  it('updates odds and closes betting without touching other fields', async () => {
    unitOfWork.findBettingForUpdate.mockResolvedValue(betting());
    await service.update(3, { homeOdd: 2, status: BettingStatus.Closed });
    expect(unitOfWork.saveBetting).toHaveBeenCalledWith(expect.objectContaining({
      homeOdd: 2, drawOdd: 3.2, status: 'closed', minStake: 1000,
    }));
  });

  it('rejects empty updates, missing configuration and inconsistent limits', async () => {
    await expect(service.update(3, {})).rejects.toBeInstanceOf(BetsInputInvalidError);
    await expect(service.update(3, { homeOdd: 2 })).rejects.toBeInstanceOf(MatchBettingNotFoundError);
    unitOfWork.findBettingForUpdate.mockResolvedValue(betting());
    await expect(service.update(3, { minStake: 60000 })).rejects.toBeInstanceOf(BetsInputInvalidError);
  });

  it('reports a closed betting as not accepting bets', async () => {
    repository.findBetting.mockResolvedValue(betting({ status: BettingStatus.Closed }));
    expect(await service.findOne(3)).toMatchObject({ status: 'closed', acceptingBets: false });
  });

  it('lists the available matches with odds and limits', async () => {
    repository.findAvailableMatches.mockResolvedValue([match]);
    repository.findBettings.mockResolvedValue(new Map([[3, betting()]]));
    const result = await service.findAvailable(1);
    expect(repository.findAvailableMatches).toHaveBeenCalledWith(NOW, 1);
    expect(result).toEqual([expect.objectContaining({
      matchId: 3, tournamentName: 'Copa', odds: { home: 1.85, draw: 3.2, away: 4.5 }, minStake: 1000, maxStake: 50000,
    })]);
  });
});
