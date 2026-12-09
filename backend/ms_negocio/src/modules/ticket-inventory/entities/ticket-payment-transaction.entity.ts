import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('ticket_payment_transactions')
@Index('UQ_ticket_provider_transaction', ['transactionId'], { unique: true })
export class TicketPaymentTransaction {
  @PrimaryColumn({ type: 'varchar', length: 96 })
  reference!: string;

  @Column({ name: 'reservation_id', type: 'int' })
  reservationId!: number;

  @Column({ name: 'transaction_id', length: 96 })
  transactionId!: string;

  @Column({ type: 'varchar', length: 24 })
  status!: string;
}
