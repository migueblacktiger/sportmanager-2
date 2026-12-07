import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { NEGOCIO_API_URL } from '../../negocio-api.config';
import { timeout } from 'rxjs';

export interface MatchTrackingPositionInput {
  subject: 'player' | 'ball';
  playerId?: number;
  teamId?: number;
  x: number;
  y: number;
}

export interface MatchTrackingPosition {
  id: number;
  subject: 'player' | 'ball';
  playerId?: number | null;
  teamId?: number | null;
  x: number;
  y: number;
  recordedAt: string;
}

export interface RecordedPositionsResponse {
  recorded: number;
  positions: MatchTrackingPosition[];
}

@Injectable({ providedIn: 'root' })
export class MatchTrackingApiService {
  private http = inject(HttpClient);
  private base = NEGOCIO_API_URL;
  tournaments() { return this.http.get<any[]>(`${this.base}/tournaments`).pipe(timeout(15000)); }
  matches(tournamentId: number) { return this.http.get<any[]>(`${this.base}/tournaments/${tournamentId}/matches`).pipe(timeout(15000)); }
  board(tournamentId: number, matchId: number) { return this.http.get<any>(`${this.base}/tournaments/${tournamentId}/matches/${matchId}/tracking`).pipe(timeout(15000)); }
  eligiblePlayers(tournamentId: number, matchId: number) { return this.http.get<any[]>(`${this.base}/tournaments/${tournamentId}/matches/${matchId}/tracking/eligible-players`).pipe(timeout(15000)); }
  configureParticipants(tournamentId: number, matchId: number, participants: Array<{ playerId: number; teamId: number }>) {
    return this.http.put<any[]>(`${this.base}/tournaments/${tournamentId}/matches/${matchId}/tracking/participants`, { participants }).pipe(timeout(15000));
  }
  assignBall(tournamentId: number, matchId: number, ball: { identifier: string; name: string }) {
    return this.http.put<any>(`${this.base}/tournaments/${tournamentId}/matches/${matchId}/tracking/ball`, ball).pipe(timeout(15000));
  }
  start(tournamentId: number, matchId: number) { return this.http.post<any>(`${this.base}/tournaments/${tournamentId}/matches/${matchId}/tracking`, {}).pipe(timeout(15000)); }
  positions(tournamentId: number, matchId: number, afterId?: number) {
    let params = new HttpParams(); if (afterId) params = params.set('afterId', afterId);
    return this.http.get<any[]>(`${this.base}/tournaments/${tournamentId}/matches/${matchId}/tracking/positions`, { params }).pipe(timeout(15000));
  }
  recordPositions(tournamentId: number, matchId: number, positions: MatchTrackingPositionInput[]) {
    return this.http.post<RecordedPositionsResponse>(
      `${this.base}/tournaments/${tournamentId}/matches/${matchId}/tracking/positions`,
      { positions },
    ).pipe(timeout(15000));
  }
  finish(tournamentId: number, matchId: number) { return this.http.patch<any>(`${this.base}/tournaments/${tournamentId}/matches/${matchId}/tracking/finish`, {}).pipe(timeout(15000)); }
}
