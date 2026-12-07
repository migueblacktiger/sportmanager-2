import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import { BetsConcurrentChangeError } from '../../bets/bets.errors';
import { Bet } from '../../bets/entities/bet.entity';
import { hasDatabaseCode, MISSING_REFERENCE_CODES } from '../../match-management/database-errors';
import { DEFAULT_MATCH_STATUS, MatchStatus } from '../../match-management/dto/match-status';
import { MatchDetail } from '../../match-management/entities/match-detail.entity';
import { MatchResult } from '../../match-results/entities/match-result.entity';
import { Match } from '../../matches/entities/match.entity';
import { BetSettlement } from '../entities/bet-settlement.entity';

const BET_RELATIONS = {
  match: { phase: true, homeTeam: true, awayTeam: true },
  paymentMethod: true,
} as const;
const MATCH_RELATIONS = { phase: true, homeTeam: true, awayTeam: true } as const;
const SETTLEMENT_RELATIONS = { bet: { match: { homeTeam: true, awayTeam: true } } } as const;

export interface SettlementBetFilters {
  fanId?: number;
  matchId?: number;
}

/**
 * Mismo orden de bloqueo que el modulo de apuestas y match-management: partido, detalle (estado) y,
 * por ultimo, la apuesta. Los bloqueos compartidos sobre partido y detalle serializan la liquidacion
 * con el cambio de estado y con el registro de resultados, que toman esos registros para escritura.
 */
export class BetSettlementsUnitOfWork {
  constructor(private readonly manager: EntityManager) {}

  findMatchForShare(id: number): Promise<Match | null> {
    return this.manager.getRepository(Match).findOne({ where: { id }, lock: { mode: 'pessimistic_read' } });
  }

  /** Estado vigente; un partido sin fila de detalle esta programado. */
  async statusOfForShare(matchId: number): Promise<MatchStatus> {
    const detail = await this.manager.getRepository(MatchDetail)
      .findOne({ where: { matchId }, lock: { mode: 'pessimistic_read' } });
    return detail?.status ?? DEFAULT_MATCH_STATUS;
  }

  findResult(matchId: number): Promise<MatchResult | null> {
    return this.manager.getRepository(MatchResult).findOneBy({ matchId });
  }

  findBetsForUpdate(matchId: number): Promise<Bet[]> {
    return this.manager.getRepository(Bet).find({
      where: { matchId }, order: { id: 'ASC' }, lock: { mode: 'pessimistic_write' },
    });
  }

  findBetForUpdate(id: number): Promise<Bet | null> {
    return this.manager.getRepository(Bet).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
  }

  async findSettledBetIds(betIds: number[]): Promise<Set<number>> {
    if (betIds.length === 0) return new Set();
    const rows = await this.manager.getRepository(BetSettlement).find({
      where: { betId: In(betIds) }, select: { betId: true },
    });
    return new Set(rows.map(row => row.betId));
  }

  saveSettlements(settlements: BetSettlement[]): Promise<BetSettlement[]> {
    return this.manager.getRepository(BetSettlement).save(settlements);
  }
}

@Injectable()
export class BetSettlementsRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async transaction<T>(work: (unitOfWork: BetSettlementsUnitOfWork) => Promise<T>): Promise<T> {
    try {
      return await this.dataSource.transaction(manager => work(new BetSettlementsUnitOfWork(manager)));
    } catch (error: unknown) {
      // Un choque de unicidad es una carrera entre dos liquidaciones: la otra ya liquido la apuesta.
      if (hasDatabaseCode(
        error, 'ER_DUP_ENTRY', ...MISSING_REFERENCE_CODES, 'ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT',
      )) {
        throw new BetsConcurrentChangeError();
      }
      throw error;
    }
  }

  findMatch(id: number): Promise<Match | null> {
    return this.dataSource.getRepository(Match).findOne({ where: { id }, relations: MATCH_RELATIONS });
  }

  async findStatus(matchId: number): Promise<MatchStatus> {
    const detail = await this.dataSource.getRepository(MatchDetail).findOneBy({ matchId });
    return detail?.status ?? DEFAULT_MATCH_STATUS;
  }

  async findStatuses(matchIds: number[]): Promise<Map<number, MatchStatus>> {
    if (matchIds.length === 0) return new Map();
    const details = await this.dataSource.getRepository(MatchDetail).find({ where: { matchId: In(matchIds) } });
    return new Map(details.map(detail => [detail.matchId, detail.status]));
  }

  findBetById(id: number): Promise<Bet | null> {
    return this.dataSource.getRepository(Bet).findOne({ where: { id }, relations: BET_RELATIONS });
  }

  /** Las mas recientes primero. */
  findBets(filters: SettlementBetFilters): Promise<Bet[]> {
    return this.dataSource.getRepository(Bet).find({
      where: {
        ...(filters.fanId === undefined ? {} : { fanId: filters.fanId }),
        ...(filters.matchId === undefined ? {} : { matchId: filters.matchId }),
      },
      relations: BET_RELATIONS,
      order: { createdAt: 'DESC', id: 'DESC' },
    });
  }

  countBets(matchId: number): Promise<number> {
    return this.dataSource.getRepository(Bet).count({ where: { matchId } });
  }

  /** Apuestas del partido que aun no tienen liquidacion almacenada. */
  countUnsettledBets(matchId: number): Promise<number> {
    return this.dataSource.getRepository(Bet).createQueryBuilder('bet')
      .leftJoin(BetSettlement, 'settlement', 'settlement.betId = bet.id')
      .where('bet.matchId = :matchId', { matchId })
      .andWhere('settlement.id IS NULL')
      .getCount();
  }

  async findSettlements(betIds: number[]): Promise<Map<number, BetSettlement>> {
    if (betIds.length === 0) return new Map();
    const rows = await this.dataSource.getRepository(BetSettlement).find({ where: { betId: In(betIds) } });
    return new Map(rows.map(row => [row.betId, row]));
  }

  /** Liquidaciones con apuesta, partido y equipos, para armar los correos. */
  findSettlementsForNotification(betIds: number[]): Promise<BetSettlement[]> {
    if (betIds.length === 0) return Promise.resolve([]);
    return this.dataSource.getRepository(BetSettlement).find({
      where: { betId: In(betIds) }, relations: SETTLEMENT_RELATIONS, order: { id: 'ASC' },
    });
  }
}
