import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { PaymentMethodError } from '../payment-methods/payment-methods.errors';
import { BetsError } from './bets.errors';

/**
 * Traduce los errores del modulo y los del modulo de metodos de pago (propiedad, desactivado,
 * vencido, directorio no disponible), que se reutilizan sin modificarlos.
 */
@Catch(BetsError, PaymentMethodError)
export class BetsHttpExceptionFilter implements ExceptionFilter {
  catch(exception: BetsError | PaymentMethodError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    response.status(exception.status).json({ statusCode: exception.status, message: exception.message });
  }
}
