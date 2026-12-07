import type { BetNotificationEvent } from '../entities/bet-notification.entity';

export interface BetNotificationResponseDto {
  id: number;
  betId: number;
  eventType: BetNotificationEvent;
  title: string;
  message: string;
  createdAt: string;
  readAt: string | null;
}
