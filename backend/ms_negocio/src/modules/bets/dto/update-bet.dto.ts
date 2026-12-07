import { IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';
import { MAX_AMOUNT } from '../bets.constants';

/**
 * Solo se puede cambiar el valor apostado y el metodo de pago, y solo antes de que inicie el partido.
 * La seleccion y la cuota quedan fijas; para apostar a otro resultado se registra otra apuesta.
 */
export class UpdateBetDto {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(MAX_AMOUNT)
  stake?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  paymentMethodId?: number;
}
