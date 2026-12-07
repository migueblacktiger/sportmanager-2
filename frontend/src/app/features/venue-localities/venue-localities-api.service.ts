import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { TimeoutError, timeout } from 'rxjs';
import { NEGOCIO_API_URL } from '../../negocio-api.config';

export interface LocalityVenueDto {
  id: number;
  name: string;
  active: boolean;
}

export interface VenueLocalityDto {
  id: number;
  venueId: number;
  name: string;
  description: string | null;
  active: boolean;
}

export interface SaveVenueLocalityRequest {
  name: string;
  description: string | null;
  active?: boolean;
}

export type UpdateVenueLocalityRequest = Partial<SaveVenueLocalityRequest>;

@Injectable({ providedIn: 'root' })
export class VenueLocalitiesApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${NEGOCIO_API_URL}/venues`;

  venues() {
    return this.http.get<LocalityVenueDto[]>(this.url).pipe(timeout(15000));
  }
  findAll(venueId: number) {
    return this.http.get<VenueLocalityDto[]>(`${this.url}/${venueId}/localities`).pipe(timeout(15000));
  }
  findOne(venueId: number, localityId: number) {
    return this.http.get<VenueLocalityDto>(
      `${this.url}/${venueId}/localities/${localityId}`,
    ).pipe(timeout(15000));
  }
  create(venueId: number, body: SaveVenueLocalityRequest) {
    return this.http.post<VenueLocalityDto>(
      `${this.url}/${venueId}/localities`,
      body,
    ).pipe(timeout(15000));
  }
  update(venueId: number, localityId: number, body: UpdateVenueLocalityRequest) {
    return this.http.patch<VenueLocalityDto>(
      `${this.url}/${venueId}/localities/${localityId}`,
      body,
    ).pipe(timeout(15000));
  }
  remove(venueId: number, localityId: number) {
    return this.http.delete<{ message: string }>(
      `${this.url}/${venueId}/localities/${localityId}`,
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
        return 'No tienes permiso para gestionar las localidades deportivas.';
      case 404:
        return message || 'No se encontró el escenario o la localidad solicitada. Actualiza la información.';
      case 409:
        return message || 'No se puede completar la operación por un conflicto con la localidad.';
      case 503:
        return 'No fue posible comprobar tus permisos con Seguridad. Inténtalo más tarde.';
      case 400:
        return message || 'Revisa el nombre y la descripción de la localidad.';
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
