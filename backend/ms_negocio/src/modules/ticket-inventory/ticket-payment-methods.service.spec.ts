import { jest } from '@jest/globals';
import { PaymentMethodNotOwnedError } from '../payment-methods/payment-methods.errors';
import type { PaymentMethodsService } from '../payment-methods/payment-methods.service';
import { TicketPaymentMethodsService } from './ticket-payment-methods.service';

it('lists only usable registered methods that Checkout Pro supports', async () => {
  const findUsableForOwner = jest.fn(async () => [
    { id: 1, type: 'credit_card', displayName: 'Visa •••• 1234' },
    { id: 2, type: 'bank_account', alias: 'Mi banco' },
    { id: 3, type: 'digital_wallet' },
  ]);
  const service = new TicketPaymentMethodsService({ findUsableForOwner } as unknown as PaymentMethodsService);
  await expect(service.list('25')).resolves.toEqual([
    { id: 1, label: 'Visa •••• 1234', channel: 'card' }, { id: 2, label: 'Mi banco', channel: 'pse' },
  ]);
  expect(findUsableForOwner).toHaveBeenCalledWith(25);
  await expect(service.list('9007199254740993')).resolves.toEqual([]);
  expect(findUsableForOwner).toHaveBeenCalledTimes(1);
});

it('reuses owner validation and rejects an incompatible channel or an out-of-range wallet owner', async () => {
  const assertUsable = jest.fn(async () => ({ type: 'bank_account' }));
  const service = new TicketPaymentMethodsService({ assertUsable } as unknown as PaymentMethodsService);
  await expect(service.authorize('25', 4, 'card')).rejects.toMatchObject({ status: 409 });
  await expect(service.authorize('25', 4, 'pse')).resolves.toBeUndefined();
  assertUsable.mockRejectedValueOnce(new PaymentMethodNotOwnedError(4, 25));
  await expect(service.authorize('25', 4, 'pse')).rejects.toMatchObject({ status: 403 });
  await expect(service.authorize('9007199254740993', 4, 'pse')).rejects.toMatchObject({ status: 409 });
  expect(assertUsable.mock.calls).toEqual([[25, 4], [25, 4], [25, 4]]);
});
