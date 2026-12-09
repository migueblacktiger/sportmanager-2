import {
  Injectable, InternalServerErrorException, NotFoundException, ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  DataSource, EntityManager, FindOptionsWhere, In, LessThanOrEqual, Raw,
} from 'typeorm';
import { Hincha } from '../../hinchas/entities/hincha.entity';
import { Match } from '../../matches/entities/match.entity';
import { MatchDetail } from '../../match-management/entities/match-detail.entity';
import { Venue } from '../../venues/entities/venue.entity';
import { VenueLocality } from '../../venues/localities/entities/venue-locality.entity';
import { MatchLocalityInventory } from '../entities/match-locality-inventory.entity';
import { MatchTicketSale } from '../entities/match-ticket-sale.entity';
import { TicketReservationItem } from '../entities/ticket-reservation-item.entity';
import {
  TicketReservation, TicketReservationStatus,
} from '../entities/ticket-reservation.entity';

export interface TicketReservationWithItems {
  reservation: TicketReservation;
  items: TicketReservationItem[];
}

const EXPIRATION_BATCH_SIZE = 100;
const MAX_RESERVATION_CLEANUP_BATCHES = 10;

function userIdEquals(userId: string) {
  return { userId: Raw(column => `${column} = CAST(:userId AS SIGNED)`, { userId }) };
}

export class TicketReservationsUnitOfWork {
  constructor(private readonly manager: EntityManager) {}

  hasHinchaProfile(userId: string): Promise<boolean> {
    return this.manager.existsBy(Hincha, userIdEquals(userId));
  }

  findReservationByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<TicketReservationWithItems | null> {
    return this.loadReservation(userId, idempotencyKey);
  }

  private async loadReservation(
    userId: string,
    idempotencyKey: string,
  ): Promise<TicketReservationWithItems | null> {
    const reservation = await this.manager.getRepository(TicketReservation).findOneBy({
      ...userIdEquals(userId),
      idempotencyKey,
    });
    if (!reservation) return null;
    const items = await this.manager.getRepository(TicketReservationItem).find({
      where: { reservationId: reservation.id },
      relations: { inventory: true },
      order: { id: 'ASC' },
    });
    return { reservation, items };
  }

  findReservationForUpdate(reservationId: number): Promise<TicketReservation | null> {
    return this.manager.getRepository(TicketReservation).findOne({
      where: { id: reservationId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  findReservationForUserForUpdate(
    reservationId: number,
    userId: string,
  ): Promise<TicketReservation | null> {
    return this.manager.getRepository(TicketReservation).findOne({
      where: { id: reservationId, ...userIdEquals(userId) },
      lock: { mode: 'pessimistic_write' },
    });
  }

  async loadReservationWithItems(reservationId: number): Promise<TicketReservationWithItems | null> {
    const reservation = await this.manager.getRepository(TicketReservation).findOneBy({
      id: reservationId,
    });
    if (!reservation) return null;
    const items = await this.manager.getRepository(TicketReservationItem).find({
      where: { reservationId },
      relations: { inventory: { locality: true } },
      order: { id: 'ASC' },
    });
    return { reservation, items };
  }

  findMatchForUpdate(matchId: number): Promise<Match | null> {
    return this.manager.getRepository(Match).findOne({
      where: { id: matchId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  findSaleForUpdate(matchId: number): Promise<MatchTicketSale | null> {
    return this.manager.getRepository(MatchTicketSale).findOne({
      where: { matchId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  findMatchDetailForUpdate(matchId: number): Promise<MatchDetail | null> {
    return this.manager.getRepository(MatchDetail).findOne({
      where: { matchId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  findVenueForShare(venueId: number): Promise<Venue | null> {
    return this.manager.getRepository(Venue).findOne({
      where: { id: venueId },
      lock: { mode: 'pessimistic_read' },
    });
  }

  findLocalitiesForUpdate(localityIds: number[]): Promise<VenueLocality[]> {
    return this.manager.getRepository(VenueLocality)
      .createQueryBuilder('locality')
      .where('locality.id IN (:...localityIds)', { localityIds })
      .orderBy('locality.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();
  }

  findInventoriesForUpdate(
    matchId: number,
    localityIds: number[],
  ): Promise<MatchLocalityInventory[]> {
    return this.manager.getRepository(MatchLocalityInventory)
      .createQueryBuilder('inventory')
      .where('inventory.matchId = :matchId', { matchId })
      .andWhere('inventory.localityId IN (:...localityIds)', { localityIds })
      .orderBy('inventory.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();
  }

  saveReservation(reservation: TicketReservation): Promise<TicketReservation> {
    return this.manager.getRepository(TicketReservation).save(reservation);
  }

  saveReservations(reservations: TicketReservation[]): Promise<TicketReservation[]> {
    return this.manager.getRepository(TicketReservation).save(reservations);
  }

  saveReservationItems(items: TicketReservationItem[]): Promise<TicketReservationItem[]> {
    return this.manager.getRepository(TicketReservationItem).save(items);
  }

  saveInventory(inventory: MatchLocalityInventory): Promise<MatchLocalityInventory> {
    return this.manager.getRepository(MatchLocalityInventory).save(inventory);
  }

  findDueReservations(
    now: Date,
    limit: number,
    matchId?: number,
  ): Promise<TicketReservation[]> {
    const where: FindOptionsWhere<TicketReservation> = {
      status: TicketReservationStatus.PendingPayment,
      expiresAt: LessThanOrEqual(now),
    };
    if (matchId !== undefined) where.matchId = matchId;
    return this.manager.getRepository(TicketReservation).find({
      select: { id: true, matchId: true },
      where,
      order: { matchId: 'ASC', id: 'ASC' },
      take: Math.min(limit, EXPIRATION_BATCH_SIZE),
    });
  }

  findDueReservationsForUser(
    userId: string,
    now: Date,
    limit: number,
  ): Promise<TicketReservation[]> {
    return this.manager.getRepository(TicketReservation).find({
      select: { id: true, matchId: true },
      where: {
        ...userIdEquals(userId),
        status: TicketReservationStatus.PendingPayment,
        expiresAt: LessThanOrEqual(now),
      },
      order: { matchId: 'ASC', id: 'ASC' },
      take: Math.min(limit, EXPIRATION_BATCH_SIZE),
    });
  }

  findDueReservationsForInventoryRows(
    matchId: number,
    localityIds: number[],
    now: Date,
    limit = EXPIRATION_BATCH_SIZE,
  ): Promise<Array<{ reservationId: number | string }>> {
    if (localityIds.length === 0) return Promise.resolve([]);
    return this.manager.getRepository(TicketReservation)
      .createQueryBuilder('reservation')
      .innerJoin(
        TicketReservationItem,
        'reservationItem',
        'reservationItem.reservationId = reservation.id',
      )
      .innerJoin(
        MatchLocalityInventory,
        'inventory',
        'inventory.id = reservationItem.inventoryId',
      )
      .select('reservation.id', 'reservationId')
      .distinct(true)
      .where('reservation.matchId = :matchId', { matchId })
      .andWhere('reservation.status = :status', {
        status: TicketReservationStatus.PendingPayment,
      })
      .andWhere('reservation.expiresAt <= :now', { now })
      .andWhere('inventory.matchId = :matchId', { matchId })
      .andWhere('inventory.localityId IN (:...localityIds)', { localityIds })
      .orderBy('reservation.id', 'ASC')
      .take(Math.min(limit, EXPIRATION_BATCH_SIZE))
      .getRawMany<{ reservationId: number | string }>();
  }

  async hasDueReservationsForInventoryRows(
    matchId: number,
    localityIds: number[],
    now: Date,
  ): Promise<boolean> {
    return (await this.findDueReservationsForInventoryRows(
      matchId,
      localityIds,
      now,
      1,
    )).length > 0;
  }

  async expireDueReservationsForInventoryRows(
    matchId: number,
    localityIds: number[],
    now: Date,
  ): Promise<number> {
    const candidates = await this.findDueReservationsForInventoryRows(
      matchId,
      localityIds,
      now,
    );
    if (candidates.length === 0) return 0;
    const reservations = await this.findReservationsForUpdate(
      candidates.map(candidate => Number(candidate.reservationId)),
    );
    const due = reservations.filter(reservation =>
      reservation.matchId === matchId
      && reservation.status === TicketReservationStatus.PendingPayment
      && reservation.expiresAt.getTime() <= now.getTime());
    const targetStatuses = new Map(
      due.map(reservation => [reservation.id, TicketReservationStatus.Expired]),
    );
    return this.releasePendingReservations(due, targetStatuses);
  }

  async findReservationsForUpdate(ids: number[]): Promise<TicketReservation[]> {
    if (ids.length === 0) return [];
    return this.manager.getRepository(TicketReservation).find({
      where: { id: In(ids) },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
  }

  async findActiveReservedCounts(
    inventoryIds: number[],
    now: Date,
  ): Promise<Map<number, number>> {
    if (inventoryIds.length === 0) return new Map();
    const rows = await this.manager.getRepository(TicketReservationItem)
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
    return new Map(rows.map(row => [Number(row.inventoryId), Number(row.reservedCount)]));
  }

  async expireDueReservationsBatch(
    now: Date,
    limit: number,
    matchId?: number,
  ): Promise<number> {
    const candidates = await this.findDueReservations(now, limit, matchId);
    if (candidates.length === 0) return 0;
    const matchIds = [...new Set(candidates.map(reservation => reservation.matchId))]
      .sort((left, right) => left - right);
    for (const id of matchIds) {
      if (!await this.findMatchForUpdate(id)) {
        throw new InternalServerErrorException(
          `El partido ${id} de una reserva vencida no existe`,
        );
      }
    }
    const reservations = await this.findReservationsForUpdate(
      candidates.map(reservation => reservation.id).sort((left, right) => left - right),
    );
    const due = reservations.filter(reservation =>
      reservation.status === TicketReservationStatus.PendingPayment
      && reservation.expiresAt.getTime() <= now.getTime());
    const targetStatuses = new Map(
      due.map(reservation => [reservation.id, TicketReservationStatus.Expired]),
    );
    return this.releasePendingReservations(due, targetStatuses);
  }

  async expireDueReservationsForUser(
    userId: string,
    now: Date,
    limit: number,
  ): Promise<number> {
    const candidates = await this.findDueReservationsForUser(userId, now, limit);
    if (candidates.length === 0) return 0;
    const matchIds = [...new Set(candidates.map(reservation => reservation.matchId))]
      .sort((left, right) => left - right);
    for (const id of matchIds) {
      if (!await this.findMatchForUpdate(id)) {
        throw new InternalServerErrorException(
          `El partido ${id} de una reserva vencida no existe`,
        );
      }
    }
    const reservations = await this.findReservationsForUpdate(
      candidates.map(reservation => reservation.id).sort((left, right) => left - right),
    );
    const candidateIds = new Set(candidates.map(reservation => reservation.id));
    const due = reservations.filter(reservation =>
      candidateIds.has(reservation.id)
      && reservation.userId === userId
      && reservation.status === TicketReservationStatus.PendingPayment
      && reservation.expiresAt.getTime() <= now.getTime());
    const targetStatuses = new Map(
      due.map(reservation => [reservation.id, TicketReservationStatus.Expired]),
    );
    return this.releasePendingReservations(due, targetStatuses);
  }

  async expireReservationForUserIfDue(
    matchId: number,
    reservationId: number,
    userId: string,
    now: Date,
  ): Promise<boolean> {
    const reservation = await this.findReservationForUserForUpdate(reservationId, userId);
    if (!reservation || reservation.matchId !== matchId
        || reservation.status !== TicketReservationStatus.PendingPayment
        || reservation.expiresAt.getTime() > now.getTime()) {
      return false;
    }
    return await this.releasePendingReservations(
      [reservation],
      new Map([[reservation.id, TicketReservationStatus.Expired]]),
    ) === 1;
  }

  async releasePendingReservations(
    reservations: TicketReservation[],
    targetStatuses: Map<number, TicketReservationStatus>,
  ): Promise<number> {
    const releasable = reservations
      .filter(reservation => reservation.status === TicketReservationStatus.PendingPayment
        && targetStatuses.has(reservation.id))
      .sort((left, right) => left.id - right.id);
    if (releasable.length === 0) return 0;

    const reservationIds = releasable.map(reservation => reservation.id);
    const items = await this.manager.getRepository(TicketReservationItem).find({
      where: { reservationId: In(reservationIds) },
      order: { inventoryId: 'ASC', reservationId: 'ASC' },
    });
    if (items.length === 0) {
      throw new InternalServerErrorException('Una reserva pendiente no tiene items asociados');
    }

    const quantitiesByInventory = new Map<number, number>();
    const matchIdByInventory = new Map<number, number>();
    const reservationById = new Map(releasable.map(reservation => [reservation.id, reservation]));
    for (const item of items) {
      const reservation = reservationById.get(item.reservationId);
      if (!reservation) {
        throw new InternalServerErrorException('Item asociado a una reserva no procesada');
      }
      quantitiesByInventory.set(
        item.inventoryId,
        (quantitiesByInventory.get(item.inventoryId) ?? 0) + item.quantity,
      );
      matchIdByInventory.set(item.inventoryId, reservation.matchId);
    }

    const inventoryIds = [...quantitiesByInventory.keys()].sort((left, right) => left - right);
    const inventories = await this.manager.getRepository(MatchLocalityInventory)
      .createQueryBuilder('inventory')
      .where('inventory.id IN (:...inventoryIds)', { inventoryIds })
      .orderBy('inventory.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();
    const inventoriesById = new Map(inventories.map(inventory => [inventory.id, inventory]));
    for (const inventoryId of inventoryIds) {
      const inventory = inventoriesById.get(inventoryId);
      const quantity = quantitiesByInventory.get(inventoryId)!;
      if (!inventory || inventory.matchId !== matchIdByInventory.get(inventoryId)
          || inventory.reservedCount < quantity) {
        throw new InternalServerErrorException(
          'El contador de reservas no coincide con los items pendientes',
        );
      }
    }

    for (const reservation of releasable) {
      reservation.status = targetStatuses.get(reservation.id)!;
    }
    await this.saveReservations(releasable);
    for (const inventoryId of inventoryIds) {
      const inventory = inventoriesById.get(inventoryId)!;
      inventory.reservedCount -= quantitiesByInventory.get(inventoryId)!;
      await this.saveInventory(inventory);
    }
    return releasable.length;
  }
}

@Injectable()
export class TicketReservationsRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  transaction<T>(
    work: (unitOfWork: TicketReservationsUnitOfWork) => Promise<T>,
  ): Promise<T> {
    return this.dataSource.transaction(
      'READ COMMITTED',
      manager => work(new TicketReservationsUnitOfWork(manager)),
    );
  }

  hasHinchaProfile(userId: string): Promise<boolean> {
    return this.dataSource.getRepository(Hincha).existsBy(userIdEquals(userId));
  }

  async expireDueReservationsForInventoryRows(
    matchId: number,
    localityIds: number[],
    now: Date,
  ): Promise<number> {
    if (localityIds.length === 0) return 0;
    let expiredCount = 0;
    for (let batch = 0; batch < MAX_RESERVATION_CLEANUP_BATCHES; batch += 1) {
      const count = await this.expireDueReservationsForInventoryRowsBatch(
        matchId,
        localityIds,
        now,
      );
      expiredCount += count;
      if (count < EXPIRATION_BATCH_SIZE) return expiredCount;
    }

    const hasMore = await this.transaction(async unitOfWork => {
      if (!await unitOfWork.findMatchForUpdate(matchId)) {
        throw new NotFoundException(`Partido con id ${matchId} no encontrado`);
      }
      return unitOfWork.hasDueReservationsForInventoryRows(matchId, localityIds, now);
    });
    if (hasMore) {
      throw new ServiceUnavailableException(
        'Hay más de 1000 reservas vencidas por limpiar para estas localidades. '
        + 'La limpieza avanzó por lotes; vuelve a intentar la reserva.',
      );
    }
    return expiredCount;
  }

  private expireDueReservationsForInventoryRowsBatch(
    matchId: number,
    localityIds: number[],
    now: Date,
  ): Promise<number> {
    return this.transaction(async unitOfWork => {
      if (!await unitOfWork.findMatchForUpdate(matchId)) {
        throw new NotFoundException(`Partido con id ${matchId} no encontrado`);
      }
      return unitOfWork.expireDueReservationsForInventoryRows(matchId, localityIds, now);
    });
  }

  findReservationMatchId(reservationId: number): Promise<number | null> {
    return this.dataSource.getRepository(TicketReservation).findOne({
      select: { matchId: true },
      where: { id: reservationId },
    }).then(reservation => reservation?.matchId ?? null);
  }

  findReservationMatchIdForUser(reservationId: number, userId: string): Promise<number | null> {
    return this.dataSource.getRepository(TicketReservation).findOne({
      select: { matchId: true },
      where: { id: reservationId, ...userIdEquals(userId) },
    }).then(reservation => reservation?.matchId ?? null);
  }

  async findReservationForUser(
    reservationId: number,
    userId: string,
  ): Promise<TicketReservationWithItems | null> {
    const reservation = await this.dataSource.getRepository(TicketReservation).findOne({
      where: { id: reservationId, ...userIdEquals(userId) },
    });
    if (!reservation) return null;
    const items = await this.dataSource.getRepository(TicketReservationItem).find({
      where: { reservationId },
      relations: { inventory: true },
      order: { id: 'ASC' },
    });
    return { reservation, items };
  }

  async findReservationsForUser(userId: string): Promise<TicketReservationWithItems[]> {
    const reservations = await this.dataSource.getRepository(TicketReservation).find({
      where: userIdEquals(userId),
      order: { createdAt: 'DESC', id: 'DESC' },
    });
    if (reservations.length === 0) return [];
    const items = await this.dataSource.getRepository(TicketReservationItem).find({
      where: { reservationId: In(reservations.map(reservation => reservation.id)) },
      relations: { inventory: true },
      order: { id: 'ASC' },
    });
    const itemsByReservation = new Map<number, TicketReservationItem[]>();
    for (const item of items) {
      const reservationItems = itemsByReservation.get(item.reservationId) ?? [];
      reservationItems.push(item);
      itemsByReservation.set(item.reservationId, reservationItems);
    }
    return reservations.map(reservation => ({
      reservation,
      items: itemsByReservation.get(reservation.id) ?? [],
    }));
  }

  expireDueReservationsForUser(userId: string, now: Date, limit: number): Promise<number> {
    return this.transaction(unitOfWork =>
      unitOfWork.expireDueReservationsForUser(userId, now, limit));
  }

  expireReservationForUserIfDue(
    reservationId: number,
    userId: string,
    now: Date,
  ): Promise<boolean> {
    return this.findReservationMatchIdForUser(reservationId, userId).then(matchId => {
      if (matchId === null) return false;
      return this.transaction(async unitOfWork => {
        if (!await unitOfWork.findMatchForUpdate(matchId)) {
          throw new InternalServerErrorException(
            `El partido ${matchId} de una reserva no existe`,
          );
        }
        return unitOfWork.expireReservationForUserIfDue(
          matchId,
          reservationId,
          userId,
          now,
        );
      });
    });
  }

  expireDueReservationsBatch(now: Date, limit: number, matchId?: number): Promise<number> {
    return this.transaction(unitOfWork =>
      unitOfWork.expireDueReservationsBatch(now, limit, matchId));
  }

  async findByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<TicketReservationWithItems | null> {
    const reservation = await this.dataSource.getRepository(TicketReservation).findOneBy({
      ...userIdEquals(userId),
      idempotencyKey,
    });
    if (!reservation) return null;
    const items = await this.dataSource.getRepository(TicketReservationItem).find({
      where: { reservationId: reservation.id },
      relations: { inventory: true },
      order: { id: 'ASC' },
    });
    return { reservation, items };
  }
}
