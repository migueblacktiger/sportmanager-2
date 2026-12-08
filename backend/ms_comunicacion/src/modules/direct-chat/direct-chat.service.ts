import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { isUserId } from '../../common/internal-http';
import { DirectChatGateway } from './direct-chat.gateway';
import { ChatDirectoryClient } from './chat-directory.client';
import { ChatLookupLimiter } from './chat-lookup-limiter';
import { ChatProfilesClient } from './chat-profiles.client';
import { MAX_HISTORY_PAGE_SIZE, type ChatConversationResponse, type ChatHistoryResponse } from './dto/direct-chat.dto';
import type { ChatConversation } from './entities/chat-conversation.entity';
import { ChatConversationsRepository } from './repositories/chat-conversations.repository';
import { ChatMessagesRepository } from './repositories/chat-messages.repository';

@Injectable()
export class DirectChatService {
  constructor(
    private readonly directory: ChatDirectoryClient,
    private readonly profiles: ChatProfilesClient,
    private readonly conversations: ChatConversationsRepository,
    private readonly messages: ChatMessagesRepository,
    private readonly limiter: ChatLookupLimiter,
    private readonly gateway: DirectChatGateway,
  ) {}

  async start(userId: string, email: string, authorization: string): Promise<ChatConversationResponse> {
    this.limiter.consume(authorization);
    const [sender] = await this.profiles.eligibility([userId], authorization);
    if (!sender.hincha) throw new ForbiddenException('Se requiere un perfil Hincha para iniciar una conversación');

    const recipient = await this.directory.lookup(email, authorization);
    if (!recipient) throw new NotFoundException('Destinatario no disponible');
    if (recipient.userId === userId) throw new BadRequestException('No puedes iniciar una conversación contigo mismo');

    const [peer] = await this.profiles.eligibility([recipient.userId], authorization);
    if (!peer.hincha && !peer.jugador) throw new NotFoundException('Destinatario no disponible');

    const conversation = await this.conversations.findOrCreate(userId, recipient.userId);
    await this.gateway.publishInbox([userId, recipient.userId]);
    return { ...this.toConversationResponse(conversation, userId), peerName: recipient.displayName };
  }

  async list(userId: string, authorization?: string): Promise<ChatConversationResponse[]> {
    const conversations = (await this.conversations.listForUser(userId))
      .map(conversation => this.toConversationResponse(conversation, userId));
    if (!conversations.length || !authorization) return conversations;
    const [inbox, names] = await Promise.all([
      this.conversations.inbox(userId),
      this.directory.names(conversations.map(item => item.peerUserId), authorization),
    ]);
    return conversations.map(item => {
      const row = inbox.get(item.id);
      return {
        ...item,
        peerName: names.get(item.peerUserId),
        unreadCount: Number(row?.unreadCount ?? 0),
        lastMessage: row?.messageId ? {
          id: row.messageId, senderUserId: row.senderUserId, content: row.content, createdAt: row.createdAt.toISOString(),
        } : undefined,
      };
    });
  }

  async markRead(userId: string, conversationId: string, messageId: string): Promise<void> {
    if (!isUserId(conversationId) || !isUserId(messageId)) throw new BadRequestException('Identificador inválido');
    if (!await this.conversations.markRead(conversationId, userId, messageId)) {
      throw new NotFoundException('Conversación o mensaje no disponible');
    }
    await this.gateway.publishInbox([userId]);
  }

  async peerPhoto(userId: string, conversationId: string, authorization?: string) {
    if (!isUserId(conversationId)) throw new BadRequestException('Identificador inválido');
    const conversation = await this.conversations.findForParticipant(conversationId, userId);
    if (!conversation) throw new NotFoundException('Conversación no disponible');
    return this.directory.photo(this.toConversationResponse(conversation, userId).peerUserId, authorization);
  }

  async history(userId: string, conversationId: string, beforeId?: string, limit = 50): Promise<ChatHistoryResponse> {
    if (!isUserId(conversationId) || (beforeId !== undefined && !isUserId(beforeId))) {
      throw new BadRequestException('Identificador de conversación o cursor inválido');
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_HISTORY_PAGE_SIZE) {
      throw new BadRequestException('Límite de historial inválido');
    }
    if (!await this.conversations.findForParticipant(conversationId, userId)) {
      throw new NotFoundException('Conversación no disponible');
    }

    const rows = await this.messages.listForParticipant(conversationId, userId, beforeId, limit + 1);
    const messages = rows.slice(0, limit).map(({ id, senderUserId, content, createdAt }) => ({
      id, senderUserId, content, createdAt: createdAt.toISOString(),
    }));
    return { messages, nextBeforeId: rows.length > limit ? messages[messages.length - 1].id : null };
  }

  private toConversationResponse(conversation: ChatConversation, userId: string): ChatConversationResponse {
    return {
      id: conversation.id,
      peerUserId: conversation.firstUserId === userId ? conversation.secondUserId : conversation.firstUserId,
      createdAt: conversation.createdAt.toISOString(),
      updatedAt: conversation.updatedAt.toISOString(),
    };
  }
}
