import { MatchStatus } from '../match-management/dto/match-status';
import { MatchTrackingEventsService } from './match-tracking-events.service';
import { TrackingStatus, TrackingSubject } from './match-tracking.constants';
import {
  MatchTrackingAlreadyFinishedError, MatchTrackingAlreadyStartedError, MatchTrackingBallRequiredError,
  MatchTrackingConfigurationLockedError, MatchTrackingInputInvalidError,
  MatchTrackingMatchNotFoundError, MatchTrackingMatchNotInProgressError, MatchTrackingNotStartedError,
  MatchTrackingParticipantInvalidError, MatchTrackingPlayerNotInMatchError, MatchTrackingPlayerTeamAmbiguousError,
  MatchTrackingRosterRequiredError, MatchTrackingTeamNotParticipantError,
  MatchTrackingTournamentNotFoundError,
} from './match-tracking.errors';
import { MatchTrackingService } from './match-tracking.service';
import { MatchTrackingMapper } from './mappers/match-tracking.mapper';
import { MatchTrackingRepository } from './repositories/match-tracking.repository';

const match = {
  id: 5, phaseId: 2, homeTeamId: 10, awayTeamId: 11, scheduledAt: new Date('2027-01-10T20:00:00.000Z'),
  phase: { tournamentId: 1, name: 'Grupos' }, homeTeam: { name: 'Rojos' }, awayTeam: { name: 'Azules' },
};
const contract = (id: number, playerId: number, teamId: number, name: string, extra: object = {}) => ({
  id, playerId, teamId, startDate: '2027-01-01', endDate: '2027-12-31', finishedAt: null, player: { name }, ...extra,
});
const participant = (playerId: number, teamId: number, name: string) => ({
  id: playerId, matchId: 5, playerId, teamId, player: { name }, team: { id: teamId, name: teamId === 10 ? 'Rojos' : 'Azules' },
});
const roster = [participant(20, 10, 'Ana Perez'), participant(21, 11, 'Luis Gomez')];
const ballAssignment = {
  id: 2, matchId: 5, ballId: 7, assignedAt: new Date('2027-01-10T19:00:00Z'),
  ball: { id: 7, identifier: 'BALL-7', name: 'Pelota oficial' },
};

describe('MatchTrackingService', () => {
  const unitOfWork = {
    lockMatchForShare: jest.fn(), findSession: jest.fn(), findSessionForShare: jest.fn(),
    lockMatchForUpdate: jest.fn(), findSessionForUpdate: jest.fn(), saveSession: jest.fn(),
    findContracts: jest.fn(), findContractsForTeams: jest.fn(), findParticipants: jest.fn(),
    replaceParticipants: jest.fn(), findBallAssignment: jest.fn(), findBallByIdentifier: jest.fn(),
    saveBall: jest.fn(), assignBall: jest.fn(), insertPositions: jest.fn(),
  };
  const repository = {
    transaction: jest.fn(), findTournament: jest.fn(), findMatch: jest.fn(), findDetail: jest.fn(),
    findSession: jest.fn(), findSportNames: jest.fn(), findContracts: jest.fn(), findParticipants: jest.fn(),
    findBallAssignment: jest.fn(), findLatestPositions: jest.fn(),
    findLastPositionId: jest.fn(), findPositions: jest.fn(),
  };
  const events = new MatchTrackingEventsService();
  const emit = jest.spyOn(events, 'emit');
  let detail: { status: MatchStatus } | null;
  let session: {
    id: number; matchId: number; ballId: number; ballIdentifier: string; ballName: string;
    status: TrackingStatus; startedAt: Date; finishedAt: Date | null;
  } | null;
  let service: MatchTrackingService;

  beforeEach(() => {
    jest.resetAllMocks();
    detail = { status: MatchStatus.InProgress };
    session = {
      id: 3, matchId: 5, ballId: 7, ballIdentifier: 'BALL-7', ballName: 'Pelota oficial',
      status: TrackingStatus.Active, startedAt: new Date('2027-01-10T20:01:00Z'), finishedAt: null,
    };
    repository.transaction.mockImplementation((work: (tx: typeof unitOfWork) => Promise<unknown>) => work(unitOfWork));
    repository.findTournament.mockResolvedValue({ id: 1, sportId: 4 });
    repository.findMatch.mockResolvedValue(match);
    repository.findDetail.mockImplementation(() => Promise.resolve(detail));
    repository.findSession.mockImplementation(() => Promise.resolve(session));
    repository.findSportNames.mockResolvedValue(['Futbol']);
    repository.findContracts.mockResolvedValue([
      contract(1, 20, 10, 'Ana Perez'), contract(2, 21, 11, 'Luis Gomez'),
      contract(3, 22, 10, 'Vencido', { endDate: '2026-12-31' }),
      contract(4, 23, 99, 'Otro equipo'),
    ]);
    repository.findParticipants.mockResolvedValue(roster);
    repository.findBallAssignment.mockResolvedValue(ballAssignment);
    repository.findLatestPositions.mockResolvedValue([
      { id: 7, subjectType: TrackingSubject.Player, playerId: 20, teamId: 10, x: 30, y: 40, recordedAt: new Date('2027-01-10T20:05:00Z') },
      { id: 8, subjectType: TrackingSubject.Ball, playerId: null, teamId: null, x: 50, y: 50, recordedAt: new Date('2027-01-10T20:05:01Z') },
    ]);
    repository.findLastPositionId.mockResolvedValue(8);
    unitOfWork.lockMatchForShare.mockImplementation(() => Promise.resolve({ match, detail }));
    unitOfWork.lockMatchForUpdate.mockImplementation(() => Promise.resolve({ match, detail }));
    unitOfWork.findSession.mockImplementation(() => Promise.resolve(null));
    unitOfWork.findSessionForShare.mockImplementation(() => Promise.resolve(session));
    unitOfWork.findSessionForUpdate.mockImplementation(() => Promise.resolve(session));
    unitOfWork.saveSession.mockImplementation((entity: object) => Promise.resolve({ id: 3, ...entity }));
    unitOfWork.findBallAssignment.mockResolvedValue(ballAssignment);
    unitOfWork.findBallByIdentifier.mockResolvedValue(null);
    unitOfWork.saveBall.mockImplementation((entity: object) => Promise.resolve({ ...entity, id: 7 }));
    unitOfWork.assignBall.mockResolvedValue(ballAssignment);
    unitOfWork.findParticipants.mockResolvedValue(roster);
    unitOfWork.findContractsForTeams.mockResolvedValue([
      contract(1, 20, 10, 'Ana Perez'), contract(2, 21, 11, 'Luis Gomez'),
    ]);
    unitOfWork.replaceParticipants.mockResolvedValue(undefined);
    unitOfWork.findContracts.mockResolvedValue([contract(1, 20, 10, 'Ana Perez'), contract(2, 21, 11, 'Luis Gomez')]);
    unitOfWork.insertPositions.mockImplementation((rows: Array<Record<string, unknown>>) => Promise.resolve(
      rows.map((row, index) => ({ id: 100 + index, ...row })),
    ));
    emit.mockClear();
    service = new MatchTrackingService(repository as unknown as MatchTrackingRepository, new MatchTrackingMapper(), events);
  });

  describe('board', () => {
    it('shows only the participating players of each team, the sport field and the ball apart', async () => {
      const board = await service.getBoard(1, 5);
      expect(board.field.key).toBe('football');
      expect(board.players.map(p => [p.playerId, p.side, p.label])).toEqual([[20, 'home', 'AP'], [21, 'away', 'LG']]);
      expect(board.players[0].color).not.toBe(board.players[1].color);
      expect(board.players[0].position).toMatchObject({ positionId: 7, x: 30, y: 40 });
      expect(board.players[1].position).toBeNull();
      expect(board.ball).toMatchObject({ name: 'Pelota oficial', position: { positionId: 8, x: 50, y: 50 } });
      expect(board.tracking).toMatchObject({ status: 'active', lastPositionId: 8 });
      expect(board.teams.map(t => t.side)).toEqual(['home', 'away']);
    });

    it('reports the assigned ball before the tracking session starts', async () => {
      session = null;
      repository.findLatestPositions.mockResolvedValue([]);
      repository.findLastPositionId.mockResolvedValue(0);
      const board = await service.getBoard(1, 5);
      expect(board.tracking).toMatchObject({ status: 'not_started', startedAt: null, lastPositionId: 0 });
      expect(board.ball).toMatchObject({ identifier: 'BALL-7', name: 'Pelota oficial', position: null });
    });

    it('requires an existing tournament and a match of that tournament', async () => {
      repository.findTournament.mockResolvedValueOnce(null);
      await expect(service.getBoard(1, 5)).rejects.toBeInstanceOf(MatchTrackingTournamentNotFoundError);
      repository.findMatch.mockResolvedValueOnce({ ...match, phase: { tournamentId: 2, name: 'x' } });
      await expect(service.getBoard(1, 5)).rejects.toBeInstanceOf(MatchTrackingMatchNotFoundError);
      repository.findMatch.mockResolvedValueOnce(null);
      await expect(service.getBoard(1, 5)).rejects.toBeInstanceOf(MatchTrackingMatchNotFoundError);
      await expect(service.getBoard(0, 5)).rejects.toBeInstanceOf(MatchTrackingInputInvalidError);
    });
  });

  describe('start', () => {
    it('creates the session with the registered ball and announces it', async () => {
      session = null;
      const promise = service.start(1, 5);
      unitOfWork.saveSession.mockImplementationOnce((entity: typeof session) => {
        session = { ...entity!, id: 3 };
        return Promise.resolve(session);
      });
      await promise;
      expect(unitOfWork.saveSession).toHaveBeenCalledWith(expect.objectContaining({
        ballId: 7, ballIdentifier: 'BALL-7', ballName: 'Pelota oficial', status: 'active',
      }));
      expect(emit).toHaveBeenCalledWith(expect.objectContaining({ matchId: 5, type: 'tracking' }));
    });

    it('requires an assigned ball and a roster with players from both teams', async () => {
      unitOfWork.findBallAssignment.mockResolvedValueOnce(null);
      await expect(service.start(1, 5)).rejects.toBeInstanceOf(MatchTrackingBallRequiredError);
      unitOfWork.findParticipants.mockResolvedValueOnce([participant(20, 10, 'Ana Perez')]);
      await expect(service.start(1, 5)).rejects.toBeInstanceOf(MatchTrackingRosterRequiredError);
      expect(unitOfWork.saveSession).not.toHaveBeenCalled();
    });

    it.each([MatchStatus.Scheduled, MatchStatus.Finished, MatchStatus.Cancelled, MatchStatus.Postponed])(
      'rejects a match in %s', async status => {
        detail = { status };
        await expect(service.start(1, 5)).rejects.toBeInstanceOf(MatchTrackingMatchNotInProgressError);
        expect(unitOfWork.saveSession).not.toHaveBeenCalled();
      });

    it('treats a legacy match without detail as scheduled', async () => {
      detail = null;
      await expect(service.start(1, 5)).rejects.toBeInstanceOf(MatchTrackingMatchNotInProgressError);
    });

    it('rejects a second start, including a race lost on the unique index', async () => {
      unitOfWork.findSession.mockResolvedValueOnce(session);
      await expect(service.start(1, 5)).rejects.toBeInstanceOf(MatchTrackingAlreadyStartedError);
      const { QueryFailedError } = await import('typeorm');
      unitOfWork.saveSession.mockRejectedValueOnce(new QueryFailedError('insert', [], { code: 'ER_DUP_ENTRY' } as never));
      await expect(service.start(1, 5)).rejects.toBeInstanceOf(MatchTrackingAlreadyStartedError);
    });
  });

  describe('match setup', () => {
    it('saves only eligible players and requires both teams in the lineup', async () => {
      await expect(service.configureParticipants(1, 5, { participants: [
        { playerId: 20, teamId: 10 }, { playerId: 21, teamId: 11 },
      ] })).resolves.toHaveLength(2);
      expect(unitOfWork.replaceParticipants).toHaveBeenCalledWith(5, [
        expect.objectContaining({ playerId: 20, teamId: 10 }),
        expect.objectContaining({ playerId: 21, teamId: 11 }),
      ]);
      await expect(service.configureParticipants(1, 5, { participants: [
        { playerId: 20, teamId: 10 }, { playerId: 99, teamId: 11 },
      ] })).rejects.toBeInstanceOf(MatchTrackingParticipantInvalidError);
      await expect(service.configureParticipants(1, 5, { participants: [
        { playerId: 20, teamId: 10 }, { playerId: 20, teamId: 10 },
      ] })).rejects.toBeInstanceOf(MatchTrackingInputInvalidError);
    });

    it('prevents lineup and ball changes after tracking starts', async () => {
      unitOfWork.findSession.mockResolvedValue(session);
      await expect(service.configureParticipants(1, 5, { participants: [
        { playerId: 20, teamId: 10 }, { playerId: 21, teamId: 11 },
      ] })).rejects.toBeInstanceOf(MatchTrackingConfigurationLockedError);
      await expect(service.assignBall(1, 5, { identifier: 'BALL-7', name: 'Pelota oficial' }))
        .rejects.toBeInstanceOf(MatchTrackingConfigurationLockedError);
    });

    it('registers and assigns the ball identifier to the match', async () => {
      repository.findBallAssignment.mockResolvedValueOnce(null);
      await service.assignBall(1, 5, { identifier: ' BALL-7 ', name: ' Pelota oficial ' });
      expect(unitOfWork.saveBall).toHaveBeenCalledWith(expect.objectContaining({
        identifier: 'BALL-7', name: 'Pelota oficial',
      }));
      expect(unitOfWork.assignBall).toHaveBeenCalledWith(5, 7, expect.any(Date));
    });
  });

  describe('record', () => {
    it('stores players with their team and the ball, then notifies the board', async () => {
      const result = await service.record(1, 5, { positions: [
        { subject: TrackingSubject.Player, playerId: 20, x: 10, y: 20 },
        { subject: TrackingSubject.Player, playerId: 21, teamId: 11, x: 90, y: 80 },
        { subject: TrackingSubject.Ball, x: 55.5, y: 45 },
      ] });
      const rows = unitOfWork.insertPositions.mock.calls[0][0] as Array<Record<string, unknown>>;
      expect(rows.map(r => [r.matchId, r.sessionId, r.subjectType, r.playerId, r.teamId])).toEqual([
        [5, 3, 'player', 20, 10], [5, 3, 'player', 21, 11], [5, 3, 'ball', null, null],
      ]);
      expect(result.recorded).toBe(3);
      expect(result.positions[2]).toMatchObject({ subject: 'ball', playerId: null, x: 55.5 });
      expect(emit).toHaveBeenCalledWith({ matchId: 5, type: 'positions', data: { positions: result.positions } });
    });

    it('does not look up contracts for a ball-only batch', async () => {
      await service.record(1, 5, { positions: [{ subject: TrackingSubject.Ball, x: 1, y: 1 }] });
      expect(unitOfWork.findContracts).not.toHaveBeenCalled();
    });

    it('requires an active tracking while the match is in progress', async () => {
      const body = { positions: [{ subject: TrackingSubject.Ball, x: 1, y: 1 }] };
      session = null;
      await expect(service.record(1, 5, body)).rejects.toBeInstanceOf(MatchTrackingNotStartedError);
      session = {
        id: 3, matchId: 5, ballId: 7, ballIdentifier: 'BALL-7', ballName: 'b',
        status: TrackingStatus.Finished, startedAt: new Date(), finishedAt: new Date(),
      };
      await expect(service.record(1, 5, body)).rejects.toBeInstanceOf(MatchTrackingAlreadyFinishedError);
      session.status = TrackingStatus.Active;
      detail = { status: MatchStatus.Finished };
      await expect(service.record(1, 5, body)).rejects.toBeInstanceOf(MatchTrackingMatchNotInProgressError);
      expect(unitOfWork.insertPositions).not.toHaveBeenCalled();
      expect(emit).not.toHaveBeenCalled();
    });

    it('rejects players that do not participate and records nothing', async () => {
      await expect(service.record(1, 5, { positions: [
        { subject: TrackingSubject.Ball, x: 1, y: 1 }, { subject: TrackingSubject.Player, playerId: 99, x: 1, y: 1 },
      ] })).rejects.toBeInstanceOf(MatchTrackingPlayerNotInMatchError);
      await expect(service.record(1, 5, { positions: [{ subject: TrackingSubject.Player, playerId: 20, teamId: 11, x: 1, y: 1 }] }))
        .rejects.toBeInstanceOf(MatchTrackingPlayerNotInMatchError);
      await expect(service.record(1, 5, { positions: [{ subject: TrackingSubject.Player, playerId: 20, teamId: 55, x: 1, y: 1 }] }))
        .rejects.toBeInstanceOf(MatchTrackingTeamNotParticipantError);
      expect(unitOfWork.insertPositions).not.toHaveBeenCalled();
    });

    it('uses only the explicitly selected lineup and asks for teamId when a player is in both teams', async () => {
      await expect(service.record(1, 5, { positions: [{ subject: TrackingSubject.Player, playerId: 22, x: 1, y: 1 }] }))
        .rejects.toBeInstanceOf(MatchTrackingPlayerNotInMatchError);
      unitOfWork.findParticipants.mockResolvedValueOnce([
        participant(22, 10, 'C'), participant(22, 11, 'C'),
      ]);
      await expect(service.record(1, 5, { positions: [{ subject: TrackingSubject.Player, playerId: 22, x: 1, y: 1 }] }))
        .rejects.toBeInstanceOf(MatchTrackingPlayerTeamAmbiguousError);
      unitOfWork.findParticipants.mockResolvedValueOnce([
        participant(22, 10, 'C'), participant(22, 11, 'C'),
      ]);
      await expect(service.record(1, 5, { positions: [{ subject: TrackingSubject.Player, playerId: 22, teamId: 11, x: 1, y: 1 }] }))
        .resolves.toMatchObject({ recorded: 1 });
    });

    it('validates the shape of each item', async () => {
      await expect(service.record(1, 5, { positions: [{ subject: TrackingSubject.Player, x: 1, y: 1 }] }))
        .rejects.toBeInstanceOf(MatchTrackingInputInvalidError);
      await expect(service.record(1, 5, { positions: [{ subject: TrackingSubject.Ball, playerId: 3, x: 1, y: 1 }] }))
        .rejects.toBeInstanceOf(MatchTrackingInputInvalidError);
      await expect(service.record(1, 5, { positions: [{ subject: TrackingSubject.Ball, teamId: 3, x: 1, y: 1 }] }))
        .rejects.toBeInstanceOf(MatchTrackingInputInvalidError);
    });
  });

  describe('history and finish', () => {
    it('lists the history in registration order using the filters', async () => {
      repository.findPositions.mockResolvedValue([
        { id: 9, matchId: 5, subjectType: TrackingSubject.Ball, playerId: null, teamId: null, x: 1, y: 2, recordedAt: new Date('2027-01-10T20:00:00Z') },
      ]);
      const result = await service.findPositions(1, 5, { afterId: 8, subject: TrackingSubject.Ball, limit: 10 });
      expect(repository.findPositions).toHaveBeenCalledWith(5, { afterId: 8, subject: 'ball', limit: 10 });
      expect(result).toEqual([{
        id: 9, matchId: 5, subject: 'ball', playerId: null, teamId: null, x: 1, y: 2, recordedAt: '2027-01-10T20:00:00.000Z',
      }]);
    });

    it('finishes only the tracking session, keeping everything else, and announces it', async () => {
      const board = await service.finish(1, 5);
      expect(unitOfWork.saveSession).toHaveBeenCalledWith(expect.objectContaining({ status: 'finished', finishedAt: expect.any(Date) }));
      expect(Object.keys(unitOfWork)).not.toEqual(expect.arrayContaining(['delete', 'deletePositions']));
      expect(board.players).toHaveLength(2);
      expect(board.ball).not.toBeNull();
      expect(emit).toHaveBeenCalledWith(expect.objectContaining({ matchId: 5, type: 'tracking' }));
    });

    it('rejects finishing a missing or already finished tracking', async () => {
      unitOfWork.findSessionForUpdate.mockResolvedValueOnce(null);
      await expect(service.finish(1, 5)).rejects.toBeInstanceOf(MatchTrackingNotStartedError);
      session!.status = TrackingStatus.Finished;
      await expect(service.finish(1, 5)).rejects.toBeInstanceOf(MatchTrackingAlreadyFinishedError);
    });

    it('opens the live stream only for an existing match', async () => {
      const stream = await service.stream(1, 5);
      expect(typeof stream.subscribe).toBe('function');
      repository.findMatch.mockResolvedValueOnce(null);
      await expect(service.stream(1, 5)).rejects.toBeInstanceOf(MatchTrackingMatchNotFoundError);
    });
  });
});
