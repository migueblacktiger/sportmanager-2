import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsNumber, IsOptional, Max, Min, ValidateNested,
} from 'class-validator';
import { MAX_POSITIONS_PER_REQUEST, TrackingSubject } from '../match-tracking.constants';

export class PositionInputDto {
  @IsIn(Object.values(TrackingSubject))
  subject!: TrackingSubject;

  /** Obligatorio para `player`; no se admite para `ball`. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  playerId?: number;

  /** Solo se exige si el jugador tiene contrato vigente con los dos equipos del partido. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  teamId?: number;

  /** Porcentaje 0-100 del largo del campo (de izquierda a derecha; el local ataca hacia la derecha). */
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  x!: number;

  /** Porcentaje 0-100 del ancho del campo (de arriba hacia abajo). */
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  y!: number;
}

export class RecordPositionsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_POSITIONS_PER_REQUEST)
  @ValidateNested({ each: true })
  @Type(() => PositionInputDto)
  positions!: PositionInputDto[];
}
