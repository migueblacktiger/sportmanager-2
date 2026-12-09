import { CreatePaymentMethodDto } from './dto/create-payment-method.dto';
import { PaymentMethod } from './entities/payment-method.entity';
import { FanRegistryClient } from './fan-registry.client';
import { PaymentMethodMapper } from './mappers/payment-method.mapper';
import {
  BankAccountType, CardBrand, MAX_ACTIVE_METHODS_PER_FAN, PaymentMethodStatus, PaymentMethodType,
} from './payment-methods.constants';
import {
  PaymentMethodDuplicateError, PaymentMethodExpiredError, PaymentMethodFanNotRegisteredError,
  PaymentMethodInactiveError, PaymentMethodInputInvalidError, PaymentMethodLimitReachedError,
  PaymentMethodNotFoundError, PaymentMethodNotOwnedError,
} from './payment-methods.errors';
import { PaymentMethodsService } from './payment-methods.service';
import { PaymentMethodsRepository } from './repositories/payment-methods.repository';

const NOW = new Date('2026-12-06T15:00:00.000Z');

function method(overrides: Partial<PaymentMethod> = {}): PaymentMethod {
  return Object.assign(new PaymentMethod(), {
    id: 1, fanId: 8, type: PaymentMethodType.CreditCard, alias: null, holderName: 'Ana Perez',
    brand: CardBrand.Visa, lastDigits: '4242', expirationMonth: 12, expirationYear: 2030,
    bankName: null, accountType: null, walletProvider: null, phoneNumber: null,
    isDefault: false, status: PaymentMethodStatus.Active, fingerprint: 'credit_card|visa|4242',
    deactivatedAt: null, createdAt: NOW, updatedAt: NOW,
  }, overrides);
}

const card: CreatePaymentMethodDto = {
  type: PaymentMethodType.CreditCard, holderName: 'Ana Perez', brand: CardBrand.Visa,
  lastDigits: '4242', expirationMonth: 12, expirationYear: 2030,
};

describe('PaymentMethodsService', () => {
  const unitOfWork = { lockActiveByFan: jest.fn(), findForUpdate: jest.fn(), save: jest.fn() };
  const repository = { transaction: jest.fn(), findById: jest.fn(), findByFan: jest.fn() };
  const registry = { isRegistered: jest.fn() };
  let service: PaymentMethodsService;

  beforeEach(() => {
    jest.resetAllMocks();
    repository.transaction.mockImplementation((work: (tx: typeof unitOfWork) => Promise<unknown>) => work(unitOfWork));
    registry.isRegistered.mockResolvedValue(true);
    unitOfWork.lockActiveByFan.mockResolvedValue([]);
    unitOfWork.save.mockImplementation(async (entity: PaymentMethod) => Object.assign(entity, { id: entity.id ?? 5 }));
    service = new PaymentMethodsService(
      repository as unknown as PaymentMethodsRepository,
      new PaymentMethodMapper(),
      registry as unknown as FanRegistryClient,
    );
    jest.spyOn(service as unknown as { now(): Date }, 'now').mockReturnValue(NOW);
  });

  describe('create', () => {
    it('registers the first method as default and returns the stored row', async () => {
      repository.findById.mockResolvedValue(method({ id: 5, isDefault: true }));
      const result = await service.create(8, card, 'Bearer t');
      expect(registry.isRegistered).toHaveBeenCalledWith(8, 'Bearer t');
      const saved = unitOfWork.save.mock.calls[0][0] as PaymentMethod;
      expect(saved).toMatchObject({ fanId: 8, isDefault: true, status: 'active', fingerprint: 'credit_card|visa|4242' });
      expect(repository.findById).toHaveBeenCalledWith(5);
      expect(result).toMatchObject({ id: 5, displayName: 'visa **** 4242', expired: false, status: 'active' });
    });

    it('keeps the current default unless the new one asks to be the default', async () => {
      const current = method({ id: 1, isDefault: true, fingerprint: 'x' });
      unitOfWork.lockActiveByFan.mockResolvedValue([current]);
      repository.findById.mockResolvedValue(method({ id: 5 }));
      await service.create(8, card, 'Bearer t');
      expect((unitOfWork.save.mock.calls[0][0] as PaymentMethod).isDefault).toBe(false);
      expect(current.isDefault).toBe(true);

      unitOfWork.save.mockClear();
      await service.create(8, { ...card, lastDigits: '1111', isDefault: true }, 'Bearer t');
      expect(current.isDefault).toBe(false);
      expect(unitOfWork.save.mock.calls.map(call => (call[0] as PaymentMethod).isDefault)).toEqual([false, true]);
    });

    it('rejects an unregistered fan without touching the database', async () => {
      registry.isRegistered.mockResolvedValue(false);
      await expect(service.create(8, card, 'Bearer t')).rejects.toBeInstanceOf(PaymentMethodFanNotRegisteredError);
      expect(repository.transaction).not.toHaveBeenCalled();
    });

    it('validates the data by type before asking ms_security', async () => {
      await expect(service.create(8, { type: PaymentMethodType.DigitalWallet, holderName: 'Ana' }, 'Bearer t'))
        .rejects.toBeInstanceOf(PaymentMethodInputInvalidError);
      await expect(service.create(0, card, 'Bearer t')).rejects.toBeInstanceOf(PaymentMethodInputInvalidError);
      expect(registry.isRegistered).not.toHaveBeenCalled();
    });

    it('rejects duplicates among active methods and enforces the limit', async () => {
      unitOfWork.lockActiveByFan.mockResolvedValue([method()]);
      await expect(service.create(8, card, 'Bearer t')).rejects.toBeInstanceOf(PaymentMethodDuplicateError);
      unitOfWork.lockActiveByFan.mockResolvedValue(
        Array.from({ length: MAX_ACTIVE_METHODS_PER_FAN }, (_, i) => method({ id: i + 1, fingerprint: `f${i}` })),
      );
      await expect(service.create(8, card, 'Bearer t')).rejects.toBeInstanceOf(PaymentMethodLimitReachedError);
      expect(unitOfWork.save).not.toHaveBeenCalled();
    });
  });

  describe('queries', () => {
    it('lists the methods of a registered fan with the optional status filter', async () => {
      repository.findByFan.mockResolvedValue([method({ id: 1 }), method({ id: 2, expirationYear: 2020 })]);
      const result = await service.findAll(8, { status: PaymentMethodStatus.Active }, 'Bearer t');
      expect(repository.findByFan).toHaveBeenCalledWith(8, PaymentMethodStatus.Active);
      expect(result.map(item => item.expired)).toEqual([false, true]);
      registry.isRegistered.mockResolvedValue(false);
      await expect(service.findAll(9, {}, 'Bearer t')).rejects.toBeInstanceOf(PaymentMethodFanNotRegisteredError);
    });

    it('returns 404 for a missing method and 403 for a method of another fan', async () => {
      repository.findById.mockResolvedValue(null);
      await expect(service.findOne(8, 1, 'Bearer t')).rejects.toBeInstanceOf(PaymentMethodNotFoundError);
      repository.findById.mockResolvedValue(method({ fanId: 99 }));
      await expect(service.findOne(8, 1, 'Bearer t')).rejects.toBeInstanceOf(PaymentMethodNotOwnedError);
    });
  });

  describe('update', () => {
    it('updates allowed fields and moves the default flag', async () => {
      const target = method({ id: 2, fingerprint: 'b' });
      const other = method({ id: 1, isDefault: true, fingerprint: 'a' });
      unitOfWork.findForUpdate.mockResolvedValue(target);
      unitOfWork.lockActiveByFan.mockResolvedValue([other, target]);
      repository.findById.mockResolvedValue(target);
      await service.update(8, 2, { alias: ' Viajes ', isDefault: true }, 'Bearer t');
      expect(other.isDefault).toBe(false);
      expect(target).toMatchObject({ alias: 'Viajes', isDefault: true, updatedAt: NOW });
      expect(unitOfWork.save.mock.calls.map(call => (call[0] as PaymentMethod).id)).toEqual([1, 2]);
    });

    it('refuses empty updates, foreign, missing and deactivated methods', async () => {
      await expect(service.update(8, 2, {}, 'Bearer t')).rejects.toBeInstanceOf(PaymentMethodInputInvalidError);
      unitOfWork.findForUpdate.mockResolvedValue(null);
      await expect(service.update(8, 2, { alias: 'x' }, 'Bearer t')).rejects.toBeInstanceOf(PaymentMethodNotFoundError);
      unitOfWork.findForUpdate.mockResolvedValue(method({ fanId: 99 }));
      await expect(service.update(8, 2, { alias: 'x' }, 'Bearer t')).rejects.toBeInstanceOf(PaymentMethodNotOwnedError);
      unitOfWork.findForUpdate.mockResolvedValue(method({ status: PaymentMethodStatus.Inactive }));
      await expect(service.update(8, 2, { alias: 'x' }, 'Bearer t')).rejects.toBeInstanceOf(PaymentMethodInactiveError);
      expect(unitOfWork.save).not.toHaveBeenCalled();
    });

    it('rejects fields that do not match the type of the stored method', async () => {
      const bank = method({
        type: PaymentMethodType.BankAccount, brand: null, expirationMonth: null, expirationYear: null,
        bankName: 'Bancolombia', accountType: BankAccountType.Savings,
      });
      unitOfWork.findForUpdate.mockResolvedValue(bank);
      unitOfWork.lockActiveByFan.mockResolvedValue([bank]);
      await expect(service.update(8, 1, { expirationMonth: 3 }, 'Bearer t'))
        .rejects.toBeInstanceOf(PaymentMethodInputInvalidError);
    });
  });

  describe('remove', () => {
    it('deactivates the method instead of deleting it', async () => {
      const target = method({ isDefault: true });
      unitOfWork.findForUpdate.mockResolvedValue(target);
      await expect(service.remove(8, 1, 'Bearer t')).resolves.toEqual({
        message: 'Metodo de pago 1 desactivado correctamente; las operaciones realizadas con el se conservan',
      });
      expect(target).toMatchObject({
        status: PaymentMethodStatus.Inactive, isDefault: false, deactivatedAt: NOW, updatedAt: NOW,
      });
      expect(unitOfWork.save).toHaveBeenCalledWith(target);
    });

    it('refuses foreign, missing and already deactivated methods', async () => {
      unitOfWork.findForUpdate.mockResolvedValue(null);
      await expect(service.remove(8, 1, 'Bearer t')).rejects.toBeInstanceOf(PaymentMethodNotFoundError);
      unitOfWork.findForUpdate.mockResolvedValue(method({ fanId: 99 }));
      await expect(service.remove(8, 1, 'Bearer t')).rejects.toBeInstanceOf(PaymentMethodNotOwnedError);
      unitOfWork.findForUpdate.mockResolvedValue(method({ status: PaymentMethodStatus.Inactive }));
      await expect(service.remove(8, 1, 'Bearer t')).rejects.toBeInstanceOf(PaymentMethodInactiveError);
      expect(unitOfWork.save).not.toHaveBeenCalled();
    });
  });

  describe('assertUsable', () => {
    it('accepts an active, valid method of the fan', async () => {
      repository.findById.mockResolvedValue(method());
      await expect(service.assertUsable(8, 1)).resolves.toMatchObject({ id: 1, fanId: 8 });
      expect(registry.isRegistered).not.toHaveBeenCalled();
    });

    it('never allows a method that belongs to another fan, is deactivated or expired', async () => {
      repository.findById.mockResolvedValue(method({ fanId: 99 }));
      await expect(service.assertUsable(8, 1)).rejects.toBeInstanceOf(PaymentMethodNotOwnedError);
      repository.findById.mockResolvedValue(method({ status: PaymentMethodStatus.Inactive }));
      await expect(service.assertUsable(8, 1)).rejects.toBeInstanceOf(PaymentMethodInactiveError);
      repository.findById.mockResolvedValue(method({ expirationMonth: 1, expirationYear: 2024 }));
      await expect(service.assertUsable(8, 1)).rejects.toBeInstanceOf(PaymentMethodExpiredError);
      repository.findById.mockResolvedValue(null);
      await expect(service.assertUsable(8, 1)).rejects.toBeInstanceOf(PaymentMethodNotFoundError);
    });
  });
});
