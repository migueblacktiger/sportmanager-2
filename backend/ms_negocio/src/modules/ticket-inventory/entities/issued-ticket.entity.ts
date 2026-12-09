import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('issued_tickets')
@Index('UQ_issued_ticket_item_sequence', ['itemId', 'sequence'], { unique: true })
export class IssuedTicket {
  @PrimaryColumn({ type: 'char', length: 36 })
  id!: string;

  @Column({ name: 'item_id', type: 'int' })
  itemId!: number;

  @Column({ type: 'int', unsigned: true })
  sequence!: number;
}
