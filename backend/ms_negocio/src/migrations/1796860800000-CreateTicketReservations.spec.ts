import type { QueryRunner } from 'typeorm';
import { CreateTicketReservations1796860800000 } from './1796860800000-CreateTicketReservations';

describe('CreateTicketReservations migration', () => {
  it('creates both reservation tables with exact types, indexes, constraints and InnoDB', async () => {
    const query = jest.fn().mockResolvedValue(undefined);
    const migration = new CreateTicketReservations1796860800000();

    await migration.up({ query } as unknown as QueryRunner);

    expect(query).toHaveBeenCalledTimes(2);
    const [reservationsSql, itemsSql] = query.mock.calls.map(([sql]) => String(sql));

    expect(reservationsSql).toContain('`user_id` bigint NOT NULL');
    expect(reservationsSql).toContain('`total_cop` decimal(30, 0) unsigned NOT NULL');
    expect(reservationsSql).toContain('UNIQUE INDEX `UQ_ticket_reservations_user_idempotency`');
    expect(reservationsSql).toContain('INDEX `IDX_ticket_reservations_status_expires_at`');
    expect(reservationsSql).toContain('REFERENCES `hinchas` (`user_id`)');
    expect(reservationsSql).toContain('ENGINE=InnoDB');

    expect(itemsSql).toContain('`quantity` int unsigned NOT NULL');
    expect(itemsSql).toContain('`unit_price_cop` decimal(15, 0) unsigned NOT NULL');
    expect(itemsSql).toContain('CHECK (`quantity` > 0)');
    expect(itemsSql).toContain('UNIQUE INDEX `UQ_ticket_reservation_items_reservation_inventory`');
    expect(itemsSql).toContain('REFERENCES `match_locality_inventories` (`id`)');
    expect(itemsSql).toContain('ENGINE=InnoDB');
  });

  it('drops item rows before their referenced reservations', async () => {
    const query = jest.fn().mockResolvedValue(undefined);
    const migration = new CreateTicketReservations1796860800000();

    await migration.down({ query } as unknown as QueryRunner);

    expect(query.mock.calls.map(([sql]) => sql)).toEqual([
      'DROP TABLE `ticket_reservation_items`',
      'DROP TABLE `ticket_reservations`',
    ]);
  });
});
