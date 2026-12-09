import { IsIn, IsOptional } from 'class-validator';
import { PaymentMethodStatus } from '../payment-methods.constants';

export class PaymentMethodQueryDto {
  /** Sin filtro se devuelven todos (activos e inactivos). */
  @IsOptional()
  @IsIn(Object.values(PaymentMethodStatus))
  status?: PaymentMethodStatus;
}
