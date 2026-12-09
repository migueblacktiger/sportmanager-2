import { HttpStatus } from '@nestjs/common';

/** Base de los errores del modulo; `status` es el codigo HTTP que usa el filtro. */
export abstract class PaymentMethodError extends Error {
  abstract readonly status: HttpStatus;

  protected constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class PaymentMethodInputInvalidError extends PaymentMethodError {
  readonly status = HttpStatus.BAD_REQUEST;
  constructor(message = 'La solicitud no es valida') { super(message); }
}

export class PaymentMethodFanNotRegisteredError extends PaymentMethodError {
  readonly status = HttpStatus.NOT_FOUND;
  constructor(fanId: number) { super(`El aficionado ${fanId} no esta registrado en el sistema`); }
}

export class PaymentMethodNotFoundError extends PaymentMethodError {
  readonly status = HttpStatus.NOT_FOUND;
  constructor(id: number) { super(`Metodo de pago con id ${id} no encontrado`); }
}

export class PaymentMethodNotOwnedError extends PaymentMethodError {
  readonly status = HttpStatus.FORBIDDEN;
  constructor(id: number, fanId: number) {
    super(`El metodo de pago ${id} no pertenece al aficionado ${fanId}`);
  }
}

export class PaymentMethodDuplicateError extends PaymentMethodError {
  readonly status = HttpStatus.CONFLICT;
  constructor() { super('El aficionado ya tiene registrado un metodo de pago activo con los mismos datos'); }
}

export class PaymentMethodLimitReachedError extends PaymentMethodError {
  readonly status = HttpStatus.CONFLICT;
  constructor(limit: number) {
    super(`El aficionado ya tiene ${limit} metodos de pago activos; desactive alguno antes de registrar otro`);
  }
}

export class PaymentMethodInactiveError extends PaymentMethodError {
  readonly status = HttpStatus.CONFLICT;
  constructor(id: number) { super(`El metodo de pago ${id} esta desactivado y no puede usarse ni modificarse`); }
}

export class PaymentMethodExpiredError extends PaymentMethodError {
  readonly status = HttpStatus.CONFLICT;
  constructor(id: number) { super(`El metodo de pago ${id} esta vencido y no puede utilizarse`); }
}

export class PaymentMethodConcurrentChangeError extends PaymentMethodError {
  readonly status = HttpStatus.CONFLICT;
  constructor() { super('Los metodos de pago del aficionado cambiaron durante la operacion; intente de nuevo'); }
}

export class PaymentMethodDirectoryUnavailableError extends PaymentMethodError {
  readonly status = HttpStatus.SERVICE_UNAVAILABLE;
  constructor() { super('No fue posible comprobar el registro del aficionado'); }
}
