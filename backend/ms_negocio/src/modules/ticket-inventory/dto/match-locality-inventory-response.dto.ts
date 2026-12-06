export class MatchLocalityInventoryResponseDto {
  id!: number;
  matchId!: number;
  localityId!: number;
  localityName!: string;
  physicalCapacity!: number | null;
  capacityLimit!: number;
  reservedCount!: number;
  soldCount!: number;
  available!: number;
  priceCop!: string;
}
