import { createHash } from 'node:crypto';
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

const MAX_ATTEMPTS = 10;
const WINDOW_MS = 60_000;

@Injectable()
export class ChatLookupLimiter {
  private readonly sessions = new Map<string, { count: number; expiresAt: number }>();
  private nextCleanup = 0;

  consume(authorization: string): void {
    const now = Date.now();
    if (now >= this.nextCleanup) {
      for (const [key, window] of this.sessions) {
        if (window.expiresAt <= now) this.sessions.delete(key);
      }
      this.nextCleanup = now + WINDOW_MS;
    }

    const digest = createHash('sha256').update(authorization.slice('Bearer '.length)).digest('hex');
    const existing = this.sessions.get(digest);
    if (!existing || existing.expiresAt <= now) {
      this.sessions.set(digest, { count: 1, expiresAt: now + WINDOW_MS });
      return;
    }
    if (existing.count >= MAX_ATTEMPTS) {
      throw new HttpException('Demasiados intentos de búsqueda. Intenta de nuevo en un minuto.', HttpStatus.TOO_MANY_REQUESTS);
    }
    existing.count++;
  }
}
