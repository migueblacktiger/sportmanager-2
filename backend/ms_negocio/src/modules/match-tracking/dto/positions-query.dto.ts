import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { MAX_HISTORY_LIMIT, TrackingSubject } from '../match-tracking.constants';

export class PositionsQueryDto {
  /** Devuelve solo registros con id mayor; permite consulta incremental (polling) de la pizarra. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  afterId?: number;

  @IsOptional()
  @IsIn(Object.values(TrackingSubject))
  subject?: TrackingSubject;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  playerId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_HISTORY_LIMIT)
  limit?: number;
}
