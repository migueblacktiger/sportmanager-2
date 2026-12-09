import { DataSource } from 'typeorm';
import { MatchDetail } from '../../match-management/entities/match-detail.entity';
import { Match } from '../../matches/entities/match.entity';
import { Venue } from '../../venues/entities/venue.entity';
import { VenueLocality } from '../../venues/localities/entities/venue-locality.entity';
import { MatchLocalityInventory } from '../entities/match-locality-inventory.entity';
import { MatchTicketSale } from '../entities/match-ticket-sale.entity';
import { TicketInventoryRepository } from './ticket-inventory.repository';

describe('TicketInventoryRepository public inventory queries', () => {
  function setup() {
    const queryBuilder = {
      innerJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      setParameters: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([]),
    };
    const dataSource = {
      getRepository: jest.fn().mockReturnValue({
        createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
      }),
    };
    return {
      repository: new TicketInventoryRepository(dataSource as unknown as DataSource),
      queryBuilder,
    };
  }

  it('filters public results to enabled scheduled matches with available active locality inventory', async () => {
    const { repository, queryBuilder } = setup();

    await repository.findAvailableInventoryRows();

    expect(queryBuilder.innerJoin).toHaveBeenCalledWith(
      MatchTicketSale,
      'sale',
      'sale.matchId = match.id',
    );
    expect(queryBuilder.innerJoin).toHaveBeenCalledWith(
      MatchDetail,
      'detail',
      'detail.matchId = match.id',
    );
    expect(queryBuilder.innerJoin).toHaveBeenCalledWith(
      VenueLocality,
      'locality',
      'locality.id = inventory.localityId',
    );
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'detail.status = :status',
      { status: 'scheduled' },
    );
    expect(queryBuilder.where).toHaveBeenCalledWith(
      'sale.enabled = :enabled',
      { enabled: true },
    );
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'locality.active = :active',
      { active: true },
    );
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'locality.venueId = detail.venueId',
    );
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'inventory.capacityLimit <= locality.capacity',
    );
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('reservation.expires_at > :availabilityAsOf'),
    );
    expect(queryBuilder.setParameters).toHaveBeenCalledWith({
      pendingStatus: 'PENDING_PAYMENT',
      availabilityAsOf: expect.any(Date),
    });
  });

  it('scopes the public locality query to the requested match', async () => {
    const { repository, queryBuilder } = setup();

    await repository.findAvailableInventoryRows(12);

    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'match.id = :matchId',
      { matchId: 12 },
    );
  });
});
