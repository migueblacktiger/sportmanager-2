import { BadRequestException, ConflictException, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { jest } from '@jest/globals';
import { DataSource, FindOperator, QueryFailedError } from 'typeorm';
import { Hincha } from '../hinchas/entities/hincha.entity';
import { Player } from '../players/entities/player.entity';
import { PlayerMapper } from '../players/mappers/player.mapper';
import { CompleteOwnProfilesDto } from './complete-own-profiles.dto';
import { OwnProfilesController } from './own-profiles.controller';
import { OwnProfilesService } from './own-profiles.service';

const USER_ID = '9223372036854775807';
const PLAYER = { name: 'Ana', identification: 'DOC-1' };

describe('Own profiles', () => {
  type Owner = { userId: FindOperator<string> };
  const ownerId = (owner: Owner) => owner.userId.objectLiteralParameters?.userId;
  const duplicate = () => new QueryFailedError('INSERT INTO players', [],
    Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' }));
  let fans: Set<string>;
  let players: Player[];
  let service: OwnProfilesService;
  let failPlayerInsert: () => void;
  let playerAttempts: number;

  beforeEach(() => {
    fans = new Set();
    players = [];
    playerAttempts = 0;
    failPlayerInsert = () => {};
    const transaction = jest.fn(async (_level: string, work: (manager: unknown) => Promise<unknown>) => {
      const pendingFans = new Set(fans);
      const pendingPlayers = [...players];
      const findPlayer = (_entity: typeof Player, owner: Owner) =>
        pendingPlayers.find(player => player.userId === ownerId(owner)) ?? null;
      const result = await work({
        existsBy: (_entity: typeof Hincha, owner: Owner) => pendingFans.has(ownerId(owner)),
        findOneBy: findPlayer,
        findOneByOrFail: findPlayer,
        insert: (entity: typeof Hincha | typeof Player, row: Hincha | Player) => {
          if (entity === Hincha) {
            pendingFans.add(row.userId!);
            return;
          }
          playerAttempts++;
          failPlayerInsert();
          pendingPlayers.push(Object.assign(new Player(), row, { id: pendingPlayers.length + 1, active: true }));
        },
      });
      fans = pendingFans;
      players = pendingPlayers;
      return result;
    });
    service = new OwnProfilesService({ transaction } as unknown as DataSource, new PlayerMapper());
  });

  it.each([
    [{ hincha: true }, true, null],
    [{ jugador: PLAYER }, false, 'Ana'],
    [{ hincha: true, jugador: PLAYER }, true, 'Ana'],
  ] as const)('completes and reads the selected profiles %j', async (input, expectedFan, expectedName) => {
    const result = await service.complete(USER_ID, input);
    expect(result.hincha).toBe(expectedFan);
    expect(result.jugador?.name ?? null).toBe(expectedName);
    expect(await service.get(USER_ID)).toEqual(result);
    expect(await service.get('9223372036854775806')).toEqual({ hincha: false, jugador: null });
  });

  it.each([
    [{ hincha: true }, { jugador: PLAYER }],
    [{ jugador: PLAYER }, { hincha: true }],
  ] as const)('preserves each profile when completing the other and repeats without writes', async (first, second) => {
    await service.complete(USER_ID, first);
    const both = await service.complete(USER_ID, second);
    expect(both).toMatchObject({ hincha: true, jugador: { id: 1, name: 'Ana' } });
    await expect(service.complete(USER_ID, { ...first, ...second })).resolves.toEqual(both);
    await expect(service.complete(USER_ID, { hincha: false, jugador: { name: 'Otro nombre' } })).resolves.toEqual(both);
    expect(fans.size).toBe(1);
    expect(playerAttempts).toBe(1);
  });

  it('rolls back the fan when the player insert conflicts with a historical identification', async () => {
    const historical = Object.assign(new Player(), PLAYER, { id: 9, userId: null });
    players.push(historical);
    failPlayerInsert = () => { throw duplicate(); };
    await expect(service.complete(USER_ID, { hincha: true, jugador: PLAYER })).rejects.toBeInstanceOf(ConflictException);
    expect(players).toEqual([historical]);
    expect(historical.userId).toBeNull();
    await expect(service.get(USER_ID)).resolves.toEqual({ hincha: false, jugador: null });
  });

  it('returns the linked player after a concurrent insert wins', async () => {
    failPlayerInsert = () => {
      players.push(Object.assign(new Player(), PLAYER, { id: 9, userId: USER_ID, active: true }));
      throw duplicate();
    };
    await expect(service.complete(USER_ID, { jugador: PLAYER })).resolves.toMatchObject({ jugador: { id: 9 } });
    expect(playerAttempts).toBe(1);
    expect(players).toHaveLength(1);
  });

  it('rejects an empty selection without losing existing profiles', async () => {
    await service.complete(USER_ID, { hincha: true });
    await expect(service.complete(USER_ID, { hincha: false })).rejects.toBeInstanceOf(BadRequestException);
    expect(fans.has(USER_ID)).toBe(true);
  });
});

describe('Own profiles request boundary', () => {
  const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
  const validate = (body: unknown) => pipe.transform(body, { type: 'body', metatype: CompleteOwnProfilesDto });

  it('requires authenticated context for both operations', () => {
    const get = jest.fn();
    const complete = jest.fn();
    const controller = new OwnProfilesController({ get, complete } as unknown as OwnProfilesService);
    const request = { body: { userId: USER_ID } } as Parameters<OwnProfilesController['get']>[0];
    expect(() => controller.get(request)).toThrow(UnauthorizedException);
    expect(() => controller.complete(request, { hincha: true })).toThrow(UnauthorizedException);
    expect(get).not.toHaveBeenCalled();
    expect(complete).not.toHaveBeenCalled();
  });

  it.each([
    { hincha: true, userId: USER_ID }, { jugador: { ...PLAYER, userId: USER_ID } },
    { jugador: { ...PLAYER, id: 9 } }, { jugador: { name: ' ' } },
    { jugador: [] }, { jugador: null }, { hincha: 'true' },
  ])('rejects untrusted identity or invalid profile data %j', async body => {
    await expect(validate(body)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('passes the exact authenticated ID to both operations', async () => {
    const get = jest.fn();
    const complete = jest.fn();
    const controller = new OwnProfilesController({ get, complete } as unknown as OwnProfilesService);
    const request = { authenticatedUserId: USER_ID } as Parameters<OwnProfilesController['get']>[0];
    const input = await validate({ hincha: true, jugador: PLAYER });
    controller.get(request);
    controller.complete(request, input);
    expect(get).toHaveBeenCalledWith(USER_ID);
    expect(complete).toHaveBeenCalledWith(USER_ID, input);
  });
});
