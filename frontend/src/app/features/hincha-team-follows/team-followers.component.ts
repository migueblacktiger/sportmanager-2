import { CommonModule } from '@angular/common';
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { TeamFollowsApiService, type TeamFollowerDto } from './team-follows-api.service';

@Component({
  selector: 'app-team-followers',
  imports: [CommonModule, FormsModule],
  templateUrl: './team-followers.component.html',
  styleUrl: './team-follows.component.css',
})
export class TeamFollowersComponent {
  private readonly api = inject(TeamFollowsApiService);
  private readonly destroyRef = inject(DestroyRef);

  teamId: number | null = null;
  result: { teamId: number; followers: TeamFollowerDto[] } | null = null;
  loading = false;
  error = '';

  load(): void {
    if (this.loading) return;
    const teamId = this.teamId;
    this.result = null;
    this.error = '';
    if (teamId === null || !Number.isInteger(teamId) || teamId < 1 || teamId > 2147483647) {
      this.error = 'Ingresa un ID de equipo entero y mayor que cero.';
      return;
    }

    this.loading = true;
    this.api.followers(teamId).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading = false)).subscribe({
      next: followers => this.result = { teamId, followers },
      error: error => this.error = this.api.errorMessage(error),
    });
  }
}
