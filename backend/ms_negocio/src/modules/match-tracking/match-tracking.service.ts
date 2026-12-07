import { Injectable } from '@nestjs/common';
import type { MessageEvent } from '@nestjs/common';
import type { Observable } from 'rxjs';
import { DEFAULT_MATCH_STATUS, MatchStatus } from '../match-management/dto/match-status';
import { hasDatabaseCode } from '../match-management/database-errors';
import { Match } from '../matches/entities/match.entity';
import type {
  EligiblePlayerDto, MatchTrackingBoardResponseDto, PositionResponseDto, RecordedPositionsResponseDto,
} from './dto/match-tracking-response.dto';
import { PositionsQueryDto } from './dto/positions-query.dto';
import { PositionInputDto, RecordPositionsDto } from './dto/record-positions.dto';
import { AssignMatchBallDto } from './dto/assign-match-ball.dto';
import { ConfigureParticipantsDto } from './dto/configure-participants.dto';
import { MatchBall } from './entities/match-ball.entity';
import { MatchTrackingParticipant } from './entities/match-tracking-participant.entity';
import { MatchTrackingEventsService } from './match-tracking-events.service';
import { TrackingStatus, TrackingSubject } from './match-tracking.constants';
import {
  MatchTrackingAlreadyFinishedError,
  MatchTrackingAlreadyStartedError,
  MatchTrackingBallRequiredError,
  MatchTrackingConfigurationLockedError,
  MatchTrackingInputInvalidError,
  MatchTrackingMatchNotFoundError,
  MatchTrackingMatchNotInProgressError,
  MatchTrackingNotStartedError,
  MatchTrackingParticipantInvalidError,
  MatchTrackingPlayerNotInMatchError,
  MatchTrackingPlayerTeamAmbiguousError,
  MatchTrackingRosterRequiredError,
  MatchTrackingTeamNotParticipantError,
  MatchTrackingTournamentNotFoundError,
} from './match-tracking.errors';
import { resolveField } from './match-tracking.field';
import { participantsOf, TRACKING_STATUSES, validateId } from './match-tracking.rules';
import { MatchTrackingMapper } from './mappers/match-tracking.mapper';
import { MatchTrackingRepository, MatchTrackingUnitOfWork } from './repositories/match-tracking.repository';

@Injectable()
export class MatchTrackingService {
  constructor(
    private readonly repository: MatchTrackingRepository,
    private readonly mapper: MatchTrackingMapper,
    private readonly events: MatchTrackingEventsService,
  ) {}

  /** Inicia el seguimiento con la convocatoria y la pelota previamente asignadas al partido. */
  async start(tournamentId: number, matchId: number): Promise<MatchTrackingBoardResponseDto> {
    validateId(tournamentId);
    validateId(matchId);
    await this.requireTournament(tournamentId);
    try {
      await this.repository.transaction(async unitOfWork => {
        const { match, detail } = await unitOfWork.lockMatchForUpdate(tournamentId, matchId);
        this.ensureInProgress(matchId, detail?.status ?? DEFAULT_MATCH_STATUS);
        if (await unitOfWork.findSession(matchId)) throw new MatchTrackingAlreadyStartedError(matchId);
        const assignment = await unitOfWork.findBallAssignment(matchId);
        if (!assignment) throw new MatchTrackingBallRequiredError(matchId);
        const participants = await unitOfWork.findParticipants(matchId);
        this.ensureCompleteRoster(match, participants, matchId);
        await unitOfWork.saveSession(this.mapper.toSessionEntity(
          matchId,
          assignment.ballId,
          assignment.ball.identifier,
          assignment.ball.name,
          new Date(),
        ));
      });
    } catch (error: unknown) {
      // UNIQUE(match_id): dos inicios simultaneos dejan una sola sesion.
      if (hasDatabaseCode(error, 'ER_DUP_ENTRY')) throw new MatchTrackingAlreadyStartedError(matchId);
      throw error;
    }
    const board = await this.board(tournamentId, matchId);
    this.events.emit({ matchId, type: 'tracking', data: board.tracking });
    return board;
  }

  /** Pizarra: campo del deporte, jugadores participantes por equipo, pelota y ultima posicion de cada uno. */
  async getBoard(tournamentId: number, matchId: number): Promise<MatchTrackingBoardResponseDto> {
    validateId(tournamentId);
    validateId(matchId);
    await this.requireTournament(tournamentId);
    return this.board(tournamentId, matchId);
  }

  /** Lista de contratos vigentes que el administrador puede seleccionar para la convocatoria real. */
  async eligiblePlayers(tournamentId: number, matchId: number): Promise<EligiblePlayerDto[]> {
    validateId(tournamentId);
    validateId(matchId);
    const match = await this.requireMatch(tournamentId, matchId);
    const [contracts, selected] = await Promise.all([
      this.repository.findContracts([match.homeTeamId, match.awayTeamId]),
      this.repository.findParticipants(matchId),
    ]);
    const selectedKeys = new Set(selected.map(item => `${item.playerId}:${item.teamId}`));
    return participantsOf(
      contracts, match.homeTeamId, match.awayTeamId, match.scheduledAt.getTime(),
    ).map(contract => this.mapper.toEligiblePlayerDto(
      contract, match, selectedKeys.has(`${contract.playerId}:${contract.teamId}`),
    ));
  }

  /** Reemplaza la convocatoria completa. Solo se puede editar antes de iniciar el seguimiento. */
  async configureParticipants(
    tournamentId: number, matchId: number, dto: ConfigureParticipantsDto,
  ): Promise<EligiblePlayerDto[]> {
    validateId(tournamentId);
    validateId(matchId);
    await this.requireTournament(tournamentId);
    await this.repository.transaction(async unitOfWork => {
      const { match } = await unitOfWork.lockMatchForUpdate(tournamentId, matchId);
      if (await unitOfWork.findSession(matchId)) throw new MatchTrackingConfigurationLockedError(matchId);

      const pairKeys = dto.participants.map(item => `${item.playerId}:${item.teamId}`);
      if (new Set(pairKeys).size !== pairKeys.length) {
        throw new MatchTrackingInputInvalidError('La convocatoria contiene jugadores duplicados');
      }
      const teamIds = [match.homeTeamId, match.awayTeamId];
      const selectedTeamIds = new Set(dto.participants.map(item => item.teamId));
      if (teamIds.some(teamId => !selectedTeamIds.has(teamId))) {
        throw new MatchTrackingInputInvalidError('La convocatoria debe incluir jugadores de ambos equipos');
      }

      const contracts = participantsOf(
        await unitOfWork.findContractsForTeams(teamIds),
        match.homeTeamId,
        match.awayTeamId,
        match.scheduledAt.getTime(),
      );
      const eligible = new Set(contracts.map(contract => `${contract.playerId}:${contract.teamId}`));
      const invalid = dto.participants.find(item => !eligible.has(`${item.playerId}:${item.teamId}`));
      if (invalid) {
        throw new MatchTrackingParticipantInvalidError(invalid.playerId, invalid.teamId, matchId);
      }
      const participants = dto.participants.map(item => Object.assign(new MatchTrackingParticipant(), {
        matchId, playerId: item.playerId, teamId: item.teamId,
      }));
      await unitOfWork.replaceParticipants(matchId, participants);
    });
    return this.eligiblePlayers(tournamentId, matchId);
  }

  /** Registra/recupera un balón por identificador y lo asigna al partido antes del seguimiento. */
  async assignBall(
    tournamentId: number, matchId: number, dto: AssignMatchBallDto,
  ): Promise<MatchTrackingBoardResponseDto> {
    validateId(tournamentId);
    validateId(matchId);
    await this.requireTournament(tournamentId);
    const identifier = dto.identifier.trim();
    const name = dto.name.trim();
    if (!identifier || !name) throw new MatchTrackingInputInvalidError('Identificador y nombre de pelota son obligatorios');

    await this.repository.transaction(async unitOfWork => {
      await unitOfWork.lockMatchForUpdate(tournamentId, matchId);
      if (await unitOfWork.findSession(matchId)) throw new MatchTrackingConfigurationLockedError(matchId);
      let ball = await unitOfWork.findBallByIdentifier(identifier);
      if (ball && ball.name !== name) {
        throw new MatchTrackingInputInvalidError(
          `El identificador ${identifier} ya pertenece a la pelota "${ball.name}"`,
        );
      }
      if (!ball) {
        ball = Object.assign(new MatchBall(), { identifier, name, createdAt: new Date() });
        ball = await unitOfWork.saveBall(ball);
      }
      await unitOfWork.assignBall(matchId, ball.id, new Date());
    });
    return this.board(tournamentId, matchId);
  }

  /**
   * Registra posiciones nuevas (cada llamada agrega registros; el historial se conserva). Una posicion
   * nueva de un jugador o de la pelota reemplaza a la anterior en la pizarra.
   */
  async record(tournamentId: number, matchId: number, dto: RecordPositionsDto): Promise<RecordedPositionsResponseDto> {
    validateId(tournamentId);
    validateId(matchId);
    this.validateItems(dto.positions);
    await this.requireTournament(tournamentId);

    const saved = await this.repository.transaction(async unitOfWork => {
      const { match, detail } = await unitOfWork.lockMatchForShare(tournamentId, matchId);
      const session = await unitOfWork.findSessionForShare(matchId);
      if (!session) throw new MatchTrackingNotStartedError(matchId);
      if (session.status === TrackingStatus.Finished) throw new MatchTrackingAlreadyFinishedError(matchId);
      this.ensureInProgress(matchId, detail?.status ?? DEFAULT_MATCH_STATUS);

      const teams = await this.resolveTeams(unitOfWork, match, dto.positions);
      const now = new Date();
      const entities = dto.positions.map((input, index) => this.mapper.toPositionEntity(
        matchId, session.id, input, teams[index], now,
      ));
      return unitOfWork.insertPositions(entities);
    });

    const positions = this.mapper.toPositionResponseDtoList(saved);
    // Despues de confirmar y sin lanzar: los clientes conectados actualizan la pizarra.
    this.events.emit({ matchId, type: 'positions', data: { positions } });
    return { recorded: positions.length, positions };
  }

  /** Historial de posiciones en orden de registro; `afterId` permite pedir solo lo nuevo. */
  async findPositions(tournamentId: number, matchId: number, query: PositionsQueryDto): Promise<PositionResponseDto[]> {
    validateId(tournamentId);
    validateId(matchId);
    await this.requireTournament(tournamentId);
    await this.requireMatch(tournamentId, matchId);
    return this.mapper.toPositionResponseDtoList(await this.repository.findPositions(matchId, query));
  }

  /**
   * Finaliza el seguimiento. Solo cambia el estado de la sesion: el partido, los jugadores, la pelota y
   * todas las posiciones registradas se conservan.
   */
  async finish(tournamentId: number, matchId: number): Promise<MatchTrackingBoardResponseDto> {
    validateId(tournamentId);
    validateId(matchId);
    await this.requireTournament(tournamentId);
    await this.repository.transaction(async unitOfWork => {
      await unitOfWork.lockMatchForShare(tournamentId, matchId);
      const session = await unitOfWork.findSessionForUpdate(matchId);
      if (!session) throw new MatchTrackingNotStartedError(matchId);
      if (session.status === TrackingStatus.Finished) throw new MatchTrackingAlreadyFinishedError(matchId);
      session.status = TrackingStatus.Finished;
      session.finishedAt = new Date();
      await unitOfWork.saveSession(session);
    });
    const board = await this.board(tournamentId, matchId);
    this.events.emit({ matchId, type: 'tracking', data: board.tracking });
    return board;
  }

  /** Flujo SSE de cambios del partido (posiciones nuevas y cambios de estado del seguimiento). */
  async stream(tournamentId: number, matchId: number): Promise<Observable<MessageEvent>> {
    validateId(tournamentId);
    validateId(matchId);
    await this.requireTournament(tournamentId);
    await this.requireMatch(tournamentId, matchId);
    return this.events.stream(matchId);
  }

  private async board(tournamentId: number, matchId: number): Promise<MatchTrackingBoardResponseDto> {
    const match = await this.requireMatch(tournamentId, matchId);
    const tournament = await this.repository.findTournament(tournamentId);
    if (!tournament) throw new MatchTrackingTournamentNotFoundError(tournamentId);
    const [detail, session, sportNames, participants, ballAssignment, latest, lastPositionId] = await Promise.all([
      this.repository.findDetail(matchId),
      this.repository.findSession(matchId),
      this.repository.findSportNames(tournament.sportId),
      this.repository.findParticipants(matchId),
      this.repository.findBallAssignment(matchId),
      this.repository.findLatestPositions(matchId),
      this.repository.findLastPositionId(matchId),
    ]);
    return this.mapper.toBoardDto(
      match, detail, session, resolveField(sportNames), participants, ballAssignment, latest, lastPositionId,
    );
  }

  /** Forma de cada elemento: un jugador exige playerId; la pelota no admite jugador ni equipo. */
  private validateItems(items: PositionInputDto[]): void {
    items.forEach((item, index) => {
      if (item.subject === TrackingSubject.Player && item.playerId === undefined) {
        throw new MatchTrackingInputInvalidError(`positions[${index}]: playerId es obligatorio para un jugador`);
      }
      if (item.subject === TrackingSubject.Ball && (item.playerId !== undefined || item.teamId !== undefined)) {
        throw new MatchTrackingInputInvalidError(`positions[${index}]: la pelota no admite playerId ni teamId`);
      }
    });
  }

  /** Equipo de cada posicion (null para la pelota); los jugadores deben participar en el partido. */
  private async resolveTeams(
    unitOfWork: MatchTrackingUnitOfWork,
    match: Match,
    items: PositionInputDto[],
  ): Promise<Array<number | null>> {
    const playerIds = [...new Set(items.filter(item => item.subject === TrackingSubject.Player)
      .map(item => item.playerId as number))];
    const participants = playerIds.length ? await unitOfWork.findParticipants(match.id, playerIds) : [];

    return items.map(item => {
      if (item.subject === TrackingSubject.Ball) return null;
      const playerId = item.playerId as number;
      if (item.teamId !== undefined && ![match.homeTeamId, match.awayTeamId].includes(item.teamId)) {
        throw new MatchTrackingTeamNotParticipantError(item.teamId, match.id);
      }
      const teams = participants.filter(participant => participant.playerId === playerId)
        .map(participant => participant.teamId);
      if (item.teamId !== undefined) {
        if (!teams.includes(item.teamId)) throw new MatchTrackingPlayerNotInMatchError(playerId, match.id, item.teamId);
        return item.teamId;
      }
      if (teams.length === 0) throw new MatchTrackingPlayerNotInMatchError(playerId, match.id);
      if (teams.length > 1) throw new MatchTrackingPlayerTeamAmbiguousError(playerId, match.id);
      return teams[0];
    });
  }

  private ensureCompleteRoster(match: Match, participants: MatchTrackingParticipant[], matchId: number): void {
    const teams = new Set(participants.map(participant => participant.teamId));
    if (participants.length === 0 || !teams.has(match.homeTeamId) || !teams.has(match.awayTeamId)) {
      throw new MatchTrackingRosterRequiredError(matchId);
    }
  }

  private ensureInProgress(matchId: number, status: MatchStatus): void {
    if (!TRACKING_STATUSES.includes(status)) throw new MatchTrackingMatchNotInProgressError(matchId, status);
  }

  private async requireTournament(id: number) {
    const tournament = await this.repository.findTournament(id);
    if (!tournament) throw new MatchTrackingTournamentNotFoundError(id);
    return tournament;
  }

  private async requireMatch(tournamentId: number, matchId: number): Promise<Match> {
    const match = await this.repository.findMatch(matchId);
    if (!match || match.phase.tournamentId !== tournamentId) {
      throw new MatchTrackingMatchNotFoundError(matchId, tournamentId);
    }
    return match;
  }
}
