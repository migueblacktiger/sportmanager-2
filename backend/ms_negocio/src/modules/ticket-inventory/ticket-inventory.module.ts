import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Match } from '../matches/entities/match.entity';
import { MatchDetail } from '../match-management/entities/match-detail.entity';
import { Venue } from '../venues/entities/venue.entity';
import { VenueLocality } from '../venues/localities/entities/venue-locality.entity';
import { MatchLocalityInventory } from './entities/match-locality-inventory.entity';
import { MatchTicketSale } from './entities/match-ticket-sale.entity';
import { TicketInventoryMapper } from './mappers/ticket-inventory.mapper';
import { TicketInventoryRepository } from './repositories/ticket-inventory.repository';
import { TicketInventoryController } from './ticket-inventory.controller';
import { TicketInventoryService } from './ticket-inventory.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Match, MatchDetail, Venue, VenueLocality, MatchTicketSale, MatchLocalityInventory,
    ]),
  ],
  controllers: [TicketInventoryController],
  providers: [TicketInventoryService, TicketInventoryRepository, TicketInventoryMapper],
})
export class TicketInventoryModule {}
