import { Team } from '../../teams/entities/team.entity';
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
import {
  TicketReservation, TicketReservationStatus,
} from '../entities/ticket-reservation.entity';
import { TicketReservationItem } from '../entities/ticket-reservation-item.entity';

export interface AvailableInventoryRow {
  matchId: number | string;
  scheduledAt: Date | string;
  venueId: number | string;
  venueName: string;
  homeTeamName?: string;
  awayTeamName?: string;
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

  async findActiveReservedCount(inventoryId: number, now: Date): Promise<number> {
    const row = await this.manager.getRepository(TicketReservationItem)
      .createQueryBuilder('reservationItem')
      .innerJoin(
        TicketReservation,
        'reservation',
        'reservation.id = reservationItem.reservationId',
      )
      .select('COALESCE(SUM(reservationItem.quantity), 0)', 'reservedCount')
      .where('reservationItem.inventoryId = :inventoryId', { inventoryId })
      .andWhere('reservation.status = :status', {
        status: TicketReservationStatus.PendingPayment,
      })
      .andWhere('reservation.expiresAt > :now', { now })
      .getRawOne<{ reservedCount: number | string }>();
    return Number(row?.reservedCount ?? 0);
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

  async findSaleSetup(matchId: number) {
    const [sale, detail] = await Promise.all([
      this.dataSource.getRepository(MatchTicketSale).findOneBy({ matchId }),
      this.dataSource.getRepository(MatchDetail).findOneBy({ matchId }),
    ]);
    const venueId = detail?.venueId ?? null;
    const localities = venueId === null ? [] : await this.dataSource.getRepository(VenueLocality)
      .find({ where: { venueId }, order: { name: 'ASC' } });
    return {
      matchId, enabled: sale?.enabled ?? false, venueId,
      localities: localities.map(({ id, name, active, capacity }) => ({ id, name, active, capacity })),
    };
  }

  async findAdminInventories(
    matchId: number,
    now: Date = new Date(),
  ): Promise<MatchLocalityInventory[]> {
    const inventories = await this.dataSource.getRepository(MatchLocalityInventory).find({
      where: { matchId },
      relations: { locality: true },
      order: { localityId: 'ASC' },
    });
    if (inventories.length === 0) return inventories;
    const inventoryIds = inventories.map(inventory => inventory.id);
    const rows = await this.dataSource.getRepository(TicketReservationItem)
      .createQueryBuilder('reservationItem')
      .innerJoin(
        TicketReservation,
        'reservation',
        'reservation.id = reservationItem.reservationId',
      )
      .select('reservationItem.inventoryId', 'inventoryId')
      .addSelect('SUM(reservationItem.quantity)', 'reservedCount')
      .where('reservationItem.inventoryId IN (:...inventoryIds)', { inventoryIds })
      .andWhere('reservation.status = :status', {
        status: TicketReservationStatus.PendingPayment,
      })
      .andWhere('reservation.expiresAt > :now', { now })
      .groupBy('reservationItem.inventoryId')
      .getRawMany<{ inventoryId: number | string; reservedCount: number | string }>();
    const activeCountByInventory = new Map(
      rows.map(row => [Number(row.inventoryId), Number(row.reservedCount)]),
    );
    for (const inventory of inventories) {
      inventory.reservedCount = activeCountByInventory.get(inventory.id) ?? 0;
    }
    return inventories;
  }

  findAvailableInventoryRows(
    matchId?: number,
    now: Date = new Date(),
  ): Promise<AvailableInventoryRow[]> {
    const query = this.dataSource.getRepository(MatchLocalityInventory)
      .createQueryBuilder('inventory')
      .innerJoin(Match, 'match', 'match.id = inventory.matchId')
      .innerJoin(Team, 'home', 'home.id = match.homeTeamId')
      .innerJoin(Team, 'away', 'away.id = match.awayTeamId')
      .innerJoin(MatchTicketSale, 'sale', 'sale.matchId = match.id')
      .innerJoin(MatchDetail, 'detail', 'detail.matchId = match.id')
      .innerJoin(Venue, 'venue', 'venue.id = detail.venueId')
      .innerJoin(VenueLocality, 'locality', 'locality.id = inventory.localityId')
      .select('match.id', 'matchId')
      .addSelect('match.scheduledAt', 'scheduledAt')
      .addSelect('home.name', 'homeTeamName')
      .addSelect('away.name', 'awayTeamName')
      .addSelect('venue.id', 'venueId')
      .addSelect('venue.name', 'venueName')
      .addSelect('locality.id', 'localityId')
      .addSelect('locality.name', 'localityName')
      .addSelect('inventory.capacityLimit', 'capacityLimit')
      .addSelect(
        `inventory.capacityLimit - COALESCE((
          SELECT SUM(reservationItem.quantity)
          FROM ticket_reservation_items reservationItem
          INNER JOIN ticket_reservations reservation
            ON reservation.id = reservationItem.reservation_id
          WHERE reservationItem.inventory_id = inventory.id
            AND reservation.status = :pendingStatus
            AND reservation.expires_at > :availabilityAsOf
        ), 0) - inventory.soldCount`,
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
      .andWhere(`inventory.capacityLimit > COALESCE((
        SELECT SUM(reservationItem.quantity)
        FROM ticket_reservation_items reservationItem
        INNER JOIN ticket_reservations reservation
          ON reservation.id = reservationItem.reservation_id
        WHERE reservationItem.inventory_id = inventory.id
          AND reservation.status = :pendingStatus
          AND reservation.expires_at > :availabilityAsOf
      ), 0) + inventory.soldCount`)
      .setParameters({
        pendingStatus: TicketReservationStatus.PendingPayment,
        availabilityAsOf: now,
      });
    if (matchId !== undefined) query.andWhere('match.id = :matchId', { matchId });
    return query
      .orderBy('match.scheduledAt', 'ASC')
      .addOrderBy('match.id', 'ASC')
      .addOrderBy('locality.id', 'ASC')
      .getRawMany<AvailableInventoryRow>();
  }
}
