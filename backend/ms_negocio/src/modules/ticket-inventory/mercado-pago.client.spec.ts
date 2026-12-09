import { createHmac } from 'node:crypto';
import { jest } from '@jest/globals';
import { MercadoPagoClient } from './mercado-pago.client';

const invoice = 'SM-' + 'a'.repeat(32);
const collectorId = '42';
const secret = 'unit-test-webhook-secret';
const paymentId = '123456789';
const requestId = 'request-1';
const timestamp = '1797206400';
const digest = createHmac('sha256', secret)
  .update('id:123456789;request-id:request-1;ts:1797206400;').digest('hex');
const callback = { paymentId, requestId, signature: 'ts=' + timestamp + ',v1=' + digest,
  body: { type: 'payment', data: { id: paymentId }, status: 'approved' } };
const payment = { id: Number(paymentId), collector_id: 42, external_reference: invoice, live_mode: false,
  currency_id: 'COP', transaction_amount: 25000, payment_type_id: 'bank_transfer',
  payment_method_id: 'pse', status: 'approved', order: { id: '987' } };

function fixture() {
  const client = new MercadoPagoClient();
  jest.spyOn(client, 'configuration').mockReturnValue({
    collectorId, secret, token: 'unit-test-token', returnUrl: 'https://local.example/return',
  });
  return client;
}

afterEach(() => jest.restoreAllMocks());

it('creates a COP preference for the persisted items and returns only the sandbox URL', async () => {
  const client = fixture();
  const request = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({
    id: 'pref-42', collector_id: 42, external_reference: invoice,
    sandbox_init_point: 'https://sandbox.mercadopago.com/checkout?pref_id=pref-42',
  }));
  const expiresAt = new Date('2026-12-08T23:00:00Z');
  await expect(client.createPreference(invoice, [{ id: '7', title: 'Entrada', quantity: 2, unit_price: 12500 }],
    'card', expiresAt)).resolves.toMatchObject({ preferenceId: 'pref-42' });
  expect(request.mock.calls[0][0]).toBe('https://api.mercadopago.com/checkout/preferences');
  expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toMatchObject({
    items: [{ id: '7', quantity: 2, unit_price: 12500, currency_id: 'COP' }],
    external_reference: invoice, expires: true, expiration_date_to: expiresAt.toISOString(),
    payment_methods: { excluded_payment_types: expect.arrayContaining([{ id: 'bank_transfer' }]) },
  });
});

it('rejects unsigned or mismatched notifications before reading from Mercado Pago', async () => {
  const client = fixture();
  const request = jest.spyOn(globalThis, 'fetch');
  await expect(client.verify({ ...callback, paymentId: '567' })).rejects.toMatchObject({ status: 403 });
  await expect(client.verify({ ...callback, body: { type: 'payment', data: { id: '567' } } }))
    .rejects.toMatchObject({ status: 400 });
  expect(request).not.toHaveBeenCalled();
});

it('uses provider state instead of the webhook body and corroborates the approved preference', async () => {
  const client = fixture();
  const request = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ ...payment, status: 'pending' }))
    .mockResolvedValueOnce(Response.json(payment))
    .mockResolvedValueOnce(Response.json({ id: 987, collector: { id: 42 },
      external_reference: invoice, preference_id: 'pref-42' }));
  await expect(client.verify(callback)).resolves.toMatchObject({ status: 'PENDING' });
  await expect(client.verify(callback)).resolves.toMatchObject({
    status: 'APPROVED', preferenceId: 'pref-42', amount: '25000', reference: 'MP-123456789', channel: 'pse',
  });
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    'https://api.mercadopago.com/v1/payments/123456789',
    'https://api.mercadopago.com/v1/payments/123456789',
    'https://api.mercadopago.com/merchant_orders/987',
  ]);
});

it.each([{ live_mode: true }, { collector_id: 99 }, { currency_id: 'USD' },
  { payment_method_id: 'pix' }, { transaction_amount: 25000.2 }])(
  'rejects payments outside the expected test context %o', async modification => {
    const client = fixture();
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ ...payment, ...modification }));
    await expect(client.verify(callback)).rejects.toMatchObject({ status: 400 });
  },
);

it('creates a local checkout without return URLs or webhook configuration', async () => {
  jest.replaceProperty(process, 'env', {
    MERCADO_PAGO_TEST_MODE: 'true', MERCADO_PAGO_ACCESS_TOKEN: 'unit-test', MERCADO_PAGO_COLLECTOR_ID: '42',
  });
  const client = new MercadoPagoClient();
  const request = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({
    id: 'pref-42', collector_id: 42, external_reference: invoice,
    sandbox_init_point: 'https://sandbox.mercadopago.com/checkout?pref_id=pref-42',
  }));
  await client.createPreference(invoice, [{ id: '7', title: 'Entrada', quantity: 1, unit_price: 25000 }], 'card', new Date());
  const body = JSON.parse(String(request.mock.calls[0][1]?.body));
  expect(body).not.toHaveProperty('back_urls');
  expect(body).not.toHaveProperty('notification_url');
  await expect(client.verify(callback)).rejects.toMatchObject({ status: 403 });
  expect(request).toHaveBeenCalledTimes(1);
});

it('searches by stored external reference and collector, ignoring unrelated references', async () => {
  const client = fixture();
  const request = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ results: [
    { id: 3, external_reference: invoice, status: 'pending' },
    { id: 1, external_reference: 'other', status: 'approved' },
    { id: 2, external_reference: invoice, status: 'approved' },
  ] }));
  await expect(client.searchPayments(invoice)).resolves.toEqual([
    { id: '2', approved: true }, { id: '3', approved: false },
  ]);
  const url = new URL(String(request.mock.calls[0][0]));
  expect(url.pathname).toBe('/v1/payments/search');
  expect(url.searchParams.get('external_reference')).toBe(invoice);
  expect(url.searchParams.get('collector.id')).toBe('42');
});
