import {
  Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Put, Query, Sse, UseFilters,
} from '@nestjs/common';
import type { MessageEvent } from '@nestjs/common';
import type { Observable } from 'rxjs';
import type {
  EligiblePlayerDto, MatchTrackingBoardResponseDto, PositionResponseDto, RecordedPositionsResponseDto,
} from './dto/match-tracking-response.dto';
import { AssignMatchBallDto } from './dto/assign-match-ball.dto';
import { ConfigureParticipantsDto } from './dto/configure-participants.dto';
import { PositionsQueryDto } from './dto/positions-query.dto';
import { RecordPositionsDto } from './dto/record-positions.dto';
import { MatchTrackingHttpExceptionFilter } from './match-tracking-http-exception.filter';
import { MatchTrackingService } from './match-tracking.service';

@Controller('tournaments/:tournamentId/matches/:matchId/tracking')
@UseFilters(MatchTrackingHttpExceptionFilter)
export class MatchTrackingController {
  constructor(private readonly service: MatchTrackingService) {}

  @Post()
  start(
    @Param('tournamentId', ParseIntPipe) tournamentId: number,
    @Param('matchId', ParseIntPipe) matchId: number,
  ): Promise<MatchTrackingBoardResponseDto> {
    return this.service.start(tournamentId, matchId);
  }

  @Get()
  getBoard(
    @Param('tournamentId', ParseIntPipe) tournamentId: number,
    @Param('matchId', ParseIntPipe) matchId: number,
  ): Promise<MatchTrackingBoardResponseDto> {
    return this.service.getBoard(tournamentId, matchId);
  }

  @Get('eligible-players')
  eligiblePlayers(
    @Param('tournamentId', ParseIntPipe) tournamentId: number,
    @Param('matchId', ParseIntPipe) matchId: number,
  ): Promise<EligiblePlayerDto[]> {
    return this.service.eligiblePlayers(tournamentId, matchId);
  }

  @Put('participants')
  configureParticipants(
    @Param('tournamentId', ParseIntPipe) tournamentId: number,
    @Param('matchId', ParseIntPipe) matchId: number,
    @Body() dto: ConfigureParticipantsDto,
  ): Promise<EligiblePlayerDto[]> {
    return this.service.configureParticipants(tournamentId, matchId, dto);
  }

  @Put('ball')
  assignBall(
    @Param('tournamentId', ParseIntPipe) tournamentId: number,
    @Param('matchId', ParseIntPipe) matchId: number,
    @Body() dto: AssignMatchBallDto,
  ): Promise<MatchTrackingBoardResponseDto> {
    return this.service.assignBall(tournamentId, matchId, dto);
  }

  @Post('positions')
  record(
    @Param('tournamentId', ParseIntPipe) tournamentId: number,
    @Param('matchId', ParseIntPipe) matchId: number,
    @Body() dto: RecordPositionsDto,
  ): Promise<RecordedPositionsResponseDto> {
    return this.service.record(tournamentId, matchId, dto);
  }

  @Get('positions')
  findPositions(
    @Param('tournamentId', ParseIntPipe) tournamentId: number,
    @Param('matchId', ParseIntPipe) matchId: number,
    @Query() query: PositionsQueryDto,
  ): Promise<PositionResponseDto[]> {
    return this.service.findPositions(tournamentId, matchId, query);
  }

  /** Server-Sent Events: eventos `positions`, `tracking` y `heartbeat`. */
  @Sse('stream')
  stream(
    @Param('tournamentId', ParseIntPipe) tournamentId: number,
    @Param('matchId', ParseIntPipe) matchId: number,
  ): Promise<Observable<MessageEvent>> {
    return this.service.stream(tournamentId, matchId);
  }

  @Patch('finish')
  finish(
    @Param('tournamentId', ParseIntPipe) tournamentId: number,
    @Param('matchId', ParseIntPipe) matchId: number,
  ): Promise<MatchTrackingBoardResponseDto> {
    return this.service.finish(tournamentId, matchId);
  }
}
