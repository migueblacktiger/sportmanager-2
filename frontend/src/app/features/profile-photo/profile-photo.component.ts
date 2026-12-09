import { CommonModule } from '@angular/common';
import { Component, EventEmitter, OnDestroy, OnInit, Output } from '@angular/core';
import { ApiService } from '../../api.service';
import { firstValueFrom, Subscription } from 'rxjs';

@Component({
  selector: 'app-profile-photo',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './profile-photo.component.html',
  styleUrl: './profile-photo.component.css',
})
export class ProfilePhotoComponent implements OnInit, OnDestroy {
  @Output() readonly photoChanged = new EventEmitter<void>();

  photoUrl: string | null = null;
  previewUrl: string | null = null;
  selectedPhoto: File | null = null;
  busy = false;
  error = '';
  message = '';
  private photoRequest?: Subscription;

  constructor(private readonly api: ApiService) {}

  ngOnInit(): void {
    this.loadPhoto();
  }

  ngOnDestroy(): void {
    this.photoRequest?.unsubscribe();
    this.releasePreview();
    this.releasePhoto();
  }

  get displayUrl(): string | null {
    return this.previewUrl ?? this.photoUrl;
  }

  selectPhoto(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    this.error = '';
    this.message = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      this.error = 'Selecciona una imagen JPEG o PNG.';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.error = 'La foto no debe superar 5 MB.';
      return;
    }

    this.releasePreview();
    this.selectedPhoto = file;
    this.previewUrl = URL.createObjectURL(file);
  }

  async savePhoto(): Promise<void> {
    if (!this.selectedPhoto || this.busy) return;
    this.busy = true;
    this.error = '';
    this.message = '';
    try {
      await firstValueFrom(this.api.saveMyProfilePhoto(this.selectedPhoto));
      this.selectedPhoto = null;
      this.releasePreview();
      this.loadPhoto();
      this.photoChanged.emit();
      this.message = 'Foto de perfil guardada.';
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
    } finally {
      this.busy = false;
    }
  }

  async deletePhoto(): Promise<void> {
    if (!this.photoUrl || this.busy) return;
    this.busy = true;
    this.error = '';
    this.message = '';
    try {
      await firstValueFrom(this.api.deleteMyProfilePhoto());
      this.releasePhoto();
      this.selectedPhoto = null;
      this.releasePreview();
      this.photoChanged.emit();
      this.message = 'Foto de perfil eliminada.';
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
    } finally {
      this.busy = false;
    }
  }

  private loadPhoto(): void {
    this.photoRequest?.unsubscribe();
    this.photoRequest = this.api.getMyProfilePhoto().subscribe({
      next: blob => {
        this.releasePhoto();
        if (blob.size) this.photoUrl = URL.createObjectURL(blob);
      },
      error: error => {
        this.releasePhoto();
        if (error?.status !== 404) this.error = this.api.errorMessage(error);
      },
    });
  }

  private releasePreview(): void {
    if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
    this.previewUrl = null;
  }

  private releasePhoto(): void {
    if (this.photoUrl) URL.revokeObjectURL(this.photoUrl);
    this.photoUrl = null;
  }
}
