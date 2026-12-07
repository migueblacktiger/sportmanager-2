import { Injectable } from '@nestjs/common';
import { DEFAULT_MATCH_STATUS } from '../../match-management/dto/match-status';
import { MatchDetail } from '../../match-management/entities/match-detail.entity';
import { Match } from '../../matches/entities/match.entity';
import { MatchBallAssignment } from '../entities/match-ball-assignment.entity';
import { MatchTrackingParticipant } from '../entities/match-tracking-participant.entity';
import type {
  BoardPlayerDto, BoardPositionDto, EligiblePlayerDto, FieldResponseDto, MatchTrackingBoardResponseDto,
  PositionResponseDto,
} from '../dto/match-tracking-response.dto';
import type { PositionInputDto } from '../dto/record-positions.dto';
import { MatchPosition } from '../entities/match-position.entity';
import { MatchTrackingSession } from '../entities/match-tracking-session.entity';
import {
  AWAY_COLOR, BALL_COLOR, HOME_COLOR, TrackingStatus, TrackingSubject,
} from '../match-tracking.constants';
import type { FieldDefinition } from '../match-tracking.field';

@Injectable()
export class MatchTrackingMapper {
  toSessionEntity(
    matchId: number, ballId: number, ballIdentifier: string, ballName: string, now: Date,
  ): MatchTrackingSession {
    const session = new MatchTrackingSession();
    session.matchId = matchId;
    session.ballId = ballId;
    session.ballIdentifier = ballIdentifier;
    session.ballName = ballName;
    session.status = TrackingStatus.Active;
    session.startedAt = now;
    session.finishedAt = null;
    return session;
  }

  toPositionEntity(
    matchId: number,
    sessionId: number,
    input: PositionInputDto,
    teamId: number | null,
    now: Date,
  ): MatchPosition {
    const position = new MatchPosition();
    position.matchId = matchId;
    position.sessionId = sessionId;
    position.subjectType = input.subject;
    position.playerId = input.subject === TrackingSubject.Player ? input.playerId ?? null : null;
    position.teamId = input.subject === TrackingSubject.Player ? teamId : null;
    position.x = input.x;
    position.y = input.y;
    position.recordedAt = now;
    return position;
  }

  toPositionResponseDto(position: MatchPosition): PositionResponseDto {
    return {
      id: position.id,
      matchId: position.matchId,
      subject: position.subjectType,
      playerId: position.playerId,
      teamId: position.teamId,
      x: position.x,
      y: position.y,
      recordedAt: position.recordedAt.toISOString(),
    };
  }

  toPositionResponseDtoList(positions: MatchPosition[]): PositionResponseDto[] {
    return positions.map(position => this.toPositionResponseDto(position));
  }

  /**
   * Arma la pizarra con la convocatoria persistida para el partido.
   */
  toBoardDto(
    match: Match,
    detail: MatchDetail | null,
    session: MatchTrackingSession | null,
    field: FieldDefinition,
    participants: MatchTrackingParticipant[],
    ballAssignment: MatchBallAssignment | null,
    latest: MatchPosition[],
    lastPositionId: number,
  ): MatchTrackingBoardResponseDto {
    const playerPositions = new Map<string, MatchPosition>();
    let ballPosition: MatchPosition | null = null;
    for (const position of latest) {
      if (position.subjectType === TrackingSubject.Ball) ballPosition = position;
      else playerPositions.set(`${position.playerId}:${position.teamId}`, position);
    }

    const side = (teamId: number): 'home' | 'away' => (teamId === match.homeTeamId ? 'home' : 'away');
    const players: BoardPlayerDto[] = participants.map(participant => {
      const teamSide = side(participant.teamId);
      return {
        playerId: participant.playerId,
        name: participant.player.name,
        label: this.initials(participant.player.name),
        teamId: participant.teamId,
        teamName: participant.teamId === match.homeTeamId ? match.homeTeam.name : match.awayTeam.name,
        side: teamSide,
        color: teamSide === 'home' ? HOME_COLOR : AWAY_COLOR,
        position: this.toBoardPosition(playerPositions.get(`${participant.playerId}:${participant.teamId}`)),
      };
    });

    return {
      match: {
        id: match.id,
        tournamentId: match.phase.tournamentId,
        phaseId: match.phaseId,
        phaseName: match.phase.name,
        status: detail?.status ?? DEFAULT_MATCH_STATUS,
        scheduledAt: match.scheduledAt.toISOString(),
        homeTeam: { id: match.homeTeamId, name: match.homeTeam.name },
        awayTeam: { id: match.awayTeamId, name: match.awayTeam.name },
      },
      field: this.toFieldDto(field),
      tracking: {
        status: session?.status ?? 'not_started',
        startedAt: session?.startedAt.toISOString() ?? null,
        finishedAt: session?.finishedAt?.toISOString() ?? null,
        lastPositionId,
      },
      teams: [
        { id: match.homeTeamId, name: match.homeTeam.name, side: 'home', color: HOME_COLOR },
        { id: match.awayTeamId, name: match.awayTeam.name, side: 'away', color: AWAY_COLOR },
      ],
      players,
      ball: session || ballAssignment
        ? {
          id: session?.ballId ?? ballAssignment?.ballId ?? 0,
          identifier: session?.ballIdentifier ?? ballAssignment?.ball.identifier ?? null,
          name: session?.ballName ?? ballAssignment?.ball.name ?? 'Pelota sin identificar',
          color: BALL_COLOR,
          position: this.toBoardPosition(ballPosition ?? undefined),
        }
        : null,
    };
  }

  toEligiblePlayerDto(
    participant: { playerId: number; teamId: number; player: { name: string } },
    match: Match,
    selected: boolean,
  ): EligiblePlayerDto {
    const side = participant.teamId === match.homeTeamId ? 'home' : 'away';
    return {
      playerId: participant.playerId,
      teamId: participant.teamId,
      name: participant.player.name,
      teamName: side === 'home' ? match.homeTeam.name : match.awayTeam.name,
      side,
      selected,
    };
  }

  private toFieldDto(field: FieldDefinition): FieldResponseDto {
    return { ...field };
  }

  private toBoardPosition(position: MatchPosition | undefined): BoardPositionDto | null {
    return position
      ? { positionId: position.id, x: position.x, y: position.y, recordedAt: position.recordedAt.toISOString() }
      : null;
  }

  private initials(name: string): string {
    const words = name.trim().split(/\s+/u).filter(Boolean);
    const letters = words.length > 1
      ? [words[0], words[words.length - 1]].map(word => Array.from(word)[0])
      : Array.from(words[0] ?? '?').slice(0, 2);
    return letters.join('').toUpperCase();
  }
}
