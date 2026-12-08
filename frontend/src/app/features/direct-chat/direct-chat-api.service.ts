import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { timeout } from 'rxjs';
import { COMUNICACION_API_URL } from '../../comunicacion-api.config';

export interface ChatConversation {
  id: string;
  peerUserId: string;
  peerName?: string;
  unreadCount?: number;
  lastMessage?: ChatMessage;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  senderUserId: string;
  content: string;
  createdAt: string;
}

export interface LiveChatMessage extends ChatMessage { conversationId: string }
export interface ChatHistory { messages: ChatMessage[]; nextBeforeId: string | null }
export interface ChatSocketTicket { ticket: string; expiresAt: string }

@Injectable({ providedIn: 'root' })
export class DirectChatApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${COMUNICACION_API_URL}/me/chat`;

  list() { return this.http.get<ChatConversation[]>(`${this.url}/conversations`).pipe(timeout(15000)); }
  start(email: string) { return this.http.post<ChatConversation>(`${this.url}/conversations`, { email }).pipe(timeout(15000)); }
  history(conversationId: string, beforeId?: string) {
    let params = new HttpParams().set('limit', 50);
    if (beforeId !== undefined) params = params.set('beforeId', beforeId);
    return this.http.get<ChatHistory>(`${this.url}/conversations/${encodeURIComponent(conversationId)}/messages`, { params })
      .pipe(timeout(15000));
  }
  markRead(conversationId: string, messageId: string) {
    return this.http.put<void>(this.url + '/conversations/' + encodeURIComponent(conversationId) + '/read', { messageId })
      .pipe(timeout(15000));
  }

  photo(conversationId: string) {
    return this.http.get(this.url + '/conversations/' + encodeURIComponent(conversationId) + '/peer-photo', { responseType: 'blob' })
      .pipe(timeout(15000));
  }

  ticket() { return this.http.post<ChatSocketTicket>(`${this.url}/socket-ticket`, null).pipe(timeout(15000)); }

  errorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      switch (error.status) {
        case 0: return 'No se pudo conectar con el servicio de chat.';
        case 400: return 'Revisa los datos ingresados. No puedes iniciar un chat contigo mismo.';
        case 401: return 'Tu sesión expiró. Inicia sesión de nuevo.';
        case 403: return 'Tu cuenta no tiene permiso para esta operación de chat.';
        case 404: return 'El destinatario o la conversación no están disponibles.';
        case 429: return 'Alcanzaste el límite de búsquedas. Intenta de nuevo en un minuto.';
        case 503: return 'El chat no está disponible en este momento. Intenta de nuevo.';
      }
    }
    return 'No se pudo completar la solicitud de chat. Intenta de nuevo.';
  }
}
