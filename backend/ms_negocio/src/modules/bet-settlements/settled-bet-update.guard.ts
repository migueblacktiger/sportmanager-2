import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { BetSettlementsRepository } from './repositories/bet-settlements.repository';
import { BetAlreadySettledError } from './bet-settlements.errors';
import { GLOBAL_PREFIX } from './bet-settlements.constants';

const UPDATE_BET = new RegExp(`^${GLOBAL_PREFIX}/fans/\\d+/bets/(\\d+)/?$`);

/**
 * Una apuesta liquidada o cancelada ya tiene estado final: PATCH /fans/:id/bets/:betId (HU-GC-11) se
 * rechaza con 409. Se registra despues de SecurityGuard, asi que solo ve peticiones ya autorizadas.
 */
@Injectable()
export class SettledBetUpdateGuard implements CanActivate {
  constructor(private readonly repository: BetSettlementsRepository) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<Request>();
    if (request.method !== 'PATCH') return true;
    const matched = UPDATE_BET.exec(request.path);
    if (!matched) return true;
    const betId = Number(matched[1]);
    if (!Number.isSafeInteger(betId) || betId < 1 || betId > 2147483647) return true;
    if ((await this.repository.findSettlements([betId])).has(betId)) throw new BetAlreadySettledError(betId);
    return true;
  }
}
