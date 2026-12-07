import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { PaymentMethodError } from './payment-methods.errors';

@Catch(PaymentMethodError)
export class PaymentMethodsHttpExceptionFilter implements ExceptionFilter {
  catch(exception: PaymentMethodError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    response.status(exception.status).json({ statusCode: exception.status, message: exception.message });
  }
}
