import { BadRequestException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { HTTP_CODE_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import type { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { jest } from '@jest/globals';
import { QueryFailedError, type FindManyOptions, type FindOptionsWhere, type Repository } from 'typeorm';
import type { Hincha } from '../hinchas/entities/hincha.entity';
import type { TeamsService } from '../teams/teams.service';
import type { HinchaTeamFollow } from './entities/hincha-team-follow.entity';
import { HinchaTeamFollowsController } from './hincha-team-follows.controller';
import { HinchaTeamFollowsService } from './hincha-team-follows.service';

jest.unstable_mockModule('axios', () => ({ default: { post: jest.fn(), isAxiosError: jest.fn() } }));
const { default: axios } = await import('axios');
const { SecurityGuard } = await import('../../common/guards/security.guard');

const OWNER = '9223372036854775807';
const OTHER = '9223372036854775806';
const TEAMS = [
  { id: 3, name: 'Equipo A', description: null, active: true },
  { id: 7, name: 'Equipo B', description: null, active: true },
];

function queryError(code: string) {
  return new QueryFailedError('INSERT', [], Object.assign(new Error(code), { code }));
}

function idParameter(condition: unknown): string {
  return (condition as { objectLiteralParameters: { userId: string } }).objectLiteralParameters.userId;
}

function fixture() {
  const rows: { hinchaUserId: string; teamId: number }[] = [];
  const fans = new Set([OWNER, OTHER]);
  const teams = {
    findAll: jest.fn(async () => TEAMS),
    findOne: jest.fn(async (id: number) => {
      const team = TEAMS.find(team => team.id === id);
      if (!team) throw new NotFoundException();
      return team;
    }),
  };
  const hinchas = { existsBy: jest.fn(async (where: FindOptionsWhere<Hincha>) => fans.has(idParameter(where.userId))) };
  const follows = {
    insert: jest.fn(async (row: (typeof rows)[number]) => {
      if (rows.some(value => value.hinchaUserId === row.hinchaUserId && value.teamId === row.teamId)) {
        throw queryError('ER_DUP_ENTRY');
      }
      rows.push(row);
    }),
    find: jest.fn(async (options: FindManyOptions<HinchaTeamFollow>) => {
      const where = options.where as FindOptionsWhere<HinchaTeamFollow>;
      if (where.hinchaUserId) {
        return rows.filter(row => row.hinchaUserId === idParameter(where.hinchaUserId))
          .map(row => ({ ...row, team: TEAMS.find(team => team.id === row.teamId) }));
      }
      return rows.filter(row => row.teamId === where.teamId);
    }),
    delete: jest.fn(async (where: FindOptionsWhere<HinchaTeamFollow>) => {
      const index = rows.findIndex(row => row.hinchaUserId === idParameter(where.hinchaUserId) && row.teamId === where.teamId);
      if (index !== -1) rows.splice(index, 1);
    }),
  };
  const service = new HinchaTeamFollowsService(teams as unknown as TeamsService,
    hinchas as unknown as Repository<Hincha>, follows as unknown as Repository<HinchaTeamFollow>);
  return { rows, fans, teams, hinchas, follows, service };
}

describe('HinchaTeamFollowsService', () => {
  it('lists available teams through the existing team service', async () => {
    const { service, teams } = fixture();
    await expect(service.availableTeams(OWNER)).resolves.toEqual(TEAMS);
    expect(teams.findAll).toHaveBeenCalledTimes(1);
  });

  it('requires a Hincha profile for all self-service operations', async () => {
    const { service, follows, teams } = fixture();
    await expect(service.availableTeams('1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.myTeams('1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.follow('1', 3)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.unfollow('1', 3)).rejects.toBeInstanceOf(ForbiddenException);
    expect(teams.findAll).not.toHaveBeenCalled();
    expect(teams.findOne).not.toHaveBeenCalled();
    expect(follows.find).not.toHaveBeenCalled();
    expect(follows.insert).not.toHaveBeenCalled();
    expect(follows.delete).not.toHaveBeenCalled();
  });

  it('supports multiple teams and followers without duplicating a concurrent insert', async () => {
    const { service, rows } = fixture();
    await Promise.all([service.follow(OWNER, 3), service.follow(OWNER, 3), service.follow(OWNER, 7), service.follow(OTHER, 3)]);
    expect(rows).toHaveLength(3);
    await expect(service.myTeams(OWNER)).resolves.toEqual(TEAMS);
    await expect(service.myTeams(OTHER)).resolves.toEqual([TEAMS[0]]);
    await expect(service.followers(3)).resolves.toEqual([{ hinchaUserId: OWNER }, { hinchaUserId: OTHER }]);
  });

  it('deletes only the pair owned by the authenticated hincha and allows repeated DELETE', async () => {
    const { service, fans } = fixture();
    await service.follow(OWNER, 3);
    await service.follow(OWNER, 7);
    await service.follow(OTHER, 3);
    await service.unfollow(OWNER, 3);
    await service.unfollow(OWNER, 3);
    await expect(service.myTeams(OWNER)).resolves.toEqual([TEAMS[1]]);
    await expect(service.followers(3)).resolves.toEqual([{ hinchaUserId: OTHER }]);
    expect(fans.has(OWNER)).toBe(true);
    await expect(service.availableTeams(OWNER)).resolves.toEqual(TEAMS);
  });

  it('rejects creates and administrative listings for a nonexistent team', async () => {
    const { service, follows } = fixture();
    await expect(service.follow(OWNER, 100)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.followers(100)).rejects.toBeInstanceOf(NotFoundException);
    expect(follows.insert).not.toHaveBeenCalled();
    expect(follows.find).not.toHaveBeenCalled();
  });

  it('reports a team removed between validation and insertion', async () => {
    const { service, teams, follows } = fixture();
    follows.insert.mockRejectedValueOnce(queryError('ER_NO_REFERENCED_ROW_2'));
    teams.findOne.mockResolvedValueOnce(TEAMS[0]).mockRejectedValueOnce(new NotFoundException());
    await expect(service.follow(OWNER, 3)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('propagates unrelated database failures', async () => {
    const { service, follows } = fixture();
    const error = queryError('ER_NO_SUCH_TABLE');
    follows.insert.mockRejectedValueOnce(error);
    await expect(service.follow(OWNER, 3)).rejects.toBe(error);
  });
});

describe('HinchaTeamFollowsController', () => {
  type Request = Parameters<HinchaTeamFollowsController['follow']>[0];

  it('uses only the guard identity and treats PUT and DELETE as no-content operations', async () => {
    const { service, rows } = fixture();
    const controller = new HinchaTeamFollowsController(service);
    const request = { authenticatedUserId: OWNER, body: { userId: OTHER }, query: { userId: OTHER } } as unknown as Request;
    await controller.follow(request, 3);
    expect(rows).toEqual([{ hinchaUserId: OWNER, teamId: 3 }]);
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, controller.follow)).toBe(204);
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, controller.unfollow)).toBe(204);
  });

  it('rejects missing authenticated identity, including on the administrative route', () => {
    const controller = new HinchaTeamFollowsController(fixture().service);
    const request = { body: { userId: OWNER } } as Request;
    expect(() => controller.myTeams(request)).toThrow(UnauthorizedException);
    expect(() => controller.follow(request, 3)).toThrow(UnauthorizedException);
    expect(() => controller.followers(request, 3)).toThrow(UnauthorizedException);
  });

  it.each([0, -3, 1.5, 2147483648])('rejects invalid equipment ID %s', teamId => {
    const controller = new HinchaTeamFollowsController(fixture().service);
    const request = { authenticatedUserId: OWNER } as Request;
    expect(() => controller.follow(request, teamId)).toThrow(BadRequestException);
    expect(() => controller.unfollow(request, teamId)).toThrow(BadRequestException);
    expect(() => controller.followers(request, teamId)).toThrow(BadRequestException);
  });

  it('requires authorization for the exact administrative route before delegating the follower list', async () => {
    const { service, hinchas } = fixture();
    const controller = new HinchaTeamFollowsController(service);
    const path = `/negocio/${Reflect.getMetadata(PATH_METADATA, controller.followers).replace(':teamId', '3')}`;
    const request = { path, method: 'GET', headers: { authorization: 'Bearer token' } } as Request;
    const context = {
      getType: () => 'http', getHandler: () => controller.followers, getClass: () => HinchaTeamFollowsController,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    const config = { getOrThrow: (key: string) => key === 'MS_SECURITY' ? 'http://security' : 1700 } as ConfigService;
    const guard = new SecurityGuard(config, new Reflector());
    const post = jest.mocked(axios.post);
    post.mockResolvedValueOnce({ status: 200, data: { allowed: false } });
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
    expect(post).toHaveBeenCalledWith('http://security/api/internal/security/permissions-validation',
      { url: '/negocio/teams/3/followers', method: 'GET' }, expect.anything());

    post.mockResolvedValueOnce({ status: 200, data: { allowed: true, userId: '1' } });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    await expect(controller.followers(request, 3)).resolves.toEqual([]);
    expect(hinchas.existsBy).not.toHaveBeenCalled();
  });
});
