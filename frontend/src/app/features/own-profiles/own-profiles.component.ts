import { CommonModule } from '@angular/common';
import { Component, DestroyRef, EventEmitter, OnInit, Output, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators, type AbstractControl } from '@angular/forms';
import { finalize } from 'rxjs';
import { OwnProfilesApiService, type CompleteOwnProfilesRequest, type OwnProfiles } from './own-profiles-api.service';

@Component({
  selector: 'app-own-profiles',
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './own-profiles.component.html',
  styleUrl: './own-profiles.component.css',
})
export class OwnProfilesComponent implements OnInit {
  private readonly api = inject(OwnProfilesApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder).nonNullable;

  @Output() hinchaConfirmed = new EventEmitter<void>();
  @Output() profilesConfirmed = new EventEmitter<OwnProfiles>();

  readonly form = this.fb.group({
    hincha: false,
    jugador: false,
    player: this.fb.group({
      name: ['', [Validators.required, Validators.pattern(/\S/u), Validators.maxLength(180)]],
      identification: ['', Validators.maxLength(80)],
      description: ['', (control: AbstractControl<string>) =>
        new TextEncoder().encode(control.value).length > 65535 ? { byteLength: true } : null],
    }),
  });

  profiles: OwnProfiles | null = null;
  loading = false;
  saving = false;
  error = '';
  success = '';

  get playerFields() { return this.form.controls.player.controls; }
  get wantsFan() { return this.profiles?.hincha === false && this.form.controls.hincha.value; }
  get wantsPlayer() { return this.profiles?.jugador === null && this.form.controls.jugador.value; }

  ngOnInit(): void { this.load(); }

  load(): void {
    if (this.loading || this.saving) return;
    this.loading = true;
    this.error = '';
    this.api.get().pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading = false)).subscribe({
      next: profiles => this.acceptProfiles(profiles),
      error: error => this.error = this.api.errorMessage(error),
    });
  }

  save(): void {
    if (this.loading || this.saving || (!this.wantsFan && !this.wantsPlayer)) return;
    this.error = '';
    this.success = '';
    const body: CompleteOwnProfilesRequest = {};
    if (this.wantsFan) body.hincha = true;
    if (this.wantsPlayer) {
      const playerForm = this.form.controls.player;
      if (playerForm.invalid) {
        playerForm.markAllAsTouched();
        this.error = 'Revisa los campos del perfil de Jugador.';
        return;
      }
      const { name, identification, description } = playerForm.getRawValue();
      body.jugador = { name: name.trim(), identification: identification.trim() || null, description: description.trim() || null };
    }

    this.saving = true;
    this.api.complete(body).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.saving = false)).subscribe({
      next: profiles => {
        this.acceptProfiles(profiles);
        this.form.reset();
        this.success = body.hincha && body.jugador ? 'Completaste tus perfiles de Hincha y Jugador.'
          : body.hincha ? 'Completaste tu perfil de Hincha.' : 'Completaste tu perfil de Jugador.';
      },
      error: error => this.error = this.api.errorMessage(error),
    });
  }

  private acceptProfiles(profiles: OwnProfiles): void {
    this.profiles = profiles;
    this.profilesConfirmed.emit(profiles);
    if (profiles.hincha) this.hinchaConfirmed.emit();
  }
}
