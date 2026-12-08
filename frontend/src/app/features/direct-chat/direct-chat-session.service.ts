import { Directive, Injectable, Input, inject, signal, type OnDestroy } from '@angular/core';
import { BehaviorSubject, Subscription } from 'rxjs';
import { DirectChatApiService, type ChatConversation, type LiveChatMessage } from './direct-chat-api.service';
import { DirectChatSocketService } from './direct-chat-socket.service';

export const compareChatId = (left: string, right: string) => left.length - right.length || left.localeCompare(right);

@Injectable({ providedIn: 'root' })
export class DirectChatSessionService {
  private readonly api = inject(DirectChatApiService);
  private readonly socket = inject(DirectChatSocketService);
  private readonly items = new BehaviorSubject<ChatConversation[]>([]);
  readonly conversations$ = this.items.asObservable();
  readonly toast = signal('');
  readonly loading = signal(false);
  readonly error = signal('');
  readonly readError = signal<{ conversationId: string; message: string } | null>(null);
  private listRequest?: Subscription;
  readonly requestedConversation = signal<string | null>(null);
  private subscriptions = new Subscription();
  private key: string | null = null;
  private refreshAgain = false;
  private selectedId: string | null = null;
  private viewing: (() => boolean) | null = null;
  private toastTimer?: ReturnType<typeof setTimeout>;
  private readonly seen = new Set<string>();
  private readonly unknown = new Map<string, { message: LiveChatMessage; notify: boolean }>();
  private readonly readThrough = new Map<string, string>();
  private readonly reading = new Map<string, string>();

  get conversations() { return this.items.value; }
  get unread() { return this.conversations.filter(item => (item.unreadCount ?? 0) > 0); }
  get totalUnread() { return this.unread.reduce((total, item) => total + (item.unreadCount ?? 0), 0); }

  setSession(key: string | null): void {
    if (this.key === key) return;
    this.socket.stop();
    this.subscriptions.unsubscribe();
    this.subscriptions = new Subscription();
    this.key = key;
    this.loading.set(false);
    this.error.set('');
    this.refreshAgain = false;
    this.items.next([]);
    this.seen.clear();
    this.unknown.clear();
    this.readThrough.clear();
    this.reading.clear();
    this.readError.set(null);
    this.selectedId = null;
    this.requestedConversation.set(null);
    this.viewing = null;
    clearTimeout(this.toastTimer);
    this.toast.set('');
    if (!key) return;
    this.subscriptions.add(this.socket.messages$.subscribe(message => this.receive(message)));
    this.subscriptions.add(this.socket.inbox$.subscribe(() => this.refresh()));
    this.subscriptions.add(this.socket.connection$.subscribe(state => {
      if (state.phase === 'connected') this.refresh();
    }));
    this.refresh();
    this.socket.start();
  }

  refresh(): void {
    if (!this.key) return;
    if (this.loading()) { this.refreshAgain = true; return; }
    this.loading.set(true);
    this.error.set('');
    const pending = this.unknown;
    const request = this.listRequest = this.api.list().subscribe({
      next: items => {
        this.items.next(this.sort(items));
        for (const [id, event] of pending) {
          const item = items.find(item => item.id === event.message.conversationId);
          if (item) {
            pending.delete(id);
            this.notify(item, event.message, event.notify);
          }
        }
      },
      error: error => {
        this.error.set(this.api.errorMessage(error));
        this.finishRefresh();
      },
      complete: () => this.finishRefresh(),
    });
    this.subscriptions.add(request);
  }

  upsert(item: ChatConversation): void {
    const current = this.conversations.find(entry => entry.id === item.id);
    if (current && current.updatedAt > item.updatedAt) return;
    this.items.next(this.sort([{ ...current, ...item }, ...this.conversations.filter(entry => entry.id !== item.id)]));
  }

  setVisible(id: string | null, viewing?: () => boolean): void {
    this.selectedId = id;
    this.viewing = viewing ?? null;
  }

  markRead(conversationId: string, messageId: string): void {
    if (!this.key) return;
    const previous = this.readThrough.get(conversationId);
    const inFlight = this.reading.get(conversationId);
    if ((previous && compareChatId(previous, messageId) >= 0)
      || (inFlight && compareChatId(inFlight, messageId) >= 0)) return;
    this.reading.set(conversationId, messageId);
    this.subscriptions.add(this.api.markRead(conversationId, messageId).subscribe({
      next: () => {
        const confirmed = this.readThrough.get(conversationId);
        if (!confirmed || compareChatId(confirmed, messageId) < 0) this.readThrough.set(conversationId, messageId);
        if (this.reading.get(conversationId) === messageId) this.reading.delete(conversationId);
        const current = this.conversations.find(item => item.id === conversationId);
        if (current?.lastMessage && compareChatId(current.lastMessage.id, messageId) <= 0) {
          this.upsert({ ...current, unreadCount: 0 });
        }
        if (this.readError()?.conversationId === conversationId) this.readError.set(null);
        // A snapshot requested before the write can still contain the old count.
        this.listRequest?.unsubscribe();
        this.loading.set(false);
        this.refreshAgain = false;
        this.refresh();
      },
      error: error => {
        if (this.reading.get(conversationId) !== messageId) return;
        this.reading.delete(conversationId);
        this.readError.set({ conversationId, message: this.api.errorMessage(error) });
      },
    }));
  }

  private receive(message: LiveChatMessage): void {
    if (this.seen.has(message.id)) return;
    this.seen.add(message.id);
    if (this.seen.size > 2048) this.seen.delete(this.seen.values().next().value!);
    const notify = message.conversationId !== this.selectedId || !this.viewing?.();
    const item = this.conversations.find(item => item.id === message.conversationId);
    if (item) {
      this.notify(item, message, notify);
      if (!item.lastMessage || compareChatId(message.id, item.lastMessage.id) > 0) {
        this.upsert({ ...item, lastMessage: message, updatedAt: message.createdAt });
      }
    } else if (this.unknown.size < 2048) this.unknown.set(message.id, { message, notify });
    this.refresh();
  }

  private notify(item: ChatConversation, message: LiveChatMessage, notify: boolean): void {
    if (!notify || item.peerUserId !== message.senderUserId) return;
    const label = item.peerName || 'Usuario ' + item.peerUserId;
    this.toast.set('Nuevo mensaje de ' + label);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(''), 4500);
  }

  private finishRefresh(): void {
    this.loading.set(false);
    if (!this.refreshAgain) return;
    this.refreshAgain = false;
    this.refresh();
  }

  private sort(items: ChatConversation[]): ChatConversation[] {
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)
      || compareChatId(b.lastMessage?.id ?? '0', a.lastMessage?.id ?? '0') || compareChatId(b.id, a.id));
  }
}

@Directive({ selector: '[directChatSession]' })
export class DirectChatSessionDirective implements OnDestroy {
  private readonly chat = inject(DirectChatSessionService);
  @Input() set directChatSession(value: string | null) { this.chat.setSession(value); }
  ngOnDestroy(): void { this.chat.setSession(null); }
}
