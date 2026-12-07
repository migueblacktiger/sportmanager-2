import { DestroyRef, Directive, Input, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { Subscription } from 'rxjs';
import { OwnProfilesApiService } from '../own-profiles/own-profiles-api.service';

@Directive({ selector: '[teamFollowsSession]' })
export class HinchaAccessDirective {
  private readonly profiles = inject(OwnProfilesApiService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  private token: string | null = null;
  private confirmedToken: string | null = null;

  @Input() set teamFollowsSession(token: string | null) {
    if (token === this.token) return;
    this.request?.unsubscribe();
    this.token = token;
    this.confirmedToken = null;
    if (token) {
      this.request = this.profiles.get().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: profiles => { if (profiles.hincha) this.confirm(token); },
        error: () => { this.confirmedToken = null; },
      });
    }
  }

  hasHincha(token: string | null): boolean {
    return !!token && token === this.confirmedToken;
  }

  confirm(token: string): void {
    if (token !== this.token) return;
    this.confirmedToken = token;
    this.request?.unsubscribe();
  }
}
