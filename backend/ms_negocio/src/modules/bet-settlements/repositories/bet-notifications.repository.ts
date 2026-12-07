import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull } from 'typeorm';
import { hasDatabaseCode } from '../../match-management/database-errors';
import { BetNotification, BetNotificationEvent } from '../entities/bet-notification.entity';

export interface NewBetNotification {
  betId: number;
  fanId: number;
  eventType: BetNotificationEvent;
  title: string;
  message: string;
  createdAt: Date;
}

@Injectable()
export class BetNotificationsRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async saveIdempotently(notifications: NewBetNotification[]): Promise<void> {
    const repository = this.dataSource.getRepository(BetNotification);
    for (const notification of notifications) {
      try {
        await repository.insert({ ...notification, readAt: null });
      } catch (error: unknown) {
        if (hasDatabaseCode(error, 'ER_DUP_ENTRY')) continue;
        throw error;
      }
    }
  }

  findByFan(fanId: number): Promise<BetNotification[]> {
    return this.dataSource.getRepository(BetNotification).find({
      where: { fanId },
      order: { createdAt: 'DESC', id: 'DESC' },
      take: 100,
    });
  }

  findOneByFan(id: number, fanId: number): Promise<BetNotification | null> {
    return this.dataSource.getRepository(BetNotification).findOneBy({ id, fanId });
  }

  async markRead(id: number, fanId: number, now: Date): Promise<BetNotification | null> {
    const repository = this.dataSource.getRepository(BetNotification);
    await repository.update({ id, fanId, readAt: IsNull() }, { readAt: now });
    return repository.findOneBy({ id, fanId });
  }
}
