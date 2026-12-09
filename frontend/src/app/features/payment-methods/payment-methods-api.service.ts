import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { NEGOCIO_API_URL } from '../../negocio-api.config';
import { timeout } from 'rxjs';
@Injectable({ providedIn: 'root' })
export class PaymentMethodsApiService {
  private http = inject(HttpClient); private base = NEGOCIO_API_URL;
  list(fanId: number, status?: string) { let params = new HttpParams(); if (status) params = params.set('status', status); return this.http.get<any[]>(`${this.base}/fans/${fanId}/payment-methods`, { params }).pipe(timeout(15000)); }
  create(fanId: number, body: any) { return this.http.post<any>(`${this.base}/fans/${fanId}/payment-methods`, body).pipe(timeout(15000)); }
  update(fanId: number, id: number, body: any) { return this.http.patch<any>(`${this.base}/fans/${fanId}/payment-methods/${id}`, body).pipe(timeout(15000)); }
  deactivate(fanId: number, id: number) { return this.http.delete<any>(`${this.base}/fans/${fanId}/payment-methods/${id}`).pipe(timeout(15000)); }
}
