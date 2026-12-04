import {
  Body, Controller, Delete, Get, Param, ParseIntPipe, Post,
} from '@nestjs/common';
import { CreateTournamentVenueDto } from './dto/create-tournament-venue.dto';
import { TournamentVenueResponseDto } from './dto/tournament-venue-response.dto';
import { TournamentVenuesService } from './tournament-venues.service';

@Controller('tournaments/:tournamentId/venues')
export class TournamentVenuesController {
  constructor(private readonly service: TournamentVenuesService) {}

  @Post()
  assign(
    @Param('tournamentId', ParseIntPipe) tournamentId: number,
    @Body() dto: CreateTournamentVenueDto,
  ): Promise<TournamentVenueResponseDto> {
    return this.service.assign(tournamentId, dto);
  }

  @Get()
  findByTournament(
    @Param('tournamentId', ParseIntPipe) tournamentId: number,
  ): Promise<TournamentVenueResponseDto[]> {
    return this.service.findByTournament(tournamentId);
  }

  @Delete(':venueId')
  remove(
    @Param('tournamentId', ParseIntPipe) tournamentId: number,
    @Param('venueId', ParseIntPipe) venueId: number,
  ): Promise<{ message: string }> {
    return this.service.remove(tournamentId, venueId);
  }
}

@Controller('venues/:venueId/tournaments')
export class VenueTournamentsController {
  constructor(private readonly service: TournamentVenuesService) {}

  @Get()
  findByVenue(
    @Param('venueId', ParseIntPipe) venueId: number,
  ): Promise<TournamentVenueResponseDto[]> {
    return this.service.findByVenue(venueId);
  }
}
