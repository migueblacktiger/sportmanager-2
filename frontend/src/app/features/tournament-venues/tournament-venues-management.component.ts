import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, forkJoin } from 'rxjs';
import {
  TournamentVenuesApiService,
  TournamentOptionDto,
  TournamentVenueDto,
  VenueOptionDto,
} from './tournament-venues-api.service';

@Component({
  selector: 'app-tournament-venues-management',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './tournament-venues-management.component.html',
  styleUrl: './tournament-venues-management.component.css',
})
export class TournamentVenuesManagementComponent implements OnInit {
  private readonly api = inject(TournamentVenuesApiService);

  tournaments: TournamentOptionDto[] = [];
  venues: VenueOptionDto[] = [];
  tournamentVenues: TournamentVenueDto[] = [];
  venueTournaments: TournamentVenueDto[] = [];
  selectedTournamentId: number | null = null;
  selectedVenueId: number | null = null;
  selectedVenueToAssignId: number | null = null;
  loading = false;
  loadingTournamentVenues = false;
  loadingVenueTournaments = false;
  saving = false;
  loaded = false;
  error = '';
  message = '';

  ngOnInit(): void { void this.loadCatalog(); }

  get busy(): boolean {
    return this.loading || this.loadingTournamentVenues || this.loadingVenueTournaments || this.saving;
  }

  get availableVenues(): VenueOptionDto[] {
    const assigned = new Set(this.tournamentVenues.map(association => association.venueId));
    return this.venues.filter(venue => venue.active && !assigned.has(venue.id));
  }

  get selectedTournament(): TournamentOptionDto | undefined {
    return this.tournaments.find(tournament => tournament.id === this.selectedTournamentId);
  }

  get selectedVenue(): VenueOptionDto | undefined {
    return this.venues.find(venue => venue.id === this.selectedVenueId);
  }

  trackTournamentId(_index: number, association: TournamentVenueDto): number {
    return association.tournamentId;
  }

  trackVenueId(_index: number, association: TournamentVenueDto): number {
    return association.venueId;
  }

  async loadCatalog(): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    this.error = '';
    this.message = '';
    try {
      const catalogs = await firstValueFrom(forkJoin({
        tournaments: this.api.tournaments(),
        venues: this.api.venues(),
      }));
      this.tournaments = catalogs.tournaments;
      this.venues = catalogs.venues;
      this.loaded = true;
      this.selectedTournamentId = this.tournaments[0]?.id ?? null;
      this.selectedVenueId = this.venues[0]?.id ?? null;
      await this.refreshAssociationLists();
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
    } finally { this.loading = false; }
  }

  async onTournamentChange(): Promise<void> {
    this.selectedVenueToAssignId = null;
    this.message = '';
    await this.loadTournamentVenues();
  }

  async onVenueChange(): Promise<void> {
    this.message = '';
    await this.loadVenueTournaments();
  }

  async refreshAssociationLists(): Promise<boolean> {
    const tournamentId = this.selectedTournamentId;
    const venueId = this.selectedVenueId;
    if (tournamentId === null || venueId === null) {
      this.tournamentVenues = [];
      this.venueTournaments = [];
      return true;
    }
    this.loadingTournamentVenues = true;
    this.loadingVenueTournaments = true;
    this.error = '';
    try {
      const [tournamentVenues, venueTournaments] = await Promise.all([
        firstValueFrom(this.api.findVenuesByTournament(tournamentId)),
        firstValueFrom(this.api.findTournamentsByVenue(venueId)),
      ]);
      this.tournamentVenues = tournamentVenues;
      this.venueTournaments = venueTournaments;
      this.selectedVenueToAssignId = null;
      return true;
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
      return false;
    } finally {
      this.loadingTournamentVenues = false;
      this.loadingVenueTournaments = false;
    }
  }

  async loadTournamentVenues(): Promise<void> {
    if (this.selectedTournamentId === null) {
      this.tournamentVenues = [];
      return;
    }
    this.loadingTournamentVenues = true;
    this.error = '';
    try {
      this.tournamentVenues = await firstValueFrom(
        this.api.findVenuesByTournament(this.selectedTournamentId),
      );
      this.selectedVenueToAssignId = null;
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
    } finally { this.loadingTournamentVenues = false; }
  }

  async loadVenueTournaments(): Promise<void> {
    if (this.selectedVenueId === null) {
      this.venueTournaments = [];
      return;
    }
    this.loadingVenueTournaments = true;
    this.error = '';
    try {
      this.venueTournaments = await firstValueFrom(
        this.api.findTournamentsByVenue(this.selectedVenueId),
      );
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
    } finally { this.loadingVenueTournaments = false; }
  }

  async assign(): Promise<void> {
    if (this.saving) return;
    if (this.selectedTournamentId === null || this.selectedVenueToAssignId === null) {
      this.error = 'Selecciona un torneo y un escenario activo.';
      return;
    }
    const venue = this.venues.find(item => item.id === this.selectedVenueToAssignId);
    if (!venue?.active) {
      this.error = 'Solo se pueden asignar escenarios activos.';
      return;
    }
    this.saving = true;
    this.error = '';
    this.message = '';
    try {
      await firstValueFrom(this.api.assign(this.selectedTournamentId, venue.id));
      this.selectedVenueId = venue.id;
      if (await this.refreshAssociationLists()) {
        this.message = `«${venue.name}» se asignó a «${this.selectedTournament?.name ?? 'el torneo'}».`;
      }
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
    } finally { this.saving = false; }
  }

  async remove(association: TournamentVenueDto): Promise<void> {
    if (this.busy || !window.confirm(
      `¿Retirar «${association.venue.name}» de «${association.tournament.name}»? El torneo y el escenario no se eliminarán.`,
    )) return;
    this.saving = true;
    this.error = '';
    this.message = '';
    try {
      await firstValueFrom(this.api.remove(association.tournamentId, association.venueId));
      this.selectedVenueId = association.venueId;
      if (await this.refreshAssociationLists()) {
        this.message = `«${association.venue.name}» se retiró de «${association.tournament.name}».`;
      }
    } catch (error: unknown) {
      this.error = this.api.errorMessage(error);
    } finally { this.saving = false; }
  }
}
