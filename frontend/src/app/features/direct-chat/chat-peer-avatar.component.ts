import { Component, Input, inject, type OnDestroy } from '@angular/core';
import type { Subscription } from 'rxjs';
import { DirectChatApiService } from './direct-chat-api.service';

@Component({
  selector: 'app-chat-peer-avatar',
  template: `
    @if (url) { <img [src]="url" alt="" (error)="clear()"> }
    @else { {{ initials }} }
  `,
  styles: [`
    :host { position: relative; display: inline-grid; place-items: center; inline-size: 38px; block-size: 38px;
      flex: none; overflow: hidden; border-radius: 50%; }
    img { position: absolute; inset: 0; display: block; inline-size: 100%; block-size: 100%; object-fit: cover; }
  `],
  host: { 'aria-hidden': 'true' },
})
export class ChatPeerAvatarComponent implements OnDestroy {
  private readonly api = inject(DirectChatApiService);
  private request?: Subscription;
  url: string | null = null;
  @Input() initials = 'U';

  @Input({ required: true }) set conversationId(id: string) {
    this.request?.unsubscribe();
    this.clear();
    this.request = this.api.photo(id).subscribe({
      next: blob => { this.url = URL.createObjectURL(blob); },
      error: () => this.clear(),
    });
  }

  clear(): void {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
  }

  ngOnDestroy(): void { this.request?.unsubscribe(); this.clear(); }
}
