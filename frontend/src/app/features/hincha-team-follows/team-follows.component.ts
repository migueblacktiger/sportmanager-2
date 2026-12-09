import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin } from 'rxjs';
import type { TeamDto } from '../teams/teams-api.service';
import { TeamFollowsApiService } from './team-follows-api.service';

@Component({
  selector: 'app-team-follows',
  imports: [CommonModule],
  templateUrl: './team-follows.component.html',
  styleUrl: './team-follows.component.css',
})
export class TeamFollowsComponent implements OnInit {
  private readonly api = inject(TeamFollowsApiService);
  private readonly destroyRef = inject(DestroyRef);

  available: TeamDto[] = [];
  followed: TeamDto[] = [];
  readonly pending = new Set<number>();
  loading = false;
  loaded = false;
  error = '';
  success = '';

  get unfollowed(): TeamDto[] {
    const followedIds = new Set(this.followed.map(team => team.id));
    return this.available.filter(team => !followedIds.has(team.id));
  }

  ngOnInit(): void { this.load(); }

  load(): void {
    if (this.loading || this.pending.size) return;
    this.loading = true;
    this.loaded = false;
    this.error = '';
    this.success = '';
    forkJoin({ available: this.api.availableTeams(), followed: this.api.myTeams() })
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading = false)).subscribe({
        next: lists => {
          this.available = lists.available;
          this.followed = lists.followed;
          this.loaded = true;
        },
        error: error => this.error = this.api.errorMessage(error),
      });
  }

  changeFollow(team: TeamDto, follow: boolean): void {
    if (!this.loaded || this.loading || this.pending.has(team.id)) return;
    const current = this.followed.some(favourite => favourite.id === team.id);
    if (follow === current || (follow && !this.available.some(available => available.id === team.id))) return;

    this.pending.add(team.id);
    this.error = '';
    this.success = '';
    const request = follow ? this.api.follow(team.id) : this.api.unfollow(team.id);
    request.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.pending.delete(team.id))).subscribe({
      next: () => {
        this.followed = follow ? [...this.followed, team] : this.followed.filter(favourite => favourite.id !== team.id);
        this.success = follow ? `Ahora sigues a ${team.name}.` : `Dejaste de seguir a ${team.name}.`;
      },
      error: error => this.error = this.api.errorMessage(error),
    });
  }

  trackTeam(_index: number, team: TeamDto): number { return team.id; }
}
