import { BadRequestException, ForbiddenException, NotFoundException, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { jest } from '@jest/globals';
import { QueryFailedError, type Repository } from 'typeorm';
import type { ChatDirectoryClient, ChatRecipient } from './chat-directory.client';
import { ChatLookupLimiter } from './chat-lookup-limiter';
import type { ChatProfilesClient } from './chat-profiles.client';
import type { DirectChatGateway } from './direct-chat.gateway';
import { DirectChatController } from './direct-chat.controller';
import { DirectChatService } from './direct-chat.service';
import { ChatHistoryQueryDto, StartConversationDto } from './dto/direct-chat.dto';
import type { ChatConversation } from './entities/chat-conversation.entity';
import type { ChatMessage } from './entities/chat-message.entity';
import { ChatConversationsRepository } from './repositories/chat-conversations.repository';
import type { ChatMessagesRepository } from './repositories/chat-messages.repository';

const ACTOR = '9007199254740993';
const PEER = '9223372036854775807';
const BEARER = 'Bearer test-session';
const EMAIL = 'ana@example.com';
const date = new Date('2026-12-07T20:00:00.000Z');
const conversation = { id: '9007199254740994', firstUserId: ACTOR, secondUserId: PEER, createdAt: date, updatedAt: date };

const gateway = { publishInbox: jest.fn(async () => undefined) };

function fixture() {
  const directory = { lookup: jest.fn<() => Promise<ChatRecipient | null>>().mockResolvedValue({ userId: PEER, displayName: 'Ana' }),
    names: jest.fn(async () => new Map([[PEER, 'Ana']])),
    photo: jest.fn(async () => ({ type: 'image/png', bytes: Buffer.from('test') })) };
  const profiles = { eligibility: jest.fn(async (ids: string[]) => ids.map(userId => ({
    userId, hincha: userId === ACTOR, jugador: userId === PEER,
  }))) };
  const conversations = {
    inbox: jest.fn(async () => new Map([[conversation.id, {
      messageId: '9007199254740995', senderUserId: PEER, unreadCount: '2', content: 'Último', createdAt: date,
    }]])),
    markRead: jest.fn(async (_id: string, userId: string, _messageId: string) => userId === ACTOR),
    findOrCreate: jest.fn(async () => conversation),
    listForUser: jest.fn(async (userId: string) => [ACTOR, PEER].includes(userId) ? [conversation] : []),
    findForParticipant: jest.fn(async (id: string, userId: string) => id === conversation.id && [ACTOR, PEER].includes(userId) ? conversation : null),
  };
  const messages = { listForParticipant: jest.fn<() => Promise<ChatMessage[]>>().mockResolvedValue([]) };
  const limiter = new ChatLookupLimiter();
  const service = new DirectChatService(directory as unknown as ChatDirectoryClient, profiles as unknown as ChatProfilesClient,
    conversations as unknown as ChatConversationsRepository, messages as unknown as ChatMessagesRepository, limiter, gateway as unknown as DirectChatGateway);
  return { directory, profiles, conversations, messages, limiter, service, controller: new DirectChatController(service) };
}

afterEach(() => jest.restoreAllMocks());

it('allows a Hincha to start with a Jugador and exposes the peer ID, display name and dates', async () => {
  const { controller, directory, profiles, conversations } = fixture();
  const request = { authenticatedUserId: ACTOR, userId: '9', roles: ['Administrador'] };
  await expect(controller.start(request, { email: EMAIL }, BEARER)).resolves.toEqual({
    id: conversation.id, peerUserId: PEER, peerName: 'Ana', createdAt: date.toISOString(), updatedAt: date.toISOString(),
  });
  expect(profiles.eligibility.mock.calls).toEqual([[[ACTOR], BEARER], [[PEER], BEARER]]);
  expect(directory.lookup).toHaveBeenCalledWith(EMAIL, BEARER);
  expect(conversations.findOrCreate).toHaveBeenCalledWith(ACTOR, PEER);
});

it('denies an initiator without Hincha before looking up private directory data', async () => {
  const { service, directory, conversations } = fixture();
  await expect(service.start(PEER, EMAIL, BEARER)).rejects.toBeInstanceOf(ForbiddenException);
  expect(directory.lookup).not.toHaveBeenCalled();
  expect(conversations.findOrCreate).not.toHaveBeenCalled();
});

it('reports missing, disabled or ineligible recipients identically and rejects self-chat', async () => {
  const { service, directory, conversations } = fixture();
  directory.lookup.mockResolvedValueOnce(null).mockResolvedValueOnce({ userId: '30', displayName: 'Sin perfil' })
    .mockResolvedValueOnce({ userId: ACTOR, displayName: 'Mi cuenta' });
  await expect(service.start(ACTOR, EMAIL, BEARER)).rejects.toThrow('Destinatario no disponible');
  await expect(service.start(ACTOR, EMAIL, BEARER)).rejects.toThrow('Destinatario no disponible');
  await expect(service.start(ACTOR, EMAIL, BEARER)).rejects.toBeInstanceOf(BadRequestException);
  expect(conversations.findOrCreate).not.toHaveBeenCalled();
});

it('reuses the same conversation for concurrent requests from both participants', async () => {
  const { limiter, messages } = fixture();
  let saved = false;
  const table = {
    // Simulate both lookups arriving before either write and MySQL enforcing the unique pair.
    findOneBy: jest.fn(async () => null),
    insert: jest.fn(async () => {
      if (saved) throw new QueryFailedError('INSERT', [], Object.assign(new Error(), { code: 'ER_DUP_ENTRY' }));
      saved = true;
    }),
    findOneByOrFail: jest.fn(async () => conversation),
  };
  const directories = { lookup: async (email: string) => ({ userId: email === EMAIL ? PEER : ACTOR, displayName: 'Hincha' }) };
  const profiles = { eligibility: async (ids: string[]) => ids.map(userId => ({ userId, hincha: true, jugador: false })) };
  const service = new DirectChatService(directories as unknown as ChatDirectoryClient, profiles as unknown as ChatProfilesClient,
    new ChatConversationsRepository(table as unknown as Repository<ChatConversation>),
    messages as unknown as ChatMessagesRepository, limiter, gateway as unknown as DirectChatGateway);
  const results = await Promise.all([service.start(ACTOR, EMAIL, BEARER), service.start(PEER, 'otro@example.com', 'Bearer other-session')]);
  expect(results.map(result => [result.id, result.peerUserId])).toEqual([[conversation.id, PEER], [conversation.id, ACTOR]]);
  expect(table.insert.mock.calls).toEqual([
    [{ firstUserId: ACTOR, secondUserId: PEER }], [{ firstUserId: ACTOR, secondUserId: PEER }],
  ]);
});

it('limits lookups by session, normalizes the Bearer scheme and resets the window', async () => {
  const { service, directory } = fixture();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(1000);
  await Promise.all(Array.from({ length: 10 }, () => service.start(ACTOR, EMAIL, BEARER)));
  await expect(service.start(ACTOR, EMAIL, 'bearer test-session')).rejects.toMatchObject({ status: 429 });
  expect(directory.lookup).toHaveBeenCalledTimes(10);
  await expect(service.start(ACTOR, EMAIL, 'Bearer second-session')).resolves.toMatchObject({ id: conversation.id });
  clock.mockReturnValue(61_000);
  await expect(service.start(ACTOR, EMAIL, BEARER)).resolves.toMatchObject({ id: conversation.id });
  expect(directory.lookup).toHaveBeenCalledTimes(12);
});

it('lists only the session user’s conversations and hides foreign or nonexistent histories', async () => {
  const { controller, messages, conversations } = fixture();
  const admin = { authenticatedUserId: '5', roles: ['Administrador'] };
  await expect(controller.list(admin)).resolves.toEqual([]);
  await expect(controller.history(admin, conversation.id, {})).rejects.toBeInstanceOf(NotFoundException);
  await expect(controller.history({ authenticatedUserId: ACTOR }, '999', {})).rejects.toThrow('Conversación no disponible');
  expect(conversations.listForUser).toHaveBeenCalledWith('5');
  expect(messages.listForParticipant).not.toHaveBeenCalled();
});

it('paginates history for the Jugador participant with exact decimal cursors and UTC dates', async () => {
  const { controller, messages } = fixture();
  messages.listForParticipant.mockResolvedValueOnce([
    { id: '9007199254740997', senderUserId: ACTOR, content: 'Hola', clientMessageId: 'internal', createdAt: date } as ChatMessage,
    { id: '9007199254740996', senderUserId: PEER, content: 'Hola', createdAt: date } as ChatMessage,
  ]);
  await expect(controller.history({ authenticatedUserId: PEER }, conversation.id, { beforeId: '9007199254740998', limit: '1' })).resolves.toEqual({
    messages: [{ id: '9007199254740997', senderUserId: ACTOR, content: 'Hola', createdAt: date.toISOString() }],
    nextBeforeId: '9007199254740997',
  });
  expect(messages.listForParticipant).toHaveBeenCalledWith(conversation.id, PEER, '9007199254740998', 2);
  await expect(controller.history({ authenticatedUserId: PEER }, conversation.id, {}))
    .resolves.toEqual({ messages: [], nextBeforeId: null });
  await expect(controller.history({ authenticatedUserId: PEER }, conversation.id, { beforeId: '9223372036854775808' }))
    .rejects.toBeInstanceOf(BadRequestException);
});

it('requires guard identity and rejects client-supplied identities, groups and invalid page sizes', async () => {
  const { controller } = fixture();
  expect(() => controller.list({})).toThrow(UnauthorizedException);
  const pipe = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true });
  const body = (value: unknown) => pipe.transform(value, { type: 'body', metatype: StartConversationDto });
  await expect(body({ email: ` ${EMAIL} ` })).resolves.toMatchObject({ email: EMAIL });
  await expect(body({ email: EMAIL, userId: PEER })).rejects.toBeInstanceOf(BadRequestException);
  await expect(body({ email: EMAIL, users: [ACTOR, PEER] })).rejects.toBeInstanceOf(BadRequestException);
  await expect(pipe.transform({ limit: '101' }, { type: 'query', metatype: ChatHistoryQueryDto })).rejects.toBeInstanceOf(BadRequestException);
});

it('returns scoped inbox metadata with decimal IDs and UTC dates', async () => {
  const { controller, directory } = fixture();
  await expect(controller.list({ authenticatedUserId: ACTOR }, BEARER)).resolves.toMatchObject([{
    peerName: 'Ana', unreadCount: 2, lastMessage: { id: '9007199254740995', createdAt: date.toISOString() },
  }]);
  expect(directory.names).toHaveBeenCalledWith([PEER], BEARER);
});

it('blocks a third party from requesting a photo or advancing a participant cursor', async () => {
  const { controller, directory } = fixture();
  const third = { authenticatedUserId: '5', roles: ['Administrador'] };
  await expect(controller.peerPhoto(third, conversation.id, BEARER)).rejects.toBeInstanceOf(NotFoundException);
  await expect(controller.markRead(third, conversation.id, { messageId: '22' })).rejects.toBeInstanceOf(NotFoundException);
  expect(directory.photo).not.toHaveBeenCalled();
});

it('uses the peer derived from conversation membership and publishes reading only to the reader', async () => {
  const { controller, directory, conversations } = fixture();
  gateway.publishInbox.mockClear();
  const request = { authenticatedUserId: ACTOR, userId: '5' };
  await controller.peerPhoto(request, conversation.id, BEARER);
  await controller.markRead(request, conversation.id, { messageId: '9007199254740996' });
  expect(directory.photo).toHaveBeenCalledWith(PEER, BEARER);
  expect(conversations.markRead).toHaveBeenCalledWith(conversation.id, ACTOR, '9007199254740996');
  expect(gateway.publishInbox).toHaveBeenCalledWith([ACTOR]);
});
