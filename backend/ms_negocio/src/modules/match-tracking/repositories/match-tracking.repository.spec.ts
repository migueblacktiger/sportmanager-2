import { DataSource, QueryFailedError } from 'typeorm';
import { MatchTrackingReferenceConflictError } from '../match-tracking.errors';
import { MatchTrackingRepository } from './match-tracking.repository';

describe('MatchTrackingRepository', () => {
  const dataSource = { query: jest.fn(), transaction: jest.fn(), getRepository: jest.fn() };
  const repository = new MatchTrackingRepository(dataSource as unknown as DataSource);

  beforeEach(() => jest.resetAllMocks());

  it('reads the latest position of each subject and converts MySQL decimals to numbers', async () => {
    dataSource.query.mockResolvedValue([
      { id: 4, subject: 'player', playerId: 20, teamId: 10, x: '12.50', y: '80.00', recordedAt: '2027-01-10T20:00:00.000Z' },
      { id: 5, subject: 'ball', playerId: null, teamId: null, x: '50.00', y: '50.00', recordedAt: new Date('2027-01-10T20:00:01Z') },
    ]);
    const result = await repository.findLatestPositions(5);
    expect(dataSource.query.mock.calls[0][0]).toContain('GROUP BY subject_type, COALESCE(player_id, 0), COALESCE(team_id, 0)');
    expect(dataSource.query.mock.calls[0][1]).toEqual([5]);
    expect(result.map(p => [p.id, p.subjectType, p.playerId, p.x, p.y, p.matchId])).toEqual([
      [4, 'player', 20, 12.5, 80, 5], [5, 'ball', null, 50, 50, 5],
    ]);
    expect(result[0].recordedAt).toBeInstanceOf(Date);
  });

  it('returns 0 when the match has no positions and resolves the sport chain', async () => {
    dataSource.query.mockResolvedValueOnce([{ lastId: null }]);
    expect(await repository.findLastPositionId(5)).toBe(0);
    dataSource.query.mockResolvedValueOnce([{ name: 'Futbol playa' }, { name: 'Futbol' }]);
    expect(await repository.findSportNames(4)).toEqual(['Futbol playa', 'Futbol']);
  });

  it('translates a broken reference inside a transaction', async () => {
    const error = new QueryFailedError('insert', [], { code: 'ER_NO_REFERENCED_ROW_2' } as never);
    dataSource.transaction.mockRejectedValue(error);
    await expect(repository.transaction(async () => 1)).rejects.toBeInstanceOf(MatchTrackingReferenceConflictError);
    dataSource.transaction.mockRejectedValue(new Error('boom'));
    await expect(repository.transaction(async () => 1)).rejects.toThrow('boom');
  });
});
