import {
  InternalServerErrorException, ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { MatchLocalityInventory } from '../entities/match-locality-inventory.entity';
import { VenueLocality } from '../../venues/localities/entities/venue-locality.entity';
import { TicketReservation, TicketReservationStatus } from '../entities/ticket-reservation.entity';
import { TicketReservationItem } from '../entities/ticket-reservation-item.entity';
import { TicketReservationMapper } from '../mappers/ticket-reservation.mapper';
import {
  TicketReservationsRepository, TicketReservationsUnitOfWork,
} from './ticket-reservations.repository';

describe('TicketReservationsRepository row locks', () => {
  function makeQueryBuilder() {
    return {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
    };
  }

  it('locks requested localities in ascending ID order', async () => {
    const queryBuilder = makeQueryBuilder();
    const manager = {
      getRepository: jest.fn().mockReturnValue({ createQueryBuilder: () => queryBuilder }),
    } as unknown as EntityManager;
    const unitOfWork = new TicketReservationsUnitOfWork(manager);

    await unitOfWork.findLocalitiesForUpdate([9, 8]);

    expect(manager.getRepository).toHaveBeenCalledWith(VenueLocality);
    expect(queryBuilder.where).toHaveBeenCalledWith(
      'locality.id IN (:...localityIds)',
      { localityIds: [9, 8] },
    );
    expect(queryBuilder.orderBy).toHaveBeenCalledWith('locality.id', 'ASC');
    expect(queryBuilder.setLock).toHaveBeenCalledWith('pessimistic_write');
  });

  it('locks inventories for the match in ascending inventory ID order', async () => {
    const queryBuilder = makeQueryBuilder();
    const manager = {
      getRepository: jest.fn().mockReturnValue({ createQueryBuilder: () => queryBuilder }),
    } as unknown as EntityManager;
    const unitOfWork = new TicketReservationsUnitOfWork(manager);

    await unitOfWork.findInventoriesForUpdate(12, [8, 9]);

    expect(manager.getRepository).toHaveBeenCalledWith(MatchLocalityInventory);
    expect(queryBuilder.where).toHaveBeenCalledWith(
      'inventory.matchId = :matchId',
      { matchId: 12 },
    );
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'inventory.localityId IN (:...localityIds)',
      { localityIds: [8, 9] },
    );
    expect(queryBuilder.orderBy).toHaveBeenCalledWith('inventory.id', 'ASC');
    expect(queryBuilder.setLock).toHaveBeenCalledWith('pessimistic_write');
  });

  it('locks selected reservations in ascending ID order', async () => {
    const find = jest.fn().mockResolvedValue([]);
    const manager = {
      getRepository: jest.fn().mockReturnValue({ find }),
    } as unknown as EntityManager;
    const unitOfWork = new TicketReservationsUnitOfWork(manager);

    await unitOfWork.findReservationsForUpdate([42, 30]);

    expect(find).toHaveBeenCalledWith({
      where: { id: expect.anything() },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
  });

  it('uses a READ COMMITTED database transaction and propagates failures', async () => {
    const failure = new Error('transaction failed');
    const transaction = jest.fn(async (
      isolation: string,
      work: (manager: EntityManager) => Promise<unknown>,
    ) => {
      expect(isolation).toBe('READ COMMITTED');
      return work({} as EntityManager);
    });
    const repository = new TicketReservationsRepository({
      transaction,
    } as unknown as DataSource);

    await expect(repository.transaction(async () => { throw failure; })).rejects.toBe(failure);
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it('reloads inventory relations for idempotent replay before response mapping', async () => {
    const storedReservation = Object.assign(new TicketReservation(), {
      id: 1,
      userId: '123',
      matchId: 3,
      status: TicketReservationStatus.PendingPayment,
      idempotencyKey: 'prueba-reserva-hu-ge-04-001',
      requestHash: 'same-request',
      expiresAt: new Date('2026-12-08T21:00:00.000Z'),
      totalCop: '90000',
    });
    const storedItem = Object.assign(new TicketReservationItem(), {
      id: 1,
      reservationId: 1,
      inventoryId: 7,
      quantity: 2,
      unitPriceCop: '45000',
      inventory: Object.assign(new MatchLocalityInventory(), {
        id: 7,
        localityId: 3,
      }),
    });
    const reservationFindOne = jest.fn().mockResolvedValue(storedReservation);
    const itemFind = jest.fn().mockResolvedValue([storedItem]);
    const dataSource = {
      getRepository: jest.fn((entity: unknown) => {
        if (entity === TicketReservation) return { findOneBy: reservationFindOne };
        if (entity === TicketReservationItem) return { find: itemFind };
        throw new Error('Unexpected repository');
      }),
    } as unknown as DataSource;
    const repository = new TicketReservationsRepository(dataSource);

    const replay = await repository.findByIdempotencyKey(
      '123',
      'prueba-reserva-hu-ge-04-001',
    );

    expect(reservationFindOne).toHaveBeenCalledWith(expect.objectContaining({
      idempotencyKey: 'prueba-reserva-hu-ge-04-001',
      userId: expect.anything(),
    }));
    expect(itemFind).toHaveBeenCalledWith({
      where: { reservationId: 1 },
      relations: { inventory: true },
      order: { id: 'ASC' },
    });
    expect(new TicketReservationMapper().toResponse(
      replay!,
      new Date('2026-12-08T20:00:00.000Z'),
    )).toEqual({
      reservationId: 1,
      matchId: 3,
      status: TicketReservationStatus.PendingPayment,
      expiresAt: storedReservation.expiresAt,
      totalCop: '90000',
      items: [{ localityId: 3, quantity: 2, unitPriceCop: '45000' }],
    });
  });

  it('cleans more than 100 affected reservations in separate bounded transactions', async () => {
    const transaction = jest.fn(async (
      _isolation: string,
      work: (manager: EntityManager) => Promise<unknown>,
    ) => work({} as EntityManager));
    const repository = new TicketReservationsRepository({
      transaction,
    } as unknown as DataSource);
    const matchLock = jest.spyOn(
      TicketReservationsUnitOfWork.prototype,
      'findMatchForUpdate',
    ).mockResolvedValue({ id: 12 } as never);
    const cleanBatch = jest.spyOn(
      TicketReservationsUnitOfWork.prototype,
      'expireDueReservationsForInventoryRows',
    ).mockResolvedValueOnce(100).mockResolvedValueOnce(37);

    await expect(repository.expireDueReservationsForInventoryRows(
      12,
      [8],
      new Date('2026-12-08T20:00:00.000Z'),
    )).resolves.toBe(137);

    expect(transaction).toHaveBeenCalledTimes(2);
    expect(matchLock).toHaveBeenCalledTimes(2);
    expect(cleanBatch).toHaveBeenCalledTimes(2);
    expect(cleanBatch).toHaveBeenNthCalledWith(
      1,
      12,
      [8],
      new Date('2026-12-08T20:00:00.000Z'),
    );
    expect(cleanBatch).toHaveBeenNthCalledWith(
      2,
      12,
      [8],
      new Date('2026-12-08T20:00:00.000Z'),
    );
    matchLock.mockRestore();
    cleanBatch.mockRestore();
  });

  it('stops after the operational limit and returns a recoverable error if more remain', async () => {
    const transaction = jest.fn(async (
      _isolation: string,
      work: (manager: EntityManager) => Promise<unknown>,
    ) => work({} as EntityManager));
    const repository = new TicketReservationsRepository({
      transaction,
    } as unknown as DataSource);
    const matchLock = jest.spyOn(
      TicketReservationsUnitOfWork.prototype,
      'findMatchForUpdate',
    ).mockResolvedValue({ id: 12 } as never);
    const cleanBatch = jest.spyOn(
      TicketReservationsUnitOfWork.prototype,
      'expireDueReservationsForInventoryRows',
    ).mockResolvedValue(100);
    const hasMore = jest.spyOn(
      TicketReservationsUnitOfWork.prototype,
      'hasDueReservationsForInventoryRows',
    ).mockResolvedValue(true);

    await expect(repository.expireDueReservationsForInventoryRows(
      12,
      [8],
      new Date(),
    )).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(cleanBatch).toHaveBeenCalledTimes(10);
    expect(transaction).toHaveBeenCalledTimes(11);
    expect(hasMore).toHaveBeenCalledTimes(1);
    matchLock.mockRestore();
    cleanBatch.mockRestore();
    hasMore.mockRestore();
  });

  it('releases item quantities in inventory ID order and does not release twice', async () => {
    const inventoryRows = [
      Object.assign(new MatchLocalityInventory(), {
        id: 21, matchId: 12, reservedCount: 1, soldCount: 0,
      }),
      Object.assign(new MatchLocalityInventory(), {
        id: 22, matchId: 12, reservedCount: 2, soldCount: 0,
      }),
    ];
    const items = [
      Object.assign(new TicketReservationItem(), {
        reservationId: 30, inventoryId: 22, quantity: 2,
      }),
      Object.assign(new TicketReservationItem(), {
        reservationId: 30, inventoryId: 21, quantity: 1,
      }),
    ];
    const inventoryQuery = makeQueryBuilder();
    inventoryQuery.getMany.mockResolvedValue(inventoryRows);
    const reservationItems = { find: jest.fn().mockResolvedValue(items) };
    const inventories = {
      createQueryBuilder: jest.fn().mockReturnValue(inventoryQuery),
      save: jest.fn().mockImplementation(async (inventory: MatchLocalityInventory) => inventory),
    };
    const reservations = {
      save: jest.fn().mockImplementation(async (values: TicketReservation[]) => values),
    };
    const manager = {
      getRepository: jest.fn((entity: unknown) => {
        if (entity === TicketReservationItem) return reservationItems;
        if (entity === MatchLocalityInventory) return inventories;
        if (entity === TicketReservation) return reservations;
        throw new Error('Unexpected repository');
      }),
    } as unknown as EntityManager;
    const unitOfWork = new TicketReservationsUnitOfWork(manager);
    const reservation = Object.assign(new TicketReservation(), {
      id: 30,
      matchId: 12,
      status: TicketReservationStatus.PendingPayment,
    });
    const targetStatuses = new Map([[30, TicketReservationStatus.Expired]]);

    await expect(unitOfWork.releasePendingReservations(
      [reservation],
      targetStatuses,
    )).resolves.toBe(1);
    expect(inventoryQuery.where).toHaveBeenCalledWith(
      'inventory.id IN (:...inventoryIds)',
      { inventoryIds: [21, 22] },
    );
    expect(inventoryRows.map(inventory => inventory.reservedCount)).toEqual([0, 0]);
    expect(reservation.status).toBe(TicketReservationStatus.Expired);

    await expect(unitOfWork.releasePendingReservations(
      [reservation],
      targetStatuses,
    )).resolves.toBe(0);
    expect(inventories.save).toHaveBeenCalledTimes(2);
  });

  it('rejects counter underflow without changing states or counters', async () => {
    const inventory = Object.assign(new MatchLocalityInventory(), {
      id: 21, matchId: 12, reservedCount: 0, soldCount: 0,
    });
    const inventoryQuery = makeQueryBuilder();
    inventoryQuery.getMany.mockResolvedValue([inventory]);
    const reservation = Object.assign(new TicketReservation(), {
      id: 30,
      matchId: 12,
      status: TicketReservationStatus.PendingPayment,
    });
    const manager = {
      getRepository: jest.fn((entity: unknown) => {
        if (entity === TicketReservationItem) {
          return {
            find: jest.fn().mockResolvedValue([Object.assign(new TicketReservationItem(), {
              reservationId: 30, inventoryId: 21, quantity: 1,
            })]),
          };
        }
        if (entity === MatchLocalityInventory) {
          return { createQueryBuilder: jest.fn().mockReturnValue(inventoryQuery), save: jest.fn() };
        }
        if (entity === TicketReservation) return { save: jest.fn() };
        throw new Error('Unexpected repository');
      }),
    } as unknown as EntityManager;
    const unitOfWork = new TicketReservationsUnitOfWork(manager);

    await expect(unitOfWork.releasePendingReservations(
      [reservation],
      new Map([[30, TicketReservationStatus.Cancelled]]),
    )).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(reservation.status).toBe(TicketReservationStatus.PendingPayment);
    expect(inventory.reservedCount).toBe(0);
  });
});
