import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { Bet } from '../../bets/entities/bet.entity';

export type BetNotificationEvent = 'registered' | 'settled';

@Entity('bet_notifications')
@Unique('UQ_bet_notifications_bet_event', ['betId', 'eventType'])
@Index('IDX_bet_notifications_fan_created', ['fanId', 'createdAt'])
@Check('CHK_bet_notifications_event_type', "`event_type` IN ('registered', 'settled')")
export class BetNotification {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'bet_id', type: 'int' })
  betId!: number;

  @Column({ name: 'fan_id', type: 'int' })
  fanId!: number;

  @Column({ name: 'event_type', type: 'varchar', length: 16, charset: 'utf8mb4', collation: 'utf8mb4_bin' })
  eventType!: BetNotificationEvent;

  @Column({ type: 'varchar', length: 200, charset: 'utf8mb4', collation: 'utf8mb4_bin' })
  title!: string;

  @Column({ type: 'text', charset: 'utf8mb4', collation: 'utf8mb4_bin' })
  message!: string;

  @Column({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @Column({ name: 'read_at', type: 'datetime', precision: 3, nullable: true })
  readAt!: Date | null;

  @ManyToOne(() => Bet, {
    nullable: false, cascade: false, onDelete: 'RESTRICT', onUpdate: 'RESTRICT', orphanedRowAction: 'disable',
  })
  @JoinColumn({ name: 'bet_id', foreignKeyConstraintName: 'FK_bet_notifications_bet_id' })
  bet!: Bet;
}
