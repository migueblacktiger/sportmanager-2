import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

export const PAYMENT_CHANNELS = ['card', 'pse'] as const;
export type PaymentChannel = typeof PAYMENT_CHANNELS[number];
export type PaymentStatus = 'CREATING' | 'READY' | 'CHECKOUT_INDETERMINATE' | 'PENDING'
  | 'REJECTED' | 'APPROVED' | 'LATE_APPROVAL';

@Entity('ticket_payments')
@Index('UQ_ticket_payment_invoice', ['invoice'], { unique: true })
export class TicketPayment {
  @PrimaryColumn({ name: 'reservation_id', type: 'int' })
  reservationId!: number;

  @Column({ type: 'varchar', length: 16 })
  provider!: 'epayco' | 'mercado_pago';

  @Column({ name: 'checkout_url', type: 'varchar', length: 2048, nullable: true })
  checkoutUrl!: string | null;

  @Column({ name: 'payment_method_id', type: 'int', nullable: true })
  paymentMethodId!: number | null;

  @Column({ length: 40 })
  invoice!: string;

  @Column({ type: 'varchar', length: 8 })
  channel!: PaymentChannel;

  @Column({ type: 'varchar', length: 24 })
  status!: PaymentStatus;

  @Column({ name: 'session_id', type: 'varchar', length: 128, nullable: true })
  sessionId!: string | null;
}
