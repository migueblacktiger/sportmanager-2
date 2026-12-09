import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { NEGOCIO_API_URL } from '../../negocio-api.config';
import { timeout } from 'rxjs';

export interface BetNotification {
  id: number;
  betId: number;
  eventType: 'registered' | 'settled';
  title: string;
  message: string;
  createdAt: string;
  readAt: string | null;
}

@Injectable({ providedIn: 'root' })
export class BettingApiService {
  private http = inject(HttpClient); private base = NEGOCIO_API_URL;
  tournaments() { return this.http.get<any[]>(`${this.base}/tournaments`).pipe(timeout(15000)); }
  matches(tournamentId: number) { return this.http.get<any[]>(`${this.base}/tournaments/${tournamentId}/matches`).pipe(timeout(15000)); }
  availableMatches(tournamentId?: number) { let params = new HttpParams(); if (tournamentId) params = params.set('tournamentId', tournamentId); return this.http.get<any[]>(`${this.base}/betting/matches`, { params }).pipe(timeout(15000)); }
  matchBetting(matchId: number) { return this.http.get<any>(`${this.base}/matches/${matchId}/betting`).pipe(timeout(15000)); }
  enable(matchId: number, body: any) { return this.http.post<any>(`${this.base}/matches/${matchId}/betting`, body).pipe(timeout(15000)); }
  updateConfig(matchId: number, body: any) { return this.http.patch<any>(`${this.base}/matches/${matchId}/betting`, body).pipe(timeout(15000)); }
  createBet(fanId: number, body: any) { return this.http.post<any>(`${this.base}/fans/${fanId}/bets`, body).pipe(timeout(15000)); }
  myBets(fanId: number) { return this.http.get<any[]>(`${this.base}/fans/${fanId}/bets`).pipe(timeout(15000)); }
  cancel(fanId: number, betId: number) { return this.http.patch<any>(`${this.base}/fans/${fanId}/bets/${betId}/cancel`, {}).pipe(timeout(15000)); }
  mySettlements(fanId: number) { return this.http.get<any[]>(`${this.base}/fans/${fanId}/bet-settlements`).pipe(timeout(15000)); }
  notifications(fanId: number) { return this.http.get<BetNotification[]>(`${this.base}/fans/${fanId}/bet-notifications`).pipe(timeout(15000)); }
  markNotificationRead(fanId: number, id: number) { return this.http.patch<BetNotification>(`${this.base}/fans/${fanId}/bet-notifications/${id}/read`, {}).pipe(timeout(15000)); }
  matchBets(matchId: number) { return this.http.get<any[]>(`${this.base}/matches/${matchId}/bets`).pipe(timeout(15000)); }
  matchSettlements(matchId: number) { return this.http.get<any[]>(`${this.base}/matches/${matchId}/bets/settlements`).pipe(timeout(15000)); }
  settle(matchId: number) { return this.http.post<any>(`${this.base}/matches/${matchId}/bets/settlement`, {}).pipe(timeout(30000)); }
}
