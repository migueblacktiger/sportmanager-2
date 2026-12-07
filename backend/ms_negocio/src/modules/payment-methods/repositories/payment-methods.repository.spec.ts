import { DataSource, QueryFailedError } from 'typeorm';
import {
  PaymentMethodConcurrentChangeError, PaymentMethodDuplicateError,
} from '../payment-methods.errors';
import { PaymentMethodsRepository } from './payment-methods.repository';

const failure = (code: string, message = code) => new QueryFailedError(
  'INSERT', [], Object.assign(new Error(message), { code }),
);

describe('PaymentMethodsRepository', () => {
  const repositoryFor = (error: unknown) => new PaymentMethodsRepository({
    transaction: jest.fn().mockRejectedValue(error),
  } as unknown as DataSource);

  it('translates a duplicated active fingerprint into a conflict', async () => {
    const error = failure('ER_DUP_ENTRY', "Duplicate entry for key 'payment_methods.UQ_payment_methods_fan_active_fingerprint'");
    await expect(repositoryFor(error).transaction(async () => 1)).rejects.toBeInstanceOf(PaymentMethodDuplicateError);
  });

  it('treats other races (default flag, deadlocks) as a retryable conflict', async () => {
    const dup = failure('ER_DUP_ENTRY', "Duplicate entry for key 'payment_methods.UQ_payment_methods_fan_default'");
    await expect(repositoryFor(dup).transaction(async () => 1)).rejects.toBeInstanceOf(PaymentMethodConcurrentChangeError);
    await expect(repositoryFor(failure('ER_LOCK_DEADLOCK')).transaction(async () => 1))
      .rejects.toBeInstanceOf(PaymentMethodConcurrentChangeError);
  });

  it('does not hide unrelated database errors', async () => {
    const error = failure('ER_NO_SUCH_TABLE');
    await expect(repositoryFor(error).transaction(async () => 1)).rejects.toEqual(error);
  });
});
