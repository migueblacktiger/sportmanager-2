import { CommonModule } from '@angular/common';
import { Component, HostListener, Input, OnDestroy, output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, Subscription } from 'rxjs';
import {
  TicketSalesApiService, type IssuedTicket, type CompatibleTicketMethod, type TicketLocality,
  type TicketMatch, type TicketPaymentState, type TicketReservation,
} from './ticket-sales-api.service';

@Component({
  selector: 'app-ticket-sales',
  imports: [CommonModule, FormsModule],
  templateUrl: './ticket-sales.component.html',
  styleUrl: './ticket-sales.component.css',
})
export class TicketSalesComponent implements OnDestroy {
  private readonly api = inject(TicketSalesApiService);
  private requests = new Subscription();
  private localityRequest?: Subscription;
  private paymentRequest?: Subscription;
  private attempt?: { selection: string; key: string };
  private key = '';

  matches: TicketMatch[] = [];
  localities: TicketLocality[] = [];
  reservations: TicketReservation[] = [];
  tickets: IssuedTicket[] = [];
  matchId: number | null = null;
  localityId: number | null = null;
  quantity: number | null = 1;
  selected: TicketReservation | null = null;
  payment: TicketPaymentState | null = null;
  readonly manageMethods = output<void>();
  methods: CompatibleTicketMethod[] = [];
  paymentMethodId: number | null = null;
  loadingMethods = false;
  methodsLoaded = false;
  checkoutUrl: string | null = null;
  error = '';
  loadingMatches = false;
  loadingLocalities = false;
  loadingOrders = false;
  checkingPayment = false;
  saving = false;

  @Input({ required: true }) set sessionKey(value: string) {
    if (value === this.key) return;
    this.reset();
    this.key = value;
    if (value) {
      this.loadMatches();
      this.loadOrders();
      this.loadMethods();
    }
  }

  get locality() { return this.localities.find(item => item.localityId === this.localityId); }
  get quantityLimit() { return Math.min(this.locality?.available ?? 0, 20); }
  get canReserve() {
    return !this.saving && !this.loadingOrders && !!this.matchId && !!this.locality && this.quantity !== null
      && Number.isInteger(this.quantity) && this.quantity > 0 && this.quantity <= this.quantityLimit;
  }

  get selectedMethod() { return this.methods.find(method => method.id === this.paymentMethodId); }
  get canChooseMethod() {
    return !this.saving && !this.checkingPayment && this.selected?.status === 'PENDING_PAYMENT'
      && Date.parse(this.selected.expiresAt) > Date.now() && this.payment?.reservationId === this.selected.reservationId
      && this.payment.provider !== 'epayco' && [null, 'READY', 'REJECTED'].includes(this.payment.status);
  }

  get canPay() { return this.canChooseMethod && !!this.selectedMethod; }

  get paymentLabel() {
    const status = this.payment?.reservationStatus ?? this.selected?.status;
    if (status === 'CONFIRMED') return 'Compra confirmada';
    if (this.payment?.status === 'LATE_APPROVAL') return 'Pago en conciliación';
    if (status === 'EXPIRED') return 'Reserva vencida';
    if (status === 'CANCELLED') return 'Reserva cancelada';
    switch (this.payment?.status) {
      case 'PENDING': return 'Pago en revisión por Mercado Pago';
      case 'REJECTED': return 'Pago rechazado';
      case 'CREATING':
      case 'CHECKOUT_INDETERMINATE': return 'Checkout pendiente de verificación';
      default: return 'Pendiente de pago';
    }
  }

  loadMatches(): void {
    if (this.loadingMatches) return;
    this.loadingMatches = true;
    this.requests.add(this.api.matches().pipe(finalize(() => this.loadingMatches = false)).subscribe({
      next: rows => this.matches = rows,
      error: error => this.fail(error),
    }));
  }

  loadMethods(): void {
    if (this.loadingMethods) return;
    this.loadingMethods = true;
    this.requests.add(this.api.compatibleMethods().pipe(finalize(() => this.loadingMethods = false)).subscribe({
      next: methods => { this.methods = methods; this.methodsLoaded = true; },
      error: error => this.fail(error),
    }));
  }

  loadOrders(): void {
    if (this.loadingOrders) return;
    this.loadingOrders = true;
    this.requests.add(this.api.listReservations().pipe(finalize(() => this.loadingOrders = false)).subscribe({
      next: rows => this.reservations = rows,
      error: error => this.fail(error),
    }));
    this.loadTickets();
  }

  private loadTickets(): void {
    this.requests.add(this.api.tickets().subscribe({
      next: rows => this.tickets = rows,
      error: error => this.fail(error),
    }));
  }

  chooseMatch(matchId: number | null): void {
    this.localityRequest?.unsubscribe();
    this.matchId = matchId;
    this.localityId = null;
    this.localities = [];
    this.quantity = 1;
    if (!matchId) return;
    this.loadingLocalities = true;
    this.localityRequest = this.api.localities(matchId).pipe(finalize(() => this.loadingLocalities = false)).subscribe({
      next: rows => this.localities = rows,
      error: error => this.fail(error),
    });
    this.requests.add(this.localityRequest);
  }

  reserve(): void {
    const { matchId, localityId, quantity } = this;
    if (!this.canReserve || matchId === null || localityId === null || quantity === null) return;
    const selection = [matchId, localityId, quantity].join('/');
    if (this.attempt?.selection !== selection) this.attempt = { selection, key: crypto.randomUUID() };
    this.saving = true;
    this.error = '';
    this.requests.add(this.api.reserve(matchId, localityId, quantity, this.attempt.key)
      .pipe(finalize(() => this.saving = false)).subscribe({
        next: reservation => {
          this.attempt = undefined;
          this.updateReservation(reservation);
          this.selectReservation(reservation);
          this.chooseMatch(matchId);
          this.loadMatches();
        },
        error: error => this.fail(error),
      }));
  }

  selectReservation(reservation: TicketReservation): void {
    this.paymentRequest?.unsubscribe();
    this.selected = reservation;
    this.payment = null;
    this.checkoutUrl = null;
    this.paymentMethodId = null;
    this.refreshPayment();
  }

  @HostListener('window:focus')
  onWindowFocus(): void {
    if (!this.saving) this.refreshPayment();
  }

  refreshPayment(): void {
    const id = this.selected?.reservationId;
    if (!id || this.checkingPayment) return;
    this.checkingPayment = true;
    this.paymentRequest = this.api.payment(id).pipe(finalize(() => this.checkingPayment = false)).subscribe({
      next: payment => {
        const current = this.selected;
        if (!current || current.reservationId !== payment.reservationId) return;
        const confirmedNow = current.status !== 'CONFIRMED' && payment.reservationStatus === 'CONFIRMED';
        this.payment = payment;
        this.selected = { ...current, status: payment.reservationStatus };
        this.updateReservation(this.selected);
        if (payment.paymentMethodId != null) this.paymentMethodId = payment.paymentMethodId;
        if (!['READY', 'REJECTED'].includes(payment.status ?? '') || payment.reservationStatus !== 'PENDING_PAYMENT') {
          this.checkoutUrl = null;
        }
        if (confirmedNow) this.loadTickets();
      },
      error: error => this.fail(error),
    });
    this.requests.add(this.paymentRequest);
  }

  startCheckout(): void {
    const id = this.selected?.reservationId;
    const method = this.selectedMethod;
    if (!id || !method || !this.canPay) return;
    this.saving = true;
    this.error = '';
    this.requests.add(this.api.checkout(id, method.channel, method.id).pipe(finalize(() => this.saving = false)).subscribe({
      next: checkout => {
        const url = this.parseCheckoutUrl(checkout.checkoutUrl);
        if (checkout.test !== true || url?.protocol !== 'https:' || url.username || url.password
          || !['sandbox.mercadopago.com', 'sandbox.mercadopago.com.co'].includes(url.hostname)) {
          this.error = 'El servicio no devolvió una URL de pruebas de Mercado Pago.';
          return;
        }
        this.checkoutUrl = url.href;
        this.refreshPayment();
      },
      error: error => { this.fail(error); this.refreshPayment(); },
    }));
  }

  cancel(): void {
    const id = this.selected?.reservationId;
    if (!id || this.saving || this.checkingPayment || this.selected?.status !== 'PENDING_PAYMENT') return;
    this.saving = true;
    this.error = '';
    this.requests.add(this.api.cancel(id).pipe(finalize(() => this.saving = false)).subscribe({
      next: reservation => {
        this.updateReservation(reservation);
        this.selectReservation(reservation);
        this.chooseMatch(this.matchId);
        this.loadMatches();
      },
      error: error => this.fail(error),
    }));
  }

  private parseCheckoutUrl(value: string): URL | null {
    try { return new URL(value); } catch { return null; }
  }

  private updateReservation(reservation: TicketReservation): void {
    this.reservations = [reservation, ...this.reservations.filter(item => item.reservationId !== reservation.reservationId)];
  }

  private fail(error: unknown): void { this.error = this.api.errorMessage(error); }

  private reset(): void {
    this.requests.unsubscribe();
    this.requests = new Subscription();
    this.attempt = undefined;
    this.matches = [];
    this.localities = [];
    this.reservations = [];
    this.tickets = [];
    this.matchId = this.localityId = null;
    this.quantity = 1;
    this.paymentMethodId = null;
    this.methods = [];
    this.methodsLoaded = false;
    this.selected = this.payment = this.checkoutUrl = null;
    this.error = '';
  }

  ngOnDestroy(): void { this.reset(); }
}
