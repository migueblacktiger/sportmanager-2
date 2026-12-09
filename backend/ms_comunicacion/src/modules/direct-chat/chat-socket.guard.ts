import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Socket } from 'socket.io';
import { validateCommunicationPermission } from '../../common/guards/communication-security.guard';
import { ChatDirectoryClient } from './chat-directory.client';
import { CHAT_SOCKET_TICKET_PATH, ChatSocketTicketService, type ChatSocketSession } from './chat-socket-ticket.service';

@Injectable()
export class ChatSocketGuard {
  private readonly sessions = new WeakMap<Socket, ChatSocketSession>();

  constructor(
    private readonly config: ConfigService,
    private readonly directory: ChatDirectoryClient,
    private readonly tickets: ChatSocketTicketService,
  ) {}

  async authenticate(socket: Socket): Promise<string> {
    const session = this.tickets.take(socket.handshake.auth?.ticket);
    if (!session) throw new UnauthorizedException('Ticket de chat no válido, expirado o usado');
    await this.verify(session);
    this.sessions.set(socket, session);
    return session.userId;
  }

  forget(socket: Socket): void { this.sessions.delete(socket); }

  async revalidate(socket: Socket): Promise<ChatSocketSession> {
    const session = this.sessions.get(socket);
    if (!session) throw new UnauthorizedException('Sesión de chat no disponible');
    await this.verify(session);
    return session;
  }

  private async verify(session: ChatSocketSession): Promise<void> {
    const userId = await validateCommunicationPermission(this.config, CHAT_SOCKET_TICKET_PATH, 'POST', session.authorization);
    if (userId !== session.userId || !await this.directory.isAvailable(userId, session.authorization)) {
      throw new UnauthorizedException('Sesión de chat no disponible');
    }
  }
}
