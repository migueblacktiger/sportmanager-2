import { Injectable } from '@nestjs/common';
import { FanRegistryClient } from '../payment-methods/fan-registry.client';
import { BetNotificationNotFoundError, BetsFanNotRegisteredError } from '../bets/bets.errors';
import { validateId } from '../bets/bets.rules';
import type { BetNotificationResponseDto } from './dto/bet-notification-response.dto';
import { BetNotificationsRepository } from './repositories/bet-notifications.repository';

@Injectable()
export class BetNotificationsService {
  constructor(
    private readonly repository: BetNotificationsRepository,
    private readonly registry: FanRegistryClient,
  ) {}

  async findByFan(fanId: number, authorization?: string): Promise<BetNotificationResponseDto[]> {
    validateId(fanId);
    await this.ensureFan(fanId, authorization);
    return (await this.repository.findByFan(fanId)).map(row => this.toResponse(row));
  }

  async markRead(fanId: number, id: number, authorization?: string): Promise<BetNotificationResponseDto> {
    validateId(fanId);
    validateId(id);
    await this.ensureFan(fanId, authorization);
    const notification = await this.repository.markRead(id, fanId, new Date());
    if (!notification) throw new BetNotificationNotFoundError(id);
    return this.toResponse(notification);
  }

  private async ensureFan(fanId: number, authorization?: string): Promise<void> {
    if (!await this.registry.isRegistered(fanId, authorization)) throw new BetsFanNotRegisteredError(fanId);
  }

  private toResponse(row: {
    id: number; betId: number; eventType: 'registered' | 'settled'; title: string;
    message: string; createdAt: Date; readAt: Date | null;
  }): BetNotificationResponseDto {
    return {
      id: row.id,
      betId: row.betId,
      eventType: row.eventType,
      title: row.title,
      message: row.message,
      createdAt: row.createdAt.toISOString(),
      readAt: row.readAt?.toISOString() ?? null,
    };
  }
}
