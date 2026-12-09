import { TicketPaymentMethodsService } from './ticket-payment-methods.service';
import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException, type OnModuleInit, type OnModuleDestroy } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { MercadoPagoClient, type PaymentNotification, type VerifiedPayment } from './mercado-pago.client';
import { IssuedTicket } from './entities/issued-ticket.entity';
import { TicketPaymentTransaction } from './entities/ticket-payment-transaction.entity';
import { TicketPayment, type PaymentChannel } from './entities/ticket-payment.entity';
import { TicketReservation, TicketReservationStatus } from './entities/ticket-reservation.entity';
import { TicketReservationsUnitOfWork } from './repositories/ticket-reservations.repository';
import { TicketReservationsService } from './ticket-reservations.service';

const CHECK_INTERVAL_MS = 10_000;
const RESERVATION_COOLDOWN_MS = 20_000;
const QUOTA_WINDOW_MS = 60_000;
const MAX_CHECKS_PER_MINUTE = 12;
const MAX_CONCURRENT_CHECKS = 2;
const LOOKBACK_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class TicketPaymentsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TicketPaymentsService.name);
  private readonly checking = new Map<number, Promise<void>>();
  private readonly lastChecked = new Map<number, number>();
  private readonly starts: number[] = [];
  private timer?: ReturnType<typeof setInterval>;
  private sweeping = false;
  private sweepCursor = 0;

  onModuleInit(): void {
    if (process.env.MERCADO_PAGO_TEST_MODE !== 'true') return;
    this.timer = setInterval(() => void this.reconcileBatch(), CHECK_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void { clearInterval(this.timer); }

  private async reconcileBatch(): Promise<void> {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      const payments = await this.dataSource.getRepository(TicketPayment).createQueryBuilder('payment')
        .innerJoin(TicketReservation, 'reservation', 'reservation.id = payment.reservationId')
        .where('payment.provider = :provider', { provider: 'mercado_pago' })
        .andWhere('payment.sessionId IS NOT NULL')
        .andWhere('reservation.expiresAt >= :since', { since: new Date(Date.now() - LOOKBACK_MS) })
        .andWhere('payment.reservationId > :cursor', { cursor: this.sweepCursor })
        .orderBy('payment.reservationId', 'ASC')
        .limit(MAX_CONCURRENT_CHECKS)
        .getMany();
      if (!payments.length) this.sweepCursor = 0;
      for (const payment of payments) {
        const check = this.reconcile(payment);
        if (check) {
          void check.catch(() => this.logger.warn('No se pudo reconciliar un pago de Mercado Pago'));
        } else if ((this.lastChecked.get(payment.reservationId) ?? 0) <= Date.now() - RESERVATION_COOLDOWN_MS) {
          break;
        }
        this.sweepCursor = payment.reservationId;
      }
    } catch {
      this.logger.warn('No se pudo consultar el lote de pagos de Mercado Pago');
    } finally {
      this.sweeping = false;
    }
  }

  private reconcile(payment: TicketPayment): Promise<void> | undefined {
    if (process.env.MERCADO_PAGO_TEST_MODE !== 'true' || payment.provider !== 'mercado_pago' || !payment.sessionId) return;
    const running = this.checking.get(payment.reservationId);
    if (running) return running;
    const now = Date.now();
    for (const [id, last] of this.lastChecked) {
      if (last <= now - RESERVATION_COOLDOWN_MS) this.lastChecked.delete(id);
    }
    while (this.starts.length && this.starts[0] <= now - QUOTA_WINDOW_MS) this.starts.shift();
    if (this.lastChecked.has(payment.reservationId) || this.checking.size >= MAX_CONCURRENT_CHECKS
      || this.starts.length >= MAX_CHECKS_PER_MINUTE) return;

    this.lastChecked.set(payment.reservationId, now);
    this.starts.push(now);
    const job = this.checkProvider(payment).finally(() => this.checking.delete(payment.reservationId));
    this.checking.set(payment.reservationId, job);
    return job;
  }

  private async checkProvider(payment: TicketPayment): Promise<void> {
    const signal = AbortSignal.timeout(10_000);
    const candidates = await this.mercadoPago.searchPayments(payment.invoice, signal);
    if (!candidates.length) return;
    const stored = await this.dataSource.getRepository(TicketPaymentTransaction)
      .findBy({ reservationId: payment.reservationId });
    const terminal = new Set(stored.filter(row => ['APPROVED', 'LATE_APPROVAL'].includes(row.status))
      .map(row => row.reference));
    for (const candidate of candidates.filter(row => !terminal.has('MP-' + row.id)).slice(0, 3)) {
      try {
        const verified = await this.mercadoPago.readPayment(candidate.id, signal);
        if (verified.invoice !== payment.invoice) continue;
        await this.applyVerifiedPayment(verified);
      } catch (error) {
        if (!(error instanceof BadRequestException || error instanceof ConflictException)) throw error;
        this.logger.warn('Mercado Pago devolvió un pago incompatible con su reserva');
      }
    }
  }

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly reservations: TicketReservationsService,
    private readonly mercadoPago: MercadoPagoClient,
    private readonly methods: TicketPaymentMethodsService,
  ) {}

  async checkout(reservationId: number, userId: string, channel: PaymentChannel, paymentMethodId: number) {
    this.mercadoPago.configuration();
    const { reservation } = await this.reservations.findMyReservation(reservationId, userId);
    await this.methods.authorize(userId, paymentMethodId, channel);
    const amount = Number(reservation.totalCop);
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new ConflictException('Importe incompatible con checkout');
    const claim = await this.dataSource.transaction('READ COMMITTED', async manager => {
      const unit = new TicketReservationsUnitOfWork(manager);
      await unit.findMatchForUpdate(reservation.matchId);
      const current = await unit.findReservationForUserForUpdate(reservationId, userId);
      if (!current || current.status !== TicketReservationStatus.PendingPayment || current.expiresAt <= new Date()) {
        throw new ConflictException('La reserva ya no está disponible para pago');
      }
      const payments = manager.getRepository(TicketPayment);
      const existing = await payments.findOneBy({ reservationId });
      if (existing) {
        if (existing.provider !== 'mercado_pago') {
          throw new ConflictException('La reserva tiene un intento del proveedor anterior');
        }
        if (existing.channel !== channel || (existing.paymentMethodId !== null && existing.paymentMethodId !== paymentMethodId) || !['READY', 'REJECTED'].includes(existing.status)
          || !existing.sessionId || !existing.checkoutUrl) {
          throw new ConflictException('Ya existe un intento de pago para la reserva. Consulta su estado');
        }
        if (existing.paymentMethodId === null) {
          existing.paymentMethodId = paymentMethodId;
          await payments.save(existing);
        }
        return { payment: existing, created: false as const };
      }
      const loaded = await unit.loadReservationWithItems(reservationId);
      const items = loaded?.items.map(item => ({
        id: String(item.inventoryId), title: 'Entrada — localidad ' + item.inventory.localityId,
        quantity: item.quantity, unit_price: Number(item.unitPriceCop),
      })) ?? [];
      if (!items.length || items.some(item => !Number.isSafeInteger(item.unit_price) || item.unit_price < 0)
        || items.reduce((total, item) => total + BigInt(item.unit_price) * BigInt(item.quantity), 0n) !== BigInt(amount)) {
        throw new ConflictException('Los importes de la reserva no coinciden');
      }
      const payment: TicketPayment = await payments.save({ reservationId, channel, provider: 'mercado_pago', status: 'CREATING',
        invoice: 'SM-' + randomUUID().replaceAll('-', ''), paymentMethodId, sessionId: null, checkoutUrl: null });
      return { payment, items, created: true as const };
    });

    if (claim.created) {
      const payments = this.dataSource.getRepository(TicketPayment);
      try {
        const { preferenceId, checkoutUrl } = await this.mercadoPago.createPreference(
          claim.payment.invoice, claim.items, channel, reservation.expiresAt,
        );
        const saved = await payments.update({ reservationId, status: 'CREATING' },
          { status: 'READY', sessionId: preferenceId, checkoutUrl });
        if (!saved.affected) throw new ConflictException('Consulta el estado del pago');
        claim.payment.sessionId = preferenceId;
        claim.payment.checkoutUrl = checkoutUrl;
      } catch (error) {
        // A timed-out provider request may have succeeded. Never open a second checkout for this invoice.
        await payments.update({ reservationId, status: 'CREATING' }, { status: 'CHECKOUT_INDETERMINATE' });
        throw error;
      }
    }
    return { invoice: claim.payment.invoice, preferenceId: claim.payment.sessionId, checkoutUrl: claim.payment.checkoutUrl, channel, test: true,
      totalCop: reservation.totalCop, expiresAt: reservation.expiresAt };
  }

  async status(reservationId: number, userId: string) {
    let { reservation } = await this.reservations.findMyReservation(reservationId, userId);
    const payments = this.dataSource.getRepository(TicketPayment);
    let payment = await payments.findOneBy({ reservationId });
    let unavailable = false;
    const check = payment ? this.reconcile(payment) : undefined;
    if (check) {
      try {
        await check;
      } catch {
        unavailable = true;
      }
      ({ reservation } = await this.reservations.findMyReservation(reservationId, userId));
      payment = await payments.findOneBy({ reservationId });
    }
    const transactions = payment ? await this.dataSource.getRepository(TicketPaymentTransaction)
      .findBy({ reservationId, status: 'LATE_APPROVAL' }) : [];
    return { reservationId, reservationStatus: reservation.status, status: payment?.status ?? null, provider: payment?.provider ?? null,
      channel: payment?.channel ?? null, paymentMethodId: payment?.paymentMethodId ?? null,
      reason: payment?.provider === 'epayco' ? 'Intento histórico del proveedor anterior'
        : payment?.status === 'REJECTED' ? 'Mercado Pago rechazó el intento'
        : transactions.length ? 'Pago aprobado sin emisión. Requiere conciliación con el comercio'
        : payment?.status === 'CHECKOUT_INDETERMINATE' || payment?.status === 'CREATING'
          ? 'La apertura del checkout requiere verificación si no se completa'
          : unavailable ? 'No se pudo consultar Mercado Pago. Intenta de nuevo en unos segundos' : null };
  }

  async confirm(input: PaymentNotification): Promise<void> {
    await this.applyVerifiedPayment(await this.mercadoPago.verify(input));
  }

  private async applyVerifiedPayment(verified: VerifiedPayment): Promise<void> {
    const existing = await this.dataSource.getRepository(TicketPayment)
      .findOneBy({ invoice: verified.invoice, provider: 'mercado_pago' });
    if (!existing) throw new NotFoundException('Referencia de pago desconocida');
    const booking = await this.dataSource.getRepository(TicketReservation).findOneByOrFail({ id: existing.reservationId });

    await this.dataSource.transaction('READ COMMITTED', async manager => {
      const unit = new TicketReservationsUnitOfWork(manager);
      await unit.findMatchForUpdate(booking.matchId);
      const reservation = await unit.findReservationForUpdate(booking.id);
      const payments = manager.getRepository(TicketPayment);
      const payment = await payments.findOneBy({ invoice: verified.invoice, provider: 'mercado_pago' });
      if (!reservation || !payment || payment.channel !== verified.channel || reservation.totalCop !== verified.amount
        || (verified.status === 'APPROVED' && (!payment.sessionId || payment.sessionId !== verified.preferenceId))) {
        throw new ConflictException('El pago no coincide con la reserva');
      }
      const transactions = manager.getRepository(TicketPaymentTransaction);
      const prior = await transactions.findOneBy({ reference: verified.reference });
      if (prior && (prior.reservationId !== reservation.id || prior.transactionId !== verified.transactionId)) {
        throw new ConflictException('Referencia de Mercado Pago ya utilizada');
      }
      if (prior && ['APPROVED', 'LATE_APPROVAL'].includes(prior.status)) return;
      if (prior?.status === verified.status || (prior?.status === 'REJECTED' && verified.status === 'PENDING')) return;

      const transaction = { reference: verified.reference, transactionId: verified.transactionId,
        reservationId: reservation.id, status: verified.status as string };
      const pending = reservation.status === TicketReservationStatus.PendingPayment;
      const expired = reservation.expiresAt <= new Date();
      if (pending && expired) {
        await unit.releasePendingReservations([reservation],
          new Map([[reservation.id, TicketReservationStatus.Expired]]));
      }
      // A rejected payment can be retried in the same preference until the reservation expires.

      if (verified.status === 'APPROVED') {
        const canIssue = pending && !expired && payment.status !== 'APPROVED';
        if (canIssue && await this.issue(manager, unit, reservation)) {
          payment.status = 'APPROVED';
        } else {
          if (canIssue) {
            await unit.releasePendingReservations([reservation],
              new Map([[reservation.id, TicketReservationStatus.Cancelled]]));
          }
          // Keep approvals without a valid reservation for reconciliation.
          transaction.status = 'LATE_APPROVAL';
          if (payment.status !== 'APPROVED') payment.status = 'LATE_APPROVAL';
        }
      } else if (payment.status !== 'APPROVED' && payment.status !== 'LATE_APPROVAL') {
        payment.status = verified.status;
      }
      await transactions.save(transaction);
      await payments.save(payment);
    });
  }

  private async issue(
    manager: import('typeorm').EntityManager, unit: TicketReservationsUnitOfWork, reservation: TicketReservation,
  ): Promise<boolean> {
    const loaded = await unit.loadReservationWithItems(reservation.id);
    if (!loaded?.items.length) throw new ServiceUnavailableException('Reserva sin inventario para emitir');
    const localityIds = loaded.items.map(item => item.inventory.localityId);
    const detail = await unit.findMatchDetailForUpdate(reservation.matchId);
    const localities = await unit.findLocalitiesForUpdate(localityIds);
    if (detail?.venueId == null || localities.length !== localityIds.length
      || localities.some(locality => !locality.active || locality.venueId !== detail.venueId || locality.capacity === null)) {
      return false;
    }
    const inventories = await unit.findInventoriesForUpdate(reservation.matchId, localityIds);
    const byId = new Map(inventories.map(inventory => [inventory.id, inventory]));
    const tickets: IssuedTicket[] = [];
    for (const item of loaded.items) {
      const inventory = byId.get(item.inventoryId);
      if (!inventory || inventory.reservedCount < item.quantity
        || inventory.reservedCount + inventory.soldCount > inventory.capacityLimit) {
        throw new ServiceUnavailableException('Inconsistencia de inventario al emitir');
      }
      inventory.reservedCount -= item.quantity;
      inventory.soldCount += item.quantity;
      await unit.saveInventory(inventory);
      for (let sequence = 1; sequence <= item.quantity; sequence++) {
        tickets.push({ id: randomUUID(), itemId: item.id, sequence });
      }
    }
    await manager.getRepository(IssuedTicket).insert(tickets);
    reservation.status = TicketReservationStatus.Confirmed;
    await unit.saveReservation(reservation);
    return true;
  }

  listOwn(userId: string) { return this.list('r.user_id = CAST(? AS SIGNED)', userId); }
  listSold(matchId: number) { return this.list('r.match_id = ?', matchId); }

  private list(filter: string, value: string | number): Promise<{
    id: string; reservationId: number; matchId: number; localityId: number; userId: string;
  }[]> {
    return this.dataSource.query(`
      SELECT t.id, r.id AS reservationId, r.match_id AS matchId, i.locality_id AS localityId,
        CAST(r.user_id AS CHAR) AS userId
      FROM issued_tickets t
      JOIN ticket_reservation_items ri ON ri.id = t.item_id
      JOIN ticket_reservations r ON r.id = ri.reservation_id
      JOIN match_locality_inventories i ON i.id = ri.inventory_id
      WHERE ${filter}
      ORDER BY r.id DESC, ri.id, t.sequence
    `, [value]);
  }
}
