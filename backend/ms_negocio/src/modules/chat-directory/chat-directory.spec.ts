import { BadRequestException, ForbiddenException, ServiceUnavailableException, UnauthorizedException, type ExecutionContext, ValidationPipe } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import type { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { jest } from '@jest/globals';
import type { Repository } from 'typeorm';
import type { Hincha } from '../hinchas/entities/hincha.entity';
import type { Player } from '../players/entities/player.entity';
import { ChatDirectoryService } from './chat-directory.service';

jest.unstable_mockModule('axios', () => ({ default: { get: jest.fn(), isAxiosError: jest.fn() } }));
const { default: axios } = await import('axios');
const { ChatDirectoryGuard, CHAT_PROFILE_PATH } = await import('./chat-directory.guard');
const { ChatDirectoryController, ChatEligibilityRequestDto } = await import('./chat-directory.controller');
const { SecurityGuard } = await import('../../common/guards/security.guard');

const TOKEN = 'n'.repeat(43);
const ID = '9223372036854775807';
const env = { CHAT_NEGOCIO_TOKEN: TOKEN, MS_SECURITY: 'http://security', SECURITY_TIMEOUT_MS: 50 };
const config = { get: (key: keyof typeof env) => env[key], getOrThrow: (key: keyof typeof env) => env[key] } as ConfigService;
const makeContext = (token?: string, authorization?: string) => ({
  getType: () => 'http', getHandler: () => ChatDirectoryController.prototype.eligibility, getClass: () => ChatDirectoryController,
  switchToHttp: () => ({ getRequest: () => ({ method: 'POST', path: CHAT_PROFILE_PATH, headers: { 'x-chat-service-token': token, authorization } }) }),
} as unknown as ExecutionContext);

beforeEach(() => jest.resetAllMocks());

it('requires both credentials, while the exact route bypasses user permission lookup only with its route guard', async () => {
  const guards = Reflect.getMetadata(GUARDS_METADATA, ChatDirectoryController.prototype.eligibility);
  expect(guards).toContain(ChatDirectoryGuard);
  const global = new SecurityGuard(config, new Reflector());
  await expect(global.canActivate(makeContext(TOKEN, 'Bearer valid'))).resolves.toBe(true);
  const guard = new ChatDirectoryGuard(config);
  await expect(guard.canActivate(makeContext('wrong', 'Bearer valid'))).rejects.toBeInstanceOf(ForbiddenException);
  await expect(guard.canActivate(makeContext(TOKEN))).rejects.toBeInstanceOf(UnauthorizedException);
  expect(axios.get).not.toHaveBeenCalled();
  jest.mocked(axios.get).mockResolvedValue({ status: 200, data: { user: { id: 25 } } });
  await expect(guard.canActivate(makeContext(TOKEN, 'Bearer valid'))).resolves.toBe(true);
  expect(axios.get).toHaveBeenCalledWith('http://security/api/auth/me', {
    headers: { Authorization: 'Bearer valid' }, timeout: 50, maxRedirects: 0,
  });
});

it.each([[401, UnauthorizedException], [403, ForbiddenException], [500, ServiceUnavailableException]])(
  'rejects unsuccessful delegated validation %s', async (status, exception) => {
    jest.mocked(axios.isAxiosError).mockReturnValue(true);
    jest.mocked(axios.get).mockRejectedValue({ response: { status } });
    await expect(new ChatDirectoryGuard(config).canActivate(makeContext(TOKEN, 'Bearer invalid'))).rejects.toBeInstanceOf(exception);
  },
);

it('returns only the profile flags bound to the exact decimal IDs', async () => {
  const hinchas = { existsBy: jest.fn<() => Promise<boolean>>().mockResolvedValueOnce(true).mockResolvedValueOnce(false) };
  const players = { existsBy: jest.fn<() => Promise<boolean>>().mockResolvedValueOnce(true).mockResolvedValueOnce(false) };
  const service = new ChatDirectoryService(hinchas as unknown as Repository<Hincha>, players as unknown as Repository<Player>);
  await expect(new ChatDirectoryController(service).eligibility({ userIds: [ID, '25'] })).resolves.toEqual({ profiles: [
    { userId: ID, hincha: true, jugador: true }, { userId: '25', hincha: false, jugador: false },
  ] });
  expect(hinchas.existsBy).toHaveBeenCalledWith({ userId: expect.objectContaining({ objectLiteralParameters: { userId: ID } }) });
  await expect(service.eligibility(['9223372036854775808'])).rejects.toBeInstanceOf(BadRequestException);
  expect(players.existsBy).toHaveBeenCalledTimes(2);
});

it.each([{ userIds: [] }, { userIds: ['1', '1'] }, { userIds: [25] }, { userIds: ['1', '2', '3'] }])('rejects invalid lookup batches %j', async request => {
  const pipe = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true });
  await expect(pipe.transform(request, { type: 'body', metatype: ChatEligibilityRequestDto })).rejects.toBeInstanceOf(BadRequestException);
});
