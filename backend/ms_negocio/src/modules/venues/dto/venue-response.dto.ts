export class VenueSummaryDto {
  id!: number;
  name!: string;
}

export class VenueResponseDto {
  id!: number;
  name!: string;
  address!: string | null;
  description!: string | null;
  active!: boolean;
  parentVenueId!: number | null;
  parentVenue!: VenueSummaryDto | null;
  childVenues!: VenueSummaryDto[];
}
