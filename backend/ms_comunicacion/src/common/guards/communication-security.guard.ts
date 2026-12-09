import { ForbiddenException, Injectable, ServiceUnavailableException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isJsonObject, isUserId, postInternalJson } from '../internal-http';

export const CHAT_SOCKET_AUTHORIZATION = Symbol('chat-socket-authorization');

interface CommunicationRequest {
  path: string;
  method: string;
  headers: { authorization?: string };
  authenticatedUserId?: string;
}

export async function validateCommunicationPermission(
  config: ConfigService, path: string, method: string, authorization?: string,
): Promise<string> {
  const response = await postInternalJson(
    `${config.getOrThrow<string>('MS_SECURITY')}/api/internal/security/permissions-validation`,
    { url: path, method }, authorization, config.getOrThrow<number>('CHAT_INTERNAL_TIMEOUT_MS'),
  );
  if (!isJsonObject(response) || typeof response.allowed !== 'boolean') {
    throw new ServiceUnavailableException('Respuesta de seguridad inválida');
  }
  if (!response.allowed) throw new ForbiddenException('Operación no permitida');
  if (!isUserId(response.userId)) throw new ServiceUnavailableException('Identidad validada no disponible');
  return response.userId;
}

@Injectable()
export class CommunicationSecurityGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() === 'ws' && Reflect.getMetadata(CHAT_SOCKET_AUTHORIZATION, context.getHandler()) === true) {
      // This chat handler authenticates the server-side socket session on every message.
      return true;
    }
    if (context.getType() !== 'http') throw new ForbiddenException('Transporte de autorización no soportado');
    const request = context.switchToHttp().getRequest<CommunicationRequest>();
    if (request.path !== '/comunicacion' && !request.path.startsWith('/comunicacion/')) {
      throw new ForbiddenException('Ruta fuera del servicio de comunicación');
    }

    request.authenticatedUserId = await validateCommunicationPermission(this.config, request.path, request.method, request.headers.authorization);
    return true;
  }
}
