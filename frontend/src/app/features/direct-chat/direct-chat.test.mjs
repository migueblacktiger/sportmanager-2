import '@angular/compiler';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { HttpClient, HttpErrorResponse, HttpRequest } from '@angular/common/http';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { build } from 'esbuild';
import { BehaviorSubject, firstValueFrom, of, Subject, throwError } from 'rxjs';

const directory = await mkdtemp(new URL('./.direct-chat-test-', import.meta.url));
const output = `${directory}/feature.mjs`;

try {
  await build({
    stdin: { contents: `export { AppComponent } from './src/app/app.component';
      export { AuthSessionState } from './src/app/auth-session-state.service';
      export { comunicacionAuthInterceptor } from './src/app/comunicacion-auth.interceptor';
      export { DirectChatApiService } from './src/app/features/direct-chat/direct-chat-api.service';
      export { DirectChatSocketService, DIRECT_CHAT_SOCKET_FACTORY } from './src/app/features/direct-chat/direct-chat-socket.service';
      export { DirectChatSessionService } from './src/app/features/direct-chat/direct-chat-session.service';
      export { DirectChatComponent } from './src/app/features/direct-chat/direct-chat.component';
      export { HinchaAccessDirective } from './src/app/features/hincha-team-follows/hincha-access.directive';
      export { OwnProfilesApiService } from './src/app/features/own-profiles/own-profiles-api.service';`,
    resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, packages: 'external', platform: 'node', format: 'esm', outfile: output, tsconfig: 'tsconfig.json',
  });
  const { AppComponent, AuthSessionState, comunicacionAuthInterceptor, DirectChatComponent, DirectChatApiService,
    DirectChatSocketService, DirectChatSessionService, DIRECT_CHAT_SOCKET_FACTORY, HinchaAccessDirective, OwnProfilesApiService } = await import(pathToFileURL(output));
  const date = '2026-12-07T20:00:00.000Z';
  const conversation = { id: '25', peerUserId: '9223372036854775807', createdAt: date, updatedAt: date };
  const message = id => ({ id, conversationId: '25', senderUserId: conversation.peerUserId, content: id, createdAt: date });
  const page = (ids = [], nextBeforeId = null) => ({ messages: ids.map(message), nextBeforeId });
  const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

  function fixture() {
    const messages$ = new Subject();
    const connection$ = new BehaviorSubject({ phase: 'idle' });
    const calls = [];
    const api = { list: () => of([conversation]), start: email => { calls.push(['email', email]); return of(conversation); },
      history: (id, before) => { calls.push(['history', id, before]); return of(page()); }, errorMessage: () => 'No disponible' };
    const socket = { messages$, connection$, inbox$: new Subject(), stop: () => calls.push(['stop']), start: () => calls.push(['socket']),
      send: async body => { calls.push(['send', body]); return { ok: true, created: true, message: message('27') }; } };
    const injector = createEnvironmentInjector([{ provide: DirectChatApiService, useValue: api }, { provide: DirectChatSocketService, useValue: socket }, DirectChatSessionService]);
    const inbox = injector.get(DirectChatSessionService);
    inbox.setSession('test-session');
    const component = runInInjectionContext(injector, () => new DirectChatComponent());
    component.sessionKey = 'test-session';
    return { component, inbox, api, socket, calls, connection$, messages$, destroy: () => {
      component.ngOnDestroy(); inbox.setSession(null); injector.destroy();
    } };
  }

  test('shows the chat for either profile and only Hincha can start by email', async () => {
    const profiles = new Subject();
    const injector = createEnvironmentInjector([{ provide: OwnProfilesApiService, useValue: { get: () => profiles } }]);
    const eligibility = runInInjectionContext(injector, () => new HinchaAccessDirective());
    const markup = await readFile(new URL('../../app.component.html', import.meta.url), 'utf8');
    const app = Object.create(AppComponent.prototype);
    try {
      app.showToast = () => {};
      app.hinchaAccess = eligibility;
      app.session = { token: 'player-session', roles: [] };
      app.page = 'dashboard';
      eligibility.teamFollowsSession = 'player-session';
      app.nav('direct-chat');
      assert.equal(app.page, 'dashboard');
      profiles.next({ jugador: { id: 4 }, hincha: false });
      app.nav('direct-chat');
      assert.equal(app.page, 'direct-chat');
      assert.equal(app.canFollowTeams, false);
      assert.match(markup, /\[canStart\]="canFollowTeams"/);
      app.confirmChatProfiles({ jugador: { id: 4 }, hincha: true });
      assert.equal(app.canFollowTeams, true);
      const f = fixture();
      try {
        f.component.email = 'ana@example.com';
        f.component.startConversation();
        assert.equal(f.calls.some(call => call[0] === 'email'), false);
        f.component.canStart = true;
        f.component.startConversation();
        assert.deepEqual(f.calls.find(call => call[0] === 'email'), ['email', 'ana@example.com']);
        assert.equal(f.component.selectedId, '25');
      } finally { f.destroy(); }
    } finally { injector.destroy(); }
  });

  test('recovers multiple pages across a disconnection, preserves the older cursor and deduplicates live messages', () => {
    const f = fixture();
    try {
      let initial = true;
      f.api.history = (_id, before) => {
        if (initial) return of(page(['9007199254740993'], '9007199254740993'));
        if (before === '9007199254740995') return of(page(['9007199254740994', '9007199254740993'], '9007199254740993'));
        return of(page(['9007199254740996', '9007199254740995'], '9007199254740995'));
      };
      f.component.select(conversation);
      initial = false;
      f.connection$.next({ phase: 'reconnecting' });
      f.messages$.next(message('9007199254740996'));
      f.connection$.next({ phase: 'connected' });
      assert.deepEqual(f.component.messages.map(item => item.id), ['9007199254740993', '9007199254740994', '9007199254740995', '9007199254740996']);
      assert.equal(f.component.nextBeforeId, '9007199254740993');
    } finally { f.destroy(); }
  });

  test('retries an unconfirmed send with the same client ID and merges duplicate event and ack', async () => {
    const f = fixture();
    try {
      const outgoing = [];
      let resolveFirst;
      f.socket.send = payload => {
        outgoing.push(payload);
        if (outgoing.length === 1) return new Promise(resolve => { resolveFirst = resolve; });
        return Promise.resolve({ ok: true, created: false, message: message('42') });
      };
      f.component.select(conversation);
      f.connection$.next({ phase: 'connected' });
      f.component.draft = 'Hola';
      f.component.send();
      f.component.send();
      assert.equal(outgoing.length, 1);
      f.connection$.next({ phase: 'reconnecting' });
      f.connection$.next({ phase: 'connected' });
      f.messages$.next(message('42'));
      resolveFirst({ ok: true, created: true, message: message('42') });
      await flush();
      assert.deepEqual(outgoing[0], outgoing[1]);
      assert.deepEqual(f.component.messages.map(item => item.id), ['42']);
      assert.equal(f.component.pendingMessage, undefined);
    } finally { f.destroy(); }
  });

  test('closes and clears chat state across account changes and ignores old send acknowledgments', async () => {
    const f = fixture();
    try {
      let finish;
      f.socket.send = () => new Promise(resolve => { finish = resolve; });
      f.component.select(conversation);
      f.connection$.next({ phase: 'connected' });
      f.component.draft = 'En curso';
      f.component.send();
      f.component.draft = 'Borrador de la primera cuenta';
      f.messages$.next(message('50'));
      f.component.sessionKey = '';
      f.inbox.setSession(null);
      finish({ ok: true, message: message('51') });
      await flush();
      assert.deepEqual(f.component.conversations, []);
      assert.deepEqual(f.component.messages, []);
      assert.equal(f.component.draft, '');
      assert.equal(f.component.selectedId, null);
      assert.equal(f.calls.at(-1)[0], 'stop');
    } finally { f.destroy(); }
  });

  test('keeps the connection across navigation, recovers unread on reconnect and clears it on account switch', () => {
    const f = fixture();
    try {
      f.component.ngOnDestroy();
      assert.equal(f.calls.at(-1)[0], 'socket');
      f.api.list = () => of([{ ...conversation, peerName: 'Ana', unreadCount: 3 }]);
      f.connection$.next({ phase: 'reconnecting' });
      f.connection$.next({ phase: 'connected' });
      assert.equal(f.inbox.totalUnread, 3);
      f.api.list = () => of([]);
      f.inbox.setSession('another-session');
      assert.equal(f.inbox.totalUnread, 0);
      assert.equal(f.inbox.toast(), '');
    } finally { f.destroy(); }
  });

  test('notifies only incoming messages, suppresses visible conversations and deduplicates events', () => {
    const f = fixture();
    try {
      f.api.list = () => of([{ ...conversation, peerName: 'Ana', unreadCount: 1 }]);
      f.inbox.refresh();
      f.messages$.next({ ...message('30'), senderUserId: '21' });
      assert.equal(f.inbox.toast(), '');
      f.inbox.setVisible(conversation.id, () => true);
      f.messages$.next(message('31'));
      assert.equal(f.inbox.toast(), '');
      f.inbox.setVisible(null);
      f.messages$.next(message('31'));
      assert.equal(f.inbox.toast(), '');
      f.messages$.next(message('32'));
      assert.equal(f.inbox.toast(), 'Nuevo mensaje de Ana');
      assert.equal(f.inbox.totalUnread, 1);
    } finally { f.destroy(); }
  });

  test('saves a monotonic read marker and renders the refreshed unread total', () => {
    const f = fixture();
    try {
      const calls = [];
      f.api.markRead = (...args) => { calls.push(args); return of(undefined); };
      f.api.list = () => of([{ ...conversation, unreadCount: 0 }]);
      f.inbox.markRead(conversation.id, '9007199254740994');
      f.inbox.markRead(conversation.id, '9007199254740993');
      assert.deepEqual(calls, [[conversation.id, '9007199254740994']]);
      assert.equal(f.inbox.totalUnread, 0);
    } finally { f.destroy(); }
  });

  test('updates all unread counts as soon as the confirmed read covers the latest message', () => {
    const f = fixture();
    try {
      const latest = message('51');
      const stale = new Subject();
      const fresh = new Subject();
      const write = new Subject();
      f.api.list = () => of([{ ...conversation, unreadCount: 5, lastMessage: latest }]);
      f.inbox.refresh();
      f.api.list = () => stale;
      f.inbox.refresh();
      f.api.list = () => fresh;
      f.api.markRead = () => write;
      f.inbox.markRead(conversation.id, latest.id);
      assert.equal(f.inbox.totalUnread, 5);
      write.next(undefined);
      assert.equal(f.inbox.totalUnread, 0);
      assert.equal(f.component.conversations[0].unreadCount, 0);
      assert.deepEqual(f.inbox.unread, []);
      stale.next([{ ...conversation, unreadCount: 5, lastMessage: latest }]);
      assert.equal(f.inbox.totalUnread, 0);
    } finally { f.destroy(); }
  });

  test('keeps unread on a rejected write and retries the same cursor', () => {
    const f = fixture();
    try {
      const latest = message('51');
      const unread = { ...conversation, unreadCount: 5, lastMessage: latest };
      f.api.list = () => of([unread]);
      f.inbox.refresh();
      f.api.markRead = () => throwError(() => new HttpErrorResponse({ status: 403 }));
      f.inbox.markRead(conversation.id, latest.id);
      assert.equal(f.inbox.totalUnread, 5);
      assert.equal(f.inbox.readError().conversationId, conversation.id);
      f.api.list = () => of([{ ...unread, unreadCount: 0 }]);
      f.api.markRead = () => of(undefined);
      f.inbox.markRead(conversation.id, latest.id);
      assert.equal(f.inbox.totalUnread, 0);
      assert.equal(f.inbox.readError(), null);
    } finally { f.destroy(); }
  });

  test('marks the latest visible row even if the other browser has focus', () => {
    const f = fixture();
    const documentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
    const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
    try {
      Object.defineProperty(globalThis, 'document', { configurable: true, value: { visibilityState: 'visible', hasFocus: () => false } });
      Object.defineProperty(globalThis, 'window', { configurable: true, value: { innerHeight: 600 } });
      f.component.select(conversation);
      const rows = [
        { dataset: { messageId: '49' }, getBoundingClientRect: () => ({ bottom: 210 }) },
        { dataset: { messageId: '50' }, getBoundingClientRect: () => ({ bottom: 290 }) },
        { dataset: { messageId: '51' }, getBoundingClientRect: () => ({ bottom: 340 }) },
      ];
      f.component.historyPanel = { nativeElement: {
        getBoundingClientRect: () => ({ top: 160, bottom: 300 }), querySelectorAll: () => rows,
      } };
      const calls = [];
      f.api.markRead = (...args) => { calls.push(args); return of(undefined); };
      f.component.markVisible();
      assert.deepEqual(calls, [[conversation.id, '50']]);
    } finally {
      if (documentDescriptor) Object.defineProperty(globalThis, 'document', documentDescriptor);
      else delete globalThis.document;
      if (windowDescriptor) Object.defineProperty(globalThis, 'window', windowDescriptor);
      else delete globalThis.window;
      f.destroy();
    }
  });

  test('opens only WebSocket with a fresh ticket on reconnect and releases the old socket', async () => {
    const sockets = [];
    const calls = [];
    const options = [];
    const makeSocket = (_origin, config) => {
      options.push(config);
      const handlers = new Map();
      const socket = { connected: false, on(event, handler) { handlers.set(event, handler); return this; },
        removeAllListeners() { handlers.clear(); return this; },
        disconnect() { this.connected = false; calls.push('disconnect'); return this; },
        connect() { this.connected = true; handlers.get('connect')?.(); return this; },
        lose() { this.connected = false; handlers.get('disconnect')?.(); },
      };
      sockets.push(socket);
      return socket;
    };
    const api = { ticket: () => of({ ticket: `ticket-${options.length + 1}` }) };
    const injector = createEnvironmentInjector([{ provide: DirectChatApiService, useValue: api },
      { provide: DIRECT_CHAT_SOCKET_FACTORY, useValue: makeSocket }]);
    const service = runInInjectionContext(injector, () => new DirectChatSocketService());
    try {
      service.start();
      const reconnected = new Promise(resolve => {
        const sub = service.connection$.subscribe(state => {
          if (options.length === 2 && state.phase === 'connected') { sub.unsubscribe(); resolve(); }
        });
      });
      sockets[0].lose();
      await reconnected;
      assert.deepEqual(options.map(item => item.auth), [{ ticket: 'ticket-1' }, { ticket: 'ticket-2' }]);
      assert.ok(options.every(item => item.path === '/comunicacion/socket.io' && item.transports.length === 1 && item.transports[0] === 'websocket'));
      assert.deepEqual(calls, ['disconnect']);
    } finally { service.ngOnDestroy(); injector.destroy(); }
  });

  test('attaches the session only to the communication API and invalidates only the current token', async () => {
    const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    let token = 'test-token';
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => token } });
    const injector = createEnvironmentInjector([AuthSessionState]);
    const session = injector.get(AuthSessionState);
    let invalidated = 0;
    const subscription = session.invalidated$.subscribe(() => invalidated++);
    const base = 'http://localhost:3002/comunicacion';
    const request = (url, next) => runInInjectionContext(injector, () => comunicacionAuthInterceptor(new HttpRequest('GET', url), next));
    try {
      await firstValueFrom(request(`${base}/me/chat/conversations`, req => { assert.equal(req.headers.get('Authorization'), 'Bearer test-token'); return of(req); }));
      await firstValueFrom(request(`${base}-other/me/chat`, req => { assert.equal(req.headers.has('Authorization'), false); return of(req); }));
      await assert.rejects(firstValueFrom(request(`${base}/me/chat/conversations`, () => {
        token = 'new-token'; return throwError(() => new HttpErrorResponse({ status: 401 }));
      })));
      assert.equal(invalidated, 0);
      await assert.rejects(firstValueFrom(request(`${base}/me/chat/conversations`, () => throwError(() => new HttpErrorResponse({ status: 401 })))));
      assert.equal(invalidated, 1);
    } finally {
      subscription.unsubscribe(); injector.destroy();
      if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage);
      else delete globalThis.localStorage;
    }
  });

  test('uses the real HTTP routes, exclusive cursor and ticket contract', () => {
    const calls = [];
    const injector = createEnvironmentInjector([{ provide: HttpClient, useValue: {
      get: (url, options) => { calls.push([url, options?.params.toString()]); return of([]); },
      post: (url, body) => { calls.push([url, body]); return of({}); },
    } }]);
    try {
      const api = runInInjectionContext(injector, () => new DirectChatApiService());
      api.list(); api.start('ana@example.com'); api.history('25', '9007199254740993'); api.ticket();
      const base = 'http://localhost:3002/comunicacion/me/chat';
      assert.deepEqual(calls, [[`${base}/conversations`, undefined], [`${base}/conversations`, { email: 'ana@example.com' }],
        [`${base}/conversations/25/messages`, 'limit=50&beforeId=9007199254740993'], [`${base}/socket-ticket`, null]]);
    } finally { injector.destroy(); }
  });
} finally {
  await rm(directory, { recursive: true, force: true });
}
