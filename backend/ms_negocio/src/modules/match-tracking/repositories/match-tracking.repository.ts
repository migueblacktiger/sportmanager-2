import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, FindOptionsWhere, In, MoreThan } from 'typeorm';
import { hasDatabaseCode, MISSING_REFERENCE_CODES } from '../../match-management/database-errors';
import { MatchDetail } from '../../match-management/entities/match-detail.entity';
import { Match } from '../../matches/entities/match.entity';
import { PlayerTeam } from '../../player-teams/entities/player-team.entity';
import { TournamentPhase } from '../../tournament-phases/entities/tournament-phase.entity';
import { Tournament } from '../../tournaments/entities/tournament.entity';
import { MatchPosition } from '../entities/match-position.entity';
import { MatchBall } from '../entities/match-ball.entity';
import { MatchBallAssignment } from '../entities/match-ball-assignment.entity';
import { MatchTrackingSession } from '../entities/match-tracking-session.entity';
import { MatchTrackingParticipant } from '../entities/match-tracking-participant.entity';
import { DEFAULT_HISTORY_LIMIT, TrackingStatus, TrackingSubject } from '../match-tracking.constants';
import {
  MatchTrackingMatchNotFoundError,
  MatchTrackingReferenceConflictError,
  MatchTrackingTournamentNotFoundError,
} from '../match-tracking.errors';

const MATCH_RELATIONS = { phase: true, homeTeam: true, awayTeam: true } as const;

interface LatestRow {
  id: number;
  subject: TrackingSubject;
  playerId: number | null;
  teamId: number | null;
  x: string | number;
  y: string | number;
  recordedAt: Date | string;
}

export interface PositionFilters {
  afterId?: number;
  subject?: TrackingSubject;
  playerId?: number;
  limit?: number;
}

export interface ActiveTrackingMatch {
  tournamentId: number;
  matchId: number;
}

/**
 * Orden de bloqueo comun con match-management y match-results: torneo, partido, fase y detalle, todos
 * compartidos. Asi un cambio de estado (bloqueo de escritura) espera a las posiciones en curso y las
 * posiciones no se serializan entre si. Despues se toma la sesion de seguimiento.
 */
export class MatchTrackingUnitOfWork {
  constructor(private readonly manager: EntityManager) {}

  async lockMatchForShare(tournamentId: number, matchId: number): Promise<{ match: Match; detail: MatchDetail | null }> {
    const tournament = await this.manager.getRepository(Tournament)
      .findOne({ where: { id: tournamentId }, lock: { mode: 'pessimistic_read' } });
    if (!tournament) throw new MatchTrackingTournamentNotFoundError(tournamentId);
    const match = await this.manager.getRepository(Match)
      .findOne({ where: { id: matchId }, lock: { mode: 'pessimistic_read' } });
    if (!match) throw new MatchTrackingMatchNotFoundError(matchId, tournamentId);
    const phase = await this.manager.getRepository(TournamentPhase)
      .findOne({ where: { id: match.phaseId }, lock: { mode: 'pessimistic_read' } });
    if (!phase || phase.tournamentId !== tournamentId) throw new MatchTrackingMatchNotFoundError(matchId, tournamentId);
    const detail = await this.manager.getRepository(MatchDetail)
      .findOne({ where: { matchId }, lock: { mode: 'pessimistic_read' } });
    return { match, detail };
  }

  async lockMatchForUpdate(tournamentId: number, matchId: number): Promise<{ match: Match; detail: MatchDetail | null }> {
    const tournament = await this.manager.getRepository(Tournament)
      .findOne({ where: { id: tournamentId }, lock: { mode: 'pessimistic_read' } });
    if (!tournament) throw new MatchTrackingTournamentNotFoundError(tournamentId);
    const match = await this.manager.getRepository(Match)
      .findOne({ where: { id: matchId }, lock: { mode: 'pessimistic_write' } });
    if (!match) throw new MatchTrackingMatchNotFoundError(matchId, tournamentId);
    const phase = await this.manager.getRepository(TournamentPhase)
      .findOne({ where: { id: match.phaseId }, lock: { mode: 'pessimistic_read' } });
    if (!phase || phase.tournamentId !== tournamentId) throw new MatchTrackingMatchNotFoundError(matchId, tournamentId);
    const detail = await this.manager.getRepository(MatchDetail)
      .findOne({ where: { matchId }, lock: { mode: 'pessimistic_read' } });
    return { match, detail };
  }

  findSession(matchId: number): Promise<MatchTrackingSession | null> {
    return this.manager.getRepository(MatchTrackingSession).findOneBy({ matchId });
  }

  findSessionForShare(matchId: number): Promise<MatchTrackingSession | null> {
    return this.manager.getRepository(MatchTrackingSession)
      .findOne({ where: { matchId }, lock: { mode: 'pessimistic_read' } });
  }

  findSessionForUpdate(matchId: number): Promise<MatchTrackingSession | null> {
    return this.manager.getRepository(MatchTrackingSession)
      .findOne({ where: { matchId }, lock: { mode: 'pessimistic_write' } });
  }

  saveSession(session: MatchTrackingSession): Promise<MatchTrackingSession> {
    return this.manager.getRepository(MatchTrackingSession).save(session);
  }

  findBallByIdentifier(identifier: string): Promise<MatchBall | null> {
    return this.manager.getRepository(MatchBall).findOneBy({ identifier });
  }

  saveBall(ball: MatchBall): Promise<MatchBall> {
    return this.manager.getRepository(MatchBall).save(ball);
  }

  findBallAssignment(matchId: number): Promise<MatchBallAssignment | null> {
    return this.manager.getRepository(MatchBallAssignment)
      .findOne({ where: { matchId }, relations: { ball: true } });
  }

  async assignBall(matchId: number, ballId: number, assignedAt: Date): Promise<MatchBallAssignment> {
    const repository = this.manager.getRepository(MatchBallAssignment);
    const assignment = await repository.findOne({ where: { matchId }, lock: { mode: 'pessimistic_write' } })
      ?? repository.create({ matchId, ballId, assignedAt });
    assignment.ballId = ballId;
    assignment.assignedAt = assignedAt;
    return repository.save(assignment);
  }

  findParticipants(matchId: number, playerIds?: number[]): Promise<MatchTrackingParticipant[]> {
    return this.manager.getRepository(MatchTrackingParticipant).find({
      where: {
        matchId,
        ...(playerIds === undefined ? {} : { playerId: In(playerIds) }),
      },
      relations: { player: true, team: true },
      order: { teamId: 'ASC', playerId: 'ASC' },
    });
  }

  async replaceParticipants(matchId: number, participants: MatchTrackingParticipant[]): Promise<void> {
    const repository = this.manager.getRepository(MatchTrackingParticipant);
    await repository.delete({ matchId });
    if (participants.length > 0) await repository.save(participants);
  }

  /** Lectura bloqueante (actual) de los contratos de los jugadores con los equipos del partido. */
  findContracts(playerIds: number[], teamIds: number[]): Promise<PlayerTeam[]> {
    return this.manager.getRepository(PlayerTeam).createQueryBuilder('contract')
      .where('contract.playerId IN (:...playerIds)', { playerIds })
      .andWhere('contract.teamId IN (:...teamIds)', { teamIds })
      .setLock('pessimistic_read')
      .getMany();
  }

  findContractsForTeams(teamIds: number[]): Promise<PlayerTeam[]> {
    return this.manager.getRepository(PlayerTeam).createQueryBuilder('contract')
      .leftJoinAndSelect('contract.player', 'player')
      .where('contract.teamId IN (:...teamIds)', { teamIds })
      .setLock('pessimistic_read')
      .getMany();
  }

  insertPositions(positions: MatchPosition[]): Promise<MatchPosition[]> {
    return this.manager.getRepository(MatchPosition).save(positions);
  }
}

@Injectable()
export class MatchTrackingRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async transaction<T>(work: (unitOfWork: MatchTrackingUnitOfWork) => Promise<T>): Promise<T> {
    try {
      return await this.dataSource.transaction(manager => work(new MatchTrackingUnitOfWork(manager)));
    } catch (error: unknown) {
      if (hasDatabaseCode(error, ...MISSING_REFERENCE_CODES)) throw new MatchTrackingReferenceConflictError();
      throw error;
    }
  }

  findTournament(id: number): Promise<Tournament | null> {
    return this.dataSource.getRepository(Tournament).findOneBy({ id });
  }

  findMatch(id: number): Promise<Match | null> {
    return this.dataSource.getRepository(Match).findOne({ where: { id }, relations: MATCH_RELATIONS });
  }

  findDetail(matchId: number): Promise<MatchDetail | null> {
    return this.dataSource.getRepository(MatchDetail).findOneBy({ matchId });
  }

  findSession(matchId: number): Promise<MatchTrackingSession | null> {
    return this.dataSource.getRepository(MatchTrackingSession).findOneBy({ matchId });
  }

  findActiveTrackingMatches(): Promise<ActiveTrackingMatch[]> {
    return this.dataSource.getRepository(MatchTrackingSession).createQueryBuilder('session')
      .innerJoin('session.match', 'match')
      .innerJoin('match.phase', 'phase')
      .select('phase.tournamentId', 'tournamentId')
      .addSelect('session.matchId', 'matchId')
      .where('session.status = :status', { status: TrackingStatus.Active })
      .getRawMany<ActiveTrackingMatch>();
  }

  findBallAssignment(matchId: number): Promise<MatchBallAssignment | null> {
    return this.dataSource.getRepository(MatchBallAssignment)
      .findOne({ where: { matchId }, relations: { ball: true } });
  }

  findParticipants(matchId: number): Promise<MatchTrackingParticipant[]> {
    return this.dataSource.getRepository(MatchTrackingParticipant).find({
      where: { matchId },
      relations: { player: true, team: true },
      order: { teamId: 'ASC', playerId: 'ASC' },
    });
  }

  /** Nombre del deporte y de sus deportes padre, del mas especifico al mas general. */
  async findSportNames(sportId: number): Promise<string[]> {
    const rows: Array<{ name: string }> = await this.dataSource.query(
      `WITH RECURSIVE chain (id, parent_id, name, depth) AS (
         SELECT id, parent_id, name, 0 FROM sports WHERE id = ?
         UNION ALL
         SELECT s.id, s.parent_id, s.name, c.depth + 1 FROM sports s JOIN chain c ON s.id = c.parent_id
         WHERE c.depth < 10
       ) SELECT name FROM chain ORDER BY depth ASC`,
      [sportId],
    );
    return rows.map(row => row.name);
  }

  /** Contratos con los equipos del partido; el servicio filtra los vigentes en la fecha del partido. */
  findContracts(teamIds: number[]): Promise<PlayerTeam[]> {
    return this.dataSource.getRepository(PlayerTeam).find({
      where: { teamId: In(teamIds) },
      relations: { player: true },
      order: { teamId: 'ASC', playerId: 'ASC', id: 'ASC' },
    });
  }

  /** Ultima posicion registrada de cada jugador (por equipo) y de la pelota. */
  async findLatestPositions(matchId: number): Promise<MatchPosition[]> {
    const rows: LatestRow[] = await this.dataSource.query(
      `SELECT p.id AS id, p.subject_type AS subject, p.player_id AS playerId, p.team_id AS teamId,
              p.x AS x, p.y AS y, p.recorded_at AS recordedAt
         FROM match_positions p
         JOIN (SELECT MAX(id) AS id FROM match_positions WHERE match_id = ?
                GROUP BY subject_type, COALESCE(player_id, 0), COALESCE(team_id, 0)) latest
           ON latest.id = p.id
        ORDER BY p.id ASC`,
      [matchId],
    );
    return rows.map(row => Object.assign(new MatchPosition(), {
      id: row.id,
      matchId,
      subjectType: row.subject,
      playerId: row.playerId,
      teamId: row.teamId,
      x: Number(row.x),
      y: Number(row.y),
      recordedAt: new Date(row.recordedAt),
    }));
  }

  async findLastPositionId(matchId: number): Promise<number> {
    const rows: Array<{ lastId: number | null }> = await this.dataSource.query(
      'SELECT MAX(id) AS lastId FROM match_positions WHERE match_id = ?',
      [matchId],
    );
    return Number(rows[0]?.lastId ?? 0);
  }

  /** Historial en orden de registro (id ascendente). */
  findPositions(matchId: number, filters: PositionFilters): Promise<MatchPosition[]> {
    const where: FindOptionsWhere<MatchPosition> = { matchId };
    if (filters.afterId !== undefined) where.id = MoreThan(filters.afterId);
    if (filters.subject !== undefined) where.subjectType = filters.subject;
    if (filters.playerId !== undefined) where.playerId = filters.playerId;
    return this.dataSource.getRepository(MatchPosition).find({
      where, order: { id: 'ASC' }, take: filters.limit ?? DEFAULT_HISTORY_LIMIT,
    });
  }
}
