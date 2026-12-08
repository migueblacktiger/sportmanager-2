import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import type { IncomingMessage, Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { MatchTrackingEventsService } from './match-tracking-events.service';
import { MatchTrackingService } from './match-tracking.service';

const AUTHENTICATION_TIMEOUT_MS = 5000;
const HEARTBEAT_INTERVAL_MS = 25000;
const MAX_TOKEN_LENGTH = 8192;
const MAX_DATABASE_ID = 2147483647;

@Injectable()
export class MatchTrackingSocketService implements OnModuleDestroy {
  private readonly logger = new Logger(MatchTrackingSocketService.name);
  private readonly sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  private heartbeat?: ReturnType<typeof setInterval>;

  constructor(
    private readonly config: ConfigService,
    private readonly tracking: MatchTrackingService,
    private readonly events: MatchTrackingEventsService,
  ) {}

  attach(server: HttpServer): void {
    this.heartbeat = setInterval(() => {
      for (const client of this.sockets.clients) {
        if (client.readyState === WebSocket.OPEN) client.ping();
      }
    }, HEARTBEAT_INTERVAL_MS);
    server.on('upgrade', (request, socket, head) => {
      const url = this.requestUrl(request);
      const route = url?.pathname.match(
        /^\/negocio\/tournaments\/([1-9]\d*)\/matches\/([1-9]\d*)\/tracking\/stream$/,
      );
      if (!url || !route) {
        socket.destroy();
        return;
      }

      const origin = request.headers.origin;
      const allowedOrigins = this.config.getOrThrow<string[]>('CORS_ORIGINS');
      if (origin && !allowedOrigins.includes(origin)) {
        socket.destroy();
        return;
      }

      const tournamentId = Number(route[1]);
      const matchId = Number(route[2]);
      if (tournamentId > MAX_DATABASE_ID || matchId > MAX_DATABASE_ID) {
        socket.destroy();
        return;
      }

      this.sockets.handleUpgrade(request, socket, head, client => {
        this.subscribe(client, tournamentId, matchId, url.pathname);
      });
    });
  }

  onModuleDestroy(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    for (const client of this.sockets.clients) client.terminate();
  }

  private requestUrl(request: IncomingMessage): URL | null {
    try {
      return new URL(request.url ?? '/', 'http://localhost');
    } catch {
      return null;
    }
  }

  private subscribe(client: WebSocket, tournamentId: number, matchId: number, path: string): void {
    let subscription: { unsubscribe(): void } | undefined;
    const timeout = setTimeout(() => this.reject(client, 'Autenticacion vencida.'), AUTHENTICATION_TIMEOUT_MS);

    client.on('close', () => {
      clearTimeout(timeout);
      subscription?.unsubscribe();
    });
    client.on('error', error => this.logger.warn(`Error en socket de seguimiento: ${error.message}`));
    client.once('message', data => {
      void this.authenticate(client, data.toString(), tournamentId, matchId, path).then(() => {
        if (client.readyState !== WebSocket.OPEN) return;
        clearTimeout(timeout);
        client.on('message', () => this.reject(client, 'Mensaje de cliente no permitido.'));
        subscription = this.events.subscribe(matchId).subscribe(event => {
          if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({ type: event.type, data: event.data }));
          }
        });
        client.send(JSON.stringify({ type: 'ready' }));
      }).catch(() => {
        this.logger.error('No se pudo validar la conexion WebSocket de seguimiento.');
        this.reject(client, 'No fue posible validar la sesion.');
      });
    });
  }

  private async authenticate(
    client: WebSocket,
    raw: string,
    tournamentId: number,
    matchId: number,
    path: string,
  ): Promise<void> {
    let message: unknown;
    try {
      message = JSON.parse(raw);
    } catch {
      this.reject(client, 'Mensaje de autenticacion invalido.');
      return;
    }
    if (typeof message !== 'object' || message === null || !('type' in message)
        || message.type !== 'authenticate' || !('token' in message) || typeof message.token !== 'string'
        || message.token.length === 0 || message.token.length > MAX_TOKEN_LENGTH
        || /\s/.test(message.token)) {
      this.reject(client, 'Credenciales WebSocket invalidas.');
      return;
    }

    const authorization = `Bearer ${message.token}`;
    const response = await axios.post<unknown>(
      `${this.config.getOrThrow<string>('MS_SECURITY')}/api/internal/security/permissions-validation`,
      { url: path, method: 'GET' },
      {
        headers: { Authorization: authorization },
        timeout: this.config.getOrThrow<number>('SECURITY_TIMEOUT_MS'),
        maxRedirects: 0,
      },
    );
    const data = response.data;
    if (response.status !== 200 || typeof data !== 'object' || data === null
        || !('allowed' in data) || data.allowed !== true
        || !('userId' in data) || typeof data.userId !== 'string'
        || !/^[1-9][0-9]{0,18}$/.test(data.userId) || BigInt(data.userId) > 9223372036854775807n) {
      this.reject(client, 'No tienes permiso para ver este seguimiento.');
      return;
    }

    const board = await this.tracking.getBoard(tournamentId, matchId);
    if (board.match.status !== 'in_progress' || board.tracking.status !== 'active') {
      this.reject(client, 'El seguimiento no esta activo.');
      return;
    }
  }

  private reject(client: WebSocket, message: string): void {
    if (client.readyState !== WebSocket.OPEN) return;
    client.send(JSON.stringify({ type: 'error', message }));
    client.close(1008, message.slice(0, 100));
  }
}
