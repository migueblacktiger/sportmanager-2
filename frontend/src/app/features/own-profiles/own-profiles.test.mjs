import '@angular/compiler';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { HttpClient, HttpErrorResponse, HttpRequest } from '@angular/common/http';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { build } from 'esbuild';
import { firstValueFrom, of, Subject, throwError } from 'rxjs';

const directory = await mkdtemp(new URL('./.own-profiles-test-', import.meta.url));
const output = `${directory}/feature.mjs`;

try {
  await build({
    stdin: {
      contents: `export { AppComponent } from './src/app/app.component';
        export { OwnProfilesComponent } from './src/app/features/own-profiles/own-profiles.component';
        export { OwnProfilesApiService } from './src/app/features/own-profiles/own-profiles-api.service';
        export { negocioAuthInterceptor } from './src/app/negocio-auth.interceptor';
        export { AuthSessionState } from './src/app/auth-session-state.service';`,
      resolveDir: process.cwd(), loader: 'ts',
    },
    bundle: true, packages: 'external', platform: 'node', format: 'esm', outfile: output, tsconfig: 'tsconfig.json',
  });
  const { AppComponent, OwnProfilesComponent, OwnProfilesApiService, negocioAuthInterceptor, AuthSessionState } =
    await import(pathToFileURL(output));

  const player = { id: 4, name: 'Ana', identification: null, description: null, active: true };
  const empty = { hincha: false, jugador: null };

  function fixture(initial = empty) {
    const calls = [];
    let profiles = initial;
    const api = {
      get: () => of(profiles),
      complete: body => {
        calls.push(body);
        profiles = { hincha: profiles.hincha || Boolean(body.hincha), jugador: profiles.jugador ?? (body.jugador ? player : null) };
        return of(profiles);
      },
      errorMessage: error => OwnProfilesApiService.prototype.errorMessage(error),
    };
    const injector = createEnvironmentInjector([FormBuilder, { provide: OwnProfilesApiService, useValue: api }]);
    const component = runInInjectionContext(injector, () => new OwnProfilesComponent());
    return { component, calls, api, destroy: () => injector.destroy() };
  }

  test('registration starts one session and opens the owned profiles page with the token already stored', () => {
    const storage = new Map();
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { setItem: (key, value) => storage.set(key, value) } });
    try {
      const component = Object.create(AppComponent.prototype);
      const visited = [];
      const session = { token: 'test-token', user: { name: 'Ana' }, roles: [] };
      component.nav = page => visited.push([page, storage.get('sportmanager.token'), component.session]);
      component.showToast = () => {};
      component.loadNotifications = () => {};
      component.loadMyProfilePhoto = () => {};
      component.onRegistrationSuccess(session);
      assert.deepEqual(visited, [['own-profiles', 'test-token', session]]);
      component.startSession(session, 'Bienvenida');
      assert.deepEqual(visited[1], ['dashboard', 'test-token', session]);
    } finally {
      if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
      else delete globalThis.localStorage;
    }
  });

  for (const [hincha, jugador] of [[true, false], [false, true], [true, true]]) {
    test(`saves the selected profiles only (Hincha: ${hincha}, Jugador: ${jugador})`, () => {
      const f = fixture();
      try {
        f.component.ngOnInit();
        f.component.form.patchValue({ hincha, jugador, player: { name: jugador ? '  Ana  ' : '' } });
        f.component.save();
        const expected = {};
        if (hincha) expected.hincha = true;
        if (jugador) expected.jugador = { name: 'Ana', identification: null, description: null };
        assert.deepEqual(f.calls, [expected]);
        assert.deepEqual(f.component.profiles, { hincha, jugador: jugador ? player : null });
        assert.match(f.component.success, /Completaste/);
        f.component.save();
        assert.equal(f.calls.length, 1);
      } finally { f.destroy(); }
    });
  }

  test('the profiles page requires a session and can be reopened after sign-in', () => {
    const component = Object.create(AppComponent.prototype);
    component.page = 'home';
    component.session = null;
    component.showToast = () => {};
    component.nav('own-profiles');
    assert.equal(component.page, 'login');
    component.session = { user: { name: 'Ana' }, roles: [] };
    component.nav('own-profiles');
    assert.equal(component.page, 'own-profiles');
  });

  for (const initial of [{ hincha: true, jugador: null }, { hincha: false, jugador: player }]) {
    test(`resuming adds only the missing profile after ${initial.hincha ? 'Hincha' : 'Jugador'}`, () => {
      const f = fixture(initial);
      try {
        f.component.ngOnInit();
        f.component.form.patchValue({ hincha: true, jugador: true, player: { name: 'Ana', identification: '  DOC  ' } });
        f.component.save();
        assert.deepEqual(f.calls, [initial.hincha
          ? { jugador: { name: 'Ana', identification: 'DOC', description: null } } : { hincha: true }]);
        assert.deepEqual(f.component.profiles, { hincha: true, jugador: player });
      } finally { f.destroy(); }
    });
  }

  test('retains the entered data on a failed PUT and retries without creating an account', () => {
    const f = fixture();
    try {
      f.component.ngOnInit();
      const complete = f.api.complete;
      const inFlight = new Subject();
      f.api.complete = body => { f.calls.push(body); return inFlight; };
      f.component.form.patchValue({ hincha: true, jugador: true, player: { name: 'Ana' } });
      f.component.save();
      f.component.save();
      assert.equal(f.calls.length, 1);
      inFlight.error(new HttpErrorResponse({ status: 503 }));
      assert.match(f.component.error, /no está disponible/);
      assert.equal(f.component.form.controls.player.controls.name.value, 'Ana');
      f.api.complete = complete;
      f.component.save();
      assert.deepEqual(f.calls[0], f.calls[1]);
      assert.equal(f.component.error, '');
      assert.deepEqual(f.component.profiles, { hincha: true, jugador: player });
    } finally { f.destroy(); }
  });

  test('requires a player name and validates the description by UTF-8 bytes only when Jugador is selected', () => {
    const f = fixture();
    try {
      f.component.ngOnInit();
      f.component.form.patchValue({ jugador: true, player: { name: '   ' } });
      f.component.save();
      assert.equal(f.component.playerFields.name.touched, true);
      f.component.form.patchValue({ player: { name: 'Ana', description: '🏆'.repeat(16384) } });
      f.component.save();
      assert.equal(f.component.playerFields.description.hasError('byteLength'), true);
      assert.equal(f.calls.length, 0);
    } finally { f.destroy(); }
  });

  test('retries a failed initial query separately from saving profiles', () => {
    const f = fixture();
    try {
      const get = f.api.get;
      f.api.get = () => throwError(() => new HttpErrorResponse({ status: 403 }));
      f.component.ngOnInit();
      assert.match(f.component.error, /no tiene permiso/);
      assert.equal(f.component.profiles, null);
      f.api.get = get;
      f.component.load();
      assert.deepEqual(f.component.profiles, empty);
      assert.equal(f.component.error, '');
      assert.equal(f.calls.length, 0);
    } finally { f.destroy(); }
  });

  test('ignores a late result after the authenticated view is destroyed', () => {
    const f = fixture();
    const inFlight = new Subject();
    f.api.get = () => inFlight;
    f.component.ngOnInit();
    f.destroy();
    inFlight.next({ hincha: true, jugador: player });
    assert.equal(f.component.profiles, null);
  });

  test('GET and PUT use the session interceptor and the fixed own profiles URL', async () => {
    const calls = [];
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => 'test-token' } });
    const request = (method, url, body) => runInInjectionContext(injector, () => negocioAuthInterceptor(
      new HttpRequest(method, url, body), req => {
        calls.push([req.method, req.url, req.body, req.headers.get('Authorization')]);
        return of(empty);
      },
    ));
    const injector = createEnvironmentInjector([AuthSessionState, { provide: HttpClient, useValue: {
      get: url => request('GET', url, null), put: (url, body) => request('PUT', url, body),
    } }]);
    try {
      const api = runInInjectionContext(injector, () => new OwnProfilesApiService());
      await firstValueFrom(api.get());
      await firstValueFrom(api.complete({ hincha: true }));
      const url = 'http://localhost:3001/negocio/me/profiles';
      assert.deepEqual(calls, [['GET', url, null, 'Bearer test-token'], ['PUT', url, { hincha: true }, 'Bearer test-token']]);
    } finally {
      injector.destroy();
      if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
      else delete globalThis.localStorage;
    }
  });

  for (const [status, message] of [[400, /Revisa/], [401, /Inicia sesión/], [403, /permiso/], [409, /identificación/], [503, /más tarde/]]) {
    test(`shows a clear message for HTTP ${status}`, () => {
      assert.match(OwnProfilesApiService.prototype.errorMessage(new HttpErrorResponse({ status })), message);
    });
  }
} finally {
  await rm(directory, { recursive: true, force: true });
}
