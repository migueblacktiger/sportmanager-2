import { createHash, timingSafeEqual } from 'node:crypto';
import {
  applyDecorators, ForbiddenException, Injectable, ServiceUnavailableException, SetMetadata,
  UnauthorizedException, UseGuards, type CanActivate, type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import type { Request } from 'express';

export const CHAT_PROFILE_DELEGATION = Symbol('chat-profile-delegation');
export const CHAT_PROFILE_PATH = '/negocio/internal/chat/profiles/eligibility';

function digest(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}

@Injectable()
export class ChatDirectoryGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const expected = this.config.get<string>('CHAT_NEGOCIO_TOKEN');
    if (!expected || !/^[A-Za-z0-9_-]{43,128}$/.test(expected)) {
      throw new ServiceUnavailableException('Directorio de perfiles no disponible');
    }
    const supplied = request.headers['x-chat-service-token'];
    if (typeof supplied !== 'string' || !timingSafeEqual(digest(expected), digest(supplied))) {
      throw new ForbiddenException('Credencial interna no válida');
    }
    const authorization = request.headers.authorization;
    if (!authorization || !/^Bearer [^\s]+$/i.test(authorization)) {
      throw new UnauthorizedException('Se requiere una sesión delegada');
    }

    try {
      // Verify the bearer with its issuer. The response is not used as a source of numeric IDs.
      const response = await axios.get<unknown>(`${this.config.getOrThrow<string>('MS_SECURITY')}/api/auth/me`, {
        headers: { Authorization: authorization },
        timeout: this.config.getOrThrow<number>('SECURITY_TIMEOUT_MS'),
        maxRedirects: 0,
      });
      const data = response.data;
      if (response.status !== 200 || typeof data !== 'object' || data === null || !('user' in data)
          || typeof data.user !== 'object' || data.user === null || Array.isArray(data.user)) {
        throw new Error('Respuesta de sesión inválida');
      }
      return true;
    } catch (error: unknown) {
      if (axios.isAxiosError(error)) {
        if (error.response?.status === 401) throw new UnauthorizedException('Sesión delegada no válida o expirada');
        if (error.response?.status === 403) throw new ForbiddenException('Sesión delegada no autorizada');
      }
      throw new ServiceUnavailableException('No fue posible validar la sesión delegada');
    }
  }
}

export function RequireChatDelegation() {
  return applyDecorators(SetMetadata(CHAT_PROFILE_DELEGATION, true), UseGuards(ChatDirectoryGuard));
}
