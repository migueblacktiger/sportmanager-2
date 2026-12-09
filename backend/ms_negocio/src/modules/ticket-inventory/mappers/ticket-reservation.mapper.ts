import { Injectable, InternalServerErrorException } from '@nestjs/common';
import {
  TicketReservationResponseDto,
} from '../dto/ticket-reservation-response.dto';
import {
  TicketReservationWithItems,
} from '../repositories/ticket-reservations.repository';
import { TicketReservationStatus } from '../entities/ticket-reservation.entity';

@Injectable()
export class TicketReservationMapper {
  toResponse(
    result: TicketReservationWithItems,
    now: Date = new Date(),
  ): TicketReservationResponseDto {
    const { reservation, items } = result;
    const status = reservation.status === TicketReservationStatus.PendingPayment
      && reservation.expiresAt.getTime() <= now.getTime()
      ? TicketReservationStatus.Expired
      : reservation.status;
    return {
      reservationId: reservation.id,
      matchId: reservation.matchId,
      status,
      expiresAt: reservation.expiresAt,
      totalCop: String(reservation.totalCop),
      items: items.map(item => {
        if (!item.inventory) {
          throw new InternalServerErrorException(
            'No fue posible resolver la localidad de una reserva',
          );
        }
        return {
          localityId: item.inventory.localityId,
          quantity: item.quantity,
          unitPriceCop: String(item.unitPriceCop),
        };
      }),
    };
  }

  toResponseList(
    reservations: TicketReservationWithItems[],
    now: Date = new Date(),
  ): TicketReservationResponseDto[] {
    return reservations.map(reservation => this.toResponse(reservation, now));
  }
}
