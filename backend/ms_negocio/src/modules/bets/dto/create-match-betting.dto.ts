import { IsIn, IsNumber, IsOptional, Max, Min } from 'class-validator';
import { BettingStatus, MAX_AMOUNT, MAX_ODD, MIN_ODD } from '../bets.constants';

/** Habilita un partido para apuestas. Los limites son opcionales (valores por defecto del modulo). */
export class CreateMatchBettingDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(MIN_ODD)
  @Max(MAX_ODD)
  homeOdd!: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(MIN_ODD)
  @Max(MAX_ODD)
  drawOdd!: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(MIN_ODD)
  @Max(MAX_ODD)
  awayOdd!: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(MAX_AMOUNT)
  minStake?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(MAX_AMOUNT)
  maxStake?: number;

  /** Por defecto `open`. */
  @IsOptional()
  @IsIn(Object.values(BettingStatus))
  status?: BettingStatus;
}
