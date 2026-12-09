import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import axios from 'axios';
import { WebSocket } from 'ws';
import { MatchStatus } from '../match-management/dto/match-status';
import { MatchTrackingEventsService } from './match-tracking-events.service';
import { MatchTrackingController } from './match-tracking.controller';
import { MatchTrackingSocketService } from './match-tracking-socket.service';
import { MatchTrackingService } from './match-tracking.service';
import { MatchTrackingMapper } from './mappers/match-tracking.mapper';
import { MatchTrackingRepository } from './repositories/match-tracking.repository';

describe('match tracking over HTTP', () => {
  const match = {
    id: 5, phaseId: 2, homeTeamId: 10, awayTeamId: 11, scheduledAt: new Date('2027-01-10T20:00:00.000Z'),
    phase: { tournamentId: 1, name: 'Grupos' }, homeTeam: { name: 'Rojos' }, awayTeam: { name: 'Azules' },
  };
  const contracts = [
    { id: 1, playerId: 20, teamId: 10, startDate: '2027-01-01', endDate: '2027-12-31', finishedAt: null, player: { name: 'Ana Perez' } },
    { id: 2, playerId: 21, teamId: 11, startDate: '2027-01-01', endDate: '2027-12-31', finishedAt: null, player: { name: 'Luis Gomez' } },
  ];
  let app: INestApplication;
  let base: string;
  let session: Record<string, unknown> | null;
  let positions: Array<Record<string, unknown>>;
  let ball: { id: number; identifier: string; name: string } | null;
  let assignment: Record<string, unknown> | null;
  let participants: Array<Record<string, unknown>>;
  let permissionCheck: jest.SpyInstance;

  beforeAll(async () => {
    const unitOfWork = {
      lockMatchForShare: async () => ({ match, detail: { status: MatchStatus.InProgress } }),
      lockMatchForUpdate: async () => ({ match, detail: { status: MatchStatus.InProgress } }),
      findSession: async () => session,
      findSessionForShare: async () => session,
      findSessionForUpdate: async () => session,
      saveSession: async (entity: Record<string, unknown>) => (session = { id: 3, ...entity }),
      findContracts: async () => contracts,
      findContractsForTeams: async () => contracts,
      findBallAssignment: async () => assignment,
      findBallByIdentifier: async (identifier: string) => ball?.identifier === identifier ? ball : null,
      saveBall: async (entity: Record<string, unknown>) => (ball = { id: 7, ...entity } as typeof ball),
      assignBall: async (matchId: number, ballId: number, assignedAt: Date) => (
        assignment = { id: 1, matchId, ballId, assignedAt, ball }
      ),
      findParticipants: async (matchId: number, playerIds?: number[]) => participants.filter(p =>
        p.matchId === matchId && (playerIds === undefined || playerIds.includes(p.playerId as number))),
      replaceParticipants: async (matchId: number, rows: Array<Record<string, unknown>>) => {
        participants = rows.map(row => ({ ...row, matchId, player: { name: row.playerId === 20 ? 'Ana Perez' : 'Luis Gomez' } }));
      },
      insertPositions: async (rows: Array<Record<string, unknown>>) => rows.map(row => {
        const saved = { ...row, id: positions.length + 1 };
        positions.push(saved);
        return saved;
      }),
    };
    const repository = {
      transaction: (work: (tx: typeof unitOfWork) => Promise<unknown>) => work(unitOfWork),
      findTournament: async (id: number) => (id === 1 ? { id: 1, sportId: 4 } : null),
      findMatch: async () => match,
      findDetail: async () => ({ status: MatchStatus.InProgress }),
      findSession: async () => session,
      findSportNames: async () => ['Futbol'],
      findContracts: async () => contracts,
      findParticipants: async (matchId: number) => participants.filter(p => p.matchId === matchId),
      findBallAssignment: async () => assignment,
      findLatestPositions: async () => {
        const latest = new Map<string, Record<string, unknown>>();
        for (const position of positions) {
          latest.set(`${position.subjectType}:${position.playerId}:${position.teamId}`, position);
        }
        return [...latest.values()];
      },
      findLastPositionId: async () => positions.length,
      findPositions: async (_id: number, filters: { afterId?: number }) =>
        positions.filter(position => (position.id as number) > (filters.afterId ?? 0)),
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [MatchTrackingController],
      providers: [
        MatchTrackingService, MatchTrackingMapper, MatchTrackingEventsService, MatchTrackingSocketService,
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: (key: string) => ({
              MS_SECURITY: 'http://security',
              SECURITY_TIMEOUT_MS: 1000,
              CORS_ORIGINS: [],
            })[key],
          },
        },
        { provide: MatchTrackingRepository, useValue: repository },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('negocio');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    permissionCheck = jest.spyOn(axios, 'post').mockResolvedValue({
      status: 200, data: { allowed: true, userId: '1' },
    } as never);
    await app.listen(0, '127.0.0.1');
    app.get(MatchTrackingSocketService).attach(app.getHttpServer());
    base = `${await app.getUrl()}/negocio/tournaments/1/matches/5/tracking`;
  });

  beforeEach(() => {
    session = null;
    positions = [];
    ball = null;
    assignment = null;
    participants = [];
  });

  afterAll(async () => {
    permissionCheck.mockRestore();
    await app.close();
  });

  const send = (path: string, method: string, body?: unknown) => fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const prepareMatch = async () => {
    const roster = await send('/participants', 'PUT', {
      participants: [{ playerId: 20, teamId: 10 }, { playerId: 21, teamId: 11 }],
    });
    expect(roster.status).toBe(200);
    const assigned = await send('/ball', 'PUT', { identifier: 'BALL-7', name: 'Mikasa' });
    expect(assigned.status).toBe(200);
    return assigned.json();
  };

  it('requires explicit participants and an assigned ball, then preserves the full tracking history', async () => {
    let board = await (await send('', 'GET')).json();
    expect(board.tracking.status).toBe('not_started');
    expect(board.players).toHaveLength(0);
    expect(board.ball).toBeNull();
    expect((await send('/positions', 'POST', { positions: [{ subject: 'ball', x: 1, y: 1 }] })).status).toBe(409);
    expect((await send('', 'POST', {})).status).toBe(409);

    board = await prepareMatch();
    expect(board.players).toHaveLength(2);
    expect(board.ball).toMatchObject({ identifier: 'BALL-7', name: 'Mikasa' });
    expect((await send('', 'POST', {})).status).toBe(201);
    expect((await send('', 'POST', {})).status).toBe(409);

    const recorded = await send('/positions', 'POST', { positions: [
      { subject: 'player', playerId: 20, x: 25, y: 40 }, { subject: 'ball', x: 50, y: 50 },
    ] });
    expect(recorded.status).toBe(201);
    await send('/positions', 'POST', { positions: [{ subject: 'player', playerId: 20, x: 30, y: 45 }] });

    board = await (await send('', 'GET')).json();
    expect(board.players[0].position).toMatchObject({ x: 30, y: 45 });
    expect(board.ball).toMatchObject({ identifier: 'BALL-7', name: 'Mikasa', position: { x: 50, y: 50 } });
    expect((await send('/participants', 'PUT', {
      participants: [{ playerId: 20, teamId: 10 }, { playerId: 21, teamId: 11 }],
    })).status).toBe(409);

    const incremental = await (await send('/positions?afterId=2', 'GET')).json();
    expect(incremental).toHaveLength(1);
    const finished = await send('/finish', 'PATCH');
    expect(finished.status).toBe(200);
    expect((await send('/finish', 'PATCH')).status).toBe(409);
    expect((await send('/positions', 'POST', { positions: [{ subject: 'ball', x: 1, y: 1 }] })).status).toBe(409);

    board = await (await send('', 'GET')).json();
    expect(board.tracking.status).toBe('finished');
    expect(board.players).toHaveLength(2);
    expect(board.ball.position).toMatchObject({ x: 50, y: 50 });
    expect(positions).toHaveLength(3);
  });

  it('rejects invalid lineup, malformed positions and unknown ids', async () => {
    expect((await send('/participants', 'PUT', {
      participants: [{ playerId: 20, teamId: 10 }, { playerId: 999, teamId: 11 }],
    })).status).toBe(409);
    expect((await send('/positions', 'POST', { positions: [{ subject: 'ball', x: 200, y: 1 }] })).status).toBe(400);
    expect((await send('/positions', 'POST', { positions: [{ subject: 'ball', x: 1, y: 1, extra: 1 }] })).status).toBe(400);
    expect((await send('/positions', 'POST', { positions: [{ subject: 'player', x: 1, y: 1 }] })).status).toBe(400);
    expect((await send('/positions?limit=0', 'GET')).status).toBe(400);
    const other = await fetch(base.replace('/tournaments/1/', '/tournaments/9/'));
    expect(other.status).toBe(404);
  });

  it('streams authorized position changes to a WebSocket client', async () => {
    await prepareMatch();
    await send('', 'POST', {});
    const socket = new WebSocket(`${base.replace(/^http/, 'ws')}/stream`);
    const ready = new Promise<void>((resolve, reject) => {
      socket.on('open', () => socket.send(JSON.stringify({ type: 'authenticate', token: 'test-token' })));
      socket.on('message', data => {
        const event = JSON.parse(data.toString());
        if (event.type === 'ready') resolve();
        if (event.type === 'error') reject(new Error(event.message));
      });
      socket.on('error', reject);
    });

    try {
      await ready;
      const positionsEvent = new Promise<Record<string, unknown>>(resolve => {
        socket.on('message', data => {
          const event = JSON.parse(data.toString());
          if (event.type === 'positions') resolve(event);
        });
      });
      await send('/positions', 'POST', { positions: [{ subject: 'ball', x: 12.5, y: 33 }] });
      const event = await positionsEvent;
      expect(event.data).toMatchObject({
        positions: [expect.objectContaining({ subject: 'ball', x: 12.5, y: 33 })],
      });
      expect(permissionCheck).toHaveBeenCalledWith(
        'http://security/api/internal/security/permissions-validation',
        { url: '/negocio/tournaments/1/matches/5/tracking/stream', method: 'GET' },
        expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } }),
      );
    } finally {
      socket.close();
    }
  });
});
