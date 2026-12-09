import '@angular/compiler';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { build } from 'esbuild';
import { of, Subject, throwError } from 'rxjs';

const directory = await mkdtemp(new URL('./.team-follows-test-', import.meta.url));
const output = `${directory}/feature.mjs`;

try {
  await build({
    stdin: {
      contents: `export { AppComponent } from './src/app/app.component';
        export { OwnProfilesApiService } from './src/app/features/own-profiles/own-profiles-api.service';
        export { HinchaAccessDirective } from './src/app/features/hincha-team-follows/hincha-access.directive';
        export { TeamFollowsApiService } from './src/app/features/hincha-team-follows/team-follows-api.service';
        export { TeamFollowsComponent } from './src/app/features/hincha-team-follows/team-follows.component';
        export { TeamFollowersComponent } from './src/app/features/hincha-team-follows/team-followers.component';`,
      resolveDir: process.cwd(), loader: 'ts',
    },
    bundle: true, packages: 'external', platform: 'node', format: 'esm', outfile: output, tsconfig: 'tsconfig.json',
  });
  const { AppComponent, OwnProfilesApiService, HinchaAccessDirective, TeamFollowsApiService, TeamFollowsComponent, TeamFollowersComponent } =
    await import(pathToFileURL(output));

  const alpha = { id: 3, name: 'Equipo A', description: null, active: true };
  const beta = { id: 7, name: 'Equipo B', description: null, active: true };
  const errorMessage = error => TeamFollowsApiService.prototype.errorMessage(error);

  function fixture(Type, token, api) {
    const injector = createEnvironmentInjector([{ provide: token, useValue: api }]);
    const instance = runInInjectionContext(injector, () => new Type());
    return { instance, destroy: () => injector.destroy() };
  }

  test('queries Hincha status per session and ignores a previous account’s late result', () => {
    const first = new Subject();
    const second = new Subject();
    let calls = 0;
    const f = fixture(HinchaAccessDirective, OwnProfilesApiService, { get: () => ++calls === 1 ? first : second });
    try {
      f.instance.teamFollowsSession = null;
      assert.equal(calls, 0);
      f.instance.teamFollowsSession = 'old';
      f.instance.teamFollowsSession = 'new';
      first.next({ hincha: true });
      assert.equal(f.instance.hasHincha('old'), false);
      assert.equal(f.instance.hasHincha('new'), false);
      second.next({ hincha: false });
      assert.equal(f.instance.hasHincha('new'), false);
      f.instance.confirm('new');
      assert.equal(f.instance.hasHincha('new'), true);
      f.instance.teamFollowsSession = null;
      assert.equal(f.instance.hasHincha('new'), false);
    } finally { f.destroy(); }
  });

  test('sidebar and navigation gate personal and administrative screens independently', async () => {
    const markup = await readFile(new URL('../../app.component.html', import.meta.url), 'utf8');
    assert.match(markup, /<button \*ngIf="canFollowTeams"[^\n]+nav\('team-follows'\)/);
    assert.match(markup, /<button \*ngIf="isAdmin"[^\n]+nav\('team-followers'\)/);
    assert.match(markup, /<app-team-followers \*ngIf="page==='team-followers' && isAdmin"/);

    const app = Object.create(AppComponent.prototype);
    app.page = 'dashboard';
    app.showToast = () => {};
    app.session = null;
    app.nav('team-follows');
    assert.equal(app.page, 'login');
    app.session = { token: 'session', roles: [{ name: 'Usuario' }] };
    app.nav('team-follows');
    assert.equal(app.page, 'login');
    let verified = false;
    app.hinchaAccess = { hasHincha: token => verified && token === 'session', confirm: () => verified = true };
    app.confirmHinchaForTeamFollows();
    app.nav('team-follows');
    assert.equal(app.page, 'team-follows');
    app.nav('team-followers');
    assert.equal(app.page, 'team-follows');
    app.session = { token: 'other', roles: [{ name: 'Administrador' }] };
    assert.equal(app.canFollowTeams, false);
    app.nav('team-followers');
    assert.equal(app.page, 'team-followers');
  });

  test('uses the five backend contracts and sends no user ID or PUT body', () => {
    const calls = [];
    const http = Object.fromEntries(['get', 'put', 'delete'].map(method => [method, (...args) => {
      calls.push([method, ...args]);
      return of([]);
    }]));
    const f = fixture(TeamFollowsApiService, HttpClient, http);
    try {
      f.instance.availableTeams();
      f.instance.myTeams();
      f.instance.follow(7);
      f.instance.unfollow(7);
      f.instance.followers(7);
      const base = 'http://localhost:3001/negocio';
      assert.deepEqual(calls, [
        ['get', `${base}/me/team-follows/available-teams`], ['get', `${base}/me/team-follows`],
        ['put', `${base}/me/team-follows/7`, null], ['delete', `${base}/me/team-follows/7`],
        ['get', `${base}/teams/7/followers`],
      ]);
    } finally { f.destroy(); }
  });

  test('loads both lists, follows and unfollows only after confirmation, and ignores duplicate clicks', () => {
    const insert = new Subject();
    const deletion = new Subject();
    const calls = [];
    const f = fixture(TeamFollowsComponent, TeamFollowsApiService, {
      availableTeams: () => of([alpha, beta]), myTeams: () => of([alpha]), errorMessage,
      follow: id => { calls.push(['put', id]); return insert; },
      unfollow: id => { calls.push(['delete', id]); return deletion; },
    });
    try {
      const view = f.instance;
      view.ngOnInit();
      assert.deepEqual(view.unfollowed, [beta]);
      view.changeFollow(beta, true);
      view.changeFollow(beta, true);
      assert.deepEqual(view.followed, [alpha]);
      assert.equal(view.pending.has(beta.id), true);
      insert.next(); insert.complete();
      assert.deepEqual(view.followed, [alpha, beta]);
      assert.match(view.success, /Ahora sigues/);
      view.changeFollow(beta, false);
      view.changeFollow(beta, false);
      deletion.next(); deletion.complete();
      view.changeFollow(beta, false);
      assert.deepEqual(view.followed, [alpha]);
      assert.deepEqual(view.unfollowed, [beta]);
      assert.deepEqual(calls, [['put', 7], ['delete', 7]]);
      assert.match(view.success, /Dejaste de seguir/);
    } finally { f.destroy(); }
  });

  test('allows reloading after a failed list and preserves the followed state after a failed delete', () => {
    let unavailable = true;
    const f = fixture(TeamFollowsComponent, TeamFollowsApiService, {
      availableTeams: () => of([alpha]), errorMessage,
      myTeams: () => unavailable ? throwError(() => new HttpErrorResponse({ status: 503 })) : of([alpha]),
      unfollow: () => throwError(() => new HttpErrorResponse({ status: 403 })),
    });
    try {
      f.instance.ngOnInit();
      assert.equal(f.instance.loaded, false);
      assert.match(f.instance.error, /no está disponible/);
      unavailable = false;
      f.instance.load();
      f.instance.changeFollow(alpha, false);
      assert.equal(f.instance.loaded, true);
      assert.deepEqual(f.instance.followed, [alpha]);
      assert.match(f.instance.error, /no tiene permiso/);
      assert.equal(f.instance.pending.size, 0);
    } finally { f.destroy(); }
  });

  test('administrator query validates the team ID and preserves follower IDs as strings', () => {
    const calls = [];
    const f = fixture(TeamFollowersComponent, TeamFollowsApiService, {
      followers: id => { calls.push(id); return of([{ hinchaUserId: '9223372036854775807' }]); }, errorMessage,
    });
    try {
      f.instance.teamId = 2147483648;
      f.instance.load();
      assert.match(f.instance.error, /ID de equipo entero/);
      assert.deepEqual(calls, []);
      f.instance.teamId = 7;
      f.instance.load();
      assert.deepEqual(calls, [7]);
      assert.deepEqual(f.instance.result, { teamId: 7, followers: [{ hinchaUserId: '9223372036854775807' }] });
    } finally { f.destroy(); }
  });
} finally {
  await rm(directory, { recursive: true, force: true });
}
