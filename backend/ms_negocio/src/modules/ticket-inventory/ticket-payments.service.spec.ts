import { jest } from '@jest/globals';
import type { DataSource } from 'typeorm';
import type { MercadoPagoClient, VerifiedPayment } from './mercado-pago.client';
import { IssuedTicket } from './entities/issued-ticket.entity';
import { TicketPaymentTransaction } from './entities/ticket-payment-transaction.entity';
import { TicketPayment } from './entities/ticket-payment.entity';
import { TicketReservation, TicketReservationStatus } from './entities/ticket-reservation.entity';
import { TicketReservationsUnitOfWork } from './repositories/ticket-reservations.repository';
import type { TicketReservationsService } from './ticket-reservations.service';
import { TicketPaymentsService } from './ticket-payments.service';

function fixture() {
  const reservation = Object.assign(new TicketReservation(), { id: 1, matchId: 4, totalCop: '25000',
    status: TicketReservationStatus.PendingPayment, expiresAt: new Date(Date.now() + 60000) });
  const payment = { invoice: 'SM-test', status: 'READY', channel: 'pse', provider: 'mercado_pago', reservationId: 1, sessionId: 'pref-1' };
  const inventory = { id: 3, reservedCount: 1, soldCount: 0, capacityLimit: 1 };
  const items = [{ id: 5, inventoryId: 3, quantity: 1, inventory: { localityId: 7 } }];
  const verified: VerifiedPayment = { invoice: payment.invoice, reference: 'ref', transactionId: 'txn',
    amount: '25000', status: 'APPROVED', channel: 'pse', preferenceId: 'pref-1' };
  const stored = new Map<string, TicketPaymentTransaction>();
  const insert = jest.fn(async () => {});
  const release = jest.spyOn(TicketReservationsUnitOfWork.prototype, 'releasePendingReservations')
    .mockImplementation(async () => { reservation.status = TicketReservationStatus.Expired; inventory.reservedCount = 0; });
  for (const [method, value] of Object.entries({
    findMatchForUpdate: { id: 4 }, findReservationForUpdate: reservation,
    findMatchDetailForUpdate: { venueId: 6 }, findLocalitiesForUpdate: [{ id: 7, active: true, venueId: 6, capacity: 1 }],
    loadReservationWithItems: { reservation, items }, findInventoriesForUpdate: [inventory],
    saveInventory: inventory, saveReservation: reservation,
  })) {
    const name = method as 'findMatchForUpdate';
    jest.spyOn(TicketReservationsUnitOfWork.prototype, name).mockResolvedValue(value as never);
  }
  const batch = {
    innerJoin: jest.fn().mockReturnThis(), where: jest.fn().mockReturnThis(), andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(), limit: jest.fn().mockReturnThis(), getMany: jest.fn(async () => [payment]),
  };
  const repositories = new Map<unknown, unknown>([
    [TicketPayment, { findOneBy: async () => payment, save: async () => payment, createQueryBuilder: () => batch }],
    [TicketReservation, { findOneByOrFail: async () => reservation }],
    [TicketPaymentTransaction, { findOneBy: async ({ reference }: { reference: string }) => stored.get(reference),
      findBy: async () => [...stored.values()],
      save: async (transaction: TicketPaymentTransaction) => stored.set(transaction.reference, transaction) }],
    [IssuedTicket, { insert }],
  ]);
  const manager = { getRepository: (entity: unknown) => repositories.get(entity) };
  // Simulates serialization by the database transaction lock. Live MySQL is a separate check.
  let tail: Promise<unknown> = Promise.resolve();
  const source = { ...manager, transaction: (_isolation: string, work: (m: typeof manager) => Promise<unknown>) => {
    const current = tail.then(() => work(manager));
    tail = current.catch(() => undefined);
    return current;
  } };
  const verify = jest.fn(async () => verified);
  const searchPayments = jest.fn(async () => [{ id: '123', approved: true }]);
  const readPayment = jest.fn(async () => verified);
  const findMyReservation = jest.fn(async () => ({ reservation, items }));
  const service = new TicketPaymentsService(source as unknown as DataSource,
    { findMyReservation } as unknown as TicketReservationsService,
    { verify, searchPayments, readPayment } as unknown as MercadoPagoClient, {} as never);
  return { service, verify, verified, inventory, reservation, payment, insert, release, stored,
    searchPayments, readPayment, findMyReservation };
}

afterEach(() => jest.restoreAllMocks());

it('confirms concurrent duplicate callbacks once and does not exceed capacity', async () => {
  const f = fixture();
  await Promise.all([f.service.confirm({ paymentId: "1", body: {} }), f.service.confirm({ paymentId: "1", body: {} })]);
  expect(f.insert).toHaveBeenCalledTimes(1);
  expect(f.inventory).toMatchObject({ reservedCount: 0, soldCount: 1, capacityLimit: 1 });
  expect(f.reservation.status).toBe(TicketReservationStatus.Confirmed);
  expect(f.stored.get('ref')?.status).toBe('APPROVED');
});

it('keeps a late approval for reconciliation and releases the reservation without issuing', async () => {
  const f = fixture();
  f.reservation.expiresAt = new Date(0);
  await f.service.confirm({ paymentId: "1", body: {} });
  expect(f.release).toHaveBeenCalledTimes(1);
  expect(f.insert).not.toHaveBeenCalled();
  expect(f.stored.get('ref')?.status).toBe('LATE_APPROVAL');
});

it('rejects incorrect amounts and unavailable reserved capacity', async () => {
  const f = fixture();
  f.verify.mockResolvedValueOnce({ ...f.verified, amount: '1' });
  await expect(f.service.confirm({ paymentId: "1", body: {} })).rejects.toMatchObject({ status: 409 });
  f.inventory.reservedCount = 0;
  await expect(f.service.confirm({ paymentId: "1", body: {} })).rejects.toMatchObject({ status: 503 });
  expect(f.insert).not.toHaveBeenCalled();
});

it('does not issue on pending or rejected notifications and preserves the preference for retries', async () => {
  const f = fixture();
  f.verify.mockResolvedValueOnce({ ...f.verified, status: 'PENDING' });
  f.verify.mockResolvedValueOnce({ ...f.verified, status: 'REJECTED' });
  await f.service.confirm({ paymentId: "1", body: {} });
  expect(f.inventory.reservedCount).toBe(1);
  await f.service.confirm({ paymentId: "1", body: {} });
  expect(f.release).not.toHaveBeenCalled();
  expect(f.insert).not.toHaveBeenCalled();
});

it('rejects an approved payment from a different preference without consuming inventory', async () => {
  const f = fixture();
  f.verify.mockResolvedValueOnce({ ...f.verified, preferenceId: 'different' });
  await expect(f.service.confirm({ paymentId: '1', body: {} })).rejects.toMatchObject({ status: 409 });
  expect(f.inventory.reservedCount).toBe(1);
  expect(f.insert).not.toHaveBeenCalled();
});

it('reconciles through the authenticated GET and shares the same job for concurrent calls', async () => {
  jest.replaceProperty(process, 'env', { ...process.env, MERCADO_PAGO_TEST_MODE: 'true' });
  const f = fixture();
  const results = await Promise.all([f.service.status(1, '9007199254740993'), f.service.status(1, '9007199254740993')]);
  expect(f.findMyReservation).toHaveBeenCalledWith(1, '9007199254740993');
  expect(f.searchPayments).toHaveBeenCalledTimes(1);
  expect(f.readPayment).toHaveBeenCalledWith('123', expect.any(AbortSignal));
  expect(f.insert).toHaveBeenCalledTimes(1);
  expect(results.map(result => result.status)).toEqual(['APPROVED', 'APPROVED']);
  await f.service.status(1, '9007199254740993');
  expect(f.searchPayments).toHaveBeenCalledTimes(1);
});

it('validates the owner before contacting the provider and ignores unlinked search results', async () => {
  jest.replaceProperty(process, 'env', { ...process.env, MERCADO_PAGO_TEST_MODE: 'true' });
  const f = fixture();
  f.findMyReservation.mockRejectedValueOnce(new Error('Unknown reservation'));
  await expect(f.service.status(1, '99')).rejects.toThrow('Unknown reservation');
  expect(f.searchPayments).not.toHaveBeenCalled();
  f.readPayment.mockResolvedValueOnce({ ...f.verified, invoice: 'different' });
  await expect(f.service.status(1, '9007199254740993')).resolves.toMatchObject({ status: 'READY' });
  expect(f.insert).not.toHaveBeenCalled();
});

it('reconciles in the background and keeps an expired approval for review', async () => {
  jest.replaceProperty(process, 'env', { ...process.env, MERCADO_PAGO_TEST_MODE: 'true' });
  jest.useFakeTimers();
  const f = fixture();
  f.reservation.expiresAt = new Date(0);
  try {
    f.service.onModuleInit();
    await jest.advanceTimersByTimeAsync(10_000);
    expect(f.searchPayments).toHaveBeenCalledTimes(1);
    expect(f.stored.get('ref')?.status).toBe('LATE_APPROVAL');
    expect(f.insert).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(10_000);
    expect(f.searchPayments).toHaveBeenCalledTimes(1);
  } finally {
    f.service.onModuleDestroy();
    jest.useRealTimers();
  }
});

it('does not issue for a locality that no longer belongs to the stadium assigned to the match', async () => {
  const f = fixture();
  jest.mocked(TicketReservationsUnitOfWork.prototype.findMatchDetailForUpdate)
    .mockResolvedValueOnce({ venueId: 9 } as never);
  await f.service.confirm({ paymentId: '1', body: {} });
  expect(f.insert).not.toHaveBeenCalled();
  expect(f.release).toHaveBeenCalledTimes(1);
  expect(f.stored.get('ref')?.status).toBe('LATE_APPROVAL');
});
