import {
  Controller, Get, Headers, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query, UseFilters,
} from '@nestjs/common';
import { BetsHttpExceptionFilter } from '../bets/bets-http-exception.filter';
import { AdminBetQueryDto, BetQueryDto } from '../bets/dto/bet-query.dto';
import { BetSettlementsService } from './bet-settlements.service';
import { BetSettlementResponseDto, MatchSettlementSummaryDto } from './dto/bet-settlement-response.dto';

/** Liquidacion y cancelacion de apuestas (HU-GC-11). Reutiliza el filtro de errores de `bets`. */
@Controller()
@UseFilters(BetsHttpExceptionFilter)
export class BetSettlementsController {
  constructor(private readonly service: BetSettlementsService) {}

  /** Aficionado: liquidacion de todas sus apuestas (filtros `status` y `matchId`). */
  @Get('fans/:fanId/bet-settlements')
  findByFan(
    @Param('fanId', ParseIntPipe) fanId: number,
    @Query() query: BetQueryDto,
    @Headers('authorization') authorization?: string,
  ): Promise<BetSettlementResponseDto[]> {
    return this.service.findByFan(fanId, query, authorization);
  }

  /** Aficionado: resultado y liquidacion de una apuesta propia. */
  @Get('fans/:fanId/bets/:id/settlement')
  findOne(
    @Param('fanId', ParseIntPipe) fanId: number,
    @Param('id', ParseIntPipe) id: number,
    @Headers('authorization') authorization?: string,
  ): Promise<BetSettlementResponseDto> {
    return this.service.findOne(fanId, id, authorization);
  }

  /** Aficionado: cancela una apuesta propia cuando las reglas lo permiten (partido sin iniciar). */
  @Patch('fans/:fanId/bets/:id/cancel')
  cancel(
    @Param('fanId', ParseIntPipe) fanId: number,
    @Param('id', ParseIntPipe) id: number,
    @Headers('authorization') authorization?: string,
  ): Promise<BetSettlementResponseDto> {
    return this.service.cancel(fanId, id, authorization);
  }

  /** Administrador deportivo: liquidacion de las apuestas de un partido. */
  @Get('matches/:matchId/bets/settlements')
  findByMatch(
    @Param('matchId', ParseIntPipe) matchId: number,
    @Query() query: AdminBetQueryDto,
    @Headers('authorization') authorization?: string,
  ): Promise<BetSettlementResponseDto[]> {
    return this.service.findByMatch(matchId, query, authorization);
  }

  /** Administrador deportivo: liquida (de forma idempotente) las apuestas pendientes de un partido. */
  @Post('matches/:matchId/bets/settlement')
  @HttpCode(HttpStatus.OK)
  settle(
    @Param('matchId', ParseIntPipe) matchId: number,
    @Headers('authorization') authorization?: string,
  ): Promise<MatchSettlementSummaryDto> {
    return this.service.settleMatch(matchId, authorization);
  }
}
