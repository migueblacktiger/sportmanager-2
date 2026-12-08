import { createHash, randomBytes } from 'node:crypto';
import { Injectable, ServiceUnavailableException, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export const CHAT_SOCKET_TICKET_PATH = '/comunicacion/me/chat/socket-ticket';

export interface ChatSocketSession { userId: string; authorization: string }

@Injectable()
export class ChatSocketTicketService implements OnModuleDestroy {
  private readonly pending = new Map<string, { session: ChatSocketSession; expiresAt: number; timer: NodeJS.Timeout }>();

  constructor(private readonly config: ConfigService) {}

  issue(session: ChatSocketSession): { ticket: string; expiresAt: string } {
    if (this.pending.size >= 10_000) throw new ServiceUnavailableException('No se pudo emitir el ticket de chat');
    const ttl = this.config.getOrThrow<number>('CHAT_SOCKET_TICKET_TTL_MS');
    const ticket = randomBytes(32).toString('base64url');
    const key = this.key(ticket);
    const expiresAt = Date.now() + ttl;
    const timer = setTimeout(() => this.pending.delete(key), ttl).unref();
    this.pending.set(key, { session, expiresAt, timer });
    return { ticket, expiresAt: new Date(expiresAt).toISOString() };
  }

  take(ticket: unknown): ChatSocketSession | null {
    if (typeof ticket !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(ticket)) return null;
    const key = this.key(ticket);
    const entry = this.pending.get(key);
    if (!entry) return null;
    this.pending.delete(key);
    clearTimeout(entry.timer);
    return entry.expiresAt > Date.now() ? entry.session : null;
  }

  onModuleDestroy(): void {
    for (const entry of this.pending.values()) clearTimeout(entry.timer);
    this.pending.clear();
  }

  private key(ticket: string): string { return createHash('sha256').update(ticket).digest('hex'); }
}
