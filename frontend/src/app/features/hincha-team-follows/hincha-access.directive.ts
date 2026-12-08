import { DestroyRef, Directive, Input, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { Subscription } from 'rxjs';
import { OwnProfilesApiService, type OwnProfiles } from '../own-profiles/own-profiles-api.service';

@Directive({ selector: '[teamFollowsSession]' })
export class HinchaAccessDirective {
  private readonly profiles = inject(OwnProfilesApiService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  private token: string | null = null;
  private confirmedToken: string | null = null;
  private playerToken: string | null = null;

  @Input() set teamFollowsSession(token: string | null) {
    if (token === this.token) return;
    this.request?.unsubscribe();
    this.token = token;
    this.confirmedToken = null;
    this.playerToken = null;
    if (token) {
      this.request = this.profiles.get().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: profiles => this.confirmProfiles(token, profiles),
        error: () => { this.confirmedToken = null; },
      });
    }
  }

  hasHincha(token: string | null): boolean {
    return !!token && token === this.confirmedToken;
  }

  hasChatProfile(token: string | null): boolean {
    return this.hasHincha(token) || (!!token && token === this.playerToken);
  }

  confirmProfiles(token: string, profiles: OwnProfiles): void {
    if (this.token !== token) return;
    this.confirmedToken = profiles.hincha ? token : null;
    this.playerToken = profiles.jugador ? token : null;
    this.request?.unsubscribe();
  }

  confirm(token: string): void {
    if (token !== this.token) return;
    this.confirmedToken = token;
    this.request?.unsubscribe();
  }
}
