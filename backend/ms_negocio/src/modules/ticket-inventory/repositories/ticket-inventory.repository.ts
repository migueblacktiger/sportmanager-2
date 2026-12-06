import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Match } from '../../matches/entities/match.entity';
import { MatchDetail } from '../../match-management/entities/match-detail.entity';
import { MatchStatus } from '../../match-management/dto/match-status';
import { Venue } from '../../venues/entities/venue.entity';
import { VenueLocality } from '../../venues/localities/entities/venue-locality.entity';
import { MatchLocalityInventory } from '../entities/match-locality-inventory.entity';
import { MatchTicketSale } from '../entities/match-ticket-sale.entity';

export interface AvailableInventoryRow {
  matchId: number | string;
  scheduledAt: Date | string;
  venueId: number | string;
  venueName: string;
  localityId: number | string;
  localityName: string;
  capacityLimit: number | string;
  available: number | string;
  priceCop: string;
}

export class TicketInventoryUnitOfWork {
  constructor(private readonly manager: EntityManager) {}

  findMatchForUpdate(id: number): Promise<Match | null> {
    return this.manager.getRepository(Match).findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }

  findMatchDetailForUpdate(matchId: number): Promise<MatchDetail | null> {
    return this.manager.getRepository(MatchDetail).findOne({
      where: { matchId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  findLocalityForUpdate(id: number): Promise<VenueLocality | null> {
    return this.manager.getRepository(VenueLocality).findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }

  findInventoryForUpdate(
    matchId: number,
    localityId: number,
  ): Promise<MatchLocalityInventory | null> {
    return this.manager.getRepository(MatchLocalityInventory).findOne({
      where: { matchId, localityId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  findSaleForUpdate(matchId: number): Promise<MatchTicketSale | null> {
    return this.manager.getRepository(MatchTicketSale).findOne({
      where: { matchId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  countConfiguredInventories(matchId: number, venueId: number): Promise<number> {
    return this.manager.getRepository(MatchLocalityInventory)
      .createQueryBuilder('inventory')
      .innerJoin('inventory.locality', 'locality')
      .where('inventory.matchId = :matchId', { matchId })
      .andWhere('locality.venueId = :venueId', { venueId })
      .andWhere('locality.active = :active', { active: true })
      .andWhere('locality.capacity IS NOT NULL')
      .andWhere('inventory.capacityLimit <= locality.capacity')
      .getCount();
  }

  saveSale(sale: MatchTicketSale): Promise<MatchTicketSale> {
    return this.manager.getRepository(MatchTicketSale).save(sale);
  }

  saveInventory(inventory: MatchLocalityInventory): Promise<MatchLocalityInventory> {
    return this.manager.getRepository(MatchLocalityInventory).save(inventory);
  }
}

@Injectable()
export class TicketInventoryRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  transaction<T>(
    work: (unitOfWork: TicketInventoryUnitOfWork) => Promise<T>,
  ): Promise<T> {
    return this.dataSource.transaction(manager => work(new TicketInventoryUnitOfWork(manager)));
  }

  findMatch(id: number): Promise<Match | null> {
    return this.dataSource.getRepository(Match).findOneBy({ id });
  }

  findAdminInventories(matchId: number): Promise<MatchLocalityInventory[]> {
    return this.dataSource.getRepository(MatchLocalityInventory).find({
      where: { matchId },
      relations: { locality: true },
      order: { localityId: 'ASC' },
    });
  }

  findAvailableInventoryRows(matchId?: number): Promise<AvailableInventoryRow[]> {
    const query = this.dataSource.getRepository(MatchLocalityInventory)
      .createQueryBuilder('inventory')
      .innerJoin(Match, 'match', 'match.id = inventory.matchId')
      .innerJoin(MatchTicketSale, 'sale', 'sale.matchId = match.id')
      .innerJoin(MatchDetail, 'detail', 'detail.matchId = match.id')
      .innerJoin(Venue, 'venue', 'venue.id = detail.venueId')
      .innerJoin(VenueLocality, 'locality', 'locality.id = inventory.localityId')
      .select('match.id', 'matchId')
      .addSelect('match.scheduledAt', 'scheduledAt')
      .addSelect('venue.id', 'venueId')
      .addSelect('venue.name', 'venueName')
      .addSelect('locality.id', 'localityId')
      .addSelect('locality.name', 'localityName')
      .addSelect('inventory.capacityLimit', 'capacityLimit')
      .addSelect(
        'inventory.capacityLimit - inventory.reservedCount - inventory.soldCount',
        'available',
      )
      .addSelect('inventory.priceCop', 'priceCop')
      .where('sale.enabled = :enabled', { enabled: true })
      .andWhere('detail.status = :status', { status: MatchStatus.Scheduled })
      .andWhere('detail.venueId IS NOT NULL')
      .andWhere('locality.venueId = detail.venueId')
      .andWhere('locality.active = :active', { active: true })
      .andWhere('locality.capacity IS NOT NULL')
      .andWhere('inventory.capacityLimit <= locality.capacity')
      .andWhere('inventory.capacityLimit > inventory.reservedCount + inventory.soldCount');
    if (matchId !== undefined) query.andWhere('match.id = :matchId', { matchId });
    return query
      .orderBy('match.scheduledAt', 'ASC')
      .addOrderBy('match.id', 'ASC')
      .addOrderBy('locality.id', 'ASC')
      .getRawMany<AvailableInventoryRow>();
  }
}
