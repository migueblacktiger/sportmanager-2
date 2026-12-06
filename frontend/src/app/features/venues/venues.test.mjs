import '@angular/compiler';
import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, sep } from 'node:path';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';

const directory = await mkdtemp(new URL('./.venues-test-', import.meta.url));
try {
  await build({
    stdin: {
      contents: `export { VenuesManagementComponent } from './src/app/features/venues/venues-management.component';
        export { VenuesApiService } from './src/app/features/venues/venues-api.service';`,
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    bundle: true,
    packages: 'external',
    platform: 'node',
    format: 'esm',
    outfile: `${directory}/feature.mjs`,
    tsconfig: 'tsconfig.json',
  });
  const { VenuesManagementComponent, VenuesApiService } =
    await import(pathToFileURL(`${directory}/feature.mjs`));

  const venues = [
    { id: 1, name: 'Complejo', address: null, description: null, active: true, parentVenueId: null, parentVenue: null, childVenues: [] },
    { id: 2, name: 'Coliseo', address: null, description: null, active: true, parentVenueId: 1, parentVenue: { id: 1, name: 'Complejo' }, childVenues: [] },
    { id: 3, name: 'Cancha', address: null, description: null, active: true, parentVenueId: 2, parentVenue: { id: 2, name: 'Coliseo' }, childVenues: [] },
    { id: 4, name: 'Cancha auxiliar', address: null, description: null, active: true, parentVenueId: 3, parentVenue: { id: 3, name: 'Cancha' }, childVenues: [] },
    { id: 5, name: 'Estadio', address: null, description: null, active: false, parentVenueId: null, parentVenue: null, childVenues: [] },
  ];

  function fixture() {
    const calls = [];
    const api = {
      findAll: () => { calls.push(['list']); return of(venues); },
      findOne: id => { calls.push(['detail', id]); return of(venues.find(venue => venue.id === id)); },
      create: body => { calls.push(['create', body]); return of({ ...venues[0], ...body }); },
      update: (id, body) => { calls.push(['patch', id, body]); return of({ ...venues[0], id, ...body }); },
      remove: id => { calls.push(['delete', id]); return of({ message: 'Eliminado' }); },
      errorMessage: error => `HTTP ${error.status}`,
    };
    const injector = createEnvironmentInjector([{ provide: VenuesApiService, useValue: api }]);
    const component = runInInjectionContext(injector, () => new VenuesManagementComponent());
    component.editor = { nativeElement: { close() { calls.push(['close']); }, showModal() { calls.push(['show']); } } };
    component.venues = venues;
    component.loaded = true;
    return { component, api, calls, destroy: () => injector.destroy() };
  }

  test('uses only the five venue endpoints with the configured negocio base', () => {
    const calls = [];
    const http = Object.fromEntries(['get', 'post', 'patch', 'delete'].map(method => [
      method,
      (...args) => { calls.push([method, ...args]); return of([]); },
    ]));
    const injector = createEnvironmentInjector([{ provide: HttpClient, useValue: http }]);
    try {
      const api = runInInjectionContext(injector, () => new VenuesApiService());
      const body = { name: 'Coliseo', address: null, description: null, parentVenueId: 1 };
      api.findAll(); api.findOne(2); api.create(body); api.update(2, { active: false }); api.remove(2);
      const base = 'http://localhost:3001/negocio/venues';
      assert.deepEqual(calls, [
        ['get', base],
        ['get', `${base}/2`],
        ['post', base, body],
        ['patch', `${base}/2`, { active: false }],
        ['delete', `${base}/2`],
      ]);
    } finally { injector.destroy(); }
  });

  test('excludes the edited venue and all descendants from parent choices', () => {
    const f = fixture();
    try {
      f.component.editing = venues[1];
      assert.deepEqual(f.component.availableParents.map(venue => venue.id), [1, 5]);
    } finally { f.destroy(); }
  });

  test('validates required names and venue field limits', () => {
    const f = fixture();
    try {
      f.component.form = { name: ' Coliseo ', address: '', description: '', parentVenueId: null };
      assert.equal(f.component.validFields, true);
      for (const [field, value] of [
        ['name', '  '],
        ['name', 'x'.repeat(181)],
        ['address', 'x'.repeat(256)],
        ['description', 'x'.repeat(65536)],
      ]) {
        const previous = f.component.form[field];
        f.component.form[field] = value;
        assert.equal(f.component.validFields, false);
        f.component.form[field] = previous;
      }
    } finally { f.destroy(); }
  });

  test('creates a child scenario and refreshes the list', async () => {
    const f = fixture();
    try {
      f.component.form = {
        name: ' Cancha de tenis ',
        address: ' ',
        description: ' Área cubierta ',
        parentVenueId: 1,
      };
      await f.component.save();
      assert.deepEqual(f.calls[0], ['create', {
        name: 'Cancha de tenis',
        address: null,
        description: 'Área cubierta',
        parentVenueId: 1,
      }]);
      assert.ok(f.calls.some(call => call[0] === 'list'));
      assert.ok(f.component.message);
    } finally { f.destroy(); }
  });

  test('keeps the editor open and does not show success if saving fails', async () => {
    const f = fixture();
    try {
      f.api.create = () => throwError(() => new HttpErrorResponse({
        status: 409,
        error: { message: 'La asignación crearía una relación circular entre escenarios' },
      }));
      f.component.form = { name: 'Cancha', address: '', description: '', parentVenueId: 1 };
      await f.component.save();
      assert.match(f.component.formError, /HTTP 409/);
      assert.equal(f.component.message, '');
      assert.ok(!f.calls.some(call => call[0] === 'close'));
      assert.equal(f.component.saving, false);
    } finally { f.destroy(); }
  });

  test('loads detail before editing and activation uses PATCH then refreshes', async () => {
    const f = fixture();
    try {
      await f.component.openEdit(venues[1]);
      assert.deepEqual(f.calls[0], ['detail', 2]);
      assert.deepEqual(f.component.form, {
        name: 'Coliseo',
        address: '',
        description: '',
        parentVenueId: 1,
      });

      f.calls.length = 0;
      await f.component.toggleActive(venues[1]);
      assert.deepEqual(f.calls[0], ['patch', 2, { active: false }]);
      assert.ok(f.calls.some(call => call[0] === 'list'));
      assert.match(f.component.message, /desactivado/);
    } finally { f.destroy(); }
  });

  test('requires confirmation before deletion and refreshes after success', async () => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const f = fixture();
    try {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { confirm: () => false },
      });
      await f.component.remove(venues[1]);
      assert.equal(f.calls.length, 0);

      window.confirm = () => true;
      await f.component.remove(venues[1]);
      assert.deepEqual(f.calls[0], ['delete', 2]);
      assert.ok(f.calls.some(call => call[0] === 'list'));
      assert.match(f.component.message, /eliminado/);
    } finally {
      f.destroy();
      if (previous) Object.defineProperty(globalThis, 'window', previous);
      else delete globalThis.window;
    }
  });

  test('maps permission, missing parent, circular relation and connectivity errors', () => {
    const injector = createEnvironmentInjector([{ provide: HttpClient, useValue: {} }]);
    try {
      const api = runInInjectionContext(injector, () => new VenuesApiService());
      assert.match(api.errorMessage(new HttpErrorResponse({ status: 0 })), /conectar/);
      assert.match(api.errorMessage(new HttpErrorResponse({ status: 403 })), /permiso/);
      assert.match(api.errorMessage(new HttpErrorResponse({
        status: 404,
        error: { message: 'Escenario padre con id 15 no encontrado' },
      })), /padre seleccionado no existe/);
      assert.equal(api.errorMessage(new HttpErrorResponse({
        status: 409,
        error: { message: 'La asignación crearía una relación circular entre escenarios' },
      })), 'La asignación crearía una relación circular entre escenarios');
    } finally { injector.destroy(); }
  });
} finally {
  const workspace = fileURLToPath(new URL('./', import.meta.url));
  if (!resolve(directory).startsWith(workspace + (workspace.endsWith(sep) ? '' : sep))) {
    throw new Error('Unexpected temporary directory');
  }
  await rm(directory, { recursive: true, force: true });
}
