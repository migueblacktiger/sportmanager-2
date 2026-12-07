import {
  CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { Observable, mergeMap } from 'rxjs';
import type { BetResponseDto } from '../bets/dto/bet-response.dto';
import { GLOBAL_PREFIX } from './bet-settlements.constants';
import { BetSettlementsService } from './bet-settlements.service';

const REGISTER_BET = new RegExp(`^${GLOBAL_PREFIX}/fans/\\d+/bets/?$`);
const MATCH_STATUS = new RegExp(`^${GLOBAL_PREFIX}/tournaments/\\d+/matches/(\\d+)/status/?$`);
const MATCH_RESULT = new RegExp(`^${GLOBAL_PREFIX}/tournaments/\\d+/matches/(\\d+)/result/?$`);
const FAN_BETS = new RegExp(`^${GLOBAL_PREFIX}/fans/\\d+/bets/?$`);
const FAN_BET = new RegExp(`^${GLOBAL_PREFIX}/fans/\\d+/bets/\\d+/?$`);
const MATCH_BETS = new RegExp(`^${GLOBAL_PREFIX}/matches/\\d+/bets/?$`);

function isBetResponse(value: unknown): value is BetResponseDto {
  return typeof value === 'object' && value !== null && 'id' in value && 'settlement' in value;
}

/**
 * Engancha HU-GC-11 con los modulos existentes sin modificarlos, una vez que la operacion termino bien:
 * - POST /fans/:id/bets: notifica al aficionado que su apuesta quedo registrada (en segundo plano).
 * - PATCH .../matches/:id/status y POST|PATCH .../matches/:id/result: liquida las apuestas del partido
 *   cuando quedo finalizado con resultado o cancelado.
 * Un fallo aqui nunca altera la respuesta de la operacion original.
 */
@Injectable()
export class BetSettlementEventsInterceptor implements NestInterceptor {
  private readonly logger = new Logger(BetSettlementEventsInterceptor.name);

  constructor(private readonly service: BetSettlementsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const request = context.switchToHttp().getRequest<Request>();
    const authorization = request.headers.authorization;

    if (request.method === 'POST' && REGISTER_BET.test(request.path)) {
      return next.handle().pipe(mergeMap(async body => {
        if (isBetResponse(body)) {
          try {
            await this.service.persistBetRegistered(body);
            void this.service.emailBetRegistered(body, authorization).catch((error: unknown) => {
              this.logger.error('No se pudo enviar el correo de apuesta registrada', error instanceof Error ? error.stack : String(error));
            });
          } catch (error: unknown) {
            this.logger.error('No se pudo persistir la notificacion de apuesta registrada', error instanceof Error ? error.stack : String(error));
          }
        }
        return body;
      }));
    }
    const matchId = this.matchIdOf(request);
    if (matchId === null) return next.handle();
    return next.handle().pipe(mergeMap(async body => {
      try {
        await this.service.settleMatch(matchId, authorization, { background: true });
      } catch (error: unknown) {
        this.logger.error(`Partido ${matchId}: no se pudo liquidar`, error instanceof Error ? error.stack : String(error));
      }
      return body;
    }));
  }

  private matchIdOf(request: Request): number | null {
    const status = request.method === 'PATCH' ? MATCH_STATUS.exec(request.path) : null;
    const result = request.method === 'POST' || request.method === 'PATCH' ? MATCH_RESULT.exec(request.path) : null;
    const matched = status ?? result;
    return matched ? Number(matched[1]) : null;
  }
}

/**
 * Las consultas de HU-GC-11 derivan la liquidacion del partido; aqui se reemplaza por la liquidacion
 * almacenada (estado final, valor pagado o devuelto) y, si hace falta, se persiste antes.
 */
@Injectable()
export class BetSettlementOverlayInterceptor implements NestInterceptor {
  constructor(private readonly service: BetSettlementsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const request = context.switchToHttp().getRequest<Request>();
    if (request.method !== 'GET') return next.handle();
    const list = FAN_BETS.test(request.path) || MATCH_BETS.test(request.path);
    const single = !list && FAN_BET.test(request.path);
    if (!list && !single) return next.handle();
    const authorization = request.headers.authorization;
    return next.handle().pipe(mergeMap(async body => {
      if (list && Array.isArray(body) && body.every(isBetResponse)) {
        return this.service.overlay(body, authorization);
      }
      if (single && isBetResponse(body)) return (await this.service.overlay([body], authorization))[0];
      return body;
    }));
  }
}
