import {
  Body, Controller, Get, Headers, Param, ParseIntPipe, Patch, Post, Query, UseFilters,
} from '@nestjs/common';
import { BetsService } from './bets.service';
import { BetsHttpExceptionFilter } from './bets-http-exception.filter';
import { BetQueryDto } from './dto/bet-query.dto';
import { BetResponseDto } from './dto/bet-response.dto';
import { CreateBetDto } from './dto/create-bet.dto';
import { UpdateBetDto } from './dto/update-bet.dto';

/** Apuestas de un aficionado (`fanId` = id del usuario en ms_security). */
@Controller('fans/:fanId/bets')
@UseFilters(BetsHttpExceptionFilter)
export class BetsController {
  constructor(private readonly service: BetsService) {}

  @Post()
  create(
    @Param('fanId', ParseIntPipe) fanId: number,
    @Body() dto: CreateBetDto,
    @Headers('authorization') authorization?: string,
  ): Promise<BetResponseDto> {
    return this.service.create(fanId, dto, authorization);
  }

  @Get()
  findAll(
    @Param('fanId', ParseIntPipe) fanId: number,
    @Query() query: BetQueryDto,
    @Headers('authorization') authorization?: string,
  ): Promise<BetResponseDto[]> {
    return this.service.findByFan(fanId, query, authorization);
  }

  @Get(':id')
  findOne(
    @Param('fanId', ParseIntPipe) fanId: number,
    @Param('id', ParseIntPipe) id: number,
    @Headers('authorization') authorization?: string,
  ): Promise<BetResponseDto> {
    return this.service.findOne(fanId, id, authorization);
  }

  @Patch(':id')
  update(
    @Param('fanId', ParseIntPipe) fanId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateBetDto,
    @Headers('authorization') authorization?: string,
  ): Promise<BetResponseDto> {
    return this.service.update(fanId, id, dto, authorization);
  }
}
