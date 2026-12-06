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

const directory = await mkdtemp(new URL('./.venue-localities-test-', import.meta.url));
try {
  await build({
    stdin: {
      contents: `export { VenueLocalitiesManagementComponent } from './src/app/features/venue-localities/venue-localities-management.component';
        export { VenueLocalitiesApiService } from './src/app/features/venue-localities/venue-localities-api.service';`,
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
  const { VenueLocalitiesManagementComponent, VenueLocalitiesApiService } =
    await import(pathToFileURL(`${directory}/feature.mjs`));

  const venues = [
    { id: 1, name: 'Estadio Central', active: true },
    { id: 2, name: 'Coliseo', active: false },
  ];
  const localities = [
    { id: 11, venueId: 1, name: 'Norte', description: 'Gradería norte', active: true },
    { id: 12, venueId: 1, name: 'VIP', description: null, active: false },
  ];

  function fixture() {
    const calls = [];
    const api = {
      venues: () => { calls.push(['venues']); return of(venues); },
      findAll: venueId => { calls.push(['list', venueId]); return of(localities.filter(item => item.venueId === venueId)); },
      findOne: (venueId, localityId) => {
        calls.push(['detail', venueId, localityId]);
        return of(localities.find(item => item.id === localityId && item.venueId === venueId));
      },
      create: (venueId, body) => { calls.push(['create', venueId, body]); return of({ id: 13, venueId, ...body }); },
      update: (venueId, localityId, body) => {
        calls.push(['patch', venueId, localityId, body]);
        return of({ ...localities.find(item => item.id === localityId), ...body });
      },
      remove: (venueId, localityId) => {
        calls.push(['delete', venueId, localityId]);
        return of({ message: 'Eliminada' });
      },
      errorMessage: error => `HTTP ${error.status}`,
    };
    const injector = createEnvironmentInjector([
      { provide: VenueLocalitiesApiService, useValue: api },
    ]);
    const component = runInInjectionContext(
      injector,
      () => new VenueLocalitiesManagementComponent(),
    );
    component.editor = {
      nativeElement: {
        close() { calls.push(['close']); },
        showModal() { calls.push(['show']); },
      },
    };
    return { component, api, calls, destroy: () => injector.destroy() };
  }

  test('uses the venue-locality endpoints and configured negocio base', () => {
    const calls = [];
    const http = Object.fromEntries(['get', 'post', 'patch', 'delete'].map(method => [
      method,
      (...args) => { calls.push([method, ...args]); return of([]); },
    ]));
    const injector = createEnvironmentInjector([{ provide: HttpClient, useValue: http }]);
    try {
      const api = runInInjectionContext(injector, () => new VenueLocalitiesApiService());
      const body = { name: 'Norte', description: null };
      api.venues(); api.findAll(4); api.findOne(4, 9); api.create(4, body);
      api.update(4, 9, { active: false }); api.remove(4, 9);
      const base = 'http://localhost:3001/negocio/venues';
      assert.deepEqual(calls, [
        ['get', base],
        ['get', `${base}/4/localities`],
        ['get', `${base}/4/localities/9`],
        ['post', `${base}/4/localities`, body],
        ['patch', `${base}/4/localities/9`, { active: false }],
        ['delete', `${base}/4/localities/9`],
      ]);
    } finally { injector.destroy(); }
  });

  test('loads venues and scopes locality listing to the selected venue', async () => {
    const f = fixture();
    try {
      await f.component.loadVenues();
      assert.equal(f.component.selectedVenueId, 1);
      assert.deepEqual(f.component.localities, localities);
      assert.deepEqual(f.calls, [['venues'], ['list', 1]]);

      f.component.selectedVenueId = 2;
      await f.component.onVenueChange();
      assert.deepEqual(f.calls.at(-1), ['list', 2]);
      assert.deepEqual(f.component.localities, []);
    } finally { f.destroy(); }
  });

  test('validates required name and the 180 character limit', () => {
    const f = fixture();
    try {
      f.component.form = { name: ' Norte ', description: '', active: true };
      assert.equal(f.component.validFields, true);
      f.component.form.name = '  ';
      assert.match(f.component.validationMessage, /nombre/);
      f.component.form.name = 'x'.repeat(181);
      assert.match(f.component.validationMessage, /180/);
    } finally { f.destroy(); }
  });

  test('creates a locality for the selected venue and refreshes its list', async () => {
    const f = fixture();
    try {
      f.component.selectedVenueId = 1;
      f.component.form = { name: ' Norte VIP ', description: ' Gradería ', active: true };
      await f.component.save();
      assert.deepEqual(f.calls[0], ['create', 1, {
        name: 'Norte VIP',
        description: 'Gradería',
      }]);
      assert.ok(f.calls.some(call => call[0] === 'list' && call[1] === 1));
      assert.equal(f.component.message, 'Localidad creada correctamente.');
    } finally { f.destroy(); }
  });

  test('loads detail before editing and saves name, description, and status', async () => {
    const f = fixture();
    try {
      f.component.selectedVenueId = 1;
      await f.component.openEdit(localities[0]);
      assert.deepEqual(f.calls[0], ['detail', 1, 11]);
      assert.deepEqual(f.component.form, {
        name: 'Norte',
        description: 'Gradería norte',
        active: true,
      });
      f.component.form = { name: 'Norte renovado', description: 'Nueva zona', active: false };
      await f.component.save();
      assert.deepEqual(f.calls.find(call => call[0] === 'patch'), [
        'patch', 1, 11,
        { name: 'Norte renovado', description: 'Nueva zona', active: false },
      ]);
      assert.equal(f.component.message, 'Localidad actualizada correctamente.');
    } finally { f.destroy(); }
  });

  test('does not show success or close the editor after a duplicate-name conflict', async () => {
    const f = fixture();
    try {
      f.component.selectedVenueId = 1;
      f.component.form = { name: 'Norte', description: '', active: true };
      f.api.create = () => throwError(() => new HttpErrorResponse({
        status: 409,
        error: { message: 'Ya existe una localidad con ese nombre en este escenario' },
      }));
      await f.component.save();
      assert.equal(f.component.formError, 'HTTP 409');
      assert.equal(f.component.message, '');
      assert.ok(!f.calls.some(call => call[0] === 'close'));
      assert.equal(f.component.saving, false);
    } finally { f.destroy(); }
  });

  test('activates or deactivates using PATCH and refreshes the selected venue', async () => {
    const f = fixture();
    try {
      f.component.selectedVenueId = 1;
      await f.component.toggleActive(localities[0]);
      assert.deepEqual(f.calls[0], ['patch', 1, 11, { active: false }]);
      assert.ok(f.calls.some(call => call[0] === 'list' && call[1] === 1));
      assert.equal(f.component.message, 'Localidad desactivada correctamente.');
    } finally { f.destroy(); }
  });

  test('requires confirmation before deleting only the locality', async () => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const f = fixture();
    try {
      f.component.selectedVenueId = 1;
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { confirm: () => false },
      });
      await f.component.remove(localities[0]);
      assert.equal(f.calls.length, 0);

      window.confirm = () => true;
      await f.component.remove(localities[0]);
      assert.deepEqual(f.calls[0], ['delete', 1, 11]);
      assert.ok(f.calls.some(call => call[0] === 'list' && call[1] === 1));
      assert.equal(f.component.message, 'Localidad eliminada correctamente.');
    } finally {
      f.destroy();
      if (previous) Object.defineProperty(globalThis, 'window', previous);
      else delete globalThis.window;
    }
  });

  test('maps permission, missing-resource, duplicate, and connectivity errors', () => {
    const injector = createEnvironmentInjector([{ provide: HttpClient, useValue: {} }]);
    try {
      const api = runInInjectionContext(injector, () => new VenueLocalitiesApiService());
      assert.match(api.errorMessage(new HttpErrorResponse({ status: 0 })), /conectar/);
      assert.match(api.errorMessage(new HttpErrorResponse({ status: 403 })), /permiso/);
      assert.match(api.errorMessage(new HttpErrorResponse({
        status: 404,
        error: { message: 'Localidad con id 22 no encontrada' },
      })), /Localidad con id 22 no encontrada/);
      assert.equal(api.errorMessage(new HttpErrorResponse({
        status: 409,
        error: { message: 'Ya existe una localidad con ese nombre en este escenario' },
      })), 'Ya existe una localidad con ese nombre en este escenario');
    } finally { injector.destroy(); }
  });
} finally {
  const workspace = fileURLToPath(new URL('./', import.meta.url));
  if (!resolve(directory).startsWith(workspace + (workspace.endsWith(sep) ? '' : sep))) {
    throw new Error('Unexpected temporary directory');
  }
  await rm(directory, { recursive: true, force: true });
}
