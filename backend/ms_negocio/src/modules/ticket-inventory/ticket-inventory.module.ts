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

import { MercadoPagoClient } from './mercado-pago.client';
import { TicketPaymentsController } from './ticket-payments.controller';
import { TicketPaymentsService } from './ticket-payments.service';
import { TicketPayment } from './entities/ticket-payment.entity';
import { TicketPaymentTransaction } from './entities/ticket-payment-transaction.entity';
import { IssuedTicket } from './entities/issued-ticket.entity';

import { PaymentMethodsModule } from '../payment-methods/payment-methods.module';
import { TicketPaymentMethodsService } from './ticket-payment-methods.service';

@Module({
  imports: [
    PaymentMethodsModule,
    TypeOrmModule.forFeature([
      Match, MatchDetail, Venue, VenueLocality, Hincha, MatchTicketSale, MatchLocalityInventory,
      TicketReservation, TicketReservationItem, TicketPayment, TicketPaymentTransaction, IssuedTicket,
    ]),
  ],
  controllers: [TicketInventoryController, TicketReservationsController, TicketPaymentsController],
  providers: [
    TicketInventoryService,
    TicketInventoryRepository,
    TicketReservationsService,
    TicketReservationsRepository,
    TicketInventoryMapper,
    TicketReservationMapper,
    IdempotencyKeyPipe, MercadoPagoClient, TicketPaymentsService, TicketPaymentMethodsService,
  ],
  exports: [TicketReservationsService],
})
export class TicketInventoryModule {}
