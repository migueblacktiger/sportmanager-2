import { CommonModule } from '@angular/common';
import { Component, ElementRef, HostListener, Input, ViewChild, inject, type OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EMPTY, Subscription, expand } from 'rxjs';
import { DirectChatApiService, type ChatConversation, type ChatMessage, type LiveChatMessage } from './direct-chat-api.service';
import { DirectChatSocketService, type ChatConnection, type SendChatMessage } from './direct-chat-socket.service';

import { DirectChatSessionService } from './direct-chat-session.service';

import { ChatPeerAvatarComponent } from './chat-peer-avatar.component';

const MAX_BYTES = 4096;
const compareId = (a: string, b: string) => a.length - b.length || a.localeCompare(b);
interface PendingMessage { payload: SendChatMessage; sending: boolean; attempt: number }

@Component({
  selector: 'app-direct-chat',
  imports: [CommonModule, FormsModule, ChatPeerAvatarComponent],
  templateUrl: './direct-chat.component.html',
  styleUrl: './direct-chat.component.css',
})
export class DirectChatComponent implements OnDestroy {
  private readonly api = inject(DirectChatApiService);
  private readonly socket = inject(DirectChatSocketService);
  private subscriptions = new Subscription();
  readonly inbox = inject(DirectChatSessionService);
  private historyRequest?: Subscription;
  private currentKey = '';
  private generation = 0;
  private historyAnchor: string | null | undefined;
  private readonly byId = new Map<string, ChatMessage>();
  private readonly drafts = new Map<string, string>();
  private readonly pending = new Map<string, PendingMessage>();

  @ViewChild('historyPanel') private historyPanel?: ElementRef<HTMLElement>;
  @ViewChild('newChatDialog') private newChatDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('desktopNewChat') private desktopNewChat?: ElementRef<HTMLElement>;
  @Input() canStart = false;
  @Input({ required: true }) set sessionKey(key: string) {
    if (this.currentKey === key) return;
    this.reset();
    this.currentKey = key;
    if (!key) return;
    this.subscriptions = new Subscription();
    this.subscriptions.add(this.inbox.conversations$.subscribe(items => {
      this.conversations = items;
      this.openRequestedConversation();
    }));
    this.subscriptions.add(this.socket.messages$.subscribe(message => this.acceptLive(message)));
    this.subscriptions.add(this.socket.connection$.subscribe(state => {
      this.connection = state;
      if (state.phase === 'connected') {
        this.refreshHistory();
        for (const item of this.pending.values()) void this.deliver(item);
      } else {
        for (const item of this.pending.values()) {
          if (item.sending) { item.sending = false; item.attempt++; }
        }
      }
    }));
    this.openRequestedConversation();
  }

  connection: ChatConnection = { phase: 'idle' };
  conversations: ChatConversation[] = [];
  messages: ChatMessage[] = [];
  selectedId: string | null = null;
  nextBeforeId: string | null = null;
  filter = '';
  email = '';
  get listLoading() { return this.inbox.loading(); }
  historyLoading = false;
  starting = false;
  get listError() { return this.inbox.error(); }
  historyError = '';
  startError = '';
  sendError = '';

  get selected() { return this.conversations.find(item => item.id === this.selectedId); }
  get filteredConversations() {
    const term = this.filter.trim().toLocaleLowerCase('es');
    return this.conversations.filter(item => this.peerLabel(item).toLocaleLowerCase('es').includes(term));
  }
  get draft(): string { return this.selectedId ? this.drafts.get(this.selectedId) ?? '' : ''; }
  set draft(value: string) { if (this.selectedId) this.drafts.set(this.selectedId, value); }
  get draftBytes(): number { return new TextEncoder().encode(this.draft).length; }
  get draftTooLong(): boolean { return this.draftBytes > MAX_BYTES; }
  get pendingMessage() { return this.selectedId ? this.pending.get(this.selectedId) : undefined; }
  get canSend() { return this.connection.phase === 'connected' && !this.pendingMessage && !!this.draft.trim() && !this.draftTooLong; }

  peerLabel(item: ChatConversation): string { return item.peerName?.trim() || `Usuario ${item.peerUserId}`; }
  trackId(_index: number, item: { id: string }): string { return item.id; }
  focusNewChat(): void {
    const desktop = this.desktopNewChat?.nativeElement;
    if (desktop?.getClientRects().length) desktop.querySelector('input')?.focus();
    else {
      const dialog = this.newChatDialog?.nativeElement;
      dialog?.showModal();
      dialog?.querySelector('input')?.focus();
    }
  }

  closeNewChat(): void { this.newChatDialog?.nativeElement.close(); }

  backToConversations(): void {
    this.selectedId = null;
    this.inbox.setVisible(null);
    this.clearHistory();
  }

  get readError(): string {
    const error = this.inbox.readError();
    return error && error.conversationId === this.selectedId ? error.message : '';
  }
  retryConnection(): void { this.socket.retry(); }

  loadConversations(): void { this.inbox.refresh(); }

  initials(item: ChatConversation): string {
    return item.peerName?.trim().split(/\s+/).filter(Boolean).slice(0, 2)
      .map(part => Array.from(part)[0]?.toLocaleUpperCase('es')).join('') || 'U';
  }

  @Input() set openConversationId(id: string | null) {
    if (id) this.openRequestedConversation();
  }

  private openRequestedConversation(): void {
    const id = this.inbox.requestedConversation();
    const item = this.conversations.find(conversation => conversation.id === id);
    if (item) {
      this.select(item);
      queueMicrotask(() => {
        if (this.inbox.requestedConversation() === id) this.inbox.requestedConversation.set(null);
      });
    }
  }

  composerKey(event: Event): void {
    if (!(event instanceof KeyboardEvent) || event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    this.send();
  }

  @HostListener('document:visibilitychange')
  @HostListener('window:focus')
  @HostListener('window:scroll')
  @HostListener('window:resize')
  markVisible(): void {
    const panel = this.historyPanel?.nativeElement;
    if (!panel || !this.selectedId || !this.isVisible(panel)) return;
    const bounds = panel.getBoundingClientRect();
    const min = Math.max(0, bounds.top);
    const max = Math.min(window.innerHeight, bounds.bottom);
    const visible = Array.from(panel.querySelectorAll<HTMLElement>('[data-message-id]')).reverse().find(row => {
      const bottom = row.getBoundingClientRect().bottom;
      return bottom > min && bottom <= max + 1;
    });
    if (visible?.dataset['messageId']) this.inbox.markRead(this.selectedId, visible.dataset['messageId']);
  }

  private isVisible(panel: HTMLElement): boolean {
    if (document.visibilityState !== 'visible' || this.newChatDialog?.nativeElement.open) return false;
    const bounds = panel.getBoundingClientRect();
    return bounds.bottom > 0 && bounds.top < window.innerHeight;
  }

  startConversation(): void {
    if (!this.canStart || this.starting || !this.email.trim()) return;
    this.starting = true;
    this.startError = '';
    this.subscriptions.add(this.api.start(this.email.trim()).subscribe({
      next: item => {
        this.closeNewChat();
        this.inbox.upsert(item);
        this.select(item);
        this.email = '';
        this.starting = false;
      },
      error: error => {
        this.startError = error?.status === 404 ? 'Destinatario no disponible.' : this.api.errorMessage(error);
        this.starting = false;
      },
    }));
  }

  select(item: ChatConversation): void {
    if (this.selectedId === item.id) return;
    this.selectedId = item.id;
    this.inbox.setVisible(item.id, () => {
      const panel = this.historyPanel?.nativeElement;
      return !!panel && this.isVisible(panel) && panel.scrollHeight - panel.clientHeight - panel.scrollTop < 30;
    });
    this.clearHistory();
    this.sendError = '';
    this.refreshHistory();
  }

  refreshHistory(): void {
    const id = this.selectedId;
    if (!id) return;
    this.historyRequest?.unsubscribe();
    this.historyLoading = true;
    this.historyError = '';
    const anchor = this.historyAnchor;
    let first = true;
    let top: string | null = null;
    let finalCursor: string | null = null;
    this.historyRequest = this.api.history(id).pipe(expand(page => {
      if (anchor === undefined || !page.nextBeforeId || (anchor !== null && compareId(page.nextBeforeId, anchor) <= 0)) return EMPTY;
      return this.api.history(id, page.nextBeforeId);
    })).subscribe({
      next: page => {
        if (first) { top = page.messages[0]?.id ?? null; first = false; }
        finalCursor = page.nextBeforeId;
        this.merge(page.messages, anchor === undefined);
      },
      error: error => { this.historyError = this.api.errorMessage(error); this.historyLoading = false; },
      complete: () => {
        if (anchor == null) this.nextBeforeId = finalCursor;
        this.historyAnchor = top ?? anchor ?? null;
        this.historyLoading = false;
      },
    });
  }

  loadOlder(): void {
    if (!this.selectedId || !this.nextBeforeId || this.historyLoading) return;
    this.historyLoading = true;
    this.historyError = '';
    const panel = this.historyPanel?.nativeElement;
    const height = panel?.scrollHeight ?? 0;
    const offset = panel?.scrollTop ?? 0;
    this.historyRequest = this.api.history(this.selectedId, this.nextBeforeId).subscribe({
      next: page => {
        this.merge(page.messages, false, false);
        this.nextBeforeId = page.nextBeforeId;
        this.historyLoading = false;
        if (panel) requestAnimationFrame(() => { panel.scrollTop = offset + panel.scrollHeight - height; });
      },
      error: error => { this.historyError = this.api.errorMessage(error); this.historyLoading = false; },
    });
  }

  send(): void {
    if (!this.canSend || !this.selectedId) return;
    const item = { payload: { conversationId: this.selectedId, content: this.draft.trim(), clientMessageId: crypto.randomUUID() }, sending: false, attempt: 0 };
    this.pending.set(this.selectedId, item);
    this.draft = '';
    void this.deliver(item);
  }

  retrySend(): void { const item = this.pendingMessage; if (item) void this.deliver(item); }

  private async deliver(item: PendingMessage): Promise<void> {
    if (item.sending || this.connection.phase !== 'connected') return;
    const generation = this.generation;
    const attempt = ++item.attempt;
    const id = item.payload.conversationId;
    item.sending = true;
    if (this.selectedId === id) this.sendError = '';
    const current = () => generation === this.generation && this.pending.get(id) === item && item.attempt === attempt;
    try {
      const result = await this.socket.send(item.payload);
      if (!current()) return;
      item.sending = false;
      if (result.ok) {
        this.pending.delete(id);
        this.acceptLive(result.message);
      } else {
        if (this.selectedId === id) this.sendError = result.error.message;
        if (result.error.statusCode !== 503) {
          this.pending.delete(id);
          if (!this.drafts.get(id)) this.drafts.set(id, item.payload.content);
        }
      }
    } catch {
      if (!current()) return;
      item.sending = false;
      if (this.selectedId === id) this.sendError = 'No se pudo confirmar el envío. Puedes reintentar el mismo mensaje.';
    }
  }

  private acceptLive(message: LiveChatMessage): void {
    if (message.conversationId === this.selectedId) this.merge([message]);
  }

  private merge(items: ChatMessage[], forceScroll = false, scroll = true): void {
    const panel = this.historyPanel?.nativeElement;
    const nearEnd = panel && panel.scrollHeight - panel.scrollTop - panel.clientHeight < 96;
    for (const item of items) this.byId.set(item.id, item);
    this.messages = [...this.byId.values()].sort((a, b) => compareId(a.id, b.id));
    const generation = this.generation;
    const selectedId = this.selectedId;
    if (scroll && (forceScroll || nearEnd || !panel) && typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (generation !== this.generation || selectedId !== this.selectedId) return;
        const rendered = this.historyPanel?.nativeElement;
        if (rendered) rendered.scrollTop = rendered.scrollHeight;
        this.markVisible();
      }));
    }
  }

  private clearHistory(): void {
    this.historyRequest?.unsubscribe();
    this.byId.clear();
    this.messages = [];
    this.historyAnchor = undefined;
    this.nextBeforeId = null;
    this.historyLoading = false;
    this.historyError = '';
  }

  private reset(): void {
    this.generation++;
    this.subscriptions.unsubscribe();
    this.inbox.setVisible(null);
    this.clearHistory();
    this.pending.clear();
    this.drafts.clear();
    this.conversations = [];
    this.selectedId = null;
    this.connection = { phase: 'idle' };
    this.filter = this.email = this.startError = this.sendError = '';
    this.starting = false;
  }

  ngOnDestroy(): void { this.reset(); }
}
