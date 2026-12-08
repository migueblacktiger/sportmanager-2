import { jest } from '@jest/globals';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import { ChatConversation } from '../entities/chat-conversation.entity';
import { ChatMessage } from '../entities/chat-message.entity';
import { ChatConversationsRepository } from './chat-conversations.repository';
import { ChatMessagesRepository } from './chat-messages.repository';

const FIRST = '9007199254740993';
const SECOND = '9223372036854775807';
const conversation = {
  id: '21', firstUserId: FIRST, secondUserId: SECOND,
  createdAt: new Date('2026-12-07T12:00:00.000Z'), updatedAt: new Date('2026-12-07T12:00:00.000Z'),
};
const input = { conversationId: conversation.id, senderUserId: FIRST, clientMessageId: 'retry-1', content: 'Hola' };
const message = { ...input, id: '52', createdAt: new Date('2026-12-07T12:00:01.000Z') };

describe('ChatConversationsRepository', () => {
  const fixture = () => {
    const db = {
      findOneBy: jest.fn<() => Promise<ChatConversation | null>>().mockResolvedValue(null),
      findOneByOrFail: jest.fn<() => Promise<unknown>>().mockResolvedValue(conversation),
      insert: jest.fn<() => Promise<void>>(),
      find: jest.fn<() => Promise<unknown[]>>().mockResolvedValue([conversation]),
    };
    return { db, repository: new ChatConversationsRepository(db as unknown as Repository<ChatConversation>) };
  };

  it('orders decimal IDs precisely and returns the existing conversation after a concurrent insert', async () => {
    const { db, repository } = fixture();
    db.insert.mockRejectedValueOnce(new QueryFailedError('INSERT', [], Object.assign(new Error(), { code: 'ER_DUP_ENTRY' })));
    await expect(repository.findOrCreate(SECOND, FIRST)).resolves.toEqual(conversation);
    expect(db.insert).toHaveBeenCalledWith({ firstUserId: FIRST, secondUserId: SECOND });
    expect(db.findOneByOrFail).toHaveBeenCalledWith({
      firstUserId: expect.objectContaining({ objectLiteralParameters: { firstUserId: FIRST } }),
      secondUserId: expect.objectContaining({ objectLiteralParameters: { secondUserId: SECOND } }),
    });
  });

  it.each([[FIRST, FIRST], ['001', FIRST], [FIRST, '9223372036854775808']])('rejects invalid pairs %s / %s', async (first, second) => {
    const { db, repository } = fixture();
    await expect(repository.findOrCreate(first, second)).rejects.toBeInstanceOf(RangeError);
    expect(db.insert).not.toHaveBeenCalled();
  });

  it('lists chats only where the ID matches either participant', async () => {
    const { db, repository } = fixture();
    await expect(repository.listForUser(FIRST)).resolves.toEqual([conversation]);
    const exact = expect.objectContaining({ objectLiteralParameters: { userId: FIRST } });
    expect(db.find).toHaveBeenCalledWith({
      where: [{ firstUserId: exact }, { secondUserId: exact }], order: { updatedAt: 'DESC', id: 'DESC' },
    });
  });
});

describe('ChatMessagesRepository', () => {
  const fixture = () => {
    const manager = {
      findOne: jest.fn(async () => conversation),
      findOneBy: jest.fn<() => Promise<typeof message | null>>().mockResolvedValue(null),
      findOneByOrFail: jest.fn(async () => message),
      insert: jest.fn(),
      update: jest.fn(),
    };
    const source = { transaction: jest.fn(async (work: (db: typeof manager) => Promise<unknown>) => work(manager)) };
    return { manager, source, repository: new ChatMessagesRepository(source as unknown as DataSource, {} as Repository<ChatMessage>) };
  };

  it('locks the conversation and persists the message and activity date in one transaction', async () => {
    const { manager, source, repository } = fixture();
    await expect(repository.append(input)).resolves.toEqual({ message, created: true });
    expect(source.transaction).toHaveBeenCalledTimes(1);
    expect(manager.findOne).toHaveBeenCalledWith(ChatConversation, expect.objectContaining({ lock: { mode: 'pessimistic_write' } }));
    expect(manager.insert).toHaveBeenCalledWith(ChatMessage, input);
    expect(manager.update).toHaveBeenCalledWith(ChatConversation, expect.anything(), { updatedAt: message.createdAt });
  });

  it('returns the persisted message on retry and rejects reuse with different text', async () => {
    const { manager, repository } = fixture();
    manager.findOneBy.mockResolvedValue(message);
    await expect(repository.append(input)).resolves.toEqual({ message, created: false });
    await expect(repository.append({ ...input, content: 'Otro texto' })).rejects.toThrow('ya se usó');
    expect(manager.insert).not.toHaveBeenCalled();
    expect(manager.update).not.toHaveBeenCalled();
  });

  it('does not insert a message from outside the pair', async () => {
    const { manager, repository } = fixture();
    await expect(repository.append({ ...input, senderUserId: '7' })).resolves.toBeNull();
    expect(manager.insert).not.toHaveBeenCalled();
  });

  it.each(['\t \n', '🏆'.repeat(16384)])('rejects empty or oversized content before opening a transaction', async content => {
    const { source, repository } = fixture();
    await expect(repository.append({ ...input, content })).rejects.toBeInstanceOf(RangeError);
    expect(source.transaction).not.toHaveBeenCalled();
  });
});

it('advances a cursor only within a participant transaction and keeps the highest message id', async () => {
  const query = jest.fn<(sql: string, values: string[]) => Promise<unknown[]>>()
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ id: '9007199254740994' }])
    .mockResolvedValueOnce([]);
  const transaction = async (work: (manager: { query: typeof query }) => Promise<boolean>) => work({ query });
  const repository = new ChatConversationsRepository({ manager: { transaction } } as unknown as Repository<ChatConversation>);
  const conversationId = '9007199254740994';
  const messageId = '9007199254740998';
  await expect(repository.markRead(conversationId, '33', messageId)).resolves.toBe(false);
  expect(query).toHaveBeenCalledTimes(1);
  await expect(repository.markRead(conversationId, FIRST, messageId)).resolves.toBe(true);
  expect(query.mock.calls[1][0]).toContain('m.conversation_id = c.id');
  expect(query.mock.calls[1][1]).toEqual([conversationId, messageId, FIRST]);
  expect(query.mock.calls[2][0]).toContain('GREATEST(last_read_message_id');
  expect(query.mock.calls[2][1]).toEqual([conversationId, FIRST, messageId]);
});
