import { Injectable } from '@nestjs/common';
import { FanRegistryClient } from '../payment-methods/fan-registry.client';
import { PaymentMethodsService } from '../payment-methods/payment-methods.service';
import { Bet } from './entities/bet.entity';
import { MatchStatus } from '../match-management/dto/match-status';
import { BetStatus, BettingStatus } from './bets.constants';
import {
  BetNotFoundError, BetNotOwnedError, BetsConcurrentChangeError, BetsFanNotRegisteredError,
  BetsInputInvalidError, BetsMatchNotFoundError, MatchBettingClosedError, MatchBettingNotEnabledError,
  MatchBettingStartedError,
} from './bets.errors';
import {
  acceptsNewBets, assertStakeWithinLimits, hasMatchStarted, validateId,
} from './bets.rules';
import { BetQueryDto, AdminBetQueryDto } from './dto/bet-query.dto';
import { BetResponseDto } from './dto/bet-response.dto';
import { CreateBetDto } from './dto/create-bet.dto';
import { UpdateBetDto } from './dto/update-bet.dto';
import { BetsMapper } from './mappers/bets.mapper';
import { BetsRepository } from './repositories/bets.repository';

@Injectable()
export class BetsService {
  constructor(
    private readonly repository: BetsRepository,
    private readonly mapper: BetsMapper,
    private readonly registry: FanRegistryClient,
    private readonly paymentMethods: PaymentMethodsService,
  ) {}

  /**
   * Registra una apuesta. Valida aficionado registrado, metodo de pago propio, activo y no vencido,
   * partido habilitado, abierto y sin iniciar, y que el valor cumpla los limites del partido. La cuota
   * la toma el servidor de la configuracion vigente y queda guardada en la apuesta.
   */
  async create(fanId: number, dto: CreateBetDto, authorization?: string): Promise<BetResponseDto> {
    validateId(fanId);
    validateId(dto.matchId);
    validateId(dto.paymentMethodId);
    await this.ensureFan(fanId, authorization);
    await this.paymentMethods.assertUsable(fanId, dto.paymentMethodId);
    const now = this.now();
    const id = await this.repository.transaction(async unitOfWork => {
      const match = await unitOfWork.findMatchForShare(dto.matchId);
      if (!match) throw new BetsMatchNotFoundError(dto.matchId);
      const status = await unitOfWork.statusOfForShare(dto.matchId);
      const betting = await unitOfWork.findBettingForShare(dto.matchId);
      if (!betting) throw new MatchBettingNotEnabledError(dto.matchId);
      if (!acceptsNewBets(status, match.scheduledAt, now)) {
        throw new MatchBettingStartedError(dto.matchId, 'ya inicio o no esta programado');
      }
      if (betting.status !== BettingStatus.Open) throw new MatchBettingClosedError(dto.matchId);
      assertStakeWithinLimits(dto.stake, betting);
      const bet = this.mapper.toBetEntity(
        fanId, dto.matchId, dto.paymentMethodId, dto.selection, dto.stake, betting, now,
      );
      return (await unitOfWork.saveBet(bet)).id;
    });
    return this.readStored(id);
  }

  async findByFan(fanId: number, query: BetQueryDto, authorization?: string): Promise<BetResponseDto[]> {
    validateId(fanId);
    await this.ensureFan(fanId, authorization);
    const bets = await this.repository.findBets({ fanId, matchId: query.matchId });
    return this.filterByStatus(await this.toResponses(bets), query.status);
  }

  async findOne(fanId: number, id: number, authorization?: string): Promise<BetResponseDto> {
    validateId(fanId);
    validateId(id);
    await this.ensureFan(fanId, authorization);
    const bet = await this.repository.findBetById(id);
    this.assertOwned(bet, fanId, id);
    return (await this.toResponses([bet]))[0];
  }

  /** Cambia el valor apostado y/o el metodo de pago mientras el partido no haya iniciado. */
  async update(fanId: number, id: number, dto: UpdateBetDto, authorization?: string): Promise<BetResponseDto> {
    validateId(fanId);
    validateId(id);
    if (dto.stake === undefined && dto.paymentMethodId === undefined) {
      throw new BetsInputInvalidError('Debe enviar al menos un campo para actualizar');
    }
    if (dto.paymentMethodId !== undefined) validateId(dto.paymentMethodId);
    await this.ensureFan(fanId, authorization);
    const current = await this.repository.findBetById(id);
    this.assertOwned(current, fanId, id);
    if (dto.paymentMethodId !== undefined) await this.paymentMethods.assertUsable(fanId, dto.paymentMethodId);
    const now = this.now();
    await this.repository.transaction(async unitOfWork => {
      // Mismo orden de bloqueo que al registrar: partido, estado, configuracion y luego la apuesta.
      const match = await unitOfWork.findMatchForShare(current.matchId);
      if (!match) throw new BetsMatchNotFoundError(current.matchId);
      const status = await unitOfWork.statusOfForShare(current.matchId);
      const betting = await unitOfWork.findBettingForShare(current.matchId);
      const bet = await unitOfWork.findBetForUpdate(id);
      if (!betting || !bet) throw new BetsConcurrentChangeError();
      this.assertOwned(bet, fanId, id);
      if (hasMatchStarted(status, match.scheduledAt, now)) throw new MatchBettingStartedError(current.matchId);
      if (dto.stake !== undefined) assertStakeWithinLimits(dto.stake, betting);
      await unitOfWork.saveBet(this.mapper.mergeBet(bet, dto, now));
    });
    return this.readStored(id);
  }

  /** Consulta del administrador deportivo: apuestas de un partido y su estado. */
  async findByMatch(matchId: number, query: AdminBetQueryDto): Promise<BetResponseDto[]> {
    validateId(matchId);
    if (!await this.repository.findMatch(matchId)) throw new BetsMatchNotFoundError(matchId);
    const bets = await this.repository.findBets({ matchId });
    return this.filterByStatus(await this.toResponses(bets.reverse()), query.status);
  }

  protected now(): Date {
    return new Date();
  }

  private async ensureFan(fanId: number, authorization?: string): Promise<void> {
    if (!await this.registry.isRegistered(fanId, authorization)) throw new BetsFanNotRegisteredError(fanId);
  }

  private assertOwned(bet: Bet | null, fanId: number, id: number): asserts bet is Bet {
    if (!bet) throw new BetNotFoundError(id);
    if (bet.fanId !== fanId) throw new BetNotOwnedError(id, fanId);
  }

  private filterByStatus(bets: BetResponseDto[], status?: BetStatus): BetResponseDto[] {
    return status === undefined ? bets : bets.filter(bet => bet.status === status);
  }

  /** Estado y resultado se leen de las tablas existentes, sin modificar esos modulos. */
  private async toResponses(bets: Bet[]): Promise<BetResponseDto[]> {
    const matchIds = [...new Set(bets.map(bet => bet.matchId))];
    const [statuses, results] = await Promise.all([
      this.repository.findStatuses(matchIds), this.repository.findResults(matchIds),
    ]);
    const now = this.now();
    return bets.map(bet => this.mapper.toBetResponse(
      bet, statuses.get(bet.matchId) ?? MatchStatus.Scheduled, results.get(bet.matchId) ?? null, now,
    ));
  }

  /** La respuesta se lee de la base despues de confirmar la transaccion. */
  private async readStored(id: number): Promise<BetResponseDto> {
    const stored = await this.repository.findBetById(id);
    if (!stored) throw new BetNotFoundError(id);
    return (await this.toResponses([stored]))[0];
  }
}
