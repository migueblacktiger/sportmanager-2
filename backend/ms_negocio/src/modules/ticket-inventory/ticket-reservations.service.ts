import { createHash } from 'node:crypto';
import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { MatchStatus } from '../match-management/dto/match-status';
import { TicketReservationItem } from './entities/ticket-reservation-item.entity';
import {
  TicketReservation, TicketReservationStatus,
} from './entities/ticket-reservation.entity';
import {
  TicketReservationWithItems, TicketReservationsRepository, TicketReservationsUnitOfWork,
} from './repositories/ticket-reservations.repository';

export interface CreateTicketReservationItemInput {
  localityId: number;
  quantity: number;
}

export interface CreateTicketReservationResult extends TicketReservationWithItems {}

export interface TicketReservationResult extends TicketReservationWithItems {}

const RESERVATION_TTL_MS = 15 * 60 * 1000;
const EXPIRATION_BATCH_SIZE = 100;
const MAX_DATABASE_ID = 2_147_483_647;
const MAX_SIGNED_BIGINT = 9_223_372_036_854_775_807n;
const MAX_LOCALITIES_PER_RESERVATION = 10;
const MAX_TICKETS_PER_RESERVATION = 20;
const MAX_TOTAL_COP = 10n ** 30n - 1n;
const DUPLICATE_ENTRY_CODE = 'ER_DUP_ENTRY';

@Injectable()
export class TicketReservationsService {
  constructor(private readonly repository: TicketReservationsRepository) {}

  async createReservation(
    matchId: number,
    authenticatedUserId: string,
    idempotencyKey: string,
    requestedItems: readonly CreateTicketReservationItemInput[],
  ): Promise<CreateTicketReservationResult> {
    this.validateId(matchId, 'El partido');
    this.validateUserId(authenticatedUserId);
    this.validateIdempotencyKey(idempotencyKey);
    const items = this.normalizeItems(requestedItems);
    const requestHash = this.hashRequest(matchId, items);
    const existing = await this.repository.findByIdempotencyKey(
      authenticatedUserId,
      idempotencyKey,
    );
    if (existing) return this.returnExisting(existing, requestHash);
    if (!await this.repository.hasHinchaProfile(authenticatedUserId)) {
      throw new ForbiddenException('Se requiere un perfil Hincha para reservar entradas');
    }

    await this.repository.expireDueReservationsForInventoryRows(
      matchId,
      items.map(item => item.localityId),
      new Date(),
    );

    try {
      return await this.repository.transaction(async unitOfWork => {
        const existing = await unitOfWork.findReservationByIdempotencyKey(
          authenticatedUserId,
          idempotencyKey,
        );
        if (existing) return this.returnExisting(existing, requestHash);

        if (!await unitOfWork.hasHinchaProfile(authenticatedUserId)) {
          throw new ForbiddenException('Se requiere un perfil Hincha para reservar entradas');
        }

        const match = await unitOfWork.findMatchForUpdate(matchId);
        if (!match) throw new NotFoundException(`Partido con id ${matchId} no encontrado`);

        const existingAfterMatchLock = await unitOfWork.findReservationByIdempotencyKey(
          authenticatedUserId,
          idempotencyKey,
        );
        if (existingAfterMatchLock) {
          return this.returnExisting(existingAfterMatchLock, requestHash);
        }

        // Claim the unique key before inventory checks; failures roll this row back with the transaction.
        const reservation = new TicketReservation();
        reservation.userId = authenticatedUserId;
        reservation.matchId = matchId;
        reservation.status = TicketReservationStatus.PendingPayment;
        reservation.idempotencyKey = idempotencyKey;
        reservation.requestHash = requestHash;
        reservation.expiresAt = new Date(Date.now() + RESERVATION_TTL_MS);
        reservation.totalCop = '0';
        let savedReservation = await unitOfWork.saveReservation(reservation);

        const sale = await unitOfWork.findSaleForUpdate(matchId);
        if (!sale?.enabled) {
          throw new ConflictException('La venta de entradas no está habilitada para este partido');
        }

        const detail = await unitOfWork.findMatchDetailForUpdate(matchId);
        if (!detail || detail.venueId === null) {
          throw new ConflictException('El partido debe tener un escenario asignado');
        }
        if (detail.status !== MatchStatus.Scheduled) {
          throw new ConflictException('Solo se puede reservar para partidos programados');
        }

        const venue = await unitOfWork.findVenueForShare(detail.venueId);
        if (!venue) throw new ConflictException('El escenario asignado al partido no existe');

        const localityIds = items.map(item => item.localityId);
        const localities = await unitOfWork.findLocalitiesForUpdate(localityIds);
        const localitiesById = new Map(localities.map(locality => [locality.id, locality]));
        for (const localityId of localityIds) {
          const locality = localitiesById.get(localityId);
          if (!locality) {
            throw new NotFoundException(`Localidad con id ${localityId} no encontrada`);
          }
          if (locality.venueId !== detail.venueId) {
            throw new ConflictException(
              `La localidad con id ${localityId} no pertenece al escenario del partido`,
            );
          }
          if (!locality.active) {
            throw new ConflictException(`La localidad con id ${localityId} está inactiva`);
          }
          if (locality.capacity === null) {
            throw new ConflictException(
              `La localidad con id ${localityId} no tiene capacidad física configurada`,
            );
          }
        }

        const now = new Date();
        const inventories = await unitOfWork.findInventoriesForUpdate(matchId, localityIds);
        const activeReservedCounts = await unitOfWork.findActiveReservedCounts(
          inventories.map(inventory => inventory.id),
          now,
        );
        const inventoriesByLocality = new Map(
          inventories.map(inventory => [inventory.localityId, inventory]),
        );
        const quantitiesByInventory = new Map<number, number>();
        let totalCop = 0n;
        const reservationItems: TicketReservationItem[] = [];

        for (const item of items) {
          const inventory = inventoriesByLocality.get(item.localityId);
          if (!inventory) {
            throw new ConflictException(
              `No hay inventario configurado para la localidad ${item.localityId}`,
            );
          }
          const locality = localitiesById.get(item.localityId);
          if (!locality) {
            throw new NotFoundException(`Localidad con id ${item.localityId} no encontrada`);
          }
          if (locality.capacity === null) {
            throw new ConflictException(
              `La localidad con id ${item.localityId} no tiene capacidad física configurada`,
            );
          }
          if (inventory.capacityLimit > locality.capacity) {
            throw new ConflictException(
              `El cupo configurado para la localidad ${item.localityId} supera su capacidad física`,
            );
          }

          const activeReservedCount = activeReservedCounts.get(inventory.id) ?? 0;
          if (inventory.reservedCount !== activeReservedCount) {
            throw new ServiceUnavailableException(
              `El contador de reservas para la localidad ${item.localityId} está siendo actualizado. `
              + 'Vuelve a intentar la reserva.',
            );
          }
          const available = inventory.capacityLimit - activeReservedCount - inventory.soldCount;
          if (item.quantity > available) {
            throw new ConflictException(
              `Disponibilidad insuficiente para la localidad ${item.localityId}`,
            );
          }

          const unitPriceCop = this.normalizePrice(inventory.priceCop, item.localityId);
          totalCop += BigInt(unitPriceCop) * BigInt(item.quantity);
          quantitiesByInventory.set(
            inventory.id,
            (quantitiesByInventory.get(inventory.id) ?? 0) + item.quantity,
          );
          const reservationItem = new TicketReservationItem();
          reservationItem.inventoryId = inventory.id;
          reservationItem.quantity = item.quantity;
          reservationItem.unitPriceCop = unitPriceCop;
          inventory.locality = locality;
          reservationItem.inventory = inventory;
          reservationItems.push(reservationItem);
        }
        if (totalCop > MAX_TOTAL_COP) {
          throw new BadRequestException('El total de la reserva supera el límite monetario permitido');
        }

        savedReservation.totalCop = totalCop.toString();
        savedReservation.expiresAt = new Date(Date.now() + RESERVATION_TTL_MS);
        savedReservation = await unitOfWork.saveReservation(savedReservation);

        for (const reservationItem of reservationItems) {
          reservationItem.reservationId = savedReservation.id;
        }
        const savedItems = await unitOfWork.saveReservationItems(reservationItems);

        for (const inventory of inventories) {
          const quantity = quantitiesByInventory.get(inventory.id);
          if (quantity === undefined) continue;
          inventory.reservedCount += quantity;
          await unitOfWork.saveInventory(inventory);
        }

        return { reservation: savedReservation, items: savedItems };
      });
    } catch (error: unknown) {
      if (!this.isDuplicateEntry(error)) throw error;
      const existing = await this.repository.findByIdempotencyKey(
        authenticatedUserId,
        idempotencyKey,
      );
      if (!existing) throw error;
      return this.returnExisting(existing, requestHash);
    }
  }

  async cancelReservation(
    reservationId: number,
    authenticatedUserId: string,
  ): Promise<TicketReservationResult> {
    this.validateId(reservationId, 'La reserva');
    this.validateUserId(authenticatedUserId);
    const matchId = await this.repository.findReservationMatchIdForUser(
      reservationId,
      authenticatedUserId,
    );
    if (matchId === null) {
      throw new NotFoundException(`Reserva con id ${reservationId} no encontrada`);
    }

    return this.repository.transaction(async unitOfWork => {
      if (!await unitOfWork.findMatchForUpdate(matchId)) {
        throw new NotFoundException(`Partido con id ${matchId} no encontrado`);
      }
      const reservation = await unitOfWork.findReservationForUserForUpdate(
        reservationId,
        authenticatedUserId,
      );
      if (!reservation || reservation.matchId !== matchId
          || reservation.userId !== authenticatedUserId) {
        throw new NotFoundException(`Reserva con id ${reservationId} no encontrada`);
      }
      if (reservation.status === TicketReservationStatus.Confirmed) {
        throw new ConflictException('No se puede cancelar una reserva confirmada');
      }

      if (reservation.status === TicketReservationStatus.PendingPayment) {
        const now = new Date();
        const status = reservation.expiresAt.getTime() <= now.getTime()
          ? TicketReservationStatus.Expired
          : TicketReservationStatus.Cancelled;
        await unitOfWork.releasePendingReservations(
          [reservation],
          new Map([[reservation.id, status]]),
        );
      }

      const result = await unitOfWork.loadReservationWithItems(reservationId);
      if (!result) throw new NotFoundException(`Reserva con id ${reservationId} no encontrada`);
      return result;
    });
  }

  async findMyReservations(authenticatedUserId: string): Promise<TicketReservationWithItems[]> {
    this.validateUserId(authenticatedUserId);
    await this.repository.expireDueReservationsForUser(
      authenticatedUserId,
      new Date(),
      EXPIRATION_BATCH_SIZE,
    );
    return this.repository.findReservationsForUser(authenticatedUserId);
  }

  async findMyReservation(
    reservationId: number,
    authenticatedUserId: string,
  ): Promise<TicketReservationWithItems> {
    this.validateId(reservationId, 'La reserva');
    this.validateUserId(authenticatedUserId);
    await this.repository.expireReservationForUserIfDue(
      reservationId,
      authenticatedUserId,
      new Date(),
    );
    const result = await this.repository.findReservationForUser(
      reservationId,
      authenticatedUserId,
    );
    if (!result) {
      throw new NotFoundException(`Reserva con id ${reservationId} no encontrada`);
    }
    return result;
  }

  async expireDueReservationsBatch(matchId?: number): Promise<number> {
    if (matchId !== undefined) this.validateId(matchId, 'El partido');
    return this.repository.expireDueReservationsBatch(
      new Date(),
      EXPIRATION_BATCH_SIZE,
      matchId,
    );
  }

  expireDueReservationsForInventoryRows(
    matchId: number,
    localityIds: number[],
  ): Promise<number> {
    this.validateId(matchId, 'El partido');
    for (const localityId of localityIds) {
      this.validateId(localityId, 'La localidad');
    }
    return this.repository.expireDueReservationsForInventoryRows(
      matchId,
      [...new Set(localityIds)].sort((left, right) => left - right),
      new Date(),
    );
  }

  async withPayableReservation<T>(
    reservationId: number,
    work: (
      reservation: TicketReservation,
      unitOfWork: TicketReservationsUnitOfWork,
    ) => Promise<T>,
  ): Promise<T> {
    this.validateId(reservationId, 'La reserva');
    const matchId = await this.repository.findReservationMatchId(reservationId);
    if (matchId === null) {
      throw new NotFoundException(`Reserva con id ${reservationId} no encontrada`);
    }

    const outcome = await this.repository.transaction(async unitOfWork => {
      if (!await unitOfWork.findMatchForUpdate(matchId)) {
        throw new NotFoundException(`Partido con id ${matchId} no encontrado`);
      }
      const reservation = await unitOfWork.findReservationForUpdate(reservationId);
      if (!reservation || reservation.matchId !== matchId) {
        throw new NotFoundException(`Reserva con id ${reservationId} no encontrada`);
      }
      if (reservation.status !== TicketReservationStatus.PendingPayment) {
        return { state: 'terminal' as const };
      }

      const now = new Date();
      if (reservation.expiresAt.getTime() <= now.getTime()) {
        await unitOfWork.releasePendingReservations(
          [reservation],
          new Map([[reservation.id, TicketReservationStatus.Expired]]),
        );
        return { state: 'expired' as const };
      }

      return { state: 'processed' as const, value: await work(reservation, unitOfWork) };
    });

    if (outcome.state === 'expired') {
      throw new ConflictException('La reserva venció y no puede confirmarse');
    }
    if (outcome.state === 'terminal') {
      throw new ConflictException('La reserva ya no está pendiente de pago');
    }
    return outcome.value;
  }

  private normalizeItems(
    requestedItems: readonly CreateTicketReservationItemInput[],
  ): CreateTicketReservationItemInput[] {
    if (!Array.isArray(requestedItems) || requestedItems.length === 0) {
      throw new BadRequestException('La reserva debe incluir al menos una localidad');
    }
    if (requestedItems.length > MAX_LOCALITIES_PER_RESERVATION) {
      throw new BadRequestException(
        `Una reserva no puede incluir más de ${MAX_LOCALITIES_PER_RESERVATION} localidades`,
      );
    }

    let totalQuantity = 0;
    const localityIds = new Set<number>();
    const normalizedItems: CreateTicketReservationItemInput[] = [];
    for (const item of requestedItems) {
      if (typeof item !== 'object' || item === null) {
        throw new BadRequestException('Cada item debe incluir localidad y cantidad');
      }
      this.validateId(item.localityId, 'La localidad');
      if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) {
        throw new BadRequestException('La cantidad debe ser un entero positivo');
      }
      if (localityIds.has(item.localityId)) {
        throw new BadRequestException('No se permiten localidades duplicadas en una reserva');
      }
      localityIds.add(item.localityId);
      totalQuantity += item.quantity;
      if (totalQuantity > MAX_TICKETS_PER_RESERVATION) {
        throw new BadRequestException(
          `Una reserva no puede superar ${MAX_TICKETS_PER_RESERVATION} entradas`,
        );
      }
      normalizedItems.push({ localityId: item.localityId, quantity: item.quantity });
    }
    return normalizedItems.sort((a, b) => a.localityId - b.localityId);
  }

  private validateId(id: number, label: string): void {
    if (!Number.isSafeInteger(id) || id < 1 || id > MAX_DATABASE_ID) {
      throw new BadRequestException(`${label} debe ser un entero positivo válido`);
    }
  }

  private validateUserId(userId: string): void {
    if (typeof userId !== 'string' || !/^[1-9]\d{0,18}$/u.test(userId)
        || BigInt(userId) > MAX_SIGNED_BIGINT) {
      throw new BadRequestException('La identidad autenticada no es válida');
    }
  }

  private validateIdempotencyKey(idempotencyKey: string): void {
    if (typeof idempotencyKey !== 'string' || idempotencyKey.trim() !== idempotencyKey
        || idempotencyKey.length < 1 || idempotencyKey.length > 128) {
      throw new BadRequestException('Idempotency-Key debe tener entre 1 y 128 caracteres');
    }
  }

  private normalizePrice(priceCop: string, localityId: number): string {
    if (!/^(0|[1-9]\d{0,14})$/u.test(priceCop)) {
      throw new ConflictException(
        `El precio configurado para la localidad ${localityId} no es válido`,
      );
    }
    return BigInt(priceCop).toString();
  }

  private hashRequest(matchId: number, items: CreateTicketReservationItemInput[]): string {
    return createHash('sha256')
      .update(JSON.stringify({ matchId, items }))
      .digest('hex');
  }

  private returnExisting(
    existing: TicketReservationWithItems,
    requestHash: string,
  ): CreateTicketReservationResult {
    if (existing.reservation.requestHash !== requestHash) {
      throw new ConflictException(
        'Idempotency-Key ya fue utilizado con un contenido diferente',
      );
    }
    return existing;
  }

  private isDuplicateEntry(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) return false;
    const driverError: unknown = error.driverError;
    return typeof driverError === 'object' && driverError !== null
      && 'code' in driverError && driverError.code === DUPLICATE_ENTRY_CODE;
  }
}
