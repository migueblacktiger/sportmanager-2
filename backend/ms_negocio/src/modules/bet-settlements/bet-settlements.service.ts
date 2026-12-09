import { Injectable, Logger } from '@nestjs/common';
import { BetStatus } from '../bets/bets.constants';
import {
  BetNotFoundError, BetNotOwnedError, BetsConcurrentChangeError, BetsFanNotRegisteredError,
  BetsMatchNotFoundError,
} from '../bets/bets.errors';
import { validateId } from '../bets/bets.rules';
import { AdminBetQueryDto, BetQueryDto } from '../bets/dto/bet-query.dto';
import type { BetResponseDto } from '../bets/dto/bet-response.dto';
import { Bet } from '../bets/entities/bet.entity';
import { DEFAULT_MATCH_STATUS } from '../match-management/dto/match-status';
import { NotificationSummaryDto } from '../match-management/dto/managed-match-response.dto';
import { FanRegistryClient } from '../payment-methods/fan-registry.client';
import { BetAlreadySettledError, BetCancellationNotAllowedError } from './bet-settlements.errors';
import {
  canCancelBet, draftCancellation, draftSettlement, isSettlementDue,
} from './bet-settlements.rules';
import { BetSettlementResponseDto, MatchSettlementSummaryDto } from './dto/bet-settlement-response.dto';
import { BetSettlement } from './entities/bet-settlement.entity';
import { BetSettlementsMapper } from './mappers/bet-settlements.mapper';
import { BetNotificationService } from './notifications/bet-notification.service';
import { BetSettlementsRepository } from './repositories/bet-settlements.repository';

export interface SettleOptions {
  /** Envia los correos sin esperarlos (disparadores automaticos); el resumen de envio queda en null. */
  background?: boolean;
}

@Injectable()
export class BetSettlementsService {
  private readonly logger = new Logger(BetSettlementsService.name);

  constructor(
    private readonly repository: BetSettlementsRepository,
    private readonly mapper: BetSettlementsMapper,
    private readonly registry: FanRegistryClient,
    private readonly notifications: BetNotificationService,
  ) {}

  /**
   * Liquida las apuestas pendientes de un partido. Solo liquida cuando el partido finalizo con
   * resultado oficial (ganada/perdida) o fue cancelado (anulada); si no, deja las apuestas pendientes.
   * Es idempotente: una apuesta con liquidacion almacenada no se vuelve a liquidar ni a notificar.
   */
  async settleMatch(
    matchId: number, authorization?: string, options: SettleOptions = {},
  ): Promise<MatchSettlementSummaryDto> {
    validateId(matchId);
    if (!await this.repository.findMatch(matchId)) throw new BetsMatchNotFoundError(matchId);
    const total = await this.repository.countBets(matchId);
    // Atajo sin transaccion: si todo esta liquidado no hay nada que bloquear ni escribir.
    if (await this.repository.countUnsettledBets(matchId) === 0) {
      return {
        matchId, matchStatus: await this.repository.findStatus(matchId),
        total, settled: 0, alreadySettled: total, pending: 0, notification: null,
      };
    }
    const now = this.now();
    const outcome = await this.repository.transaction(async unitOfWork => {
      if (!await unitOfWork.findMatchForShare(matchId)) throw new BetsMatchNotFoundError(matchId);
      const status = await unitOfWork.statusOfForShare(matchId);
      const result = await unitOfWork.findResult(matchId);
      const bets = await unitOfWork.findBetsForUpdate(matchId);
      const settledIds = await unitOfWork.findSettledBetIds(bets.map(bet => bet.id));
      const created: BetSettlement[] = [];
      let pending = 0;
      for (const bet of bets) {
        if (settledIds.has(bet.id)) continue;
        const draft = draftSettlement(bet, status, result);
        if (draft === null) pending += 1;
        else created.push(this.mapper.toSettlementEntity(bet, draft, now));
      }
      if (created.length > 0) await unitOfWork.saveSettlements(created);
      return { status, created, pending, alreadySettled: settledIds.size, total: bets.length };
    });
    const notification = await this.notifySettled(
      outcome.created.map(settlement => settlement.betId), authorization, options.background === true,
    );
    return {
      matchId, matchStatus: outcome.status, total: outcome.total, settled: outcome.created.length,
      alreadySettled: outcome.alreadySettled, pending: outcome.pending, notification,
    };
  }

  /**
   * Cancela una apuesta propia mientras las reglas lo permitan (sin liquidar y con el partido sin
   * iniciar). Queda anulada y se registra la devolucion del valor originalmente apostado.
   */
  async cancel(fanId: number, id: number, authorization?: string): Promise<BetSettlementResponseDto> {
    validateId(fanId);
    validateId(id);
    await this.ensureFan(fanId, authorization);
    const current = await this.repository.findBetById(id);
    this.assertOwned(current, fanId, id);
    const now = this.now();
    await this.repository.transaction(async unitOfWork => {
      // Mismo orden de bloqueo que al registrar o modificar: partido, estado y luego la apuesta.
      const match = await unitOfWork.findMatchForShare(current.matchId);
      if (!match) throw new BetsMatchNotFoundError(current.matchId);
      const status = await unitOfWork.statusOfForShare(current.matchId);
      const bet = await unitOfWork.findBetForUpdate(id);
      if (!bet) throw new BetsConcurrentChangeError();
      this.assertOwned(bet, fanId, id);
      if ((await unitOfWork.findSettledBetIds([id])).has(id)) throw new BetAlreadySettledError(id);
      if (!canCancelBet(status, match.scheduledAt, now)) throw new BetCancellationNotAllowedError(id, bet.matchId);
      await unitOfWork.saveSettlements([this.mapper.toSettlementEntity(bet, draftCancellation(bet), now)]);
    });
    await this.notifySettled([id], authorization, true);
    return this.readStored(id);
  }

  async findByFan(fanId: number, query: BetQueryDto, authorization?: string): Promise<BetSettlementResponseDto[]> {
    validateId(fanId);
    await this.ensureFan(fanId, authorization);
    const bets = await this.repository.findBets({ fanId, matchId: query.matchId });
    await this.settleDue(bets.map(bet => bet.matchId), authorization);
    return this.filterByStatus(await this.toResponses(bets), query.status);
  }

  async findOne(fanId: number, id: number, authorization?: string): Promise<BetSettlementResponseDto> {
    validateId(fanId);
    validateId(id);
    await this.ensureFan(fanId, authorization);
    const bet = await this.repository.findBetById(id);
    this.assertOwned(bet, fanId, id);
    await this.settleDue([bet.matchId], authorization);
    return (await this.toResponses([bet]))[0];
  }

  /** Consulta del administrador deportivo: liquidacion de las apuestas de un partido. */
  async findByMatch(
    matchId: number, query: AdminBetQueryDto, authorization?: string,
  ): Promise<BetSettlementResponseDto[]> {
    validateId(matchId);
    if (!await this.repository.findMatch(matchId)) throw new BetsMatchNotFoundError(matchId);
    await this.settleDue([matchId], authorization);
    const bets = await this.repository.findBets({ matchId });
    return this.filterByStatus(await this.toResponses(bets.reverse()), query.status);
  }

  /**
   * Superpone la liquidacion almacenada a las respuestas de HU-GC-11 y persiste antes la de los
   * partidos ya finalizados o cancelados. Nunca lanza: ante un fallo devuelve las respuestas originales.
   */
  async overlay(items: BetResponseDto[], authorization?: string): Promise<BetResponseDto[]> {
    try {
      await this.settleDue(items.map(item => item.matchId), authorization);
      const stored = await this.repository.findSettlements(items.map(item => item.id));
      return items.map(item => {
        const settlement = stored.get(item.id);
        return settlement ? this.mapper.overlay(item, settlement) : item;
      });
    } catch (error: unknown) {
      this.logger.error('No se pudo aplicar la liquidacion almacenada', error instanceof Error ? error.stack : String(error));
      return items;
    }
  }

  /** Correo de apuesta registrada (HU-GC-11): nunca lanza. */
  notifyBetRegistered(bet: BetResponseDto, authorization?: string): Promise<NotificationSummaryDto> {
    return this.notifications.notifyBetRegistered(this.registeredBetInfo(bet), authorization);
  }

  /** Persiste el aviso antes de devolver la respuesta HTTP de registro. */
  persistBetRegistered(bet: BetResponseDto): Promise<void> {
    return this.notifications.persistBetRegistered(this.registeredBetInfo(bet));
  }

  emailBetRegistered(bet: BetResponseDto, authorization?: string): Promise<NotificationSummaryDto> {
    return this.notifications.emailBetRegistered(this.registeredBetInfo(bet), authorization);
  }

  private registeredBetInfo(bet: BetResponseDto) {
    return {
      betId: bet.id,
      fanId: bet.fanId,
      homeTeamName: bet.homeTeamName,
      awayTeamName: bet.awayTeamName,
      scheduledAt: new Date(bet.scheduledAt),
      selection: bet.selection,
      stake: bet.stake,
      odd: bet.odd,
      potentialPayout: bet.potentialPayout,
      paymentMethodName: bet.paymentMethodName,
    };
  }

  protected now(): Date {
    return new Date();
  }

  /** Liquida los partidos finalizados o cancelados entre los indicados; un fallo no afecta la consulta. */
  private async settleDue(matchIds: number[], authorization?: string): Promise<void> {
    const ids = [...new Set(matchIds)];
    const statuses = await this.repository.findStatuses(ids);
    for (const matchId of ids) {
      if (!isSettlementDue(statuses.get(matchId) ?? DEFAULT_MATCH_STATUS)) continue;
      try {
        await this.settleMatch(matchId, authorization, { background: true });
      } catch (error: unknown) {
        this.logger.error(`Partido ${matchId}: no se pudo liquidar`, error instanceof Error ? error.stack : String(error));
      }
    }
  }

  private async notifySettled(
    betIds: number[], authorization: string | undefined, background: boolean,
  ): Promise<NotificationSummaryDto | null> {
    if (betIds.length === 0) return background ? null : { recipients: 0, sent: 0, failed: 0, skipped: false };
    let infos: ReturnType<BetSettlementsMapper['toSettledInfo']>[];
    try {
      const settlements = await this.repository.findSettlementsForNotification(betIds);
      infos = settlements.map(item => this.mapper.toSettledInfo(item));
      await this.notifications.persistBetsSettled(infos);
    } catch (error: unknown) {
      this.logger.error(
        'No se pudo persistir la notificacion de liquidacion',
        error instanceof Error ? error.stack : String(error),
      );
      return {
        recipients: 0, sent: 0, failed: betIds.length, skipped: false,
        reason: 'No fue posible guardar las notificaciones de liquidacion',
      };
    }
    if (background) {
      void this.notifications.emailBetsSettled(infos, authorization).catch((error: unknown) => {
        this.logger.error('No se pudieron enviar los correos de liquidacion', error instanceof Error ? error.stack : String(error));
      });
      return null;
    }
    return this.notifications.emailBetsSettled(infos, authorization);
  }

  private async ensureFan(fanId: number, authorization?: string): Promise<void> {
    if (!await this.registry.isRegistered(fanId, authorization)) throw new BetsFanNotRegisteredError(fanId);
  }

  private assertOwned(bet: Bet | null, fanId: number, id: number): asserts bet is Bet {
    if (!bet) throw new BetNotFoundError(id);
    if (bet.fanId !== fanId) throw new BetNotOwnedError(id, fanId);
  }

  private filterByStatus(items: BetSettlementResponseDto[], status?: BetStatus): BetSettlementResponseDto[] {
    return status === undefined ? items : items.filter(item => item.status === status);
  }

  private async toResponses(bets: Bet[]): Promise<BetSettlementResponseDto[]> {
    const [statuses, settlements] = await Promise.all([
      this.repository.findStatuses([...new Set(bets.map(bet => bet.matchId))]),
      this.repository.findSettlements(bets.map(bet => bet.id)),
    ]);
    const now = this.now();
    return bets.map(bet => this.mapper.toResponse(
      bet, statuses.get(bet.matchId) ?? DEFAULT_MATCH_STATUS, settlements.get(bet.id) ?? null, now,
    ));
  }

  private async readStored(id: number): Promise<BetSettlementResponseDto> {
    const stored = await this.repository.findBetById(id);
    if (!stored) throw new BetNotFoundError(id);
    return (await this.toResponses([stored]))[0];
  }
}
