import {
  ConflictException, Injectable, NotFoundException,
} from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { CreateTournamentVenueDto } from './dto/create-tournament-venue.dto';
import { TournamentVenueResponseDto } from './dto/tournament-venue-response.dto';
import { TournamentVenueMapper } from './mappers/tournament-venue.mapper';
import { TournamentVenuesRepository } from './repositories/tournament-venues.repository';

const DUPLICATE_CODES = ['ER_DUP_ENTRY'];
const REFERENCE_CODES = ['ER_NO_REFERENCED_ROW_2', 'ER_NO_REFERENCED_ROW'];

@Injectable()
export class TournamentVenuesService {
  constructor(
    private readonly repository: TournamentVenuesRepository,
    private readonly mapper: TournamentVenueMapper,
  ) {}

  async assign(
    tournamentId: number,
    dto: CreateTournamentVenueDto,
  ): Promise<TournamentVenueResponseDto> {
    const tournament = await this.repository.findTournament(tournamentId);
    if (!tournament) throw new NotFoundException(`Torneo con id ${tournamentId} no encontrado`);

    const venue = await this.repository.findVenue(dto.venueId);
    if (!venue) throw new NotFoundException(`Escenario con id ${dto.venueId} no encontrado`);
    if (!venue.active) {
      throw new ConflictException('No se puede asignar un escenario inactivo a un torneo');
    }
    if (await this.repository.findAssociation(tournamentId, dto.venueId)) {
      throw new ConflictException('El escenario ya está asociado a este torneo');
    }

    try {
      await this.repository.createAssociation(tournamentId, dto.venueId);
    } catch (error: unknown) {
      if (this.hasDatabaseCode(error, DUPLICATE_CODES)) {
        throw new ConflictException('El escenario ya está asociado a este torneo');
      }
      if (this.hasDatabaseCode(error, REFERENCE_CODES)) {
        throw new NotFoundException('El torneo o el escenario seleccionado ya no existe');
      }
      throw error;
    }

    return this.mapper.toResponseDto(this.mapper.createAssociation(tournament, venue));
  }

  async findByTournament(tournamentId: number): Promise<TournamentVenueResponseDto[]> {
    if (!await this.repository.findTournament(tournamentId)) {
      throw new NotFoundException(`Torneo con id ${tournamentId} no encontrado`);
    }
    return this.mapper.toResponseDtoList(await this.repository.findByTournament(tournamentId));
  }

  async findByVenue(venueId: number): Promise<TournamentVenueResponseDto[]> {
    if (!await this.repository.findVenue(venueId)) {
      throw new NotFoundException(`Escenario con id ${venueId} no encontrado`);
    }
    return this.mapper.toResponseDtoList(await this.repository.findByVenue(venueId));
  }

  async remove(tournamentId: number, venueId: number): Promise<{ message: string }> {
    if (!await this.repository.findTournament(tournamentId)) {
      throw new NotFoundException(`Torneo con id ${tournamentId} no encontrado`);
    }
    if (!await this.repository.findVenue(venueId)) {
      throw new NotFoundException(`Escenario con id ${venueId} no encontrado`);
    }
    if (!await this.repository.findAssociation(tournamentId, venueId)) {
      throw new NotFoundException('La asociación entre el torneo y el escenario no existe');
    }
    if (await this.repository.hasScheduledMatches(tournamentId, venueId)) {
      throw new ConflictException(
        'No se puede retirar el escenario porque hay partidos programados del torneo que lo utilizan',
      );
    }
    if (!await this.repository.removeAssociation(tournamentId, venueId)) {
      throw new NotFoundException('La asociación entre el torneo y el escenario ya no existe');
    }
    return { message: `Escenario #${venueId} retirado del torneo #${tournamentId}` };
  }

  private hasDatabaseCode(error: unknown, codes: string[]): boolean {
    if (!(error instanceof QueryFailedError)) return false;
    const driverError: unknown = error.driverError;
    return typeof driverError === 'object' && driverError !== null
      && 'code' in driverError && typeof driverError.code === 'string'
      && codes.includes(driverError.code);
  }
}
