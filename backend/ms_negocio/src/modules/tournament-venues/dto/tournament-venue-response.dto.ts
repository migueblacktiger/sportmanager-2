export class TournamentVenueTournamentDto {
  id!: number;
  name!: string;
}

export class TournamentVenueVenueDto {
  id!: number;
  name!: string;
  active!: boolean;
}

export class TournamentVenueResponseDto {
  tournamentId!: number;
  venueId!: number;
  tournament!: TournamentVenueTournamentDto;
  venue!: TournamentVenueVenueDto;
}
