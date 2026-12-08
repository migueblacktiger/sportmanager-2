import { Module, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import { jest } from '@jest/globals';
import { io, type Socket } from 'socket.io-client';
import { COMMUNICATION_HTTP_METHODS } from '../../config/environment';
import { CommunicationSecurityGuard } from '../../common/guards/communication-security.guard';
import { ChatDirectoryClient } from './chat-directory.client';
import { ChatSocketGuard } from './chat-socket.guard';
import { ChatSocketIoAdapter } from './chat-socket-io.adapter';
import { ChatSocketTicketController } from './chat-socket-ticket.controller';
import { CHAT_SOCKET_TICKET_PATH, ChatSocketTicketService } from './chat-socket-ticket.service';
import { DirectChatGateway } from './direct-chat.gateway';
import { ChatConversationsRepository } from './repositories/chat-conversations.repository';
import { ChatClientMessageConflictError, ChatMessagesRepository } from './repositories/chat-messages.repository';

const ORIGIN = 'http://localhost:4200';
const PATH = '/comunicacion/socket.io';
const FIRST = '9007199254740993';
const SECOND = '9223372036854775807';
const THIRD = '17';
const CONVERSATION = '9007199254740994';
const BODY = { conversationId: CONVERSATION, clientMessageId: 'message-1', content: 'Hola' };
const nativeFetch = globalThis.fetch;

type PendingMessage = typeof BODY & { senderUserId: string };
type StoredMessage = PendingMessage & { id: string; createdAt: Date };
type Ack = { ok: boolean; created?: boolean; message?: { senderUserId: string }; error?: { statusCode: number } };

const config: Record<string, string | number> = {
  MS_SECURITY: 'http://security.test', CHAT_SECURITY_TOKEN: 's'.repeat(43), CHAT_INTERNAL_TIMEOUT_MS: 1000,
  CHAT_SOCKET_TICKET_TTL_MS: 5000, CHAT_SOCKET_REVALIDATE_MS: 100,
};
const sessions = new Map<string, string>();
const unavailable = new Set<string>();
const withoutPermission = new Set<string>();
const rows = new Map<string, StoredMessage>();
let beforeCommit: (() => Promise<void>) | undefined;

const append = jest.fn(async (input: PendingMessage) => {
  const key = `${input.senderUserId}:${input.clientMessageId}`;
  const previous = rows.get(key);
  if (previous) {
    if (previous.content !== input.content) throw new ChatClientMessageConflictError();
    return { message: previous, created: false };
  }
  await beforeCommit?.();
  const message = { ...input, id: String(rows.size + 1), createdAt: new Date('2026-12-07T12:45:00.000Z') };
  rows.set(key, message);
  return { message, created: true };
});

@Module({
  controllers: [ChatSocketTicketController],
  providers: [
    DirectChatGateway, ChatSocketTicketService, ChatSocketGuard, ChatDirectoryClient,
    { provide: APP_GUARD, useClass: CommunicationSecurityGuard },
    { provide: ConfigService, useValue: { getOrThrow: (key: string) => config[key] } },
    { provide: ChatMessagesRepository, useValue: { append } },
    { provide: ChatConversationsRepository, useValue: {
      findForParticipant: async (id: string, userId: string) => id === CONVERSATION && [FIRST, SECOND].includes(userId)
        ? { id, firstUserId: FIRST, secondUserId: SECOND } : null,
    } },
  ],
})
class SocketTestModule {}

describe('Direct chat over real Socket.IO connections', () => {
  let app: INestApplication;
  let baseUrl: string;
  const clients = new Set<Socket>();

  beforeAll(async () => {
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, options) => {
      const headers = new Headers(options?.headers);
      const userId = sessions.get(headers.get('authorization') ?? '');
      if (!userId) return new Response(null, { status: 401 });
      if (String(input).endsWith('/permissions-validation')) {
        const check = JSON.parse(String(options?.body));
        return Response.json(check.url === CHAT_SOCKET_TICKET_PATH && check.method === 'POST' && !withoutPermission.has(userId)
          ? { allowed: true, userId } : { allowed: false });
      }
      if (String(input).endsWith('/chat/accounts/status') && headers.get('x-chat-service-token') === config.CHAT_SECURITY_TOKEN) {
        if (unavailable.has(userId)) return new Response(null, { status: 401 });
        const target = JSON.parse(String(options?.body)).userId;
        return Response.json({ available: [FIRST, SECOND, THIRD].includes(target) && !unavailable.has(target) });
      }
      return new Response(null, { status: 503 });
    });
    app = await NestFactory.create(SocketTestModule, { logger: false });
    app.setGlobalPrefix('comunicacion');
    app.enableCors({ origin: [ORIGIN], methods: COMMUNICATION_HTTP_METHODS, allowedHeaders: ['Content-Type', 'Authorization'] });
    app.useWebSocketAdapter(new ChatSocketIoAdapter(app, [ORIGIN]));
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
  });

  beforeEach(() => {
    sessions.clear();
    sessions.set('Bearer first', FIRST).set('Bearer second', SECOND).set('Bearer third-admin', THIRD);
    unavailable.clear();
    withoutPermission.clear();
    rows.clear();
    append.mockClear();
    beforeCommit = undefined;
    config.CHAT_SOCKET_TICKET_TTL_MS = 5000;
  });

  afterEach(() => {
    for (const client of clients) client.disconnect();
    clients.clear();
  });

  afterAll(async () => {
    await app?.close();
    jest.restoreAllMocks();
  });

  async function ticket(authorization: string): Promise<string> {
    const response = await nativeFetch(`${baseUrl}${CHAT_SOCKET_TICKET_PATH}`, { method: 'POST', headers: { Authorization: authorization } });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = await response.json() as { ticket: string; expiresAt: string };
    expect(Object.keys(body).sort()).toEqual(['expiresAt', 'ticket']);
    return body.ticket;
  }

  function connect(value: string, origin = ORIGIN): Promise<Socket> {
    const client = io(baseUrl, {
      path: PATH, transports: ['websocket'], reconnection: false, forceNew: true,
      extraHeaders: { Origin: origin }, auth: { ticket: value, userId: THIRD },
    });
    clients.add(client);
    return new Promise((resolve, reject) => {
      client.once('connect', () => resolve(client));
      client.once('connect_error', reject);
    });
  }

  function send(client: Socket, body: unknown = BODY): Promise<Ack> {
    return client.timeout(2500).emitWithAck('chat:send', body) as Promise<Ack>;
  }

  it('allows the browser preflight for marking a conversation read', async () => {
    const response = await nativeFetch(baseUrl + '/comunicacion/me/chat/conversations/' + CONVERSATION + '/read', {
      method: 'OPTIONS',
      headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'PUT',
        'Access-Control-Request-Headers': 'authorization,content-type' },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(response.headers.get('access-control-allow-methods')?.split(',')).toContain('PUT');
  });

  it('emits to the two participants only after commit and never emits an idempotent retry', async () => {
    const [sender, peer, third] = await Promise.all(['first', 'second', 'third-admin'].map(async session => connect(await ticket(`Bearer ${session}`))));
    let release!: () => void;
    let writing!: () => void;
    const entered = new Promise<void>(resolve => { writing = resolve; });
    beforeCommit = () => new Promise<void>(resolve => { release = resolve; writing(); });
    const received = jest.fn();
    const senderEvents = jest.fn();
    const outsiders = jest.fn();
    const delivered = new Promise(resolve => peer.once('chat:message', resolve));
    peer.on('chat:message', received);
    sender.on('chat:message', senderEvents);
    third.on('chat:message', outsiders);

    const sending = send(sender);
    await entered;
    expect(rows.size).toBe(0);
    expect(received).not.toHaveBeenCalled();
    release();
    expect(await sending).toMatchObject({ ok: true, created: true, message: { senderUserId: FIRST } });
    expect(await delivered).toEqual({ id: '1', conversationId: CONVERSATION, senderUserId: FIRST, content: 'Hola', createdAt: '2026-12-07T12:45:00.000Z' });
    expect(rows.size).toBe(1);
    await expect(send(sender)).resolves.toMatchObject({ ok: true, created: false });
    await expect(send(sender, { ...BODY, content: 'Texto distinto' })).resolves.toMatchObject({ ok: false, error: { statusCode: 409 } });
    await expect(send(third)).resolves.toMatchObject({ ok: false, error: { statusCode: 404 } });
    expect(rows.size).toBe(1);
    expect(received).toHaveBeenCalledTimes(1);
    expect(senderEvents).toHaveBeenCalledTimes(1);
    expect(outsiders).not.toHaveBeenCalled();
  });

  it('invalidates the inbox only for intended sessions without broadcasting a read receipt', async () => {
    const [reader, peer, outsider] = await Promise.all(['first', 'second', 'third-admin']
      .map(async session => connect(await ticket('Bearer ' + session))));
    const peerEvents = jest.fn();
    const outsiderEvents = jest.fn();
    peer.on('chat:inbox', peerEvents);
    outsider.on('chat:inbox', outsiderEvents);

    const gateway = app.get(DirectChatGateway);
    const refreshed = new Promise(resolve => reader.once('chat:inbox', resolve));
    await gateway.publishInbox([FIRST]);
    await expect(refreshed).resolves.toBeUndefined();
    expect(peerEvents).not.toHaveBeenCalled();
    expect(outsiderEvents).not.toHaveBeenCalled();

    const peerRefreshed = new Promise(resolve => peer.once('chat:inbox', resolve));
    await gateway.publishInbox([FIRST, SECOND]);
    await expect(peerRefreshed).resolves.toBeUndefined();
    expect(peerEvents).toHaveBeenCalledTimes(1);
    expect(outsiderEvents).not.toHaveBeenCalled();
  });

  it('rejects invalid, reused and expired tickets, unapproved origins and polling', async () => {
    await expect(connect('invalid')).rejects.toMatchObject({ data: { statusCode: 401 } });
    const valid = await ticket('Bearer first');
    await expect(connect(valid, 'http://other.test')).rejects.toBeDefined();
    await expect(connect(valid)).resolves.toBeDefined();
    await expect(connect(valid)).rejects.toMatchObject({ data: { statusCode: 401 } });
    config.CHAT_SOCKET_TICKET_TTL_MS = 25;
    const expired = await ticket('Bearer first');
    await new Promise(resolve => setTimeout(resolve, 50));
    await expect(connect(expired)).rejects.toMatchObject({ data: { statusCode: 401 } });
    const poll = await nativeFetch(`${baseUrl}${PATH}/?EIO=4&transport=polling`, { headers: { Origin: ORIGIN } });
    expect(poll.status).toBe(400);
    expect(await (await nativeFetch(`${baseUrl}${CHAT_SOCKET_TICKET_PATH}`, { method: 'POST' })).json())
      .toMatchObject({ statusCode: 401 });
  });

  it('disconnects an idle revoked receiver and still persists for their available account', async () => {
    const sender = await connect(await ticket('Bearer first'));
    const peer = await connect(await ticket('Bearer second'));
    const received = jest.fn();
    peer.on('chat:message', received);
    const disconnected = new Promise(resolve => peer.once('disconnect', resolve));
    sessions.delete('Bearer second');
    await expect(disconnected).resolves.toBe('io server disconnect');
    await expect(send(sender)).resolves.toMatchObject({ ok: true, created: true });
    expect(rows.size).toBe(1);
    expect(received).not.toHaveBeenCalled();
  });

  it('validates the current sending permission and rejects sends to an unavailable account', async () => {
    const sender = await connect(await ticket('Bearer first'));
    unavailable.add(SECOND);
    await expect(send(sender)).resolves.toMatchObject({ ok: false, error: { statusCode: 404 } });
    expect(append).not.toHaveBeenCalled();
    const disconnected = new Promise(resolve => sender.once('disconnect', resolve));
    withoutPermission.add(FIRST);
    sender.emit('chat:send', BODY);
    await expect(disconnected).resolves.toBe('io server disconnect');
    expect(append).not.toHaveBeenCalled();
  });

  it.each([' \n\t ', '🏆'.repeat(1025)])('rejects invalid message text before calling persistence', async content => {
    const sender = await connect(await ticket('Bearer first'));
    await expect(send(sender, { ...BODY, content })).resolves.toMatchObject({ ok: false, error: { statusCode: 400 } });
    await expect(send(sender, { ...BODY, senderUserId: THIRD })).resolves.toMatchObject({ ok: false, error: { statusCode: 400 } });
    expect(append).not.toHaveBeenCalled();
  });
});
