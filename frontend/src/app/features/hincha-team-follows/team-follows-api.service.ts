import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { TimeoutError, timeout } from 'rxjs';
import { NEGOCIO_API_URL } from '../../negocio-api.config';
import type { TeamDto } from '../teams/teams-api.service';

export interface TeamFollowerDto {
  hinchaUserId: string;
}

@Injectable({ providedIn: 'root' })
export class TeamFollowsApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${NEGOCIO_API_URL}/me/team-follows`;

  availableTeams() { return this.http.get<TeamDto[]>(`${this.url}/available-teams`).pipe(timeout(15000)); }
  myTeams() { return this.http.get<TeamDto[]>(this.url).pipe(timeout(15000)); }
  follow(teamId: number) { return this.http.put<void>(`${this.url}/${teamId}`, null).pipe(timeout(15000)); }
  unfollow(teamId: number) { return this.http.delete<void>(`${this.url}/${teamId}`).pipe(timeout(15000)); }
  followers(teamId: number) {
    return this.http.get<TeamFollowerDto[]>(`${NEGOCIO_API_URL}/teams/${teamId}/followers`).pipe(timeout(15000));
  }

  errorMessage(error: unknown): string {
    if (error instanceof TimeoutError) return 'El servicio tardó demasiado en responder. Puedes reintentar.';
    if (error instanceof HttpErrorResponse) {
      switch (error.status) {
        case 0: return 'No se pudo conectar con el servicio. Inténtalo de nuevo.';
        case 400: return 'Revisa el ID del equipo e inténtalo de nuevo.';
        case 401: return 'Tu sesión expiró. Inicia sesión nuevamente.';
        case 403: return 'Tu cuenta no tiene permiso para esta operación.';
        case 404: return 'El equipo no existe. Revisa el ID o actualiza el catálogo.';
        case 409: return 'No se pudo guardar el cambio. Actualiza la lista e inténtalo de nuevo.';
        case 503: return 'El servicio de equipos seguidos no está disponible. Inténtalo más tarde.';
      }
    }
    return 'No se pudo completar la operación. Inténtalo de nuevo.';
  }
}
