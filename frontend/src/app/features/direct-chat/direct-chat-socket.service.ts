import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, InjectionToken, inject, type OnDestroy } from '@angular/core';
import { BehaviorSubject, Subject, type Subscription } from 'rxjs';
import { io, type Socket } from 'socket.io-client';
import { COMUNICACION_ORIGIN, COMUNICACION_SOCKET_PATH } from '../../comunicacion-api.config';
import { DirectChatApiService, type LiveChatMessage } from './direct-chat-api.service';

export type ChatConnection = { phase: 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error'; message?: string };
export interface SendChatMessage { conversationId: string; content: string; clientMessageId: string }
export type ChatSendAck = { ok: true; created: boolean; message: LiveChatMessage }
  | { ok: false; error: { statusCode: number; message: string } };

export const DIRECT_CHAT_SOCKET_FACTORY = new InjectionToken<typeof io>('Chat Socket.IO client', { factory: () => io });

@Injectable({ providedIn: 'root' })
export class DirectChatSocketService implements OnDestroy {
  private readonly api = inject(DirectChatApiService);
  private readonly makeSocket = inject(DIRECT_CHAT_SOCKET_FACTORY);
  private readonly state = new BehaviorSubject<ChatConnection>({ phase: 'idle' });
  private readonly messages = new Subject<LiveChatMessage>();
  private readonly inbox = new Subject<void>();
  readonly inbox$ = this.inbox.asObservable();
  readonly connection$ = this.state.asObservable();
  readonly messages$ = this.messages.asObservable();
  private socket?: Socket;
  private ticketRequest?: Subscription;
  private timer?: ReturnType<typeof setTimeout>;
  private active = false;
  private generation = 0;
  private attempts = 0;

  start(): void {
    if (this.active) return;
    this.active = true;
    this.state.next({ phase: 'connecting' });
    this.open();
  }

  retry(): void { this.stop(); this.start(); }

  stop(): void {
    this.active = false;
    this.generation++;
    this.attempts = 0;
    clearTimeout(this.timer);
    this.ticketRequest?.unsubscribe();
    this.releaseSocket();
    this.state.next({ phase: 'idle' });
  }

  send(message: SendChatMessage): Promise<ChatSendAck> {
    const socket = this.socket;
    if (!socket?.connected) return Promise.reject(new Error('Chat desconectado'));
    return socket.timeout(20000).emitWithAck('chat:send', message) as Promise<ChatSendAck>;
  }

  ngOnDestroy(): void { this.stop(); this.state.complete(); this.messages.complete(); this.inbox.complete(); }

  private open(): void {
    const generation = this.generation;
    this.ticketRequest = this.api.ticket().subscribe({
      next: ({ ticket }) => {
        if (!this.active || generation !== this.generation) return;
        const socket = this.makeSocket(COMUNICACION_ORIGIN, {
          path: COMUNICACION_SOCKET_PATH, transports: ['websocket'], auth: { ticket },
          autoConnect: false, reconnection: false, forceNew: true, timeout: 10000,
        });
        this.socket = socket;
        const current = () => this.active && this.socket === socket && generation === this.generation;
        socket.on('connect', () => {
          if (!current()) return;
          this.attempts = 0;
          this.state.next({ phase: 'connected' });
        });
        socket.on('chat:inbox', () => { if (current()) this.inbox.next(); });
        socket.on('chat:message', (message: LiveChatMessage) => {
          if (current()) this.messages.next(message);
        });
        socket.on('disconnect', () => { if (current()) this.schedule('Se perdió la conexión con el chat.'); });
        socket.on('connect_error', error => {
          if (!current()) return;
          if (error.data?.statusCode === 403) {
            this.releaseSocket();
            this.state.next({ phase: 'error', message: 'Tu cuenta no tiene permiso para conectarse al chat.' });
          } else {
            this.schedule('No se pudo abrir la conexión WebSocket.');
          }
        });
        socket.connect();
      },
      error: error => {
        if (!this.active || generation !== this.generation) return;
        if (error instanceof HttpErrorResponse && [400, 401, 403, 404].includes(error.status)) {
          this.state.next({ phase: 'error', message: this.api.errorMessage(error) });
        } else {
          this.schedule(this.api.errorMessage(error));
        }
      },
    });
  }

  private schedule(message: string): void {
    this.releaseSocket();
    const generation = this.generation;
    const delay = Math.min(15000, 1000 * 2 ** Math.min(this.attempts++, 4));
    clearTimeout(this.timer);
    this.state.next({ phase: 'reconnecting', message });
    this.timer = setTimeout(() => { if (this.active && generation === this.generation) this.open(); }, delay);
  }

  private releaseSocket(): void {
    this.socket?.removeAllListeners().disconnect();
    this.socket = undefined;
  }
}
