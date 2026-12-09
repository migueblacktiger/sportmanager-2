import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { hasDatabaseCode } from '../../match-management/database-errors';
import { PaymentMethod } from '../entities/payment-method.entity';
import { PaymentMethodStatus } from '../payment-methods.constants';
import { PaymentMethodConcurrentChangeError, PaymentMethodDuplicateError } from '../payment-methods.errors';

export class PaymentMethodUnitOfWork {
  constructor(private readonly manager: EntityManager) {}

  /** Bloquea y devuelve los metodos activos del aficionado (serializa los cambios de su cartera). */
  lockActiveByFan(fanId: number): Promise<PaymentMethod[]> {
    return this.manager.getRepository(PaymentMethod).find({
      where: { fanId, status: PaymentMethodStatus.Active },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
  }

  findForUpdate(id: number): Promise<PaymentMethod | null> {
    return this.manager.getRepository(PaymentMethod).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
  }

  save(entity: PaymentMethod): Promise<PaymentMethod> {
    return this.manager.getRepository(PaymentMethod).save(entity);
  }
}

@Injectable()
export class PaymentMethodsRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async transaction<T>(work: (unitOfWork: PaymentMethodUnitOfWork) => Promise<T>): Promise<T> {
    try {
      return await this.dataSource.transaction(manager => work(new PaymentMethodUnitOfWork(manager)));
    } catch (error: unknown) {
      if (hasDatabaseCode(error, 'ER_DUP_ENTRY')) {
        // El indice unico de huella ya lo cubre el service; un choque aqui es una carrera entre peticiones.
        const message = String((error as { driverError?: { message?: unknown } }).driverError?.message ?? '');
        if (message.includes('UQ_payment_methods_fan_active_fingerprint')) throw new PaymentMethodDuplicateError();
        throw new PaymentMethodConcurrentChangeError();
      }
      if (hasDatabaseCode(error, 'ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT')) {
        throw new PaymentMethodConcurrentChangeError();
      }
      throw error;
    }
  }

  findById(id: number): Promise<PaymentMethod | null> {
    return this.dataSource.getRepository(PaymentMethod).findOneBy({ id });
  }

  /** Predeterminado primero y luego por id; `status` opcional filtra activos o desactivados. */
  findByFan(fanId: number, status?: PaymentMethodStatus): Promise<PaymentMethod[]> {
    return this.dataSource.getRepository(PaymentMethod).find({
      where: status === undefined ? { fanId } : { fanId, status },
      order: { isDefault: 'DESC', id: 'ASC' },
    });
  }
}
