import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Match } from '../matches/entities/match.entity';
import { MatchDetail } from '../match-management/entities/match-detail.entity';
import { Venue } from '../venues/entities/venue.entity';
import { VenueLocality } from '../venues/localities/entities/venue-locality.entity';
import { MatchLocalityInventory } from './entities/match-locality-inventory.entity';
import { MatchTicketSale } from './entities/match-ticket-sale.entity';
import { TicketReservation } from './entities/ticket-reservation.entity';
import { TicketReservationItem } from './entities/ticket-reservation-item.entity';
import { Hincha } from '../hinchas/entities/hincha.entity';
import { TicketInventoryMapper } from './mappers/ticket-inventory.mapper';
import { TicketReservationMapper } from './mappers/ticket-reservation.mapper';
import { TicketInventoryRepository } from './repositories/ticket-inventory.repository';
import { TicketReservationsRepository } from './repositories/ticket-reservations.repository';
import { TicketInventoryController } from './ticket-inventory.controller';
import { TicketReservationsController } from './ticket-reservations.controller';
import { IdempotencyKeyPipe } from './dto/idempotency-key.dto';
import { TicketInventoryService } from './ticket-inventory.service';
import { TicketReservationsService } from './ticket-reservations.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Match, MatchDetail, Venue, VenueLocality, Hincha, MatchTicketSale, MatchLocalityInventory,
      TicketReservation, TicketReservationItem,
    ]),
  ],
  controllers: [TicketInventoryController, TicketReservationsController],
  providers: [
    TicketInventoryService,
    TicketInventoryRepository,
    TicketReservationsService,
    TicketReservationsRepository,
    TicketInventoryMapper,
    TicketReservationMapper,
    IdempotencyKeyPipe,
  ],
  exports: [TicketReservationsService],
})
export class TicketInventoryModule {}
