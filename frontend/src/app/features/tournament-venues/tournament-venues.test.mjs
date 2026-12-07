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

const directory = await mkdtemp(new URL('./.tournament-venues-test-', import.meta.url));
try {
  await build({
    stdin: {
      contents: `export { TournamentVenuesManagementComponent } from './src/app/features/tournament-venues/tournament-venues-management.component';
        export { TournamentVenuesApiService } from './src/app/features/tournament-venues/tournament-venues-api.service';`,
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
  const { TournamentVenuesManagementComponent, TournamentVenuesApiService } =
    await import(pathToFileURL(`${directory}/feature.mjs`));

  const tournaments = [{ id: 1, name: 'Copa de prueba' }, { id: 2, name: 'Liga local' }];
  const venues = [
    { id: 10, name: 'Coliseo central', active: true },
    { id: 11, name: 'Cancha norte', active: true },
    { id: 12, name: 'Estadio antiguo', active: false },
  ];
  const assigned = {
    tournamentId: 1,
    venueId: 10,
    tournament: tournaments[0],
    venue: venues[0],
  };

  function fixture() {
    const calls = [];
    let associations = [assigned];
    const api = {
      tournaments: () => { calls.push(['tournaments']); return of(tournaments); },
      venues: () => { calls.push(['venues']); return of(venues); },
      findVenuesByTournament: id => {
        calls.push(['by-tournament', id]);
        return of(associations.filter(association => association.tournamentId === id));
      },
      findTournamentsByVenue: id => {
        calls.push(['by-venue', id]);
        return of(associations.filter(association => association.venueId === id));
      },
      assign: (tournamentId, venueId) => {
        calls.push(['assign', tournamentId, venueId]);
        const association = {
          tournamentId,
          venueId,
          tournament: tournaments.find(tournament => tournament.id === tournamentId),
          venue: venues.find(venue => venue.id === venueId),
        };
        associations = [...associations, association];
        return of(association);
      },
      remove: (tournamentId, venueId) => {
        calls.push(['remove', tournamentId, venueId]);
        associations = associations.filter(association => (
          association.tournamentId !== tournamentId || association.venueId !== venueId
        ));
        return of({ message: 'Retirado' });
      },
      errorMessage: error => `HTTP ${error.status}`,
    };
    const injector = createEnvironmentInjector([
      { provide: TournamentVenuesApiService, useValue: api },
    ]);
    const component = runInInjectionContext(
      injector,
      () => new TournamentVenuesManagementComponent(),
    );
    component.tournaments = tournaments;
    component.venues = venues;
    component.tournamentVenues = [assigned];
    component.venueTournaments = [assigned];
    component.selectedTournamentId = 1;
    component.selectedVenueId = 10;
    component.loaded = true;
    return { component, api, calls, destroy: () => injector.destroy() };
  }

  test('uses the tournament, venue and four existing association endpoints', () => {
    const calls = [];
    const http = Object.fromEntries(['get', 'post', 'delete'].map(method => [
      method,
      (...args) => { calls.push([method, ...args]); return of([]); },
    ]));
    const injector = createEnvironmentInjector([{ provide: HttpClient, useValue: http }]);
    try {
      const api = runInInjectionContext(injector, () => new TournamentVenuesApiService());
      api.tournaments();
      api.venues();
      api.findVenuesByTournament(1);
      api.findTournamentsByVenue(10);
      api.assign(1, 11);
      api.remove(1, 10);
      const base = 'http://localhost:3001/negocio';
      assert.deepEqual(calls, [
        ['get', `${base}/tournaments`],
        ['get', `${base}/venues`],
        ['get', `${base}/tournaments/1/venues`],
        ['get', `${base}/venues/10/tournaments`],
        ['post', `${base}/tournaments/1/venues`, { venueId: 11 }],
        ['delete', `${base}/tournaments/1/venues/10`],
      ]);
    } finally { injector.destroy(); }
  });

  test('shows only active venues that are not already assigned', () => {
    const f = fixture();
    try {
      assert.deepEqual(f.component.availableVenues.map(venue => venue.id), [11]);
    } finally { f.destroy(); }
  });

  test('loads the catalog and both association directions', async () => {
    const f = fixture();
    try {
      f.component.tournaments = [];
      f.component.venues = [];
      f.component.selectedTournamentId = null;
      f.component.selectedVenueId = null;
      f.component.loaded = false;
      await f.component.loadCatalog();
      assert.equal(f.component.selectedTournamentId, 1);
      assert.equal(f.component.selectedVenueId, 10);
      assert.deepEqual(f.component.tournamentVenues, [assigned]);
      assert.deepEqual(f.component.venueTournaments, [assigned]);
      assert.ok(f.calls.some(call => call[0] === 'by-tournament'));
      assert.ok(f.calls.some(call => call[0] === 'by-venue'));
    } finally { f.destroy(); }
  });

  test('assigns a venue and refreshes both lists', async () => {
    const f = fixture();
    try {
      f.component.selectedVenueToAssignId = 11;
      await f.component.assign();
      assert.ok(f.calls.some(call => call[0] === 'assign' && call[1] === 1 && call[2] === 11));
      assert.ok(f.calls.some(call => call[0] === 'by-tournament' && call[1] === 1));
      assert.ok(f.calls.some(call => call[0] === 'by-venue' && call[1] === 11));
      assert.match(f.component.message, /asignó/);
      assert.deepEqual(f.component.availableVenues.map(venue => venue.id), []);
    } finally { f.destroy(); }
  });

  test('does not report success when assignment is rejected as a duplicate', async () => {
    const f = fixture();
    try {
      f.api.assign = () => throwError(() => new HttpErrorResponse({
        status: 409,
        error: { message: 'El escenario ya está asociado a este torneo' },
      }));
      f.component.selectedVenueToAssignId = 10;
      await f.component.assign();
      assert.match(f.component.error, /HTTP 409/);
      assert.equal(f.component.message, '');
      assert.ok(!f.calls.some(call => call[0] === 'by-tournament'));
    } finally { f.destroy(); }
  });

  test('requires confirmation and refreshes both views after removing an association', async () => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const f = fixture();
    try {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { confirm: () => false },
      });
      await f.component.remove(assigned);
      assert.equal(f.calls.length, 0);

      window.confirm = () => true;
      await f.component.remove(assigned);
      assert.ok(f.calls.some(call => call[0] === 'remove' && call[1] === 1 && call[2] === 10));
      assert.ok(f.calls.some(call => call[0] === 'by-tournament'));
      assert.ok(f.calls.some(call => call[0] === 'by-venue'));
      assert.match(f.component.message, /retiró/);
    } finally {
      f.destroy();
      if (previous) Object.defineProperty(globalThis, 'window', previous);
      else delete globalThis.window;
    }
  });

  test('maps missing references, permission, duplicate, scheduled-match and connectivity errors', () => {
    const injector = createEnvironmentInjector([{ provide: HttpClient, useValue: {} }]);
    try {
      const api = runInInjectionContext(injector, () => new TournamentVenuesApiService());
      assert.match(api.errorMessage(new HttpErrorResponse({ status: 0 })), /conectar/);
      assert.match(api.errorMessage(new HttpErrorResponse({ status: 403 })), /permiso/);
      assert.match(api.errorMessage(new HttpErrorResponse({
        status: 404,
        error: { message: 'Torneo con id 15 no encontrado' },
      })), /Torneo con id 15 no encontrado/);
      assert.equal(api.errorMessage(new HttpErrorResponse({
        status: 409,
        error: { message: 'El escenario ya está asociado a este torneo' },
      })), 'El escenario ya está asociado a este torneo');
      assert.equal(api.errorMessage(new HttpErrorResponse({
        status: 409,
        error: { message: 'No se puede retirar porque hay partidos programados del torneo que lo utilizan' },
      })), 'No se puede retirar porque hay partidos programados del torneo que lo utilizan');
    } finally { injector.destroy(); }
  });
} finally {
  const workspace = fileURLToPath(new URL('./', import.meta.url));
  if (!resolve(directory).startsWith(workspace + (workspace.endsWith(sep) ? '' : sep))) {
    throw new Error('Unexpected temporary directory');
  }
  await rm(directory, { recursive: true, force: true });
}
