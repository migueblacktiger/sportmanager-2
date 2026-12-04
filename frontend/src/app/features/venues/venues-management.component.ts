import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { SaveVenueRequest, VenueDto, VenuesApiService } from './venues-api.service';

@Component({
  selector: 'app-venues-management',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './venues-management.component.html',
  styleUrl: './venues-management.component.css',
})
export class VenuesManagementComponent implements OnInit {
  private readonly api = inject(VenuesApiService);
  @ViewChild('editor', { static: true }) private editor!: ElementRef<HTMLDialogElement>;
  @ViewChild('venueForm') private formDirective?: NgForm;

  venues: VenueDto[] = [];
  selected: VenueDto | null = null;
  editing: VenueDto | null = null;
  loading = false;
  loaded = false;
  detailLoading = false;
  saving = false;
  error = '';
  formError = '';
  message = '';
  search = '';
  form = this.blankForm();

  ngOnInit(): void { void this.refresh(); }

  get busy(): boolean { return this.loading || this.detailLoading || this.saving; }

  get filteredVenues(): VenueDto[] {
    const query = this.search.trim().toLocaleLowerCase('es');
    return this.venues.filter(venue =>
      [
        venue.name,
        venue.address ?? '',
        venue.description ?? '',
        venue.parentVenue?.name ?? '',
        ...venue.childVenues.map(child => child.name),
      ].join(' ').toLocaleLowerCase('es').includes(query));
  }

  get availableParents(): VenueDto[] {
    if (!this.editing) return this.venues;
    const excluded = new Set<number>([this.editing.id]);
    const pending = [this.editing.id];
    while (pending.length) {
      const parentId = pending.pop();
      if (parentId === undefined) continue;
      for (const venue of this.venues) {
        if (venue.parentVenueId === parentId && !excluded.has(venue.id)) {
          excluded.add(venue.id);
          pending.push(venue.id);
        }
      }
    }
    return this.venues.filter(venue => !excluded.has(venue.id));
  }

  get validationMessage(): string {
    const name = this.form.name.trim();
    if (!name) return 'Ingresa el nombre del escenario.';
    if ([...name].length > 180) return 'El nombre no puede superar 180 caracteres.';
    if (this.form.address.length > 255) return 'La dirección no puede superar 255 caracteres.';
    if ([...this.form.description].length > 65535) return 'La descripción supera el tamaño permitido.';
    if (this.form.parentVenueId !== null
        && (!Number.isInteger(this.form.parentVenueId) || this.form.parentVenueId < 1)) {
      return 'Selecciona un escenario padre válido.';
    }
    return '';
  }

  get validFields(): boolean { return this.validationMessage === ''; }

  trackId(_index: number, venue: VenueDto): number { return venue.id; }

  parentName(venue: VenueDto): string {
    return venue.parentVenue?.name
      ?? this.venues.find(candidate => candidate.id === venue.parentVenueId)?.name
      ?? 'No registrado';
  }

  async refresh(): Promise<boolean> {
    if (this.loading) return false;
    this.loading = true;
    this.error = '';
    try {
      this.venues = await firstValueFrom(this.api.findAll());
      this.loaded = true;
      if (this.selected) {
        this.selected = this.venues.find(item => item.id === this.selected?.id) ?? null;
      }
      return true;
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
      return false;
    } finally { this.loading = false; }
  }

  async showDetail(venue: VenueDto): Promise<void> {
    if (this.busy) return;
    this.detailLoading = true;
    this.error = '';
    try {
      this.selected = await firstValueFrom(this.api.findOne(venue.id));
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
    } finally { this.detailLoading = false; }
  }

  openNew(): void {
    if (this.busy || !this.loaded) return;
    this.editing = null;
    this.form = this.blankForm();
    this.showEditor();
  }

  async openEdit(venue: VenueDto): Promise<void> {
    if (this.busy) return;
    this.detailLoading = true;
    this.error = '';
    try {
      this.editing = await firstValueFrom(this.api.findOne(venue.id));
      this.form = {
        name: this.editing.name,
        address: this.editing.address ?? '',
        description: this.editing.description ?? '',
        parentVenueId: this.editing.parentVenueId,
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
    if (this.saving) return;
    if (!this.validFields) {
      this.formError = this.validationMessage;
      return;
    }
    this.formError = '';
    this.saving = true;
    this.message = '';
    const body: SaveVenueRequest = {
      name: this.form.name.trim(),
      address: this.form.address.trim() || null,
      description: this.form.description.trim() || null,
      parentVenueId: this.form.parentVenueId,
    };
    try {
      if (this.editing) await firstValueFrom(this.api.update(this.editing.id, body));
      else await firstValueFrom(this.api.create(body));
      this.editor.nativeElement.close();
      this.message = this.editing
        ? 'Escenario actualizado correctamente.'
        : 'Escenario creado correctamente.';
      if (!await this.refresh()) this.message = '';
      this.selected = this.editing
        ? this.venues.find(item => item.id === this.editing?.id) ?? this.selected
        : this.selected;
    } catch (error: unknown) {
      this.formError = this.api.errorMessage(error);
    } finally { this.saving = false; }
  }

  async toggleActive(venue: VenueDto): Promise<void> {
    if (this.busy) return;
    this.saving = true;
    this.message = '';
    this.error = '';
    try {
      await firstValueFrom(this.api.update(venue.id, { active: !venue.active }));
      this.message = venue.active
        ? 'Escenario desactivado correctamente.'
        : 'Escenario activado correctamente.';
      if (!await this.refresh()) this.message = '';
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
    } finally { this.saving = false; }
  }

  async remove(venue: VenueDto): Promise<void> {
    if (this.busy || !window.confirm(
      `¿Eliminar «${venue.name}»? No será posible si tiene subescenarios o partidos asociados.`,
    )) return;
    this.saving = true;
    this.message = '';
    this.error = '';
    try {
      await firstValueFrom(this.api.remove(venue.id));
      if (this.selected?.id === venue.id) this.selected = null;
      this.message = 'Escenario eliminado correctamente.';
      if (!await this.refresh()) this.message = '';
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
    } finally { this.saving = false; }
  }

  private blankForm() {
    return {
      name: '',
      address: '',
      description: '',
      parentVenueId: null as number | null,
    };
  }
}
