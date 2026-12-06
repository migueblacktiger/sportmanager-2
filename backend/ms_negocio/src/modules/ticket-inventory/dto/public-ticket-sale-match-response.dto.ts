export class PublicTicketSaleMatchResponseDto {
  matchId!: number;
  scheduledAt!: Date;
  venueId!: number;
  venueName!: string;
  availableLocalitiesCount!: number;
  availableTicketsCount!: number;
}
