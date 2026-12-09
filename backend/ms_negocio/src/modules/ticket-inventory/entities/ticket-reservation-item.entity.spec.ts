import { getMetadataArgsStorage } from 'typeorm';
import { MatchLocalityInventory } from './match-locality-inventory.entity';
import { TicketReservation } from './ticket-reservation.entity';
import { TicketReservationItem } from './ticket-reservation-item.entity';

describe('TicketReservationItem entity metadata', () => {
  it('stores positive integer quantities and exact frozen COP unit prices', () => {
    const columns = getMetadataArgsStorage().columns
      .filter(column => column.target === TicketReservationItem);

    expect(columns).toEqual(expect.arrayContaining([
      expect.objectContaining({
        propertyName: 'quantity',
        options: expect.objectContaining({ type: 'int', unsigned: true }),
      }),
      expect.objectContaining({
        propertyName: 'unitPriceCop',
        options: expect.objectContaining({
          name: 'unit_price_cop',
          type: 'decimal',
          precision: 15,
          scale: 0,
          unsigned: true,
        }),
      }),
    ]));
  });

  it('enforces unique reservation/inventory pairs and restrictive inventory references', () => {
    const indices = getMetadataArgsStorage().indices
      .filter(index => index.target === TicketReservationItem);
    const relations = getMetadataArgsStorage().relations
      .filter(relation => relation.target === TicketReservationItem);

    expect(indices).toEqual(expect.arrayContaining([
      expect.objectContaining({
        name: 'UQ_ticket_reservation_items_reservation_inventory',
        unique: true,
        columns: ['reservationId', 'inventoryId'],
      }),
      expect.objectContaining({ name: 'IDX_ticket_reservation_items_inventory_id' }),
    ]));
    expect(relations.find(relation => relation.propertyName === 'reservation')?.type())
      .toBe(TicketReservation);
    expect(relations.find(relation => relation.propertyName === 'inventory')?.type())
      .toBe(MatchLocalityInventory);
    expect(relations.find(relation => relation.propertyName === 'reservation')?.options.onDelete)
      .toBe('CASCADE');
    expect(relations.find(relation => relation.propertyName === 'inventory')?.options.onDelete)
      .toBe('RESTRICT');
    expect(relations.every(relation => relation.options.cascade === false)).toBe(true);
  });
});
