import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { ChatConversation } from '../entities/chat-conversation.entity';
import { exactChatId, parseChatId } from './chat-id';

@Injectable()
export class ChatConversationsRepository {
  constructor(@InjectRepository(ChatConversation) private readonly conversations: Repository<ChatConversation>) {}

  async findOrCreate(userId: string, peerId: string): Promise<ChatConversation> {
    const user = parseChatId(userId);
    const peer = parseChatId(peerId);
    if (user === peer) throw new RangeError('Una conversación requiere dos participantes distintos');
    const [firstUserId, secondUserId] = user < peer ? [userId, peerId] : [peerId, userId];
    const pair = {
      firstUserId: exactChatId(firstUserId, 'firstUserId'),
      secondUserId: exactChatId(secondUserId, 'secondUserId'),
    };
    const existing = await this.conversations.findOneBy(pair);
    if (existing) return existing;

    try {
      await this.conversations.insert({ firstUserId, secondUserId });
    } catch (error: unknown) {
      if (!(error instanceof QueryFailedError) || error.driverError?.code !== 'ER_DUP_ENTRY') throw error;
    }
    return this.conversations.findOneByOrFail(pair);
  }

  async inbox(userId: string): Promise<Map<string, InboxRow>> {
    parseChatId(userId);
    const rows: InboxRow[] = await this.conversations.query(`
      SELECT CAST(c.id AS CHAR) AS conversationId, CAST(latest.id AS CHAR) AS messageId,
             CAST(latest.sender_user_id AS CHAR) AS senderUserId, latest.content, latest.created_at AS createdAt,
             (SELECT COUNT(*) FROM chat_messages m WHERE m.conversation_id = c.id
               AND m.sender_user_id <> CAST(? AS SIGNED)
               AND m.id > COALESCE(rc.last_read_message_id, 0)) AS unreadCount
      FROM chat_conversations c
      LEFT JOIN chat_read_cursors rc ON rc.conversation_id = c.id AND rc.user_id = CAST(? AS SIGNED)
      LEFT JOIN chat_messages latest ON latest.id = (
        SELECT m.id FROM chat_messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1
      )
      WHERE CAST(? AS SIGNED) IN (c.first_user_id, c.second_user_id)
    `, [userId, userId, userId]);
    return new Map(rows.map(row => [row.conversationId, row]));
  }

  async markRead(conversationId: string, userId: string, messageId: string): Promise<boolean> {
    return this.conversations.manager.transaction(async manager => {
      const rows = await manager.query(`
        SELECT c.id FROM chat_conversations c JOIN chat_messages m ON m.conversation_id = c.id
        WHERE c.id = CAST(? AS SIGNED) AND m.id = CAST(? AS SIGNED)
          AND CAST(? AS SIGNED) IN (c.first_user_id, c.second_user_id)
        FOR UPDATE
      `, [conversationId, messageId, userId]);
      if (!rows.length) return false;
      await manager.query(`
        INSERT INTO chat_read_cursors (conversation_id, user_id, last_read_message_id)
        VALUES (CAST(? AS SIGNED), CAST(? AS SIGNED), CAST(? AS SIGNED))
        ON DUPLICATE KEY UPDATE last_read_message_id = GREATEST(last_read_message_id, VALUES(last_read_message_id))
      `, [conversationId, userId, messageId]);
      return true;
    });
  }

  listForUser(userId: string): Promise<ChatConversation[]> {
    const id = exactChatId(userId, 'userId');
    return this.conversations.find({
      where: [{ firstUserId: id }, { secondUserId: id }],
      order: { updatedAt: 'DESC', id: 'DESC' },
    });
  }

  findForParticipant(conversationId: string, userId: string): Promise<ChatConversation | null> {
    const id = exactChatId(conversationId, 'conversationId');
    const participant = exactChatId(userId, 'userId');
    return this.conversations.findOne({
      where: [{ id, firstUserId: participant }, { id, secondUserId: participant }],
    });
  }
}

interface InboxRow {
  conversationId: string;
  messageId: string | null;
  senderUserId: string;
  content: string;
  createdAt: Date;
  unreadCount: string | number;
}
