import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isJsonObject, isUserId, postInternalJson } from '../../common/internal-http';

export interface ChatProfileEligibility { userId: string; hincha: boolean; jugador: boolean }

@Injectable()
export class ChatProfilesClient {
  constructor(private readonly config: ConfigService) {}

  async eligibility(userIds: string[], authorization: string): Promise<ChatProfileEligibility[]> {
    if (userIds.length < 1 || userIds.length > 2 || new Set(userIds).size !== userIds.length || !userIds.every(isUserId)) {
      throw new BadRequestException('Se requiere uno o dos identificadores distintos');
    }
    const result = await postInternalJson(
      `${this.config.getOrThrow<string>('MS_NEGOCIO')}/negocio/internal/chat/profiles/eligibility`,
      { userIds }, authorization, this.config.getOrThrow<number>('CHAT_INTERNAL_TIMEOUT_MS'),
      this.config.getOrThrow<string>('CHAT_NEGOCIO_TOKEN'),
    );
    if (!isJsonObject(result) || !Array.isArray(result.profiles) || result.profiles.length !== userIds.length) {
      throw new ServiceUnavailableException('Respuesta de perfiles de chat inválida');
    }
    const profiles = new Map<string, ChatProfileEligibility>();
    for (const profile of result.profiles) {
      if (!isJsonObject(profile) || !isUserId(profile.userId) || !userIds.includes(profile.userId)
        || profiles.has(profile.userId) || typeof profile.hincha !== 'boolean' || typeof profile.jugador !== 'boolean') {
        throw new ServiceUnavailableException('Respuesta de perfiles de chat inválida');
      }
      profiles.set(profile.userId, { userId: profile.userId, hincha: profile.hincha, jugador: profile.jugador });
    }
    return userIds.map(userId => profiles.get(userId)!);
  }
}
