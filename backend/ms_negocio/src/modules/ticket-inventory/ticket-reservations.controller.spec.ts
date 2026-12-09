import { BadRequestException, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { CreateTicketReservationDto } from './dto/create-ticket-reservation.dto';
import { IdempotencyKeyPipe } from './dto/idempotency-key.dto';
import { TicketReservationMapper } from './mappers/ticket-reservation.mapper';
import { TicketReservationsController } from './ticket-reservations.controller';
import { TicketReservationStatus } from './entities/ticket-reservation.entity';

describe('TicketReservationsController', () => {
  const userId = '123';
  const reservation = {
    reservation: {
      id: 45,
      matchId: 12,
      status: TicketReservationStatus.PendingPayment,
      expiresAt: new Date('2099-12-08T20:00:00.000Z'),
      totalCop: '90000',
      requestHash: 'must-not-be-returned',
      idempotencyKey: 'must-not-be-returned',
      userId: 'must-not-be-returned',
    },
    items: [{
      quantity: 2,
      unitPriceCop: '45000',
      inventory: { localityId: 8 },
    }],
  };
  let service: {
    createReservation: jest.Mock;
    findMyReservations: jest.Mock;
    findMyReservation: jest.Mock;
    cancelReservation: jest.Mock;
  };
  let controller: TicketReservationsController;

  beforeEach(() => {
    service = {
      createReservation: jest.fn().mockResolvedValue(reservation),
      findMyReservations: jest.fn().mockResolvedValue([reservation]),
      findMyReservation: jest.fn().mockResolvedValue(reservation),
      cancelReservation: jest.fn().mockResolvedValue(reservation),
    };
    controller = new TicketReservationsController(
      service as never,
      new TicketReservationMapper(),
      new IdempotencyKeyPipe(),
    );
  });

  it('creates a reservation with the guard identity and idempotency key only', async () => {
    const request = { authenticatedUserId: userId } as never;
    const result = await controller.create(
      12,
      'key-1',
      { items: [{ localityId: 8, quantity: 2 }] },
      request,
    );

    expect(service.createReservation).toHaveBeenCalledWith(
      12,
      userId,
      'key-1',
      [{ localityId: 8, quantity: 2 }],
    );
    expect(result).toEqual({
      reservationId: 45,
      matchId: 12,
      status: TicketReservationStatus.PendingPayment,
      expiresAt: reservation.reservation.expiresAt,
      totalCop: '90000',
      items: [{ localityId: 8, quantity: 2, unitPriceCop: '45000' }],
    });
    expect(JSON.stringify(result)).not.toContain('must-not-be-returned');
  });

  it('uses the authenticated identity for list, detail, and cancel', async () => {
    const request = { authenticatedUserId: userId } as never;

    await controller.findMine(request);
    await controller.findMineById(45, request);
    await controller.cancelMine(45, request);

    expect(service.findMyReservations).toHaveBeenCalledWith(userId);
    expect(service.findMyReservation).toHaveBeenCalledWith(45, userId);
    expect(service.cancelReservation).toHaveBeenCalledWith(45, userId);
  });

  it('rejects missing authenticated identity rather than accepting a client identity', async () => {
    const request = { body: { userId: '999' } } as never;

    await expect(controller.findMine(request)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(service.findMyReservations).not.toHaveBeenCalled();
  });

  it('validates reservation item structure, bounds, and unique localities', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const valid = await pipe.transform({
      items: [{ localityId: 8, quantity: 2 }, { localityId: 9, quantity: 18 }],
    }, { type: 'body', metatype: CreateTicketReservationDto });
    expect(valid).toMatchObject({
      items: [{ localityId: 8, quantity: 2 }, { localityId: 9, quantity: 18 }],
    });
    const invalid = [
      { items: [] },
      { items: [{ localityId: 8, quantity: 0 }] },
      { items: [{ localityId: 8, quantity: 1.5 }] },
      { items: [{ localityId: 8, quantity: 1 }, { localityId: 8, quantity: 1 }] },
      { items: Array.from({ length: 11 }, (_, i) => ({ localityId: i + 1, quantity: 1 })) },
      { items: [{ localityId: 8, quantity: 1 }], userId: '999' },
    ];
    for (const body of invalid) {
      await expect(pipe.transform(body, {
        type: 'body',
        metatype: CreateTicketReservationDto,
      })).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('requires a valid Idempotency-Key header', async () => {
    const pipe = new IdempotencyKeyPipe();

    await expect(pipe.transform('key-1')).resolves.toBe('key-1');
    await expect(pipe.transform(undefined)).rejects.toBeInstanceOf(BadRequestException);
    await expect(pipe.transform('   ')).rejects.toBeInstanceOf(BadRequestException);
    await expect(pipe.transform('x'.repeat(129))).rejects.toBeInstanceOf(BadRequestException);
  });
});
