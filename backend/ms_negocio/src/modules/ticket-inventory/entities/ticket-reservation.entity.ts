import {
  Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Match } from '../../matches/entities/match.entity';
import { Hincha } from '../../hinchas/entities/hincha.entity';

export enum TicketReservationStatus {
  PendingPayment = 'PENDING_PAYMENT',
  Confirmed = 'CONFIRMED',
  Expired = 'EXPIRED',
  Cancelled = 'CANCELLED',
}

@Entity('ticket_reservations')
@Index(
  'UQ_ticket_reservations_user_idempotency',
  ['userId', 'idempotencyKey'],
  { unique: true },
)
@Index('IDX_ticket_reservations_status_expires_at', ['status', 'expiresAt'])
@Index('IDX_ticket_reservations_match_id', ['matchId'])
@Check(
  'CHK_ticket_reservations_status',
  "`status` IN ('PENDING_PAYMENT', 'CONFIRMED', 'EXPIRED', 'CANCELLED')",
)
@Check('CHK_ticket_reservations_total_nonnegative', '`total_cop` >= 0')
export class TicketReservation {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'user_id', type: 'bigint' })
  userId!: string;

  @ManyToOne(() => Hincha, {
    nullable: false,
    cascade: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'FK_ticket_reservations_hincha_user_id',
  })
  hincha!: Hincha;

  @Column({ name: 'match_id', type: 'int' })
  matchId!: number;

  @ManyToOne(() => Match, {
    nullable: false,
    cascade: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'match_id',
    foreignKeyConstraintName: 'FK_ticket_reservations_match_id',
  })
  match!: Match;

  @Column({
    type: 'varchar',
    length: 20,
    charset: 'utf8mb4',
    collation: 'utf8mb4_bin',
    default: TicketReservationStatus.PendingPayment,
  })
  status!: TicketReservationStatus;

  @Column({
    name: 'idempotency_key',
    type: 'varchar',
    length: 128,
    charset: 'utf8mb4',
    collation: 'utf8mb4_bin',
  })
  idempotencyKey!: string;

  @Column({
    name: 'request_hash',
    type: 'char',
    length: 64,
    charset: 'ascii',
    collation: 'ascii_bin',
  })
  requestHash!: string;

  @Column({ name: 'expires_at', type: 'datetime', precision: 3 })
  expiresAt!: Date;

  @Column({ name: 'total_cop', type: 'decimal', precision: 30, scale: 0, unsigned: true })
  totalCop!: string;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}
