import { Injectable } from '@nestjs/common';
import { MatchStatus } from '../match-management/dto/match-status';
import { BetsMapper } from './mappers/bets.mapper';
import {
  BetsMatchNotFoundError, MatchBettingAlreadyEnabledError, MatchBettingNotFoundError,
  MatchBettingStartedError, BetsInputInvalidError,
} from './bets.errors';
import {
  canConfigureBetting, hasBettingUpdateFields, mergeBettingConfig, normalizeCreateBetting, validateId,
} from './bets.rules';
import { AvailableMatchDto, MatchBettingResponseDto } from './dto/bet-response.dto';
import { CreateMatchBettingDto } from './dto/create-match-betting.dto';
import { UpdateMatchBettingDto } from './dto/update-match-betting.dto';
import { BetsRepository } from './repositories/bets.repository';

/** Administracion de las apuestas de un partido (habilitar, cuotas, limites, abrir/cerrar) y consulta publica. */
@Injectable()
export class MatchBettingService {
  constructor(private readonly repository: BetsRepository, private readonly mapper: BetsMapper) {}

  async enable(matchId: number, dto: CreateMatchBettingDto): Promise<MatchBettingResponseDto> {
    validateId(matchId);
    const config = normalizeCreateBetting(dto);
    const now = this.now();
    await this.repository.transaction(async unitOfWork => {
      const match = await unitOfWork.findMatchForShare(matchId);
      if (!match) throw new BetsMatchNotFoundError(matchId);
      this.assertConfigurable(matchId, await unitOfWork.statusOfForShare(matchId), match.scheduledAt, now);
      if (await unitOfWork.findBettingForUpdate(matchId)) throw new MatchBettingAlreadyEnabledError(matchId);
      await unitOfWork.saveBetting(this.mapper.toBettingEntity(matchId, config, now));
    });
    return this.findOne(matchId);
  }

  /** Las apuestas ya registradas conservan la cuota con la que se hicieron. */
  async update(matchId: number, dto: UpdateMatchBettingDto): Promise<MatchBettingResponseDto> {
    validateId(matchId);
    if (!hasBettingUpdateFields(dto)) throw new BetsInputInvalidError('Debe enviar al menos un campo para actualizar');
    const now = this.now();
    await this.repository.transaction(async unitOfWork => {
      const match = await unitOfWork.findMatchForShare(matchId);
      if (!match) throw new BetsMatchNotFoundError(matchId);
      this.assertConfigurable(matchId, await unitOfWork.statusOfForShare(matchId), match.scheduledAt, now);
      const betting = await unitOfWork.findBettingForUpdate(matchId);
      if (!betting) throw new MatchBettingNotFoundError(matchId);
      await unitOfWork.saveBetting(this.mapper.mergeBetting(betting, mergeBettingConfig(betting, dto), now));
    });
    return this.findOne(matchId);
  }

  async findOne(matchId: number): Promise<MatchBettingResponseDto> {
    validateId(matchId);
    const match = await this.repository.findMatch(matchId);
    if (!match) throw new BetsMatchNotFoundError(matchId);
    const betting = await this.repository.findBetting(matchId);
    if (!betting) throw new MatchBettingNotFoundError(matchId);
    const [status, betsCount] = await Promise.all([
      this.repository.findStatus(matchId), this.repository.countBets(matchId),
    ]);
    return this.mapper.toBettingResponse(betting, match, status, betsCount, this.now());
  }

  /** Partidos habilitados y abiertos que todavia reciben apuestas, con sus cuotas y limites. */
  async findAvailable(tournamentId?: number): Promise<AvailableMatchDto[]> {
    if (tournamentId !== undefined) validateId(tournamentId);
    const matches = await this.repository.findAvailableMatches(this.now(), tournamentId);
    const bettings = await this.repository.findBettings(matches.map(match => match.id));
    return matches.flatMap(match => {
      const betting = bettings.get(match.id);
      return betting ? [this.mapper.toAvailableMatch(match, betting)] : [];
    });
  }

  protected now(): Date {
    return new Date();
  }

  private assertConfigurable(matchId: number, status: MatchStatus, scheduledAt: Date, now: Date): void {
    if (!canConfigureBetting(status, scheduledAt, now)) throw new MatchBettingStartedError(matchId);
  }
}
