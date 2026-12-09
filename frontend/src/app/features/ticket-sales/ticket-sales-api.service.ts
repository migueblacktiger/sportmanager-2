import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { timeout } from 'rxjs';
import { NEGOCIO_API_URL } from '../../negocio-api.config';

export interface CompatibleTicketMethod { id: number; label: string; channel: TicketChannel }
export interface SaleSetup {
  enabled: boolean;
  venueId: number | null;
  localities: { id: number; name: string; active: boolean; capacity: number | null }[];
}
export interface AdminTicketInventory {
  localityId: number; capacityLimit: number; priceCop: string; soldCount: number;
  reservedCount: number; available: number;
}
export interface TicketTournament { id: number; name: string }
export interface AdminTicketMatch {
  id: number; scheduledAt: string; homeTeamName?: string; awayTeamName?: string;
  homeTeam?: { name: string }; awayTeam?: { name: string };
}

export type TicketChannel = 'card' | 'pse';
export type ReservationStatus = 'PENDING_PAYMENT' | 'CONFIRMED' | 'EXPIRED' | 'CANCELLED';

export interface TicketMatch {
  matchId: number;
  scheduledAt: string;
  venueName: string;
  homeTeamName?: string;
  awayTeamName?: string;
  availableTicketsCount: number;
}

export interface TicketLocality { localityId: number; name: string; available: number; priceCop: string }
export interface TicketReservation {
  reservationId: number;
  matchId: number;
  status: ReservationStatus;
  expiresAt: string;
  totalCop: string;
}
export interface TicketPaymentState {
  reservationId: number;
  reservationStatus: ReservationStatus;
  provider: 'mercado_pago' | 'epayco' | null;
  channel: TicketChannel | null;
  paymentMethodId: number | null;
  status: 'CREATING' | 'READY' | 'CHECKOUT_INDETERMINATE' | 'PENDING' | 'REJECTED' | 'APPROVED' | 'LATE_APPROVAL' | null;
  reason: string | null;
}
export interface TicketCheckout { preferenceId: string; checkoutUrl: string; test: true }
export interface IssuedTicket { id: string; matchId: number; localityId: number; reservationId: number }

@Injectable({ providedIn: 'root' })
export class TicketSalesApiService {
  private readonly http = inject(HttpClient);
  private readonly base = NEGOCIO_API_URL;
  private readonly sales = this.base + '/ticket-sales/matches';
  private readonly mine = this.base + '/me/ticket-reservations';

  matches() { return this.http.get<TicketMatch[]>(this.sales).pipe(timeout(15000)); }
  localities(matchId: number) {
    return this.http.get<TicketLocality[]>(this.sales + '/' + matchId + '/localities').pipe(timeout(15000));
  }
  reserve(matchId: number, localityId: number, quantity: number, key: string) {
    return this.http.post<TicketReservation>(this.sales + '/' + matchId + '/reservations',
      { items: [{ localityId, quantity }] }, { headers: { 'Idempotency-Key': key } }).pipe(timeout(15000));
  }
  listReservations() { return this.http.get<TicketReservation[]>(this.mine).pipe(timeout(15000)); }
  cancel(id: number) {
    return this.http.patch<TicketReservation>(this.mine + '/' + id + '/cancel', null).pipe(timeout(15000));
  }
  compatibleMethods() {
    return this.http.get<CompatibleTicketMethod[]>(this.base + '/me/ticket-payment-methods').pipe(timeout(15000));
  }
  checkout(id: number, channel: TicketChannel, paymentMethodId: number) {
    return this.http.post<TicketCheckout>(this.mine + '/' + id + '/checkout', { channel, paymentMethodId }).pipe(timeout(15000));
  }
  payment(id: number) {
    return this.http.get<TicketPaymentState>(this.mine + '/' + id + '/payment').pipe(timeout(15000));
  }
  tickets() { return this.http.get<IssuedTicket[]>(this.base + '/me/tickets').pipe(timeout(15000)); }

  tournaments() { return this.http.get<TicketTournament[]>(this.base + '/tournaments').pipe(timeout(15000)); }
  tournamentMatches(id: number) {
    return this.http.get<AdminTicketMatch[]>(this.base + '/tournaments/' + id + '/matches').pipe(timeout(15000));
  }
  saleSetup(id: number) {
    return this.http.get<SaleSetup>(this.base + '/matches/' + id + '/ticket-sale').pipe(timeout(15000));
  }
  setSale(id: number, enabled: boolean) {
    return this.http.patch<{ enabled: boolean }>(this.base + '/matches/' + id + '/ticket-sale', { enabled }).pipe(timeout(15000));
  }
  inventories(id: number) {
    return this.http.get<AdminTicketInventory[]>(this.base + '/matches/' + id + '/ticket-localities').pipe(timeout(15000));
  }
  configure(id: number, localityId: number, capacityLimit: number, priceCop: string) {
    return this.http.put<AdminTicketInventory>(this.base + '/matches/' + id + '/ticket-localities/' + localityId,
      { capacityLimit, priceCop }).pipe(timeout(15000));
  }
  updatePhysicalCapacity(venueId: number, localityId: number, capacity: number) {
    return this.http.patch<{ capacity: number }>(this.base + '/venues/' + venueId + '/localities/' + localityId,
      { capacity }).pipe(timeout(15000));
  }
  soldTickets(id: number) {
    return this.http.get<(IssuedTicket & { userId: string })[]>(this.base + '/matches/' + id + '/sold-tickets').pipe(timeout(15000));
  }

  errorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) return 'La sesión expiró. Inicia sesión nuevamente.';
      if (error.status === 403) return 'Tu cuenta no tiene permiso para esta operación de entradas.';
      if (error.status === 0) return 'No se pudo conectar con el servicio de entradas.';
      const message: unknown = error.error?.message;
      if ([400, 404, 409, 503].includes(error.status) && typeof message === 'string') return message;
    }
    return 'No se pudo completar la solicitud. Intenta de nuevo.';
  }
}
