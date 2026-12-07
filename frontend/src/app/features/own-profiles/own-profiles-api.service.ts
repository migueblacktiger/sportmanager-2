import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { TimeoutError, timeout } from 'rxjs';
import { NEGOCIO_API_URL } from '../../negocio-api.config';
import type { CreatePlayerRequest, PlayerDto } from '../players/players-api.service';

export interface OwnProfiles {
  hincha: boolean;
  jugador: PlayerDto | null;
}

export interface CompleteOwnProfilesRequest {
  hincha?: true;
  jugador?: CreatePlayerRequest;
}

@Injectable({ providedIn: 'root' })
export class OwnProfilesApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${NEGOCIO_API_URL}/me/profiles`;

  get() { return this.http.get<OwnProfiles>(this.url).pipe(timeout(15000)); }
  complete(body: CompleteOwnProfilesRequest) {
    return this.http.put<OwnProfiles>(this.url, body).pipe(timeout(15000));
  }

  errorMessage(error: unknown): string {
    if (error instanceof TimeoutError) return 'El servicio tardó demasiado en responder. Puedes reintentar sin duplicar tus perfiles.';
    if (error instanceof HttpErrorResponse) {
      switch (error.status) {
        case 0: return 'No se pudo conectar con el servicio de perfiles. Inténtalo de nuevo.';
        case 400: return 'Revisa los datos del perfil de Jugador y selecciona al menos un perfil pendiente.';
        case 401: return 'Tu sesión expiró. Inicia sesión y vuelve a Mis perfiles.';
        case 403: return 'Tu cuenta no tiene permiso para realizar esta operación de perfiles. Contacta a un administrador.';
        case 409: return 'La identificación ya está registrada para otro jugador. Si esa ficha es tuya, contacta a un administrador.';
        case 503: return 'El servicio de perfiles no está disponible en este momento. Inténtalo más tarde.';
      }
    }
    return 'No se pudo completar la solicitud de perfiles. Inténtalo de nuevo.';
  }
}
