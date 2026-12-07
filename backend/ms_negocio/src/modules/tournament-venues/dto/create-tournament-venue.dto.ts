import { IsInt, Max, Min } from 'class-validator';

export class CreateTournamentVenueDto {
  @IsInt()
  @Min(1)
  @Max(2147483647)
  venueId!: number;
}
