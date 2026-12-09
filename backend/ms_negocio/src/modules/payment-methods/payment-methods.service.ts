import { Injectable } from '@nestjs/common';
import { CreatePaymentMethodDto } from './dto/create-payment-method.dto';
import { PaymentMethodQueryDto } from './dto/payment-method-query.dto';
import { PaymentMethodResponseDto } from './dto/payment-method-response.dto';
import { UpdatePaymentMethodDto } from './dto/update-payment-method.dto';
import { PaymentMethod } from './entities/payment-method.entity';
import { FanRegistryClient } from './fan-registry.client';
import { PaymentMethodMapper } from './mappers/payment-method.mapper';
import { MAX_ACTIVE_METHODS_PER_FAN, PaymentMethodStatus } from './payment-methods.constants';
import {
  PaymentMethodConcurrentChangeError,
  PaymentMethodDuplicateError,
  PaymentMethodExpiredError,
  PaymentMethodFanNotRegisteredError,
  PaymentMethodInactiveError,
  PaymentMethodInputInvalidError,
  PaymentMethodLimitReachedError,
  PaymentMethodNotFoundError,
  PaymentMethodNotOwnedError,
} from './payment-methods.errors';
import {
  hasUpdateFields, isMethodExpired, normalizeCreate, normalizeUpdate, validateId,
} from './payment-methods.rules';
import { PaymentMethodsRepository } from './repositories/payment-methods.repository';

@Injectable()
export class PaymentMethodsService {
  constructor(
    private readonly repository: PaymentMethodsRepository,
    private readonly mapper: PaymentMethodMapper,
    private readonly registry: FanRegistryClient,
  ) {}

  /** Registra un metodo de pago del aficionado; el primero (o el que lo pida) queda como predeterminado. */
  async create(fanId: number, dto: CreatePaymentMethodDto, authorization?: string): Promise<PaymentMethodResponseDto> {
    validateId(fanId);
    const now = this.now();
    const input = normalizeCreate(dto, now);
    await this.ensureFan(fanId, authorization);
    const id = await this.repository.transaction(async unitOfWork => {
      const active = await unitOfWork.lockActiveByFan(fanId);
      if (active.length >= MAX_ACTIVE_METHODS_PER_FAN) throw new PaymentMethodLimitReachedError(MAX_ACTIVE_METHODS_PER_FAN);
      if (active.some(method => method.fingerprint === input.fingerprint)) throw new PaymentMethodDuplicateError();
      const makeDefault = dto.isDefault ?? !active.some(method => method.isDefault);
      if (makeDefault) await this.clearDefaults(unitOfWork, active, now);
      return (await unitOfWork.save(this.mapper.toEntity(fanId, input, makeDefault, now))).id;
    });
    return this.readStored(id);
  }

  async findAll(fanId: number, query: PaymentMethodQueryDto, authorization?: string): Promise<PaymentMethodResponseDto[]> {
    validateId(fanId);
    await this.ensureFan(fanId, authorization);
    return this.mapper.toResponseDtoList(await this.repository.findByFan(fanId, query.status), this.now());
  }

  async findOne(fanId: number, id: number, authorization?: string): Promise<PaymentMethodResponseDto> {
    validateId(fanId);
    validateId(id);
    await this.ensureFan(fanId, authorization);
    return this.mapper.toResponseDto(await this.loadOwned(fanId, id), this.now());
  }

  /** Actualiza solo datos que no definen la identidad del metodo; un metodo desactivado no se modifica. */
  async update(
    fanId: number, id: number, dto: UpdatePaymentMethodDto, authorization?: string,
  ): Promise<PaymentMethodResponseDto> {
    validateId(fanId);
    validateId(id);
    if (!hasUpdateFields(dto)) throw new PaymentMethodInputInvalidError('Debe enviar al menos un campo para actualizar');
    await this.ensureFan(fanId, authorization);
    const now = this.now();
    await this.repository.transaction(async unitOfWork => {
      const found = await unitOfWork.findForUpdate(id);
      this.assertOwned(found, fanId, id);
      if (found.status !== PaymentMethodStatus.Active) throw new PaymentMethodInactiveError(id);
      const active = await unitOfWork.lockActiveByFan(fanId);
      const method = active.find(item => item.id === id);
      if (!method) throw new PaymentMethodConcurrentChangeError();
      const changes = normalizeUpdate(method, dto, now);
      if (changes.isDefault === true) {
        await this.clearDefaults(unitOfWork, active.filter(item => item.id !== id), now);
      }
      await unitOfWork.save(this.mapper.mergeEntity(method, changes, now));
    });
    return this.readStored(id);
  }

  /**
   * "Eliminar" desactiva el metodo: la fila se conserva para no perder las operaciones realizadas
   * con el, deja de ser predeterminado y ya no puede usarse.
   */
  async remove(fanId: number, id: number, authorization?: string): Promise<{ message: string }> {
    validateId(fanId);
    validateId(id);
    await this.ensureFan(fanId, authorization);
    const now = this.now();
    await this.repository.transaction(async unitOfWork => {
      const method = await unitOfWork.findForUpdate(id);
      this.assertOwned(method, fanId, id);
      if (method.status !== PaymentMethodStatus.Active) throw new PaymentMethodInactiveError(id);
      method.status = PaymentMethodStatus.Inactive;
      method.isDefault = false;
      method.deactivatedAt = now;
      method.updatedAt = now;
      await unitOfWork.save(method);
    });
    return {
      message: `Metodo de pago ${id} desactivado correctamente; las operaciones realizadas con el se conservan`,
    };
  }

  /**
   * Punto de integracion para cualquier operacion de pago: acepta el metodo solo si pertenece al
   * aficionado, esta activo y, en tarjetas, no esta vencido. No consulta ms_security: el modulo que
   * registra la operacion es quien identifica al aficionado.
   */
  async assertUsable(fanId: number, paymentMethodId: number): Promise<PaymentMethodResponseDto> {
    validateId(fanId);
    validateId(paymentMethodId);
    const now = this.now();
    const method = await this.loadOwned(fanId, paymentMethodId);
    if (method.status !== PaymentMethodStatus.Active) throw new PaymentMethodInactiveError(paymentMethodId);
    if (isMethodExpired(method, now)) throw new PaymentMethodExpiredError(paymentMethodId);
    return this.mapper.toResponseDto(method, now);
  }

  async findUsableForOwner(fanId: number): Promise<PaymentMethodResponseDto[]> {
    validateId(fanId);
    const now = this.now();
    const methods = await this.repository.findByFan(fanId, PaymentMethodStatus.Active);
    return methods.filter(method => !isMethodExpired(method, now))
      .map(method => this.mapper.toResponseDto(method, now));
  }

  protected now(): Date {
    return new Date();
  }

  private async ensureFan(fanId: number, authorization?: string): Promise<void> {
    if (!await this.registry.isRegistered(fanId, authorization)) throw new PaymentMethodFanNotRegisteredError(fanId);
  }

  private assertOwned(method: PaymentMethod | null, fanId: number, id: number): asserts method is PaymentMethod {
    if (!method) throw new PaymentMethodNotFoundError(id);
    if (method.fanId !== fanId) throw new PaymentMethodNotOwnedError(id, fanId);
  }

  private async loadOwned(fanId: number, id: number): Promise<PaymentMethod> {
    const method = await this.repository.findById(id);
    this.assertOwned(method, fanId, id);
    return method;
  }

  private async clearDefaults(
    unitOfWork: { save(entity: PaymentMethod): Promise<PaymentMethod> },
    methods: PaymentMethod[],
    now: Date,
  ): Promise<void> {
    for (const method of methods.filter(item => item.isDefault)) {
      method.isDefault = false;
      method.updatedAt = now;
      await unitOfWork.save(method);
    }
  }

  /** La respuesta se lee de la base despues de confirmar la transaccion. */
  private async readStored(id: number): Promise<PaymentMethodResponseDto> {
    const stored = await this.repository.findById(id);
    if (!stored) throw new PaymentMethodNotFoundError(id);
    return this.mapper.toResponseDto(stored, this.now());
  }
}
