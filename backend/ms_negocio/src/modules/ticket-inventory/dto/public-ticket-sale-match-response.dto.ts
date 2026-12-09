export class PublicTicketSaleMatchResponseDto {
  matchId!: number;
  scheduledAt!: Date;
  venueId!: number;
  venueName!: string;
  homeTeamName?: string;
  awayTeamName?: string;
  availableLocalitiesCount!: number;
  availableTicketsCount!: number;
}
