import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { TimeoutError, timeout } from 'rxjs';
import { NEGOCIO_API_URL } from '../../negocio-api.config';

export interface VenueSummaryDto {
  id: number;
  name: string;
}

export interface VenueDto {
  id: number;
  name: string;
  address: string | null;
  description: string | null;
  active: boolean;
  parentVenueId: number | null;
  parentVenue: VenueSummaryDto | null;
  childVenues: VenueSummaryDto[];
}

export interface SaveVenueRequest {
  name: string;
  address: string | null;
  description: string | null;
  parentVenueId: number | null;
}

export type UpdateVenueRequest = Partial<SaveVenueRequest> & { active?: boolean };

@Injectable({ providedIn: 'root' })
export class VenuesApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${NEGOCIO_API_URL}/venues`;

  findAll() { return this.http.get<VenueDto[]>(this.url).pipe(timeout(15000)); }
  findOne(id: number) { return this.http.get<VenueDto>(`${this.url}/${id}`).pipe(timeout(15000)); }
  create(body: SaveVenueRequest) { return this.http.post<VenueDto>(this.url, body).pipe(timeout(15000)); }
  update(id: number, body: UpdateVenueRequest) {
    return this.http.patch<VenueDto>(`${this.url}/${id}`, body).pipe(timeout(15000));
  }
  remove(id: number) {
    return this.http.delete<{ message: string }>(`${this.url}/${id}`).pipe(timeout(15000));
  }

  errorMessage(error: unknown): string {
    if (error instanceof TimeoutError) {
      return 'El servidor tardó demasiado en responder. Actualiza el listado antes de repetir la operación.';
    }
    if (!(error instanceof HttpErrorResponse)) {
      return 'No se pudo completar la solicitud. Inténtalo nuevamente.';
    }
    const message = this.responseMessage(error);
    switch (error.status) {
      case 0:
        return 'No se pudo conectar con Escenarios. Comprueba que NestJS esté disponible y que CORS permita este origen.';
      case 401:
        return 'Tu sesión expiró o no es válida. Inicia sesión nuevamente.';
      case 403:
        return 'No tienes permiso para gestionar escenarios deportivos.';
      case 404:
        return message.toLowerCase().includes('padre')
          ? 'El escenario padre seleccionado no existe. Actualiza el listado y elige otro.'
          : message || 'No se encontró el escenario. Actualiza el listado.';
      case 409:
        return message || 'La operación no se puede completar por un conflicto con el escenario.';
      case 503:
        return 'No fue posible comprobar tus permisos con Seguridad. Inténtalo más tarde.';
      case 400:
        return message || 'Revisa los campos obligatorios y sus valores.';
      default:
        return 'Ocurrió un error en el servidor. No se pudo confirmar la operación; actualiza el listado antes de reintentar.';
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
