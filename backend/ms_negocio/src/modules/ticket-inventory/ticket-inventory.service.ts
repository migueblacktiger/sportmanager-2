import {
  BadRequestException, ConflictException, Injectable, NotFoundException,
} from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { MatchStatus } from '../match-management/dto/match-status';
import { VenueLocality } from '../venues/localities/entities/venue-locality.entity';
import { ConfigureMatchLocalityInventoryDto } from './dto/configure-match-locality-inventory.dto';
import { MatchLocalityInventoryResponseDto } from './dto/match-locality-inventory-response.dto';
import { MatchTicketSaleResponseDto } from './dto/match-ticket-sale-response.dto';
import { PublicTicketLocalityResponseDto } from './dto/public-ticket-locality-response.dto';
import { PublicTicketSaleMatchResponseDto } from './dto/public-ticket-sale-match-response.dto';
import { UpdateMatchTicketSaleDto } from './dto/update-match-ticket-sale.dto';
import { MatchLocalityInventory } from './entities/match-locality-inventory.entity';
import { MatchTicketSale } from './entities/match-ticket-sale.entity';
import { TicketInventoryMapper } from './mappers/ticket-inventory.mapper';
import { TicketInventoryRepository } from './repositories/ticket-inventory.repository';
import { TicketReservationsService } from './ticket-reservations.service';

const DUPLICATE_CODES = ['ER_DUP_ENTRY'];

@Injectable()
export class TicketInventoryService {
  constructor(
    private readonly repository: TicketInventoryRepository,
    private readonly mapper: TicketInventoryMapper,
    private readonly reservations: TicketReservationsService,
  ) {}

  async findSaleSetup(matchId: number) {
    await this.findMatch(matchId);
    return this.repository.findSaleSetup(matchId);
  }

  async updateSale(
    matchId: number,
    dto: UpdateMatchTicketSaleDto,
  ): Promise<MatchTicketSaleResponseDto> {
    try {
      return await this.repository.transaction(async unitOfWork => {
        const match = await unitOfWork.findMatchForUpdate(matchId);
        if (!match) throw new NotFoundException(`Partido con id ${matchId} no encontrado`);

        let sale = await unitOfWork.findSaleForUpdate(matchId);
        if (dto.enabled) {
          const detail = await unitOfWork.findMatchDetailForUpdate(matchId);
          if (!detail || detail.venueId === null) {
            throw new ConflictException('El partido debe tener un escenario asignado');
          }
          if (detail.status !== MatchStatus.Scheduled) {
            throw new ConflictException('La venta solo se puede habilitar para partidos programados');
          }
          if (await unitOfWork.countConfiguredInventories(matchId, detail.venueId) === 0) {
            throw new ConflictException(
              'El partido necesita al menos una localidad activa con cupo y precio configurados',
            );
          }
        }

        if (!sale) {
          sale = new MatchTicketSale();
          sale.matchId = matchId;
        }
        sale.enabled = dto.enabled;
        return this.mapper.toSaleResponse(await unitOfWork.saveSale(sale));
      });
    } catch (error: unknown) {
      this.throwForDuplicate(error, 'La venta del partido ya está configurada');
      throw error;
    }
  }

  async configureInventory(
    matchId: number,
    localityId: number,
    dto: ConfigureMatchLocalityInventoryDto,
  ): Promise<MatchLocalityInventoryResponseDto> {
    await this.reservations.expireDueReservationsForInventoryRows(
      matchId,
      [localityId],
    );
    try {
      return await this.repository.transaction(async unitOfWork => {
        const match = await unitOfWork.findMatchForUpdate(matchId);
        if (!match) throw new NotFoundException(`Partido con id ${matchId} no encontrado`);

        const detail = await unitOfWork.findMatchDetailForUpdate(matchId);
        if (!detail || detail.venueId === null) {
          throw new ConflictException('El partido debe tener un escenario asignado');
        }

        const locality = await unitOfWork.findLocalityForUpdate(localityId);
        if (!locality) {
          throw new NotFoundException(`Localidad con id ${localityId} no encontrada`);
        }
        this.assertLocalityCanBeConfigured(locality, detail.venueId, dto.capacityLimit);

        let inventory = await unitOfWork.findInventoryForUpdate(matchId, localityId);
        const activeReservedCount = inventory
          ? await unitOfWork.findActiveReservedCount(inventory.id, new Date())
          : 0;
        if (inventory && inventory.reservedCount !== activeReservedCount) {
          throw new ConflictException(
            'Los contadores de reservas están siendo actualizados; vuelve a intentar',
          );
        }
        if (inventory && dto.capacityLimit < activeReservedCount + inventory.soldCount) {
          throw new ConflictException(
            'El cupo no puede ser menor que las entradas reservadas o vendidas',
          );
        }
        if (!inventory) {
          inventory = new MatchLocalityInventory();
          inventory.matchId = matchId;
          inventory.localityId = localityId;
          inventory.reservedCount = 0;
          inventory.soldCount = 0;
        }
        inventory.locality = locality;
        inventory.capacityLimit = dto.capacityLimit;
        inventory.priceCop = dto.priceCop;

        return this.mapper.toAdminInventoryResponse(
          await unitOfWork.saveInventory(inventory),
        );
      });
    } catch (error: unknown) {
      this.throwForDuplicate(error, 'Ya existe inventario para este partido y localidad');
      throw error;
    }
  }

  async findAdminInventories(
    matchId: number,
  ): Promise<MatchLocalityInventoryResponseDto[]> {
    await this.findMatch(matchId);
    await this.reservations.expireDueReservationsBatch(matchId);
    return this.mapper.toAdminInventoryList(
      await this.repository.findAdminInventories(matchId),
    );
  }

  async findAvailableMatches(): Promise<PublicTicketSaleMatchResponseDto[]> {
    await this.reservations.expireDueReservationsBatch();
    const rows = await this.repository.findAvailableInventoryRows();
    return this.mapper.toPublicMatchList(rows);
  }

  async findAvailableLocalities(
    matchId: number,
  ): Promise<PublicTicketLocalityResponseDto[]> {
    await this.findMatch(matchId);
    await this.reservations.expireDueReservationsBatch(matchId);
    const rows = await this.repository.findAvailableInventoryRows(matchId);
    return this.mapper.toPublicLocalityList(rows);
  }

  private async findMatch(matchId: number): Promise<void> {
    if (!await this.repository.findMatch(matchId)) {
      throw new NotFoundException(`Partido con id ${matchId} no encontrado`);
    }
  }

  private assertLocalityCanBeConfigured(
    locality: VenueLocality,
    venueId: number,
    capacityLimit: number,
  ): void {
    if (locality.venueId !== venueId) {
      throw new ConflictException('La localidad no pertenece al escenario asignado al partido');
    }
    if (!locality.active) {
      throw new ConflictException('No se puede configurar inventario para una localidad inactiva');
    }
    if (locality.capacity === null) {
      throw new ConflictException('La localidad debe tener su capacidad física configurada');
    }
    if (capacityLimit > locality.capacity) {
      throw new BadRequestException('El cupo no puede superar la capacidad física de la localidad');
    }
  }

  private throwForDuplicate(error: unknown, message: string): void {
    if (!(error instanceof QueryFailedError)) return;
    const driverError: unknown = error.driverError;
    if (typeof driverError === 'object' && driverError !== null
      && 'code' in driverError && typeof driverError.code === 'string'
      && DUPLICATE_CODES.includes(driverError.code)) {
      throw new ConflictException(message);
    }
  }
}
