import { Injectable } from '@nestjs/common';
import { MatchLocalityInventory } from '../entities/match-locality-inventory.entity';
import { MatchTicketSale } from '../entities/match-ticket-sale.entity';
import { MatchLocalityInventoryResponseDto } from '../dto/match-locality-inventory-response.dto';
import { MatchTicketSaleResponseDto } from '../dto/match-ticket-sale-response.dto';
import { PublicTicketLocalityResponseDto } from '../dto/public-ticket-locality-response.dto';
import { PublicTicketSaleMatchResponseDto } from '../dto/public-ticket-sale-match-response.dto';
import type { AvailableInventoryRow } from '../repositories/ticket-inventory.repository';

@Injectable()
export class TicketInventoryMapper {
  toSaleResponse(sale: MatchTicketSale): MatchTicketSaleResponseDto {
    return {
      id: sale.id,
      matchId: sale.matchId,
      enabled: sale.enabled,
      createdAt: sale.createdAt,
      updatedAt: sale.updatedAt,
    };
  }

  toAdminInventoryResponse(
    inventory: MatchLocalityInventory,
  ): MatchLocalityInventoryResponseDto {
    return {
      id: inventory.id,
      matchId: inventory.matchId,
      localityId: inventory.localityId,
      localityName: inventory.locality.name,
      physicalCapacity: inventory.locality.capacity,
      capacityLimit: inventory.capacityLimit,
      reservedCount: inventory.reservedCount,
      soldCount: inventory.soldCount,
      available: inventory.capacityLimit - inventory.reservedCount - inventory.soldCount,
      priceCop: String(inventory.priceCop),
    };
  }

  toAdminInventoryList(
    inventories: MatchLocalityInventory[],
  ): MatchLocalityInventoryResponseDto[] {
    return inventories.map(inventory => this.toAdminInventoryResponse(inventory));
  }

  toPublicLocalityResponse(row: AvailableInventoryRow): PublicTicketLocalityResponseDto {
    return {
      localityId: Number(row.localityId),
      name: row.localityName,
      capacityLimit: Number(row.capacityLimit),
      available: Number(row.available),
      priceCop: String(row.priceCop),
    };
  }

  toPublicLocalityList(
    rows: AvailableInventoryRow[],
  ): PublicTicketLocalityResponseDto[] {
    return rows.map(row => this.toPublicLocalityResponse(row));
  }

  toPublicMatchList(
    rows: AvailableInventoryRow[],
  ): PublicTicketSaleMatchResponseDto[] {
    const matches = new Map<number, PublicTicketSaleMatchResponseDto>();
    for (const row of rows) {
      const matchId = Number(row.matchId);
      const match = matches.get(matchId);
      if (match) {
        match.availableLocalitiesCount += 1;
        match.availableTicketsCount += Number(row.available);
      } else {
        matches.set(matchId, {
          matchId,
          scheduledAt: row.scheduledAt instanceof Date
            ? row.scheduledAt
            : new Date(row.scheduledAt),
          venueId: Number(row.venueId),
          venueName: row.venueName,
          ...(row.homeTeamName && row.awayTeamName
            ? { homeTeamName: row.homeTeamName, awayTeamName: row.awayTeamName } : {}),
          availableLocalitiesCount: 1,
          availableTicketsCount: Number(row.available),
        });
      }
    }
    return [...matches.values()];
  }
}
