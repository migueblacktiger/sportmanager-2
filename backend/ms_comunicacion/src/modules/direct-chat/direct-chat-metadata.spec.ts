import { jest } from '@jest/globals';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../../config/environment';
import { CreateDirectChat1797033600000 } from '../../migrations/1797033600000-CreateDirectChat';
import { ChatConversation } from './entities/chat-conversation.entity';
import { ChatMessage } from './entities/chat-message.entity';
import { ChatMessagesRepository } from './repositories/chat-messages.repository';

class MetadataDataSource extends DataSource {
  prepareMetadata(): Promise<void> { return this.buildMetadatas(); }
}

const environment = validateEnvironment({ DB_USERNAME: 'test', DB_PASSWORD: 'test' });
const source = new MetadataDataSource({
  type: 'mysql',
  database: String(environment.DB_DATABASE),
  entities: [ChatConversation, ChatMessage],
  migrations: [CreateDirectChat1797033600000],
});

beforeAll(() => source.prepareMetadata());

it('defaults to port 3002 and an independent database', () => {
  expect(environment.PORT).toBe(3002);
  expect(environment.DB_DATABASE).toBe('sportmanager_comunicacion_db');
  expect(source.migrations.map(migration => migration.name)).toEqual(['CreateDirectChat1797033600000']);
});

it('declares ordered pairs and indexed, idempotent messages with only a local foreign key', () => {
  const conversation = source.getMetadata(ChatConversation);
  const message = source.getMetadata(ChatMessage);
  expect(conversation.columns.filter(column => ['id', 'firstUserId', 'secondUserId'].includes(column.propertyName))
    .map(column => column.type)).toEqual(['bigint', 'bigint', 'bigint']);
  expect(conversation.checks.map(check => check.expression)).toContain('`first_user_id` > 0 AND `first_user_id` < `second_user_id`');
  expect(conversation.indices).toEqual(expect.arrayContaining([expect.objectContaining({
    name: 'UQ_chat_conversations_participants', isUnique: true,
  })]));
  expect(conversation.foreignKeys).toEqual([]);
  expect(message.foreignKeys.map(key => [key.referencedEntityMetadata.tableName, key.onDelete]))
    .toEqual([['chat_conversations', 'RESTRICT']]);
  expect(message.indices.map(index => [index.name, index.isUnique, index.columns.map(column => column.propertyName)]))
    .toEqual(expect.arrayContaining([
      ['UQ_chat_messages_client_id', true, ['conversationId', 'senderUserId', 'clientMessageId']],
      ['IDX_chat_messages_history', false, ['conversationId', 'id']],
    ]));
  const defaultTimestamp = message.findColumnWithPropertyName('createdAt')?.default as () => string;
  expect(defaultTimestamp()).toBe('(UTC_TIMESTAMP(3))');
});

it('generates a participant-scoped cursor query with exact BIGINT bindings', async () => {
  const messages = source.getRepository(ChatMessage);
  const builder = messages.createQueryBuilder('message');
  jest.spyOn(messages, 'createQueryBuilder').mockReturnValue(builder);
  jest.spyOn(builder, 'getMany').mockResolvedValue([]);
  const repository = new ChatMessagesRepository(source, messages);
  await expect(repository.listForParticipant('9007199254740993', '9223372036854775807', '9007199254740994', 20))
    .resolves.toEqual([]);
  const [sql, params] = builder.getQueryAndParameters();
  expect(sql).toContain('`message`.`conversation_id` = CAST(? AS SIGNED)');
  expect(sql).toContain('(`conversation`.`first_user_id` = CAST(? AS SIGNED) OR `conversation`.`second_user_id` = CAST(? AS SIGNED))');
  expect(sql).toContain('`message`.`id` < CAST(? AS SIGNED)');
  expect(sql).toMatch(/ORDER BY `message`\.`id` DESC LIMIT 20/);
  expect(params).toEqual(['9007199254740993', '9223372036854775807', '9223372036854775807', '9007199254740994']);
});
