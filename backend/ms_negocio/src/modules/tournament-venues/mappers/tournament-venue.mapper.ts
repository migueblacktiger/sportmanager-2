import { Injectable } from '@nestjs/common';
import { Tournament } from '../../tournaments/entities/tournament.entity';
import { Venue } from '../../venues/entities/venue.entity';
import { TournamentVenueResponseDto } from '../dto/tournament-venue-response.dto';
import { TournamentVenue } from '../entities/tournament-venue.entity';

@Injectable()
export class TournamentVenueMapper {
  toResponseDto(association: TournamentVenue): TournamentVenueResponseDto {
    return {
      tournamentId: association.tournamentId,
      venueId: association.venueId,
      tournament: this.toTournamentDto(association.tournament),
      venue: this.toVenueDto(association.venue),
    };
  }

  toResponseDtoList(associations: TournamentVenue[]): TournamentVenueResponseDto[] {
    return associations.map(association => this.toResponseDto(association));
  }

  createAssociation(tournament: Tournament, venue: Venue): TournamentVenue {
    const association = new TournamentVenue();
    association.tournamentId = tournament.id;
    association.venueId = venue.id;
    association.tournament = tournament;
    association.venue = venue;
    return association;
  }

  private toTournamentDto(tournament: Tournament): TournamentVenueResponseDto['tournament'] {
    return { id: tournament.id, name: tournament.name };
  }

  private toVenueDto(venue: Venue): TournamentVenueResponseDto['venue'] {
    return { id: venue.id, name: venue.name, active: venue.active };
  }
}
