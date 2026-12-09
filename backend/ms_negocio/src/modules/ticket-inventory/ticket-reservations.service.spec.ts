import {
  ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { QueryFailedError } from 'typeorm';
import { MatchStatus } from '../match-management/dto/match-status';
import { VenueLocality } from '../venues/localities/entities/venue-locality.entity';
import { MatchLocalityInventory } from './entities/match-locality-inventory.entity';
import { TicketReservation, TicketReservationStatus } from './entities/ticket-reservation.entity';
import { TicketReservationItem } from './entities/ticket-reservation-item.entity';
import { TicketReservationMapper } from './mappers/ticket-reservation.mapper';
import {
  TicketReservationsRepository, TicketReservationsUnitOfWork,
} from './repositories/ticket-reservations.repository';
import { TicketReservationsService } from './ticket-reservations.service';

describe('TicketReservationsService', () => {
  const USER_ID = '9223372036854775807';
  const MATCH_ID = 12;

  let unitOfWork: {
    hasHinchaProfile: jest.Mock;
    findReservationByIdempotencyKey: jest.Mock;
    findMatchForUpdate: jest.Mock;
    findSaleForUpdate: jest.Mock;
    findMatchDetailForUpdate: jest.Mock;
    findVenueForShare: jest.Mock;
    findLocalitiesForUpdate: jest.Mock;
    findInventoriesForUpdate: jest.Mock;
    expireDueReservationsForInventoryRows: jest.Mock;
    findActiveReservedCounts: jest.Mock;
    findReservationForUpdate: jest.Mock;
    findReservationForUserForUpdate: jest.Mock;
    releasePendingReservations: jest.Mock;
    loadReservationWithItems: jest.Mock;
    saveReservation: jest.Mock;
    saveReservationItems: jest.Mock;
    saveInventory: jest.Mock;
  };
  let repository: {
    transaction: jest.Mock;
    findByIdempotencyKey: jest.Mock;
    hasHinchaProfile: jest.Mock;
    expireDueReservationsForInventoryRows: jest.Mock;
    findReservationMatchId: jest.Mock;
    findReservationMatchIdForUser: jest.Mock;
    expireDueReservationsBatch: jest.Mock;
    expireDueReservationsForUser: jest.Mock;
    expireReservationForUserIfDue: jest.Mock;
    findReservationsForUser: jest.Mock;
    findReservationForUser: jest.Mock;
  };
  let service: TicketReservationsService;

  const locality = (id: number, overrides: Partial<VenueLocality> = {}) => Object.assign(
    new VenueLocality(),
    { id, venueId: 3, active: true, capacity: 100 },
    overrides,
  );
  const inventory = (overrides: Partial<MatchLocalityInventory> = {}) => Object.assign(
    new MatchLocalityInventory(),
    {
      id: 21,
      matchId: MATCH_ID,
      localityId: 8,
      capacityLimit: 10,
      reservedCount: 1,
      soldCount: 2,
      priceCop: '45000',
    },
    overrides,
  );
  const requestHash = (matchId: number, items: Array<{ localityId: number; quantity: number }>) =>
    createHash('sha256').update(JSON.stringify({ matchId, items })).digest('hex');
  const storedReservation = (hash: string) => ({
    reservation: Object.assign(new TicketReservation(), {
      id: 30,
      userId: USER_ID,
      matchId: MATCH_ID,
      status: TicketReservationStatus.PendingPayment,
      idempotencyKey: 'key-1',
      requestHash: hash,
      expiresAt: new Date('2026-12-06T22:15:00.000Z'),
      totalCop: '90000',
    }),
    items: [],
  });

  beforeEach(() => {
    const localities = [locality(8), locality(9)];
    const inventories = [
      inventory(),
      inventory({
        id: 22,
        localityId: 9,
        capacityLimit: 20,
        reservedCount: 0,
        soldCount: 0,
        priceCop: '50000',
      }),
    ];
    unitOfWork = {
      hasHinchaProfile: jest.fn().mockResolvedValue(true),
      findReservationByIdempotencyKey: jest.fn().mockResolvedValue(null),
      findMatchForUpdate: jest.fn().mockResolvedValue({ id: MATCH_ID }),
      findSaleForUpdate: jest.fn().mockResolvedValue({ matchId: MATCH_ID, enabled: true }),
      findMatchDetailForUpdate: jest.fn().mockResolvedValue({
        matchId: MATCH_ID,
        venueId: 3,
        status: MatchStatus.Scheduled,
      }),
      findVenueForShare: jest.fn().mockResolvedValue({ id: 3 }),
      findLocalitiesForUpdate: jest.fn().mockImplementation(async (ids: number[]) =>
        ids.map(id => localities.find(value => value.id === id)).filter(Boolean)),
      findInventoriesForUpdate: jest.fn().mockImplementation(async (_matchId: number, ids: number[]) =>
        ids.map(id => inventories.find(value => value.localityId === id)).filter(Boolean)),
      expireDueReservationsForInventoryRows: jest.fn().mockResolvedValue(0),
      findActiveReservedCounts: jest.fn().mockResolvedValue(new Map([[21, 1], [22, 0]])),
      findReservationForUpdate: jest.fn(),
      findReservationForUserForUpdate: jest.fn(),
      releasePendingReservations: jest.fn().mockResolvedValue(1),
      loadReservationWithItems: jest.fn(),
      saveReservation: jest.fn().mockImplementation(async (value: TicketReservation) =>
        Object.assign(value, { id: value.id ?? 30 })),
      saveReservationItems: jest.fn().mockImplementation(async (items: unknown[]) =>
        items.map((item, index) => Object.assign(item, { id: index + 1 }))),
      saveInventory: jest.fn().mockImplementation(async (value: MatchLocalityInventory) => value),
    };
    repository = {
      transaction: jest.fn(async (
        work: (uow: TicketReservationsUnitOfWork) => Promise<unknown>,
      ) => work(unitOfWork as unknown as TicketReservationsUnitOfWork)),
      findByIdempotencyKey: jest.fn().mockResolvedValue(null),
      hasHinchaProfile: jest.fn().mockResolvedValue(true),
      expireDueReservationsForInventoryRows: jest.fn().mockResolvedValue(0),
      findReservationMatchId: jest.fn().mockResolvedValue(12),
      findReservationMatchIdForUser: jest.fn().mockResolvedValue(12),
      expireDueReservationsBatch: jest.fn().mockResolvedValue(0),
      expireDueReservationsForUser: jest.fn().mockResolvedValue(0),
      expireReservationForUserIfDue: jest.fn().mockResolvedValue(false),
      findReservationsForUser: jest.fn().mockResolvedValue([]),
      findReservationForUser: jest.fn().mockResolvedValue(null),
    };
    service = new TicketReservationsService(
      repository as unknown as TicketReservationsRepository,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it('cleans affected expired inventory before opening the reservation transaction', async () => {
    const calls: string[] = [];
    repository.findByIdempotencyKey.mockImplementation(async () => {
      calls.push('idempotency');
      return null;
    });
    repository.hasHinchaProfile.mockImplementation(async () => {
      calls.push('hincha');
      return true;
    });
    repository.expireDueReservationsForInventoryRows.mockImplementation(async () => {
      calls.push('cleanup');
      return 0;
    });
    repository.transaction.mockImplementation(async (
      work: (uow: TicketReservationsUnitOfWork) => Promise<unknown>,
    ) => {
      calls.push('reservation-transaction');
      return work(unitOfWork as unknown as TicketReservationsUnitOfWork);
    });

    await service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 1 },
    ]);

    expect(calls.indexOf('cleanup')).toBeLessThan(calls.indexOf('reservation-transaction'));
    expect(repository.expireDueReservationsForInventoryRows).toHaveBeenCalledWith(
      MATCH_ID,
      [8],
      expect.any(Date),
    );
  });

  it('does not start creation if bounded cleanup reports remaining backlog', async () => {
    repository.expireDueReservationsForInventoryRows.mockRejectedValue(
      new ServiceUnavailableException('retry cleanup'),
    );

    await expect(service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 1 },
    ])).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(repository.transaction).not.toHaveBeenCalled();
    expect(unitOfWork.saveReservation).not.toHaveBeenCalled();
    expect(unitOfWork.saveInventory).not.toHaveBeenCalled();
  });

  it('refuses to create when persisted and active reserved counts still disagree', async () => {
    unitOfWork.findActiveReservedCounts.mockResolvedValue(new Map([[21, 0], [22, 0]]));

    await expect(service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 1 },
    ])).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(unitOfWork.saveReservationItems).not.toHaveBeenCalled();
    expect(unitOfWork.saveInventory).not.toHaveBeenCalled();
  });

  it('rejects invalid quantities, duplicate localities and requests over the limits before a transaction', async () => {
    const invalidRequests = [
      [],
      [{ localityId: 8, quantity: 0 }],
      [{ localityId: 8, quantity: 1.5 }],
      [{ localityId: 8, quantity: 1 }, { localityId: 8, quantity: 1 }],
      [{ localityId: 8, quantity: 21 }],
      Array.from({ length: 11 }, (_, index) => ({ localityId: index + 1, quantity: 1 })),
    ];

    for (const items of invalidRequests) {
      await expect(service.createReservation(MATCH_ID, USER_ID, 'key-1', items))
        .rejects.toBeDefined();
    }
    expect(repository.transaction).not.toHaveBeenCalled();
  });

  it('validates match and authenticated user IDs', async () => {
    await expect(service.createReservation(0, USER_ID, 'key-1', [
      { localityId: 8, quantity: 1 },
    ])).rejects.toBeDefined();
    await expect(service.createReservation(MATCH_ID, '9223372036854775808', 'key-1', [
      { localityId: 8, quantity: 1 },
    ])).rejects.toBeDefined();
    expect(repository.transaction).not.toHaveBeenCalled();
  });

  it('requires an existing Hincha profile and does not create records without it', async () => {
    unitOfWork.hasHinchaProfile.mockResolvedValue(false);

    await expect(service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 1 },
    ])).rejects.toBeInstanceOf(ForbiddenException);

    expect(unitOfWork.saveReservation).not.toHaveBeenCalled();
    expect(unitOfWork.saveReservationItems).not.toHaveBeenCalled();
    expect(unitOfWork.saveInventory).not.toHaveBeenCalled();
  });

  it('rejects a missing match, disabled sale, unassigned venue, or non-scheduled match', async () => {
    unitOfWork.findMatchForUpdate.mockResolvedValue(null);
    await expect(service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 1 },
    ])).rejects.toThrow('no encontrado');

    unitOfWork.findMatchForUpdate.mockResolvedValue({ id: MATCH_ID });
    unitOfWork.findSaleForUpdate.mockResolvedValue({ enabled: false });
    await expect(service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 1 },
    ])).rejects.toBeInstanceOf(ConflictException);

    unitOfWork.findSaleForUpdate.mockResolvedValue({ enabled: true });
    unitOfWork.findMatchDetailForUpdate.mockResolvedValue({
      venueId: null,
      status: MatchStatus.Scheduled,
    });
    await expect(service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 1 },
    ])).rejects.toThrow('escenario asignado');

    unitOfWork.findMatchDetailForUpdate.mockResolvedValue({
      venueId: 3,
      status: MatchStatus.Postponed,
    });
    await expect(service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 1 },
    ])).rejects.toThrow('partidos programados');
  });

  it('rejects inactive, foreign, or unconfigured localities without changing inventory', async () => {
    unitOfWork.findLocalitiesForUpdate.mockResolvedValue([locality(8, { active: false })]);
    await expect(service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 1 },
    ])).rejects.toThrow('inactiva');

    unitOfWork.findLocalitiesForUpdate.mockResolvedValue([locality(8, { venueId: 9 })]);
    await expect(service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 1 },
    ])).rejects.toThrow('no pertenece');

    unitOfWork.findLocalitiesForUpdate.mockResolvedValue([locality(8)]);
    unitOfWork.findInventoriesForUpdate.mockResolvedValue([]);
    await expect(service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 1 },
    ])).rejects.toThrow('No hay inventario configurado');
    expect(unitOfWork.saveReservationItems).not.toHaveBeenCalled();
    expect(unitOfWork.saveInventory).not.toHaveBeenCalled();
  });

  it('rejects requests exceeding availability before saving items or incrementing counters', async () => {
    unitOfWork.findActiveReservedCounts.mockResolvedValue(new Map([[21, 2]]));
    unitOfWork.findInventoriesForUpdate.mockResolvedValue([
      inventory({ capacityLimit: 5, reservedCount: 2, soldCount: 2 }),
    ]);

    await expect(service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 2 },
    ])).rejects.toThrow('Disponibilidad insuficiente');

    expect(unitOfWork.saveReservationItems).not.toHaveBeenCalled();
    expect(unitOfWork.saveInventory).not.toHaveBeenCalled();
  });

  it('creates a 15-minute reservation using server prices and exact BigInt totals', async () => {
    const now = new Date('2026-12-06T22:00:00.000Z').getTime();
    jest.spyOn(Date, 'now').mockReturnValue(now);
    unitOfWork.findInventoriesForUpdate.mockResolvedValue([
      inventory({ priceCop: '999999999999999' }),
    ]);

    const result = await service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 2 },
    ]);

    expect(result.reservation).toMatchObject({
      userId: USER_ID,
      matchId: MATCH_ID,
      status: TicketReservationStatus.PendingPayment,
      expiresAt: new Date(now + 15 * 60 * 1000),
      totalCop: '1999999999999998',
    });
    expect(result.items[0]).toMatchObject({
      inventoryId: 21,
      quantity: 2,
      unitPriceCop: '999999999999999',
    });
    expect(unitOfWork.findLocalitiesForUpdate).toHaveBeenCalledWith([8]);
    expect(unitOfWork.findInventoriesForUpdate).toHaveBeenCalledWith(MATCH_ID, [8]);
    expect(repository.expireDueReservationsForInventoryRows).toHaveBeenCalledWith(
      MATCH_ID,
      [8],
      expect.any(Date),
    );
    expect(unitOfWork.saveInventory).toHaveBeenCalledWith(
      expect.objectContaining({ id: 21, reservedCount: 3 }),
    );
  });

  it('locks multiple localities in sorted order and increments only their inventory rows', async () => {
    const result = await service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 9, quantity: 1 },
      { localityId: 8, quantity: 2 },
    ]);

    expect(unitOfWork.findLocalitiesForUpdate).toHaveBeenCalledWith([8, 9]);
    expect(unitOfWork.findInventoriesForUpdate).toHaveBeenCalledWith(MATCH_ID, [8, 9]);
    expect(result.items.map(item => item.inventoryId)).toEqual([21, 22]);
    expect(unitOfWork.saveInventory).toHaveBeenCalledWith(
      expect.objectContaining({ id: 21, reservedCount: 3 }),
    );
    expect(unitOfWork.saveInventory).toHaveBeenCalledWith(
      expect.objectContaining({ id: 22, reservedCount: 1 }),
    );
  });

  it('returns an existing reservation for the same key and payload without changing counters', async () => {
    const hash = requestHash(MATCH_ID, [{ localityId: 8, quantity: 2 }]);
    const existing = storedReservation(hash);
    unitOfWork.findReservationByIdempotencyKey.mockResolvedValue(existing);

    await expect(service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 2 },
    ])).resolves.toBe(existing);

    expect(unitOfWork.findMatchForUpdate).not.toHaveBeenCalled();
    expect(unitOfWork.saveReservation).not.toHaveBeenCalled();
    expect(unitOfWork.saveInventory).not.toHaveBeenCalled();
  });

  it('returns an idempotent retry before cleanup and user profile rechecks', async () => {
    const hash = requestHash(MATCH_ID, [{ localityId: 8, quantity: 2 }]);
    const existing = storedReservation(hash);
    repository.findByIdempotencyKey.mockResolvedValue(existing);

    await expect(service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 2 },
    ])).resolves.toBe(existing);

    expect(repository.hasHinchaProfile).not.toHaveBeenCalled();
    expect(repository.expireDueReservationsForInventoryRows).not.toHaveBeenCalled();
    expect(repository.transaction).not.toHaveBeenCalled();
  });

  it('creates once, reloads the persisted item relation, and maps an identical retry unchanged', async () => {
    const now = new Date('2026-12-06T22:00:00.000Z').getTime();
    jest.spyOn(Date, 'now').mockReturnValue(now);
    const request = [{ localityId: 8, quantity: 2 }];

    const first = await service.createReservation(MATCH_ID, USER_ID, 'key-1', request);
    const originalExpiry = first.reservation.expiresAt;
    const persisted = {
      reservation: Object.assign(new TicketReservation(), first.reservation),
      items: first.items.map(item => Object.assign(new TicketReservationItem(), item, {
        inventory: Object.assign(new MatchLocalityInventory(), {
          id: item.inventoryId,
          localityId: 8,
        }),
      })),
    };
    repository.findByIdempotencyKey.mockResolvedValue(persisted);
    const reservationSaveCalls = unitOfWork.saveReservation.mock.calls.length;
    const itemSaveCalls = unitOfWork.saveReservationItems.mock.calls.length;
    const inventorySaveCalls = unitOfWork.saveInventory.mock.calls.length;

    const replay = await service.createReservation(MATCH_ID, USER_ID, 'key-1', request);
    const response = new TicketReservationMapper().toResponse(replay, new Date(now));

    expect(replay).toBe(persisted);
    expect(response).toEqual({
      reservationId: first.reservation.id,
      matchId: MATCH_ID,
      status: TicketReservationStatus.PendingPayment,
      expiresAt: originalExpiry,
      totalCop: '90000',
      items: [{ localityId: 8, quantity: 2, unitPriceCop: '45000' }],
    });
    expect(unitOfWork.saveReservation).toHaveBeenCalledTimes(reservationSaveCalls);
    expect(unitOfWork.saveReservationItems).toHaveBeenCalledTimes(itemSaveCalls);
    expect(unitOfWork.saveInventory).toHaveBeenCalledTimes(inventorySaveCalls);
    expect(repository.hasHinchaProfile).toHaveBeenCalledTimes(1);
    expect(repository.expireDueReservationsForInventoryRows).toHaveBeenCalledTimes(1);
  });

  it('returns an expired idempotent reservation without extending it or changing inventory', async () => {
    const expiredAt = new Date('2026-12-06T21:45:00.000Z');
    const existing = {
      reservation: Object.assign(new TicketReservation(), {
        id: 30,
        userId: USER_ID,
        matchId: MATCH_ID,
        status: TicketReservationStatus.PendingPayment,
        idempotencyKey: 'key-1',
        requestHash: requestHash(MATCH_ID, [{ localityId: 8, quantity: 2 }]),
        expiresAt: expiredAt,
        totalCop: '90000',
      }),
      items: [Object.assign(new TicketReservationItem(), {
        reservationId: 30,
        inventoryId: 21,
        quantity: 2,
        unitPriceCop: '45000',
        inventory: inventory({ localityId: 8 }),
      })],
    };
    repository.findByIdempotencyKey.mockResolvedValue(existing);

    const replay = await service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 2 },
    ]);
    const response = new TicketReservationMapper().toResponse(
      replay,
      new Date('2026-12-06T22:00:00.000Z'),
    );

    expect(response.status).toBe(TicketReservationStatus.Expired);
    expect(response.expiresAt).toBe(expiredAt);
    expect(response.totalCop).toBe('90000');
    expect(unitOfWork.saveReservation).not.toHaveBeenCalled();
    expect(unitOfWork.saveReservationItems).not.toHaveBeenCalled();
    expect(unitOfWork.saveInventory).not.toHaveBeenCalled();
    expect(repository.expireDueReservationsForInventoryRows).not.toHaveBeenCalled();
  });

  it('rejects reuse of an idempotency key with a different payload', async () => {
    unitOfWork.findReservationByIdempotencyKey.mockResolvedValue(storedReservation('different'));

    await expect(service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 2 },
    ])).rejects.toThrow('contenido diferente');

    expect(unitOfWork.findMatchForUpdate).not.toHaveBeenCalled();
    expect(unitOfWork.saveInventory).not.toHaveBeenCalled();
  });

  it('recovers concurrent duplicate-key inserts by returning the matching reservation', async () => {
    const hash = requestHash(MATCH_ID, [{ localityId: 8, quantity: 1 }]);
    const existing = storedReservation(hash);
    const duplicateError = new QueryFailedError('INSERT', [], { code: 'ER_DUP_ENTRY' });
    unitOfWork.saveReservation.mockRejectedValue(duplicateError);
    repository.findByIdempotencyKey.mockResolvedValue(existing);

    await expect(service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 1 },
    ])).resolves.toBe(existing);
    expect(unitOfWork.saveInventory).not.toHaveBeenCalled();
  });

  it('propagates item-save failures so the transaction rolls back before counters change', async () => {
    const failure = new Error('No se pudieron guardar los items');
    unitOfWork.saveReservationItems.mockRejectedValue(failure);

    await expect(service.createReservation(MATCH_ID, USER_ID, 'key-1', [
      { localityId: 8, quantity: 1 },
    ])).rejects.toBe(failure);

    expect(repository.transaction).toHaveBeenCalledTimes(1);
    expect(unitOfWork.saveInventory).not.toHaveBeenCalled();
  });

  it('cancels a pending reservation once and verifies ownership from the authenticated user', async () => {
    const reservation = Object.assign(new TicketReservation(), {
      id: 45,
      userId: USER_ID,
      matchId: MATCH_ID,
      status: TicketReservationStatus.PendingPayment,
      expiresAt: new Date(Date.now() + 60_000),
    });
    const result = { reservation, items: [] };
    unitOfWork.findReservationForUserForUpdate.mockResolvedValue(reservation);
    unitOfWork.loadReservationWithItems.mockResolvedValue(result);
    repository.transaction.mockImplementationOnce(async (
      work: (uow: TicketReservationsUnitOfWork) => Promise<unknown>,
    ) => work(unitOfWork as unknown as TicketReservationsUnitOfWork));

    await expect(service.cancelReservation(45, USER_ID)).resolves.toBe(result);
    expect(unitOfWork.releasePendingReservations).toHaveBeenCalledWith(
      [reservation],
      new Map([[45, TicketReservationStatus.Cancelled]]),
    );
    expect(unitOfWork.findMatchForUpdate).toHaveBeenCalledWith(MATCH_ID);
  });

  it('serializes cancellation and expiration so concurrent transitions release inventory once', async () => {
    const reservation = Object.assign(new TicketReservation(), {
      id: 45,
      userId: USER_ID,
      matchId: MATCH_ID,
      status: TicketReservationStatus.PendingPayment,
      expiresAt: new Date(Date.now() - 1),
    });
    unitOfWork.findReservationForUserForUpdate.mockImplementation(async () => reservation);
    unitOfWork.releasePendingReservations.mockImplementation(async (
      reservations: TicketReservation[],
      targetStatuses: Map<number, TicketReservationStatus>,
    ) => {
      if (reservation.status !== TicketReservationStatus.PendingPayment) return 0;
      reservation.status = targetStatuses.get(reservation.id)!;
      return reservations.length;
    });
    let tail: Promise<unknown> = Promise.resolve();
    repository.transaction.mockImplementation((
      work: (uow: TicketReservationsUnitOfWork) => Promise<unknown>,
    ) => {
      const current = tail.then(() => work(
        unitOfWork as unknown as TicketReservationsUnitOfWork,
      ));
      tail = current.catch(() => undefined);
      return current;
    });
    repository.expireDueReservationsBatch.mockImplementation(async () =>
      repository.transaction(async uow => {
        await uow.findMatchForUpdate(MATCH_ID);
        if (reservation.status !== TicketReservationStatus.PendingPayment
            || reservation.expiresAt.getTime() > Date.now()) return 0;
        return uow.releasePendingReservations(
          [reservation],
          new Map([[reservation.id, TicketReservationStatus.Expired]]),
        );
      }));
    unitOfWork.loadReservationWithItems.mockResolvedValue({
      reservation,
      items: [],
    });

    await Promise.all([
      service.cancelReservation(45, USER_ID),
      service.expireDueReservationsBatch(MATCH_ID),
    ]);

    expect(unitOfWork.releasePendingReservations).toHaveBeenCalledTimes(1);
    expect(reservation.status).toBe(TicketReservationStatus.Expired);
  });

  it('does not release inventory for a reservation owned by another user', async () => {
    unitOfWork.findReservationForUserForUpdate.mockResolvedValue(Object.assign(new TicketReservation(), {
      id: 45,
      userId: '123',
      matchId: MATCH_ID,
      status: TicketReservationStatus.PendingPayment,
    }));

    await expect(service.cancelReservation(45, USER_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(unitOfWork.releasePendingReservations).not.toHaveBeenCalled();
  });

  it('lists only the authenticated user reservations after bounded expiration cleanup', async () => {
    const reservations = [storedReservation('hash')];
    repository.findReservationsForUser.mockResolvedValue(reservations);

    await expect(service.findMyReservations(USER_ID)).resolves.toBe(reservations);
    expect(repository.expireDueReservationsForUser).toHaveBeenCalledWith(
      USER_ID,
      expect.any(Date),
      100,
    );
    expect(repository.findReservationsForUser).toHaveBeenCalledWith(USER_ID);
  });

  it('expires the requested owned reservation before returning its current state', async () => {
    const result = storedReservation('hash');
    repository.findReservationForUser.mockResolvedValue(result);

    await expect(service.findMyReservation(30, USER_ID)).resolves.toBe(result);
    expect(repository.expireReservationForUserIfDue).toHaveBeenCalledWith(
      30,
      USER_ID,
      expect.any(Date),
    );
    expect(repository.findReservationForUser).toHaveBeenCalledWith(30, USER_ID);
  });

  it('returns not found for a reservation that does not belong to the authenticated user', async () => {
    repository.findReservationForUser.mockResolvedValue(null);

    await expect(service.findMyReservation(30, USER_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(repository.expireReservationForUserIfDue).toHaveBeenCalledWith(
      30,
      USER_ID,
      expect.any(Date),
    );
  });

  it('marks a pending reservation as expired instead of cancelled when its deadline passed', async () => {
    const reservation = Object.assign(new TicketReservation(), {
      id: 45,
      userId: USER_ID,
      matchId: MATCH_ID,
      status: TicketReservationStatus.PendingPayment,
      expiresAt: new Date(Date.now() - 1),
    });
    unitOfWork.findReservationForUserForUpdate.mockResolvedValue(reservation);
    unitOfWork.loadReservationWithItems.mockResolvedValue({ reservation, items: [] });

    await service.cancelReservation(45, USER_ID);

    expect(unitOfWork.releasePendingReservations).toHaveBeenCalledWith(
      [reservation],
      new Map([[45, TicketReservationStatus.Expired]]),
    );
  });

  it('does not allow confirmed reservations to be cancelled', async () => {
    unitOfWork.findReservationForUserForUpdate.mockResolvedValue(Object.assign(new TicketReservation(), {
      id: 45,
      userId: USER_ID,
      matchId: MATCH_ID,
      status: TicketReservationStatus.Confirmed,
    }));

    await expect(service.cancelReservation(45, USER_ID)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(unitOfWork.releasePendingReservations).not.toHaveBeenCalled();
  });

  it('returns an already cancelled reservation without releasing inventory again', async () => {
    const reservation = Object.assign(new TicketReservation(), {
      id: 45,
      userId: USER_ID,
      matchId: MATCH_ID,
      status: TicketReservationStatus.Cancelled,
      expiresAt: new Date(Date.now() - 60_000),
    });
    const result = { reservation, items: [] };
    unitOfWork.findReservationForUserForUpdate.mockResolvedValue(reservation);
    unitOfWork.loadReservationWithItems.mockResolvedValue(result);

    await expect(service.cancelReservation(45, USER_ID)).resolves.toBe(result);
    expect(unitOfWork.releasePendingReservations).not.toHaveBeenCalled();
  });

  it('expires due reservations in bounded batches', async () => {
    repository.expireDueReservationsBatch.mockResolvedValue(7);

    await expect(service.expireDueReservationsBatch(MATCH_ID)).resolves.toBe(7);
    expect(repository.expireDueReservationsBatch).toHaveBeenCalledWith(
      expect.any(Date),
      100,
      MATCH_ID,
    );
  });

  it('commits expiration and rejects payment work when its deadline has passed', async () => {
    const reservation = Object.assign(new TicketReservation(), {
      id: 45,
      userId: USER_ID,
      matchId: MATCH_ID,
      status: TicketReservationStatus.PendingPayment,
      expiresAt: new Date(Date.now() - 1),
    });
    const paymentWork = jest.fn();
    unitOfWork.findReservationForUpdate.mockResolvedValue(reservation);

    await expect(service.withPayableReservation(45, paymentWork))
      .rejects.toThrow('venció y no puede confirmarse');

    expect(paymentWork).not.toHaveBeenCalled();
    expect(unitOfWork.releasePendingReservations).toHaveBeenCalledWith(
      [reservation],
      new Map([[45, TicketReservationStatus.Expired]]),
    );
  });

  it('runs future payment work under the match and reservation locks while still payable', async () => {
    const reservation = Object.assign(new TicketReservation(), {
      id: 45,
      userId: USER_ID,
      matchId: MATCH_ID,
      status: TicketReservationStatus.PendingPayment,
      expiresAt: new Date(Date.now() + 60_000),
    });
    unitOfWork.findReservationForUpdate.mockResolvedValue(reservation);
    const paymentWork = jest.fn().mockResolvedValue('processed');

    await expect(service.withPayableReservation(45, paymentWork)).resolves.toBe('processed');
    expect(unitOfWork.findMatchForUpdate).toHaveBeenCalledWith(MATCH_ID);
    expect(paymentWork).toHaveBeenCalledWith(
      reservation,
      expect.any(Object),
    );
  });
});
