import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PaymentMethod } from './entities/payment-method.entity';
import { FanRegistryClient } from './fan-registry.client';
import { PaymentMethodMapper } from './mappers/payment-method.mapper';
import { PaymentMethodsController } from './payment-methods.controller';
import { PaymentMethodsService } from './payment-methods.service';
import { PaymentMethodsRepository } from './repositories/payment-methods.repository';

/**
 * Flujo HTTP real (ValidationPipe, filtro, controller y service) sobre un repositorio en memoria que
 * copia las filas como lo hace una base de datos.
 */
describe('payment methods over HTTP', () => {
  const registeredFans = new Set([8, 9]);
  let rows: PaymentMethod[];
  let app: INestApplication;
  let base: string;

  const clone = (row: PaymentMethod): PaymentMethod => Object.assign(new PaymentMethod(), row);
  const call = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() as any };
  };
  const visa = { type: 'credit_card', holderName: 'Ana Perez', brand: 'visa', lastDigits: '4242', expirationMonth: 12, expirationYear: 2099 };
  const nequi = { type: 'digital_wallet', holderName: 'Ana Perez', walletProvider: 'Nequi', phoneNumber: '3001234567' };

  beforeAll(async () => {
    const unitOfWork = {
      lockActiveByFan: async (fanId: number) => rows.filter(r => r.fanId === fanId && r.status === 'active').map(clone),
      findForUpdate: async (id: number) => { const r = rows.find(x => x.id === id); return r ? clone(r) : null; },
      save: async (entity: PaymentMethod) => {
        const saved = clone(entity);
        if (!saved.id) saved.id = rows.length + 1;
        const index = rows.findIndex(r => r.id === saved.id);
        if (index >= 0) rows[index] = saved; else rows.push(saved);
        return clone(saved);
      },
    };
    const repository = {
      transaction: (work: (tx: typeof unitOfWork) => Promise<unknown>) => work(unitOfWork),
      findById: async (id: number) => { const r = rows.find(x => x.id === id); return r ? clone(r) : null; },
      findByFan: async (fanId: number, status?: string) => rows
        .filter(r => r.fanId === fanId && (status === undefined || r.status === status))
        .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.id - b.id).map(clone),
    };
    const registry = { isRegistered: async (id: number) => registeredFans.has(id) };
    const moduleRef = await Test.createTestingModule({
      controllers: [PaymentMethodsController],
      providers: [
        PaymentMethodsService, PaymentMethodMapper,
        { provide: PaymentMethodsRepository, useValue: repository },
        { provide: FanRegistryClient, useValue: registry },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('negocio');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0, '127.0.0.1');
    base = `${await app.getUrl()}/negocio/fans`;
  });

  beforeEach(() => { rows = []; });
  afterAll(async () => { await app.close(); });

  it('registers several methods for a fan and lists them with the default first', async () => {
    const first = await call('POST', '/8/payment-methods', visa);
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ id: 1, fanId: 8, isDefault: true, displayName: 'visa **** 4242', status: 'active' });
    const second = await call('POST', '/8/payment-methods', nequi);
    expect(second.body).toMatchObject({ id: 2, isDefault: false, displayName: 'Nequi ****4567' });
    await call('PATCH', '/8/payment-methods/2', { isDefault: true });
    const list = await call('GET', '/8/payment-methods');
    expect(list.status).toBe(200);
    expect(list.body.map((m: { id: number; isDefault: boolean }) => [m.id, m.isDefault])).toEqual([[2, true], [1, false]]);
  });

  it('requires a registered fan', async () => {
    expect((await call('POST', '/77/payment-methods', visa)).status).toBe(404);
    expect((await call('GET', '/77/payment-methods')).status).toBe(404);
    expect(rows).toHaveLength(0);
  });

  it('validates the mandatory data by type and never accepts sensitive data', async () => {
    expect((await call('POST', '/8/payment-methods', { type: 'credit_card', holderName: 'Ana' })).status).toBe(400);
    expect((await call('POST', '/8/payment-methods', { ...nequi, brand: 'visa' })).status).toBe(400);
    expect((await call('POST', '/8/payment-methods', { ...visa, cardNumber: '4242424242424242' })).status).toBe(400);
    expect((await call('POST', '/8/payment-methods', { ...visa, cvv: '123' })).status).toBe(400);
    expect((await call('POST', '/8/payment-methods', { ...visa, expirationYear: 2020 })).status).toBe(400);
    expect(rows).toHaveLength(0);
  });

  it('rejects the same method twice but accepts it again after it is deactivated', async () => {
    await call('POST', '/8/payment-methods', visa);
    expect((await call('POST', '/8/payment-methods', visa)).status).toBe(409);
    expect((await call('DELETE', '/8/payment-methods/1')).status).toBe(200);
    expect((await call('POST', '/8/payment-methods', visa)).status).toBe(201);
  });

  it('never lets a fan use or change a method that belongs to another fan', async () => {
    await call('POST', '/8/payment-methods', visa);
    for (const [verb, body] of [['GET', undefined], ['PATCH', { alias: 'x' }], ['DELETE', undefined]] as const) {
      const response = await call(verb, '/9/payment-methods/1', body);
      expect(response.status).toBe(403);
      expect(response.body.message).toBe('El metodo de pago 1 no pertenece al aficionado 9');
    }
    expect(rows[0]).toMatchObject({ alias: null, status: 'active' });
    expect((await call('GET', '/8/payment-methods/55')).status).toBe(404);
  });

  it('updates data and keeps identity fields immutable', async () => {
    await call('POST', '/8/payment-methods', visa);
    const updated = await call('PATCH', '/8/payment-methods/1', { alias: 'Personal', expirationYear: 2098 });
    expect(updated.body).toMatchObject({ alias: 'Personal', expirationYear: 2098, lastDigits: '4242' });
    expect((await call('PATCH', '/8/payment-methods/1', { lastDigits: '1111' })).status).toBe(400);
    expect((await call('PATCH', '/8/payment-methods/1', {})).status).toBe(400);
    expect((await call('PATCH', '/8/payment-methods/1', { accountType: 'savings' })).status).toBe(400);
  });

  it('deactivates instead of deleting, keeping the row and blocking further changes', async () => {
    await call('POST', '/8/payment-methods', visa);
    const removed = await call('DELETE', '/8/payment-methods/1');
    expect(removed.status).toBe(200);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'inactive', isDefault: false });
    expect(rows[0].deactivatedAt).toBeInstanceOf(Date);
    expect((await call('GET', '/8/payment-methods/1')).body).toMatchObject({ status: 'inactive' });
    expect((await call('GET', '/8/payment-methods?status=active')).body).toEqual([]);
    expect((await call('GET', '/8/payment-methods?status=inactive')).body).toHaveLength(1);
    expect((await call('GET', '/8/payment-methods?status=all')).status).toBe(400);
    expect((await call('PATCH', '/8/payment-methods/1', { alias: 'x' })).status).toBe(409);
    expect((await call('DELETE', '/8/payment-methods/1')).status).toBe(409);
  });
});
