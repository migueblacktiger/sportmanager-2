import { DataSource, EntityManager } from 'typeorm';
import { MatchLocalityInventory } from '../../../ticket-inventory/entities/match-locality-inventory.entity';
import { VenueLocality } from '../entities/venue-locality.entity';
import {
  VenueLocalitiesRepository, VenueLocalityCapacityConflictError,
} from './venue-localities.repository';

describe('VenueLocalitiesRepository capacity guard', () => {
  const locality = Object.assign(new VenueLocality(), {
    id: 4,
    venueId: 2,
    name: 'Norte',
    normalizedName: 'norte',
    description: null,
    active: true,
    capacity: 100,
  });

  function setup(commitmentCount: number) {
    const queryBuilder = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getCount: jest.fn().mockResolvedValue(commitmentCount),
    };
    const localityRepository = {
      findOne: jest.fn().mockResolvedValue({ ...locality }),
      save: jest.fn().mockImplementation(async (value: VenueLocality) => value),
    };
    const inventoryRepository = {
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
    };
    const manager = {
      getRepository: jest.fn((entity: unknown) => (
        entity === VenueLocality ? localityRepository : inventoryRepository
      )),
    };
    const dataSource = {
      transaction: jest.fn((work: (transactionManager: EntityManager) => Promise<unknown>) =>
        work(manager as unknown as EntityManager)),
    };
    return {
      repository: new VenueLocalitiesRepository(dataSource as unknown as DataSource),
      localityRepository,
      inventoryRepository,
      queryBuilder,
    };
  }

  it('rejects lowering physical capacity below a configured or committed quota', async () => {
    const { repository, localityRepository } = setup(1);

    await expect(repository.saveWithCapacityGuard(locality))
      .rejects.toBeInstanceOf(VenueLocalityCapacityConflictError);
    expect(localityRepository.save).not.toHaveBeenCalled();
  });

  it('locks the locality and saves capacity when inventory remains within the limit', async () => {
    const { repository, localityRepository, inventoryRepository, queryBuilder } = setup(0);

    await expect(repository.saveWithCapacityGuard(locality)).resolves.toMatchObject({
      capacity: 100,
    });
    expect(localityRepository.findOne).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 4, venueId: 2 },
      lock: { mode: 'pessimistic_write' },
    }));
    expect(inventoryRepository.createQueryBuilder).toHaveBeenCalledWith('inventory');
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      '(inventory.capacityLimit > :capacity OR inventory.reservedCount + inventory.soldCount > :capacity)',
      { capacity: 100 },
    );
    expect(localityRepository.save).toHaveBeenCalled();
  });
});
