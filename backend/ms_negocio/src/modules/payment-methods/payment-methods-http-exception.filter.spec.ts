import { ArgumentsHost } from '@nestjs/common';
import { PaymentMethodsHttpExceptionFilter } from './payment-methods-http-exception.filter';
import {
  PaymentMethodDirectoryUnavailableError, PaymentMethodDuplicateError, PaymentMethodNotOwnedError,
} from './payment-methods.errors';

describe('PaymentMethodsHttpExceptionFilter', () => {
  it('translates domain errors to their HTTP status', () => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = { switchToHttp: () => ({ getResponse: () => ({ status }) }) } as unknown as ArgumentsHost;
    const filter = new PaymentMethodsHttpExceptionFilter();
    filter.catch(new PaymentMethodNotOwnedError(3, 9), host);
    expect(status).toHaveBeenCalledWith(403);
    expect(json).toHaveBeenCalledWith({
      statusCode: 403, message: 'El metodo de pago 3 no pertenece al aficionado 9',
    });
    filter.catch(new PaymentMethodDuplicateError(), host);
    expect(status).toHaveBeenLastCalledWith(409);
    filter.catch(new PaymentMethodDirectoryUnavailableError(), host);
    expect(status).toHaveBeenLastCalledWith(503);
  });
});
