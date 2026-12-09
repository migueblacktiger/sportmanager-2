import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { validate } from 'class-validator';
import { MatchStatus } from '../match-management/dto/match-status';
import { VenueLocality } from '../venues/localities/entities/venue-locality.entity';
import { ConfigureMatchLocalityInventoryDto } from './dto/configure-match-locality-inventory.dto';
import { MatchLocalityInventory } from './entities/match-locality-inventory.entity';
import { MatchTicketSale } from './entities/match-ticket-sale.entity';
import { TicketInventoryMapper } from './mappers/ticket-inventory.mapper';
import {
  AvailableInventoryRow, TicketInventoryRepository, TicketInventoryUnitOfWork,
} from './repositories/ticket-inventory.repository';
import { TicketInventoryService } from './ticket-inventory.service';

describe('TicketInventoryService', () => {
  let unitOfWork: {
    findMatchForUpdate: jest.Mock;
    findMatchDetailForUpdate: jest.Mock;
    findLocalityForUpdate: jest.Mock;
    findInventoryForUpdate: jest.Mock;
    findSaleForUpdate: jest.Mock;
    countConfiguredInventories: jest.Mock;
    findActiveReservedCount: jest.Mock;
    saveSale: jest.Mock;
    saveInventory: jest.Mock;
  };
  let repository: {
    transaction: jest.Mock;
    findMatch: jest.Mock;
    findAdminInventories: jest.Mock;
    findAvailableInventoryRows: jest.Mock;
  };
  let reservations: {
    expireDueReservationsBatch: jest.Mock;
    expireDueReservationsForInventoryRows: jest.Mock;
  };
  let service: TicketInventoryService;

  const match = { id: 12, scheduledAt: new Date('2027-01-15T18:00:00.000Z') };
  const detail = {
    matchId: 12,
    venueId: 3,
    status: MatchStatus.Scheduled,
  };
  const locality = (overrides: Partial<VenueLocality> = {}) => Object.assign(
    new VenueLocality(),
    {
      id: 8,
      venueId: 3,
      name: 'Oriental',
      normalizedName: 'oriental',
      description: null,
      active: true,
      capacity: 200,
    },
    overrides,
  );
  const inventory = (overrides: Partial<MatchLocalityInventory> = {}) => Object.assign(
    new MatchLocalityInventory(),
    {
      id: 4,
      matchId: 12,
      localityId: 8,
      locality: locality(),
      capacityLimit: 150,
      reservedCount: 0,
      soldCount: 0,
      priceCop: '45000',
    },
    overrides,
  );

  beforeEach(() => {
    unitOfWork = {
      findMatchForUpdate: jest.fn().mockResolvedValue(match),
      findMatchDetailForUpdate: jest.fn().mockResolvedValue(detail),
      findLocalityForUpdate: jest.fn().mockResolvedValue(locality()),
      findInventoryForUpdate: jest.fn().mockResolvedValue(null),
      findSaleForUpdate: jest.fn().mockResolvedValue(null),
      countConfiguredInventories: jest.fn().mockResolvedValue(1),
      findActiveReservedCount: jest.fn().mockResolvedValue(0),
      saveSale: jest.fn().mockImplementation(async (sale: MatchTicketSale) => Object.assign(sale, {
        id: sale.id ?? 6,
        createdAt: new Date('2026-12-06T18:00:00.000Z'),
        updatedAt: new Date('2026-12-06T18:00:00.000Z'),
      })),
      saveInventory: jest.fn().mockImplementation(async (value: MatchLocalityInventory) =>
        Object.assign(value, { id: value.id ?? 4 })),
    };
    repository = {
      transaction: jest.fn(async (
        work: (unit: TicketInventoryUnitOfWork) => Promise<unknown>,
      ) => work(unitOfWork as unknown as TicketInventoryUnitOfWork)),
      findMatch: jest.fn().mockResolvedValue(match),
      findAdminInventories: jest.fn().mockResolvedValue([]),
      findAvailableInventoryRows: jest.fn().mockResolvedValue([]),
    };
    reservations = {
      expireDueReservationsBatch: jest.fn().mockResolvedValue(0),
      expireDueReservationsForInventoryRows: jest.fn().mockResolvedValue(0),
    };
    service = new TicketInventoryService(
      repository as unknown as TicketInventoryRepository,
      new TicketInventoryMapper(),
      reservations as never,
    );
  });

  it('rejects configuration when the match does not exist', async () => {
    unitOfWork.findMatchForUpdate.mockResolvedValue(null);

    await expect(service.configureInventory(404, 8, {
      capacityLimit: 20,
      priceCop: '1000',
    })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.updateSale(404, { enabled: false }))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(unitOfWork.saveInventory).not.toHaveBeenCalled();
  });

  it('rejects inventory and sale activation when the match has no assigned venue', async () => {
    unitOfWork.findMatchDetailForUpdate.mockResolvedValue(null);

    await expect(service.configureInventory(12, 8, {
      capacityLimit: 20,
      priceCop: '1000',
    })).rejects.toBeInstanceOf(ConflictException);
    await expect(service.updateSale(12, { enabled: true }))
      .rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects enabling sales for a match that is not scheduled', async () => {
    unitOfWork.findMatchDetailForUpdate.mockResolvedValue({
      ...detail,
      status: MatchStatus.Postponed,
    });

    await expect(service.updateSale(12, { enabled: true }))
      .rejects.toThrow('solo se puede habilitar para partidos programados');
    expect(unitOfWork.saveSale).not.toHaveBeenCalled();
  });

  it('rejects inventory for a missing locality', async () => {
    unitOfWork.findLocalityForUpdate.mockResolvedValue(null);

    await expect(service.configureInventory(12, 404, {
      capacityLimit: 20,
      priceCop: '1000',
    })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects an inactive locality', async () => {
    unitOfWork.findLocalityForUpdate.mockResolvedValue(locality({ active: false }));

    await expect(service.configureInventory(12, 8, {
      capacityLimit: 20,
      priceCop: '1000',
    })).rejects.toThrow('localidad inactiva');
  });

  it('rejects a locality belonging to another venue', async () => {
    unitOfWork.findLocalityForUpdate.mockResolvedValue(locality({ venueId: 9 }));

    await expect(service.configureInventory(12, 8, {
      capacityLimit: 20,
      priceCop: '1000',
    })).rejects.toThrow('no pertenece al escenario');
  });

  it('rejects a locality without physical capacity', async () => {
    unitOfWork.findLocalityForUpdate.mockResolvedValue(locality({ capacity: null }));

    await expect(service.configureInventory(12, 8, {
      capacityLimit: 20,
      priceCop: '1000',
    })).rejects.toThrow('capacidad física configurada');
  });

  it('rejects a quota above the physical locality capacity', async () => {
    await expect(service.configureInventory(12, 8, {
      capacityLimit: 201,
      priceCop: '1000',
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(unitOfWork.saveInventory).not.toHaveBeenCalled();
  });

  it('validates COP prices as non-negative whole-peso strings', async () => {
    const invalidPrices: unknown[] = ['-1', '1.50', 'abc', '1000000000000000', 45000];
    for (const priceCop of invalidPrices) {
      const dto = Object.assign(new ConfigureMatchLocalityInventoryDto(), {
        capacityLimit: 10,
        priceCop,
      });
      await expect(validate(dto)).resolves.not.toHaveLength(0);
    }

    const free = Object.assign(new ConfigureMatchLocalityInventoryDto(), {
      capacityLimit: 10,
      priceCop: '0',
    });
    await expect(validate(free)).resolves.toHaveLength(0);
  });

  it('validates inventory quotas as positive unsigned integers', async () => {
    const invalidLimits: unknown[] = [0, -1, 1.5, 4_294_967_296];
    for (const capacityLimit of invalidLimits) {
      const dto = Object.assign(new ConfigureMatchLocalityInventoryDto(), {
        capacityLimit,
        priceCop: '1000',
      });
      await expect(validate(dto)).resolves.not.toHaveLength(0);
    }

    const maximum = Object.assign(new ConfigureMatchLocalityInventoryDto(), {
      capacityLimit: 4_294_967_295,
      priceCop: '1000',
    });
    await expect(validate(maximum)).resolves.toHaveLength(0);
  });

  it('updates an existing match/locality inventory instead of creating duplicates', async () => {
    const existing = inventory({ reservedCount: 3, soldCount: 4 });
    unitOfWork.findInventoryForUpdate.mockResolvedValue(existing);
    unitOfWork.findActiveReservedCount.mockResolvedValue(3);

    await expect(service.configureInventory(12, 8, {
      capacityLimit: 20,
      priceCop: '55000',
    })).resolves.toMatchObject({
      id: 4,
      matchId: 12,
      localityId: 8,
      capacityLimit: 20,
      reservedCount: 3,
      soldCount: 4,
      available: 13,
      priceCop: '55000',
    });
    expect(unitOfWork.saveInventory).toHaveBeenCalledTimes(1);
    expect(unitOfWork.saveInventory).toHaveBeenCalledWith(existing);
    expect(reservations.expireDueReservationsForInventoryRows).toHaveBeenCalledWith(
      12,
      [8],
    );
  });

  it('does not alter capacity if stored and active reservation counts differ', async () => {
    unitOfWork.findInventoryForUpdate.mockResolvedValue(inventory({ reservedCount: 5 }));
    unitOfWork.findActiveReservedCount.mockResolvedValue(4);

    await expect(service.configureInventory(12, 8, {
      capacityLimit: 20,
      priceCop: '45000',
    })).rejects.toThrow('contadores de reservas están siendo actualizados');

    expect(unitOfWork.saveInventory).not.toHaveBeenCalled();
  });

  it('does not reduce an inventory quota below reserved plus sold entries', async () => {
    unitOfWork.findInventoryForUpdate.mockResolvedValue(inventory({
      reservedCount: 10,
      soldCount: 5,
    }));
    unitOfWork.findActiveReservedCount.mockResolvedValue(10);

    await expect(service.configureInventory(12, 8, {
      capacityLimit: 14,
      priceCop: '45000',
    })).rejects.toThrow('no puede ser menor que las entradas reservadas o vendidas');
    expect(unitOfWork.saveInventory).not.toHaveBeenCalled();
  });

  it('enables and disables ticket sales', async () => {
    await expect(service.updateSale(12, { enabled: true })).resolves.toMatchObject({
      matchId: 12,
      enabled: true,
    });

    const existing = Object.assign(new MatchTicketSale(), {
      id: 6,
      matchId: 12,
      enabled: true,
      createdAt: new Date('2026-12-06T18:00:00.000Z'),
      updatedAt: new Date('2026-12-06T18:00:00.000Z'),
    });
    unitOfWork.findSaleForUpdate.mockResolvedValue(existing);
    await expect(service.updateSale(12, { enabled: false })).resolves.toMatchObject({
      matchId: 12,
      enabled: false,
    });
    expect(unitOfWork.saveSale).toHaveBeenLastCalledWith(existing);
  });

  it('requires at least one active locality with configured quota and price to enable sales', async () => {
    unitOfWork.countConfiguredInventories.mockResolvedValue(0);

    await expect(service.updateSale(12, { enabled: true }))
      .rejects.toThrow('al menos una localidad activa');
    expect(unitOfWork.saveSale).not.toHaveBeenCalled();
  });

  it('returns only available public matches and aggregates locality availability', async () => {
    repository.findAvailableInventoryRows.mockResolvedValue([
      {
        matchId: 12,
        scheduledAt: match.scheduledAt,
        venueId: 3,
        venueName: 'Coliseo',
        localityId: 8,
        localityName: 'Oriental',
        capacityLimit: 150,
        available: 100,
        priceCop: '45000',
      },
      {
        matchId: 12,
        scheduledAt: match.scheduledAt,
        venueId: 3,
        venueName: 'Coliseo',
        localityId: 9,
        localityName: 'Occidental',
        capacityLimit: 50,
        available: 25,
        priceCop: '50000',
      },
    ] satisfies AvailableInventoryRow[]);

    await expect(service.findAvailableMatches()).resolves.toEqual([{
      matchId: 12,
      scheduledAt: match.scheduledAt,
      venueId: 3,
      venueName: 'Coliseo',
      availableLocalitiesCount: 2,
      availableTicketsCount: 125,
    }]);
    expect(reservations.expireDueReservationsBatch).toHaveBeenCalledWith();
  });

  it('returns public locality availability without administrative counters', async () => {
    repository.findAvailableInventoryRows.mockResolvedValue([{
      matchId: 12,
      scheduledAt: match.scheduledAt,
      venueId: 3,
      venueName: 'Coliseo',
      localityId: 8,
      localityName: 'Oriental',
      capacityLimit: 150,
      available: 93,
      priceCop: '45000',
    }]);

    await expect(service.findAvailableLocalities(12)).resolves.toEqual([{
      localityId: 8,
      name: 'Oriental',
      capacityLimit: 150,
      available: 93,
      priceCop: '45000',
    }]);
    expect(repository.findAvailableInventoryRows).toHaveBeenCalledWith(12);
    expect(reservations.expireDueReservationsBatch).toHaveBeenCalledWith(12);
  });
});
