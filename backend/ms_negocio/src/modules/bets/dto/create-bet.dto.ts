import { IsIn, IsInt, IsNumber, Max, Min } from 'class-validator';
import { BetSelection, MAX_AMOUNT } from '../bets.constants';

/** La cuota no se envia: la fija el servidor con la vigente del partido al registrar la apuesta. */
export class CreateBetDto {
  @IsInt()
  @Min(1)
  @Max(2147483647)
  matchId!: number;

  @IsIn(Object.values(BetSelection))
  selection!: BetSelection;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(MAX_AMOUNT)
  stake!: number;

  @IsInt()
  @Min(1)
  @Max(2147483647)
  paymentMethodId!: number;
}
