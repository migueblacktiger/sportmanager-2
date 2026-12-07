import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { TimeoutError, timeout } from 'rxjs';
import { NEGOCIO_API_URL } from '../../negocio-api.config';

export interface TournamentOptionDto {
  id: number;
  name: string;
}

export interface VenueOptionDto {
  id: number;
  name: string;
  active: boolean;
}

export interface TournamentVenueDto {
  tournamentId: number;
  venueId: number;
  tournament: TournamentOptionDto;
  venue: VenueOptionDto;
}

@Injectable({ providedIn: 'root' })
export class TournamentVenuesApiService {
  private readonly http = inject(HttpClient);
  private readonly url = NEGOCIO_API_URL;

  tournaments() {
    return this.http.get<TournamentOptionDto[]>(`${this.url}/tournaments`).pipe(timeout(15000));
  }
  venues() {
    return this.http.get<VenueOptionDto[]>(`${this.url}/venues`).pipe(timeout(15000));
  }
  findVenuesByTournament(tournamentId: number) {
    return this.http.get<TournamentVenueDto[]>(`${this.url}/tournaments/${tournamentId}/venues`)
      .pipe(timeout(15000));
  }
  findTournamentsByVenue(venueId: number) {
    return this.http.get<TournamentVenueDto[]>(`${this.url}/venues/${venueId}/tournaments`)
      .pipe(timeout(15000));
  }
  assign(tournamentId: number, venueId: number) {
    return this.http.post<TournamentVenueDto>(
      `${this.url}/tournaments/${tournamentId}/venues`,
      { venueId },
    ).pipe(timeout(15000));
  }
  remove(tournamentId: number, venueId: number) {
    return this.http.delete<{ message: string }>(
      `${this.url}/tournaments/${tournamentId}/venues/${venueId}`,
    ).pipe(timeout(15000));
  }

  errorMessage(error: unknown): string {
    if (error instanceof TimeoutError) {
      return 'El servidor tardó demasiado en responder. Actualiza la información antes de repetir la operación.';
    }
    if (!(error instanceof HttpErrorResponse)) {
      return 'No se pudo completar la solicitud. Inténtalo nuevamente.';
    }
    const message = this.responseMessage(error);
    switch (error.status) {
      case 0:
        return 'No se pudo conectar con el servicio de negocio. Comprueba que NestJS esté disponible y que CORS permita este origen.';
      case 401:
        return 'Tu sesión expiró o no es válida. Inicia sesión nuevamente.';
      case 403:
        return 'No tienes permiso para gestionar los escenarios asignados a torneos.';
      case 404:
        return message || 'No se encontró el torneo, el escenario o la asociación solicitada.';
      case 409:
        return message || 'La asociación no puede modificarse por un conflicto con el torneo o el escenario.';
      case 503:
        return 'No fue posible comprobar tus permisos con Seguridad. Inténtalo más tarde.';
      case 400:
        return message || 'Revisa la selección del torneo y del escenario.';
      default:
        return 'Ocurrió un error en el servidor. No se pudo confirmar la operación; actualiza la información antes de reintentar.';
    }
  }

  private responseMessage(error: HttpErrorResponse): string {
    const message: unknown = error.error?.message;
    if (typeof message === 'string') return message.trim();
    if (Array.isArray(message) && message.every(item => typeof item === 'string')) {
      return message.join(' · ');
    }
    return '';
  }
}
