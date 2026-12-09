import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import { MatchDetail } from '../../match-management/entities/match-detail.entity';
import { hasDatabaseCode, MISSING_REFERENCE_CODES } from '../../match-management/database-errors';
import { MatchStatus, DEFAULT_MATCH_STATUS } from '../../match-management/dto/match-status';
import { MatchResult } from '../../match-results/entities/match-result.entity';
import { Match } from '../../matches/entities/match.entity';
import { BetsConcurrentChangeError } from '../bets.errors';
import { Bet } from '../entities/bet.entity';
import { MatchBetting } from '../entities/match-betting.entity';

const BET_RELATIONS = {
  match: { phase: true, homeTeam: true, awayTeam: true },
  paymentMethod: true,
} as const;
const MATCH_RELATIONS = { phase: true, homeTeam: true, awayTeam: true } as const;

export interface BetFilters {
  fanId?: number;
  matchId?: number;
}

/**
 * Orden de bloqueo comun con match-management: partido, detalle (estado), configuracion de apuestas
 * y, por ultimo, la apuesta. Los bloqueos compartidos sobre partido y detalle serializan el registro de
 * apuestas con el cambio de estado del partido, que toma esos mismos registros para escritura.
 */
export class BetsUnitOfWork {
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

  findBettingForShare(matchId: number): Promise<MatchBetting | null> {
    return this.manager.getRepository(MatchBetting)
      .findOne({ where: { matchId }, lock: { mode: 'pessimistic_read' } });
  }

  findBettingForUpdate(matchId: number): Promise<MatchBetting | null> {
    return this.manager.getRepository(MatchBetting)
      .findOne({ where: { matchId }, lock: { mode: 'pessimistic_write' } });
  }

  saveBetting(betting: MatchBetting): Promise<MatchBetting> {
    return this.manager.getRepository(MatchBetting).save(betting);
  }

  findBetForUpdate(id: number): Promise<Bet | null> {
    return this.manager.getRepository(Bet).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
  }

  saveBet(bet: Bet): Promise<Bet> {
    return this.manager.getRepository(Bet).save(bet);
  }
}

@Injectable()
export class BetsRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async transaction<T>(work: (unitOfWork: BetsUnitOfWork) => Promise<T>): Promise<T> {
    try {
      return await this.dataSource.transaction(manager => work(new BetsUnitOfWork(manager)));
    } catch (error: unknown) {
      // Un choque de unicidad aqui es una carrera entre dos peticiones (el service ya comprueba lo existente).
      if (hasDatabaseCode(error, 'ER_DUP_ENTRY', ...MISSING_REFERENCE_CODES, 'ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT')) {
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

  findBetting(matchId: number): Promise<MatchBetting | null> {
    return this.dataSource.getRepository(MatchBetting).findOneBy({ matchId });
  }

  countBets(matchId: number): Promise<number> {
    return this.dataSource.getRepository(Bet).count({ where: { matchId } });
  }

  findBetById(id: number): Promise<Bet | null> {
    return this.dataSource.getRepository(Bet).findOne({ where: { id }, relations: BET_RELATIONS });
  }

  /** Las mas recientes primero. */
  findBets(filters: BetFilters): Promise<Bet[]> {
    return this.dataSource.getRepository(Bet).find({
      where: {
        ...(filters.fanId === undefined ? {} : { fanId: filters.fanId }),
        ...(filters.matchId === undefined ? {} : { matchId: filters.matchId }),
      },
      relations: BET_RELATIONS,
      order: { createdAt: 'DESC', id: 'DESC' },
    });
  }

  async findStatuses(matchIds: number[]): Promise<Map<number, MatchStatus>> {
    if (matchIds.length === 0) return new Map();
    const details = await this.dataSource.getRepository(MatchDetail).find({ where: { matchId: In(matchIds) } });
    return new Map(details.map(detail => [detail.matchId, detail.status]));
  }

  async findResults(matchIds: number[]): Promise<Map<number, MatchResult>> {
    if (matchIds.length === 0) return new Map();
    const results = await this.dataSource.getRepository(MatchResult).find({ where: { matchId: In(matchIds) } });
    return new Map(results.map(result => [result.matchId, result]));
  }

  /** Partidos habilitados, con apuestas abiertas, programados y cuya hora aun no llega. */
  findAvailableMatches(now: Date, tournamentId?: number): Promise<Match[]> {
    const query = this.dataSource.getRepository(Match).createQueryBuilder('game')
      .innerJoinAndSelect('game.phase', 'phase')
      .innerJoinAndSelect('phase.tournament', 'tournament')
      .innerJoinAndSelect('game.homeTeam', 'homeTeam')
      .innerJoinAndSelect('game.awayTeam', 'awayTeam')
      .innerJoin(MatchBetting, 'betting', 'betting.matchId = game.id')
      .leftJoin(MatchDetail, 'detail', 'detail.matchId = game.id')
      .where("betting.status = 'open'")
      .andWhere("COALESCE(detail.status, 'scheduled') = 'scheduled'")
      .andWhere('game.scheduledAt > :now', { now });
    if (tournamentId !== undefined) query.andWhere('phase.tournamentId = :tournamentId', { tournamentId });
    return query.orderBy('game.scheduledAt', 'ASC').addOrderBy('game.id', 'ASC').getMany();
  }

  async findBettings(matchIds: number[]): Promise<Map<number, MatchBetting>> {
    if (matchIds.length === 0) return new Map();
    const rows = await this.dataSource.getRepository(MatchBetting).find({ where: { matchId: In(matchIds) } });
    return new Map(rows.map(row => [row.matchId, row]));
  }
}
