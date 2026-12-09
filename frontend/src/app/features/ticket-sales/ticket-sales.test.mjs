import '@angular/compiler';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { HttpClient } from '@angular/common/http';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { build } from 'esbuild';
import { of, Subject, throwError } from 'rxjs';

const directory = await mkdtemp(new URL('./.ticket-sales-test-', import.meta.url));
try {
  const output = directory + '/feature.mjs';
  await build({
    stdin: {
      contents: "export { AppComponent } from './src/app/app.component';"
        + "export { TicketSalesComponent } from './src/app/features/ticket-sales/ticket-sales.component';"
        + "export { TicketSalesAdminComponent } from './src/app/features/ticket-sales/ticket-sales-admin.component';"
        + "export { TicketSalesApiService } from './src/app/features/ticket-sales/ticket-sales-api.service';",
      resolveDir: process.cwd(), loader: 'ts',
    },
    bundle: true, packages: 'external', platform: 'node', format: 'esm', outfile: output, tsconfig: 'tsconfig.json',
  });
  const { AppComponent, TicketSalesComponent, TicketSalesAdminComponent, TicketSalesApiService } = await import(pathToFileURL(output));
  const reservation = { reservationId: 8, matchId: 4, status: 'PENDING_PAYMENT',
    expiresAt: new Date(Date.now() + 60000).toISOString(), totalCop: '25000' };
  const status = { reservationId: 8, reservationStatus: 'PENDING_PAYMENT', provider: null,
    channel: null, status: null, reason: null };

  function fixture(overrides = {}) {
    const api = {
      matches: () => of([{ matchId: 4 }]),
      localities: () => of([{ localityId: 5, available: 3 }]),
      listReservations: () => of([reservation]),
      tickets: () => of([]),
      compatibleMethods: () => of([{ id: 12, label: "Cuenta de prueba", channel: "pse" }]),
      payment: () => of(status),
      errorMessage: () => 'Error de solicitud',
      ...overrides,
    };
    const injector = createEnvironmentInjector([{ provide: TicketSalesApiService, useValue: api }]);
    const page = runInInjectionContext(injector, () => new TicketSalesComponent());
    page.sessionKey = 'fan-session';
    return { api, page, close() { page.ngOnDestroy(); injector.destroy(); } };
  }

  test('places ticket administration directly after bets and protects admin navigation', async () => {
    const template = await readFile(new URL('../../app.component.html', import.meta.url), 'utf8');
    const lines = template.split('\n');
    const bets = lines.findIndex(line => line.includes('Administrar apuestas'));
    assert.ok(bets > lines.findIndex(line => line.includes('SEGUIMIENTO Y SERVICIOS')));
    assert.ok(lines[bets + 1].includes("*ngIf=\"isAdmin\"") && lines[bets + 1].includes("nav('ticket-sales-admin')"));
    assert.ok(template.includes("<app-ticket-sales-admin *ngIf=\"page==='ticket-sales-admin' && isAdmin\""));

    const app = Object.create(AppComponent.prototype);
    app.page = 'home';
    app.showToast = () => {};
    app.session = { roles: [{ name: 'Usuario' }] };
    app.nav('ticket-sales-admin');
    assert.equal(app.page, 'home');
    app.session = { roles: [{ name: 'Administrador' }] };
    app.nav('ticket-sales-admin');
    assert.equal(app.page, 'ticket-sales-admin');
  });

  test('uses session routes, the reservation idempotency header and the registered method at checkout', () => {
    const calls = [];
    const injector = createEnvironmentInjector([{ provide: HttpClient, useValue: {
      get: (...args) => { calls.push(['GET', ...args]); return of([]); },
      post: (...args) => { calls.push(['POST', ...args]); return of({}); },
    } }]);
    try {
      const api = runInInjectionContext(injector, () => new TicketSalesApiService());
      api.reserve(4, 5, 2, 'retry-key');
      api.checkout(8, 'pse', 12);
      api.payment(8);
      assert.deepEqual(calls, [
        ['POST', 'http://localhost:3001/negocio/ticket-sales/matches/4/reservations',
          { items: [{ localityId: 5, quantity: 2 }] }, { headers: { 'Idempotency-Key': 'retry-key' } }],
        ['POST', 'http://localhost:3001/negocio/me/ticket-reservations/8/checkout', { channel: 'pse', paymentMethodId: 12 }],
        ['GET', 'http://localhost:3001/negocio/me/ticket-reservations/8/payment'],
      ]);
    } finally { injector.destroy(); }
  });

  test('reuses an uncertain reservation key and blocks simultaneous clicks', () => {
    const calls = [];
    const first = new Subject();
    const f = fixture({ reserve: (...args) => { calls.push(args); return calls.length === 1 ? first : of(reservation); } });
    try {
      f.page.chooseMatch(4);
      f.page.localityId = 5;
      f.page.quantity = 4;
      f.page.reserve();
      assert.equal(calls.length, 0);
      f.page.quantity = 2;
      f.page.reserve();
      f.page.reserve();
      assert.equal(calls.length, 1);
      first.error(new Error('response lost'));
      f.page.reserve();
      assert.equal(calls.length, 2);
      assert.deepEqual(calls[0], calls[1]);
    } finally { f.close(); }
  });

  test('opens only a sandbox checkout and reloads tickets only after a server-confirmed reservation', () => {
    let state = status;
    let checkoutUrl = 'https://example.test/pay';
    let openedChannel;
    let reads = 0;
    const f = fixture({
      payment: () => of(state),
      checkout: (_, channel) => { openedChannel = channel; return of({ checkoutUrl, test: true }); },
      tickets: () => { reads++; return of(reads > 1 ? [{ id: 'issued' }] : []); },
    });
    try {
      f.page.selectReservation(reservation);
      f.page.paymentMethodId = 12;
      f.page.startCheckout();
      assert.equal(openedChannel, 'pse');
      assert.equal(f.page.checkoutUrl, null);
      checkoutUrl = 'https://sandbox.mercadopago.com/checkout?pref_id=test';
      state = { ...status, status: 'READY', provider: 'mercado_pago', channel: 'pse' };
      f.page.startCheckout();
      assert.equal(f.page.checkoutUrl, checkoutUrl);
      assert.equal(f.page.selected.status, 'PENDING_PAYMENT');
      assert.deepEqual(f.page.tickets, []);
      state = { ...state, status: 'APPROVED', reservationStatus: 'CONFIRMED' };
      f.page.onWindowFocus();
      assert.equal(f.page.paymentLabel, 'Compra confirmada');
      assert.equal(f.page.checkoutUrl, null);
      assert.deepEqual(f.page.tickets, [{ id: 'issued' }]);
    } finally { f.close(); }
  });

  test('configures sale, capacity and COP price and loads sold tickets through administrative routes', () => {
    const calls = [];
    const api = {
      tournaments: () => of([{ id: 2 }]), tournamentMatches: () => of([{ id: 4 }]),
      saleSetup: () => of({ enabled: false, venueId: 6, localities: [{ id: 5, name: 'Tribuna', active: true, capacity: 80 }] }),
      inventories: () => of([]), soldTickets: () => of([{ id: 'ticket', userId: '9007199254740993' }]),
      configure: (...args) => { calls.push(args); return of({ capacityLimit: 50, priceCop: '25000' }); },
      updatePhysicalCapacity: (...args) => { calls.push(args); return of({ capacity: 90 }); },
      setSale: (...args) => { calls.push(args); return of({ enabled: args[1] }); },
    };
    const injector = createEnvironmentInjector([{ provide: TicketSalesApiService, useValue: api }]);
    const page = runInInjectionContext(injector, () => new TicketSalesAdminComponent());
    try {
      page.sessionKey = 'admin';
      page.chooseTournament(2);
      page.chooseMatch(4);
      assert.equal(page.sold[0].userId, '9007199254740993');
      const row = page.rows[0];
      row.priceCop = '25000';
      row.capacityLimit = 81;
      page.save(row);
      assert.deepEqual(calls, []);
      row.physicalDraft = 90;
      page.savePhysical(row);
      row.capacityLimit = 50;
      page.save(row);
      page.toggleSale();
      page.toggleSale();
      assert.deepEqual(calls, [[6, 5, 90], [4, 5, 50, '25000'], [4, true], [4, false]]);
      assert.equal(page.setup.enabled, false);
    } finally { page.ngOnDestroy(); injector.destroy(); }
  });

  test('drops an old account payment response after the session changes', () => {
    const pending = new Subject();
    const f = fixture({ payment: () => pending, checkout: () => throwError(() => new Error('Unexpected checkout')) });
    try {
      f.page.selectReservation(reservation);
      f.page.sessionKey = 'another-session';
      pending.next({ ...status, reservationStatus: 'CONFIRMED' });
      assert.equal(f.page.selected, null);
      assert.equal(f.page.payment, null);
      assert.equal(f.page.checkoutUrl, null);
    } finally { f.close(); }
  });
} finally {
  await rm(directory, { recursive: true, force: true });
}
