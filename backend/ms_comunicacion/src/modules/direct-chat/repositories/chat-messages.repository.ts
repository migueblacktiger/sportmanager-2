import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { ChatConversation } from '../entities/chat-conversation.entity';
import { ChatMessage } from '../entities/chat-message.entity';
import { exactChatId, parseChatId } from './chat-id';

interface NewMessage {
  conversationId: string;
  senderUserId: string;
  content: string;
  clientMessageId: string;
}

export class ChatClientMessageConflictError extends Error {
  constructor() { super('El identificador de cliente ya se usó con otro contenido'); }
}

@Injectable()
export class ChatMessagesRepository {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(ChatMessage) private readonly messages: Repository<ChatMessage>,
  ) {}

  async append(input: NewMessage): Promise<{ message: ChatMessage; created: boolean } | null> {
    const id = exactChatId(input.conversationId, 'conversationId');
    const sender = exactChatId(input.senderUserId, 'senderUserId');
    if (!input.content.trim() || Buffer.byteLength(input.content, 'utf8') > 65535) {
      throw new RangeError('El mensaje debe contener texto y ocupar hasta 65535 bytes');
    }
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(input.clientMessageId)) {
      throw new RangeError('Identificador de mensaje de cliente inválido');
    }

    return this.dataSource.transaction(async manager => {
      // Serialize writes in this conversation so retries and history have a consistent order.
      const conversation = await manager.findOne(ChatConversation, {
        where: { id }, lock: { mode: 'pessimistic_write' },
      });
      if (!conversation || (conversation.firstUserId !== input.senderUserId && conversation.secondUserId !== input.senderUserId)) {
        return null;
      }

      const key = { conversationId: id, senderUserId: sender, clientMessageId: input.clientMessageId };
      const existing = await manager.findOneBy(ChatMessage, key);
      if (existing) {
        if (existing.content !== input.content) throw new ChatClientMessageConflictError();
        return { message: existing, created: false };
      }

      await manager.insert(ChatMessage, input);
      const message = await manager.findOneByOrFail(ChatMessage, key);
      if (message.createdAt > conversation.updatedAt) {
        await manager.update(ChatConversation, { id }, { updatedAt: message.createdAt });
      }
      return { message, created: true };
    });
  }

  listForParticipant(conversationId: string, userId: string, beforeId?: string, limit = 50): Promise<ChatMessage[]> {
    parseChatId(conversationId);
    parseChatId(userId);
    // The HTTP service reads one extra row to know whether a next page exists.
    if (!Number.isInteger(limit) || limit < 1 || limit > 101) throw new RangeError('Límite de historial inválido');

    const history = this.messages.createQueryBuilder('message')
      .innerJoin('message.conversation', 'conversation')
      .where('message.conversationId = CAST(:conversationId AS SIGNED)', { conversationId })
      .andWhere('(conversation.firstUserId = CAST(:userId AS SIGNED) OR conversation.secondUserId = CAST(:userId AS SIGNED))', { userId })
      .orderBy('message.id', 'DESC')
      .limit(limit);
    if (beforeId !== undefined) {
      parseChatId(beforeId);
      history.andWhere('message.id < CAST(:beforeId AS SIGNED)', { beforeId });
    }
    return history.getMany();
  }
}
