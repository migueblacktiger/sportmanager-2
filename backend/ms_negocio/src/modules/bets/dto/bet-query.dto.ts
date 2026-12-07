import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { BetStatus } from '../bets.constants';

export class BetQueryDto {
  @IsOptional()
  @IsIn(Object.values(BetStatus))
  status?: BetStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  matchId?: number;
}

export class AdminBetQueryDto {
  @IsOptional()
  @IsIn(Object.values(BetStatus))
  status?: BetStatus;
}

export class AvailableMatchesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  tournamentId?: number;
}
