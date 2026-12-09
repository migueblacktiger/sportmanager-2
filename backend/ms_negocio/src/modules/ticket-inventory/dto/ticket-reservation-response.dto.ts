import { TicketReservationStatus } from '../entities/ticket-reservation.entity';

export interface TicketReservationItemResponseDto {
  localityId: number;
  quantity: number;
  unitPriceCop: string;
}

export interface TicketReservationResponseDto {
  reservationId: number;
  matchId: number;
  status: TicketReservationStatus;
  expiresAt: Date;
  totalCop: string;
  items: TicketReservationItemResponseDto[];
}
