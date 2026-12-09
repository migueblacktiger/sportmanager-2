import {
  Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { MatchLocalityInventory } from './match-locality-inventory.entity';
import { TicketReservation } from './ticket-reservation.entity';

@Entity('ticket_reservation_items')
@Index(
  'UQ_ticket_reservation_items_reservation_inventory',
  ['reservationId', 'inventoryId'],
  { unique: true },
)
@Index('IDX_ticket_reservation_items_inventory_id', ['inventoryId'])
@Check('CHK_ticket_reservation_items_quantity_positive', '`quantity` > 0')
@Check('CHK_ticket_reservation_items_unit_price_nonnegative', '`unit_price_cop` >= 0')
export class TicketReservationItem {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'reservation_id', type: 'int' })
  reservationId!: number;

  @ManyToOne(() => TicketReservation, {
    nullable: false,
    cascade: false,
    onDelete: 'CASCADE',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'reservation_id',
    foreignKeyConstraintName: 'FK_ticket_reservation_items_reservation_id',
  })
  reservation!: TicketReservation;

  @Column({ name: 'inventory_id', type: 'int' })
  inventoryId!: number;

  @ManyToOne(() => MatchLocalityInventory, {
    nullable: false,
    cascade: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'inventory_id',
    foreignKeyConstraintName: 'FK_ticket_reservation_items_inventory_id',
  })
  inventory!: MatchLocalityInventory;

  @Column({ type: 'int', unsigned: true })
  quantity!: number;

  @Column({
    name: 'unit_price_cop',
    type: 'decimal',
    precision: 15,
    scale: 0,
    unsigned: true,
  })
  unitPriceCop!: string;
}
