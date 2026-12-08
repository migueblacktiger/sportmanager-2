import {
  BadRequestException, ConflictException, HttpException, NotFoundException, ServiceUnavailableException, SetMetadata,
  UnauthorizedException, type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway, type OnGatewayInit, type OnGatewayConnection, type OnGatewayDisconnect } from '@nestjs/websockets';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { Server, Socket } from 'socket.io';
import { CHAT_SOCKET_AUTHORIZATION } from '../../common/guards/communication-security.guard';
import { isJsonObject, isUserId } from '../../common/internal-http';
import { ChatDirectoryClient } from './chat-directory.client';
import { ChatSocketGuard } from './chat-socket.guard';
import { MAX_CHAT_MESSAGE_BYTES, SendChatMessageDto, type LiveChatMessage } from './dto/send-chat-message.dto';
import { ChatConversationsRepository } from './repositories/chat-conversations.repository';
import { ChatClientMessageConflictError, ChatMessagesRepository } from './repositories/chat-messages.repository';

type Failure = { statusCode: number; message: string };
type SendAck = { ok: true; created: boolean; message: LiveChatMessage } | { ok: false; error: Failure };

@WebSocketGateway()
export class DirectChatGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy {
  private server?: Server;
  private timer?: NodeJS.Timeout;
  private revalidating = false;

  constructor(
    private readonly config: ConfigService,
    private readonly guard: ChatSocketGuard,
    private readonly directory: ChatDirectoryClient,
    private readonly conversations: ChatConversationsRepository,
    private readonly messages: ChatMessagesRepository,
  ) {}

  afterInit(server: Server): void {
    this.server = server;
    server.use(async (socket, next) => {
      try {
        socket.data.chatUserId = await this.guard.authenticate(socket);
        next();
      } catch (error: unknown) {
        const failure = this.failure(error);
        next(Object.assign(new Error(failure.message), { data: { statusCode: failure.statusCode } }));
      }
    });
    this.timer = setInterval(() => void this.revalidateConnected(),
      this.config.getOrThrow<number>('CHAT_SOCKET_REVALIDATE_MS')).unref();
  }

  handleConnection(socket: Socket): void {
    if (!isUserId(socket.data.chatUserId)) {
      socket.disconnect(true);
      return;
    }
    void socket.join(this.room(socket.data.chatUserId));
  }

  handleDisconnect(socket: Socket): void { this.guard.forget(socket); }

  onModuleDestroy(): void { clearInterval(this.timer); }

  @SubscribeMessage('chat:send')
  @SetMetadata(CHAT_SOCKET_AUTHORIZATION, true)
  async send(@ConnectedSocket() socket: Socket, @MessageBody() input: unknown): Promise<SendAck> {
    try {
      const { userId, authorization } = await this.verifySocket(socket);
      const dto = await this.parse(input);
      const conversation = await this.conversations.findForParticipant(dto.conversationId, userId);
      if (!conversation) throw new NotFoundException('Conversación no disponible');
      const peerId = conversation.firstUserId === userId ? conversation.secondUserId : conversation.firstUserId;
      if (!await this.directory.isAvailable(peerId, authorization)) throw new NotFoundException('Destinatario no disponible');
      if (!socket.connected) throw new UnauthorizedException('Sesión de chat no disponible');

      const result = await this.messages.append({ ...dto, senderUserId: userId });
      if (!result) throw new NotFoundException('Conversación no disponible');
      const { id, conversationId, senderUserId, content, createdAt } = result.message;
      const message = { id, conversationId, senderUserId, content, createdAt: createdAt.toISOString() };
      if (result.created) await this.publish(message, [userId, peerId]);
      return { ok: true, created: result.created, message };
    } catch (error: unknown) {
      return { ok: false, error: this.failure(error) };
    }
  }

  private async parse(input: unknown): Promise<SendChatMessageDto> {
    if (!isJsonObject(input)) throw new BadRequestException('Mensaje de chat inválido');
    const dto = plainToInstance(SendChatMessageDto, input);
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    if (errors.length || !isUserId(dto.conversationId) || Buffer.byteLength(dto.content, 'utf8') > MAX_CHAT_MESSAGE_BYTES) {
      throw new BadRequestException('El mensaje debe contener texto y ocupar hasta 4096 bytes');
    }
    return dto;
  }

  private async verifySocket(socket: Socket) {
    try {
      const session = await this.guard.revalidate(socket);
      if (!socket.connected) throw new UnauthorizedException('Sesión de chat no disponible');
      return session;
    } catch (error: unknown) {
      this.guard.forget(socket);
      socket.disconnect(true);
      throw error;
    }
  }

  publishInbox(participants: string[]): Promise<void> {
    return this.publishTo(participants, socket => socket.emit('chat:inbox'));
  }

  private publish(message: LiveChatMessage, participants: string[]): Promise<void> {
    return this.publishTo(participants, socket => socket.emit('chat:message', message));
  }

  private async publishTo(participants: string[], emit: (socket: Socket) => void): Promise<void> {
    const namespace = this.server?.sockets;
    if (!namespace) return;
    await Promise.allSettled(participants.flatMap(userId =>
      [...(namespace.adapter.rooms.get(this.room(userId)) ?? [])].map(async socketId => {
        const socket = namespace.sockets.get(socketId);
        if (socket && (await this.verifySocket(socket)).userId === userId) emit(socket);
      }),
    ));
  }

  private async revalidateConnected(): Promise<void> {
    if (!this.server || this.revalidating) return;
    this.revalidating = true;
    try {
      await Promise.allSettled([...this.server.sockets.sockets.values()].map(socket => this.verifySocket(socket)));
    } finally {
      this.revalidating = false;
    }
  }

  private room(userId: string): string { return `chat-user:${userId}`; }

  private failure(error: unknown): Failure {
    if (error instanceof ChatClientMessageConflictError) return this.failure(new ConflictException(error.message));
    const known = error instanceof HttpException ? error : new ServiceUnavailableException('Servicio de chat no disponible');
    return { statusCode: known.getStatus(), message: known.message };
  }
}
