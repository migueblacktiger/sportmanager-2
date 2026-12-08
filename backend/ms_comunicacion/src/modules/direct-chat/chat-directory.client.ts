import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isJsonObject, isUserId, postInternal, postInternalJson } from '../../common/internal-http';

export interface ChatRecipient { userId: string; displayName: string }

@Injectable()
export class ChatDirectoryClient {
  constructor(private readonly config: ConfigService) {}

  async lookup(email: string, authorization: string): Promise<ChatRecipient | null> {
    const result = await postInternalJson(
      `${this.config.getOrThrow<string>('MS_SECURITY')}/api/internal/security/chat/recipients/lookup`,
      { email: email.trim() }, authorization, this.config.getOrThrow<number>('CHAT_INTERNAL_TIMEOUT_MS'),
      this.config.getOrThrow<string>('CHAT_SECURITY_TOKEN'),
    );
    if (isJsonObject(result)) {
      const { recipient } = result;
      if (recipient === null) return null;
      if (isJsonObject(recipient) && isUserId(recipient.userId) && typeof recipient.displayName === 'string') {
        return { userId: recipient.userId, displayName: recipient.displayName };
      }
    }
    throw new ServiceUnavailableException('Respuesta del directorio de chat inválida');
  }

  async names(userIds: string[], authorization: string): Promise<Map<string, string>> {
    const names = new Map<string, string>();
    const ids = [...new Set(userIds)];
    for (let offset = 0; offset < ids.length; offset += 100) {
      const userIds = ids.slice(offset, offset + 100);
      const result = await postInternalJson(this.peerUrl('names'), { userIds }, authorization,
        this.config.getOrThrow<number>('CHAT_INTERNAL_TIMEOUT_MS'), this.config.getOrThrow<string>('CHAT_SECURITY_TOKEN'));
      if (!Array.isArray(result)) throw new ServiceUnavailableException('Respuesta del directorio inválida');
      for (const peer of result) {
        if (!isJsonObject(peer) || !isUserId(peer.userId) || !userIds.includes(peer.userId) || typeof peer.displayName !== 'string') {
          throw new ServiceUnavailableException('Respuesta del directorio inválida');
        }
        names.set(peer.userId, peer.displayName);
      }
    }
    return names;
  }

  async photo(userId: string, authorization?: string) {
    const response = await postInternal(this.peerUrl('photo'), { userId }, authorization,
      this.config.getOrThrow<number>('CHAT_INTERNAL_TIMEOUT_MS'), this.config.getOrThrow<string>('CHAT_SECURITY_TOKEN'), true);
    if (response.status === 404) throw new NotFoundException('Foto no disponible');
    const type = response.headers.get('content-type');
    if (type !== 'image/jpeg' && type !== 'image/png') throw new ServiceUnavailableException('Formato de foto inválido');
    try {
      return { type, bytes: Buffer.from(await response.arrayBuffer()) };
    } catch {
      throw new ServiceUnavailableException('No se pudo leer la foto de perfil');
    }
  }

  private peerUrl(action: 'names' | 'photo'): string {
    return this.config.getOrThrow<string>('MS_SECURITY') + '/api/internal/security/chat/peers/' + action;
  }

  async isAvailable(userId: string, authorization: string): Promise<boolean> {
    const result = await postInternalJson(
      `${this.config.getOrThrow<string>('MS_SECURITY')}/api/internal/security/chat/accounts/status`,
      { userId }, authorization, this.config.getOrThrow<number>('CHAT_INTERNAL_TIMEOUT_MS'),
      this.config.getOrThrow<string>('CHAT_SECURITY_TOKEN'),
    );
    if (isJsonObject(result) && typeof result.available === 'boolean') return result.available;
    throw new ServiceUnavailableException('Respuesta de disponibilidad de cuenta inválida');
  }
}
