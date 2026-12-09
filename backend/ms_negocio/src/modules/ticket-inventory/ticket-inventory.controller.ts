import {
  Body, Controller, Get, Param, ParseIntPipe, Patch, Put,
} from '@nestjs/common';
import { ConfigureMatchLocalityInventoryDto } from './dto/configure-match-locality-inventory.dto';
import { MatchLocalityInventoryResponseDto } from './dto/match-locality-inventory-response.dto';
import { MatchTicketSaleResponseDto } from './dto/match-ticket-sale-response.dto';
import { PublicTicketLocalityResponseDto } from './dto/public-ticket-locality-response.dto';
import { PublicTicketSaleMatchResponseDto } from './dto/public-ticket-sale-match-response.dto';
import { UpdateMatchTicketSaleDto } from './dto/update-match-ticket-sale.dto';
import { TicketInventoryService } from './ticket-inventory.service';

@Controller()
export class TicketInventoryController {
  constructor(private readonly service: TicketInventoryService) {}

  @Get('matches/:matchId/ticket-sale')
  findSaleSetup(@Param('matchId', ParseIntPipe) matchId: number) {
    return this.service.findSaleSetup(matchId);
  }

  @Patch('matches/:matchId/ticket-sale')
  updateSale(
    @Param('matchId', ParseIntPipe) matchId: number,
    @Body() dto: UpdateMatchTicketSaleDto,
  ): Promise<MatchTicketSaleResponseDto> {
    return this.service.updateSale(matchId, dto);
  }

  @Put('matches/:matchId/ticket-localities/:localityId')
  configureInventory(
    @Param('matchId', ParseIntPipe) matchId: number,
    @Param('localityId', ParseIntPipe) localityId: number,
    @Body() dto: ConfigureMatchLocalityInventoryDto,
  ): Promise<MatchLocalityInventoryResponseDto> {
    return this.service.configureInventory(matchId, localityId, dto);
  }

  @Get('matches/:matchId/ticket-localities')
  findAdminInventories(
    @Param('matchId', ParseIntPipe) matchId: number,
  ): Promise<MatchLocalityInventoryResponseDto[]> {
    return this.service.findAdminInventories(matchId);
  }

  @Get('ticket-sales/matches')
  findAvailableMatches(): Promise<PublicTicketSaleMatchResponseDto[]> {
    return this.service.findAvailableMatches();
  }

  @Get('ticket-sales/matches/:matchId/localities')
  findAvailableLocalities(
    @Param('matchId', ParseIntPipe) matchId: number,
  ): Promise<PublicTicketLocalityResponseDto[]> {
    return this.service.findAvailableLocalities(matchId);
  }
}
