import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import {
  LocalityVenueDto,
  SaveVenueLocalityRequest,
  VenueLocalityDto,
  VenueLocalitiesApiService,
} from './venue-localities-api.service';

@Component({
  selector: 'app-venue-localities-management',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './venue-localities-management.component.html',
  styleUrl: './venue-localities-management.component.css',
})
export class VenueLocalitiesManagementComponent implements OnInit {
  private readonly api = inject(VenueLocalitiesApiService);
  @ViewChild('editor', { static: true }) private editor!: ElementRef<HTMLDialogElement>;
  @ViewChild('localityForm') private formDirective?: NgForm;

  venues: LocalityVenueDto[] = [];
  localities: VenueLocalityDto[] = [];
  selectedVenueId: number | null = null;
  selected: VenueLocalityDto | null = null;
  editing: VenueLocalityDto | null = null;
  loadingVenues = false;
  loadingLocalities = false;
  detailLoading = false;
  saving = false;
  loaded = false;
  error = '';
  formError = '';
  message = '';
  form = this.blankForm();

  ngOnInit(): void { void this.loadVenues(); }

  get busy(): boolean {
    return this.loadingVenues || this.loadingLocalities || this.detailLoading || this.saving;
  }

  get selectedVenue(): LocalityVenueDto | undefined {
    return this.venues.find(venue => venue.id === this.selectedVenueId);
  }

  get validationMessage(): string {
    const name = this.form.name.trim();
    if (!name) return 'Ingresa el nombre de la localidad.';
    if ([...name].length > 180) return 'El nombre no puede superar 180 caracteres.';
    if ([...this.form.description].length > 65535) {
      return 'La descripción supera el tamaño permitido.';
    }
    return '';
  }

  get validFields(): boolean { return this.validationMessage === ''; }

  trackId(_index: number, locality: VenueLocalityDto): number { return locality.id; }

  async loadVenues(): Promise<void> {
    if (this.loadingVenues) return;
    this.loadingVenues = true;
    this.error = '';
    this.message = '';
    try {
      this.venues = await firstValueFrom(this.api.venues());
      this.loaded = true;
      if (!this.venues.some(venue => venue.id === this.selectedVenueId)) {
        this.selectedVenueId = this.venues[0]?.id ?? null;
      }
      if (this.selectedVenueId === null) {
        this.localities = [];
        this.selected = null;
      } else {
        await this.loadLocalities();
      }
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
    } finally { this.loadingVenues = false; }
  }

  async onVenueChange(): Promise<void> {
    this.selected = null;
    this.message = '';
    this.formError = '';
    await this.loadLocalities();
  }

  async loadLocalities(): Promise<boolean> {
    const venueId = this.selectedVenueId;
    if (venueId === null) {
      this.localities = [];
      this.selected = null;
      return true;
    }
    if (this.loadingLocalities) return false;
    this.loadingLocalities = true;
    this.error = '';
    try {
      this.localities = await firstValueFrom(this.api.findAll(venueId));
      if (this.selected && this.selected.venueId === venueId) {
        this.selected = this.localities.find(item => item.id === this.selected?.id) ?? null;
      }
      return true;
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
      return false;
    } finally { this.loadingLocalities = false; }
  }

  async showDetail(locality: VenueLocalityDto): Promise<void> {
    const venueId = this.selectedVenueId;
    if (this.busy || venueId === null) return;
    this.detailLoading = true;
    this.error = '';
    try {
      this.selected = await firstValueFrom(this.api.findOne(venueId, locality.id));
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
    } finally { this.detailLoading = false; }
  }

  openNew(): void {
    if (this.busy || this.selectedVenueId === null) return;
    this.editing = null;
    this.form = this.blankForm();
    this.showEditor();
  }

  async openEdit(locality: VenueLocalityDto): Promise<void> {
    const venueId = this.selectedVenueId;
    if (this.busy || venueId === null) return;
    this.detailLoading = true;
    this.error = '';
    try {
      this.editing = await firstValueFrom(this.api.findOne(venueId, locality.id));
      this.selected = this.editing;
      this.form = {
        name: this.editing.name,
        description: this.editing.description ?? '',
        active: this.editing.active,
      };
      this.showEditor();
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
    } finally { this.detailLoading = false; }
  }

  private showEditor(): void {
    this.formError = '';
    this.message = '';
    this.formDirective?.resetForm(this.form);
    this.editor.nativeElement.showModal();
  }

  closeEditor(): void { if (!this.saving) this.editor.nativeElement.close(); }
  cancelEditor(event: Event): void { if (this.saving) event.preventDefault(); }

  async save(): Promise<void> {
    const venueId = this.selectedVenueId;
    if (this.saving) return;
    if (venueId === null) {
      this.formError = 'Selecciona un escenario deportivo.';
      return;
    }
    if (!this.validFields) {
      this.formError = this.validationMessage;
      return;
    }
    this.formError = '';
    this.error = '';
    this.message = '';
    this.saving = true;
    const body: SaveVenueLocalityRequest = {
      name: this.form.name.trim(),
      description: this.form.description.trim() || null,
      ...(this.editing ? { active: this.form.active } : {}),
    };
    try {
      if (this.editing) await firstValueFrom(this.api.update(venueId, this.editing.id, body));
      else await firstValueFrom(this.api.create(venueId, body));
      this.editor.nativeElement.close();
      this.selected = null;
      if (await this.loadLocalities()) {
        this.message = this.editing
          ? 'Localidad actualizada correctamente.'
          : 'Localidad creada correctamente.';
      }
    } catch (error: unknown) {
      this.formError = this.api.errorMessage(error);
    } finally { this.saving = false; }
  }

  async toggleActive(locality: VenueLocalityDto): Promise<void> {
    const venueId = this.selectedVenueId;
    if (this.busy || venueId === null) return;
    this.saving = true;
    this.error = '';
    this.message = '';
    try {
      await firstValueFrom(this.api.update(venueId, locality.id, { active: !locality.active }));
      if (await this.loadLocalities()) {
        this.message = locality.active
          ? 'Localidad desactivada correctamente.'
          : 'Localidad activada correctamente.';
      }
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
    } finally { this.saving = false; }
  }

  async remove(locality: VenueLocalityDto): Promise<void> {
    const venueId = this.selectedVenueId;
    if (this.busy || venueId === null || !window.confirm(
      `¿Eliminar «${locality.name}» del escenario «${this.selectedVenue?.name ?? ''}»? El escenario no se eliminará.`,
    )) return;
    this.saving = true;
    this.error = '';
    this.message = '';
    try {
      await firstValueFrom(this.api.remove(venueId, locality.id));
      if (this.selected?.id === locality.id) this.selected = null;
      if (await this.loadLocalities()) this.message = 'Localidad eliminada correctamente.';
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
    } finally { this.saving = false; }
  }

  private blankForm() {
    return { name: '', description: '', active: true };
  }
}
