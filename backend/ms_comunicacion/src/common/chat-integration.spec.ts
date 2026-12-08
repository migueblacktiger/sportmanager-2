import { ForbiddenException, ServiceUnavailableException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { jest } from '@jest/globals';
import { validateChatIntegrationEnvironment } from '../config/environment';
import { ChatDirectoryClient } from '../modules/direct-chat/chat-directory.client';
import { ChatProfilesClient } from '../modules/direct-chat/chat-profiles.client';
import { CommunicationSecurityGuard } from './guards/communication-security.guard';

const ID = '9223372036854775807';
const BEARER = 'Bearer test-session';
const env = {
  MS_SECURITY: 'http://security', MS_NEGOCIO: 'http://negocio', CHAT_INTERNAL_TIMEOUT_MS: 100,
  CHAT_SECURITY_TOKEN: 's'.repeat(43), CHAT_NEGOCIO_TOKEN: 'n'.repeat(43),
};
const config = { getOrThrow: (key: keyof typeof env) => env[key] } as ConfigService;
const makeRequest = (authorization?: string) => ({
  path: '/comunicacion/me/chat/conversations', method: 'GET', headers: { authorization },
  body: { userId: '8' }, authenticatedUserId: undefined as string | undefined,
});
const context = (request: ReturnType<typeof makeRequest>) => ({
  getType: () => 'http', switchToHttp: () => ({ getRequest: () => request }),
} as unknown as ExecutionContext);
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

afterEach(() => jest.restoreAllMocks());

it('validates distinct service credentials, origins and timeout', () => {
  expect(validateChatIntegrationEnvironment(env)).toMatchObject({ MS_SECURITY: 'http://security', CHAT_INTERNAL_TIMEOUT_MS: 100 });
  expect(() => validateChatIntegrationEnvironment({ ...env, CHAT_NEGOCIO_TOKEN: env.CHAT_SECURITY_TOKEN })).toThrow();
  expect(() => validateChatIntegrationEnvironment({ ...env, MS_SECURITY: 'http://secret@security/api' })).toThrow();
});

it('gets the guard identity exclusively from the permission response', async () => {
  const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ allowed: true, userId: ID }));
  const request = makeRequest(BEARER);
  await expect(new CommunicationSecurityGuard(config).canActivate(context(request))).resolves.toBe(true);
  expect(request.authenticatedUserId).toBe(ID);
  expect(fetch).toHaveBeenCalledWith('http://security/api/internal/security/permissions-validation', expect.objectContaining({
    body: JSON.stringify({ url: request.path, method: 'GET' }), redirect: 'error',
    headers: { Authorization: BEARER, 'Content-Type': 'application/json' },
  }));
});

it('denies an unapproved route, an unknown identity and a missing bearer', async () => {
  const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json({ allowed: false }))
    .mockResolvedValueOnce(json({ allowed: true, userId: 25 }));
  const guard = new CommunicationSecurityGuard(config);
  const request = makeRequest(BEARER);
  await expect(guard.canActivate(context(request))).rejects.toBeInstanceOf(ForbiddenException);
  await expect(guard.canActivate(context(request))).rejects.toBeInstanceOf(ServiceUnavailableException);
  await expect(guard.canActivate(context(makeRequest()))).rejects.toBeInstanceOf(UnauthorizedException);
  expect(request.authenticatedUserId).toBeUndefined();
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('sends only a trimmed email, the delegated bearer and the security credential', async () => {
  const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ recipient: { userId: ID, displayName: 'Ana' } }));
  await expect(new ChatDirectoryClient(config).lookup(' ana@example.com ', BEARER))
    .resolves.toEqual({ userId: ID, displayName: 'Ana' });
  expect(fetch).toHaveBeenCalledWith('http://security/api/internal/security/chat/recipients/lookup', expect.objectContaining({
    body: JSON.stringify({ email: 'ana@example.com' }),
    headers: expect.objectContaining({ Authorization: BEARER, 'X-Chat-Service-Token': env.CHAT_SECURITY_TOKEN }),
  }));
});

it('uses the business credential and validates that the directory replies for precisely the requested IDs', async () => {
  const profile = { userId: ID, hincha: true, jugador: false };
  const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json({ profiles: [profile] }))
    .mockResolvedValueOnce(json({ profiles: [{ ...profile, userId: '4' }] }));
  const client = new ChatProfilesClient(config);
  await expect(client.eligibility([ID], BEARER)).resolves.toEqual([profile]);
  expect(fetch).toHaveBeenCalledWith('http://negocio/negocio/internal/chat/profiles/eligibility', expect.objectContaining({
    body: JSON.stringify({ userIds: [ID] }),
    headers: expect.objectContaining({ Authorization: BEARER, 'X-Chat-Service-Token': env.CHAT_NEGOCIO_TOKEN }),
  }));
  await expect(client.eligibility([ID], BEARER)).rejects.toBeInstanceOf(ServiceUnavailableException);
});

it('distinguishes a missing recipient from an unauthorized or unavailable directory', async () => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json({ recipient: null }))
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockRejectedValueOnce(new Error('timeout'));
  const client = new ChatDirectoryClient(config);
  await expect(client.lookup('ana@example.com', BEARER)).resolves.toBeNull();
  await expect(client.lookup('ana@example.com', BEARER)).rejects.toBeInstanceOf(UnauthorizedException);
  await expect(client.lookup('ana@example.com', BEARER)).rejects.toBeInstanceOf(ServiceUnavailableException);
});
