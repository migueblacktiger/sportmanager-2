import {
  Body, Controller, Get, Headers, Param, ParseIntPipe, Patch, Post, Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { CreateTicketReservationDto } from './dto/create-ticket-reservation.dto';
import { IdempotencyKeyPipe } from './dto/idempotency-key.dto';
import { TicketReservationResponseDto } from './dto/ticket-reservation-response.dto';
import { TicketReservationMapper } from './mappers/ticket-reservation.mapper';
import { TicketReservationsService } from './ticket-reservations.service';

type AuthenticatedRequest = Request & { authenticatedUserId?: string };

@Controller()
export class TicketReservationsController {
  constructor(
    private readonly reservations: TicketReservationsService,
    private readonly mapper: TicketReservationMapper,
    private readonly idempotencyKeyPipe: IdempotencyKeyPipe,
  ) {}

  @Post('ticket-sales/matches/:matchId/reservations')
  async create(
    @Param('matchId', ParseIntPipe) matchId: number,
    @Headers('idempotency-key') rawIdempotencyKey: string | undefined,
    @Body() dto: CreateTicketReservationDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<TicketReservationResponseDto> {
    const result = await this.reservations.createReservation(
      matchId,
      this.requireUserId(request),
      await this.idempotencyKeyPipe.transform(rawIdempotencyKey),
      dto.items,
    );
    return this.mapper.toResponse(result);
  }

  @Get('me/ticket-reservations')
  async findMine(
    @Req() request: AuthenticatedRequest,
  ): Promise<TicketReservationResponseDto[]> {
    return this.mapper.toResponseList(
      await this.reservations.findMyReservations(this.requireUserId(request)),
    );
  }

  @Get('me/ticket-reservations/:reservationId')
  async findMineById(
    @Param('reservationId', ParseIntPipe) reservationId: number,
    @Req() request: AuthenticatedRequest,
  ): Promise<TicketReservationResponseDto> {
    return this.mapper.toResponse(
      await this.reservations.findMyReservation(
        reservationId,
        this.requireUserId(request),
      ),
    );
  }

  @Patch('me/ticket-reservations/:reservationId/cancel')
  async cancelMine(
    @Param('reservationId', ParseIntPipe) reservationId: number,
    @Req() request: AuthenticatedRequest,
  ): Promise<TicketReservationResponseDto> {
    return this.mapper.toResponse(
      await this.reservations.cancelReservation(
        reservationId,
        this.requireUserId(request),
      ),
    );
  }

  private requireUserId(request: AuthenticatedRequest): string {
    if (!request.authenticatedUserId) {
      throw new UnauthorizedException('Identidad autenticada requerida');
    }
    return request.authenticatedUserId;
  }
}
