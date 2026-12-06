export class VenueLocalityResponseDto {
  id!: number;
  venueId!: number;
  name!: string;
  description!: string | null;
  active!: boolean;
  capacity!: number | null;
}
