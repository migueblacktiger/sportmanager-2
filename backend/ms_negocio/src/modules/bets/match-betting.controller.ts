import {
  Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query, UseFilters,
} from '@nestjs/common';
import { BetsService } from './bets.service';
import { BetsHttpExceptionFilter } from './bets-http-exception.filter';
import { AdminBetQueryDto, AvailableMatchesQueryDto } from './dto/bet-query.dto';
import { AvailableMatchDto, BetResponseDto, MatchBettingResponseDto } from './dto/bet-response.dto';
import { CreateMatchBettingDto } from './dto/create-match-betting.dto';
import { UpdateMatchBettingDto } from './dto/update-match-betting.dto';
import { MatchBettingService } from './match-betting.service';

@Controller()
@UseFilters(BetsHttpExceptionFilter)
export class MatchBettingController {
  constructor(
    private readonly service: MatchBettingService,
    private readonly bets: BetsService,
  ) {}

  /** Partidos disponibles para apostar. */
  @Get('betting/matches')
  findAvailable(@Query() query: AvailableMatchesQueryDto): Promise<AvailableMatchDto[]> {
    return this.service.findAvailable(query.tournamentId);
  }

  @Post('matches/:matchId/betting')
  enable(
    @Param('matchId', ParseIntPipe) matchId: number,
    @Body() dto: CreateMatchBettingDto,
  ): Promise<MatchBettingResponseDto> {
    return this.service.enable(matchId, dto);
  }

  @Get('matches/:matchId/betting')
  findOne(@Param('matchId', ParseIntPipe) matchId: number): Promise<MatchBettingResponseDto> {
    return this.service.findOne(matchId);
  }

  @Patch('matches/:matchId/betting')
  update(
    @Param('matchId', ParseIntPipe) matchId: number,
    @Body() dto: UpdateMatchBettingDto,
  ): Promise<MatchBettingResponseDto> {
    return this.service.update(matchId, dto);
  }

  /** Apuestas realizadas sobre un partido (administrador deportivo). */
  @Get('matches/:matchId/bets')
  findBets(
    @Param('matchId', ParseIntPipe) matchId: number,
    @Query() query: AdminBetQueryDto,
  ): Promise<BetResponseDto[]> {
    return this.bets.findByMatch(matchId, query);
  }
}
