import { getMetadataArgsStorage } from 'typeorm';
import { Hincha } from '../../hinchas/entities/hincha.entity';
import { Match } from '../../matches/entities/match.entity';
import { TicketReservation, TicketReservationStatus } from './ticket-reservation.entity';

describe('TicketReservation entity metadata', () => {
  it('stores the authenticated user ID as a signed BIGINT and exact decimal strings', () => {
    const columns = getMetadataArgsStorage().columns
      .filter(column => column.target === TicketReservation);

    expect(columns).toEqual(expect.arrayContaining([
      expect.objectContaining({
        propertyName: 'userId',
        options: expect.objectContaining({ name: 'user_id', type: 'bigint' }),
      }),
      expect.objectContaining({
        propertyName: 'totalCop',
        options: expect.objectContaining({
          name: 'total_cop',
          type: 'decimal',
          precision: 30,
          scale: 0,
          unsigned: true,
        }),
      }),
    ]));
  });

  it('defines the allowed states and user-scoped idempotency constraint', () => {
    const indices = getMetadataArgsStorage().indices
      .filter(index => index.target === TicketReservation);

    expect(Object.values(TicketReservationStatus)).toEqual([
      'PENDING_PAYMENT', 'CONFIRMED', 'EXPIRED', 'CANCELLED',
    ]);
    expect(indices).toEqual(expect.arrayContaining([
      expect.objectContaining({
        name: 'UQ_ticket_reservations_user_idempotency',
        unique: true,
        columns: ['userId', 'idempotencyKey'],
      }),
      expect.objectContaining({
        name: 'IDX_ticket_reservations_status_expires_at',
        columns: ['status', 'expiresAt'],
      }),
    ]));
  });

  it('relates reservations restrictively to Hincha and Match', () => {
    const relations = getMetadataArgsStorage().relations
      .filter(relation => relation.target === TicketReservation);

    expect(relations.map(relation => relation.propertyName).sort()).toEqual(['hincha', 'match']);
    expect(relations.find(relation => relation.propertyName === 'hincha')?.type()).toBe(Hincha);
    expect(relations.find(relation => relation.propertyName === 'match')?.type()).toBe(Match);
    for (const relation of relations) {
      expect(relation.relationType).toBe('many-to-one');
      expect(relation.options.onDelete).toBe('RESTRICT');
      expect(relation.options.cascade).toBe(false);
    }
  });
});
