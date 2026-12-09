import { CommonModule } from '@angular/common';
import { Component, Input, OnDestroy, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, forkJoin, Subscription } from 'rxjs';
import {
  TicketSalesApiService, type AdminTicketInventory, type AdminTicketMatch,
  type IssuedTicket, type SaleSetup, type TicketTournament,
} from './ticket-sales-api.service';

interface LocalityRow {
  id: number;
  name: string;
  active: boolean;
  physicalCapacity: number | null;
  physicalDraft: number | null;
  capacityLimit: number | null;
  priceCop: string;
  inventory?: AdminTicketInventory;
}

@Component({
  selector: 'app-ticket-sales-admin',
  imports: [CommonModule, FormsModule],
  templateUrl: './ticket-sales-admin.component.html',
  styleUrl: './ticket-sales.component.css',
})
export class TicketSalesAdminComponent implements OnDestroy {
  private readonly api = inject(TicketSalesApiService);
  private requests = new Subscription();
  private matchesRequest?: Subscription;
  private detailRequest?: Subscription;
  private key = '';

  tournaments: TicketTournament[] = [];
  matches: AdminTicketMatch[] = [];
  tournamentId: number | null = null;
  matchId: number | null = null;
  setup: SaleSetup | null = null;
  rows: LocalityRow[] = [];
  sold: (IssuedTicket & { userId: string })[] = [];
  loadingTournaments = false;
  loadingMatches = false;
  loading = false;
  saving = false;
  error = '';
  message = '';

  @Input({ required: true }) set sessionKey(value: string) {
    if (this.key === value) return;
    this.reset();
    this.key = value;
    if (!value) return;
    this.loadingTournaments = true;
    this.requests.add(this.api.tournaments().pipe(finalize(() => this.loadingTournaments = false)).subscribe({
      next: rows => this.tournaments = rows,
      error: error => this.fail(error),
    }));
  }

  chooseTournament(id: number | null): void {
    this.matchesRequest?.unsubscribe();
    this.tournamentId = id;
    this.matches = [];
    this.chooseMatch(null);
    if (id === null) return;
    this.loadingMatches = true;
    this.matchesRequest = this.api.tournamentMatches(id).pipe(finalize(() => this.loadingMatches = false)).subscribe({
      next: rows => this.matches = rows,
      error: error => this.fail(error),
    });
    this.requests.add(this.matchesRequest);
  }

  chooseMatch(id: number | null): void {
    this.matchId = id;
    this.setup = null;
    this.rows = [];
    this.sold = [];
    this.message = '';
    this.load();
  }

  load(): void {
    this.detailRequest?.unsubscribe();
    const id = this.matchId;
    this.error = '';
    if (id === null) return;
    this.loading = true;
    this.detailRequest = forkJoin({ setup: this.api.saleSetup(id), inventories: this.api.inventories(id),
      sold: this.api.soldTickets(id) }).pipe(finalize(() => this.loading = false)).subscribe({
      next: ({ setup, inventories, sold }) => {
        const indexed = new Map(inventories.map(item => [item.localityId, item]));
        this.setup = setup;
        this.sold = sold;
        this.rows = setup.localities.map(locality => {
          const inventory = indexed.get(locality.id);
          return {
            id: locality.id, name: locality.name, active: locality.active, physicalCapacity: locality.capacity, physicalDraft: locality.capacity,
            capacityLimit: inventory?.capacityLimit ?? null, priceCop: inventory?.priceCop ?? '', inventory,
          };
        });
      },
      error: error => this.fail(error),
    });
    this.requests.add(this.detailRequest);
  }

  toggleSale(): void {
    if (this.matchId === null || !this.setup || this.saving || this.loading) return;
    const enabled = !this.setup.enabled;
    this.saving = true;
    this.error = '';
    this.message = '';
    this.requests.add(this.api.setSale(this.matchId, enabled)
      .pipe(finalize(() => this.saving = false)).subscribe({
        next: result => {
          if (this.setup) this.setup = { ...this.setup, enabled: result.enabled };
          this.message = result.enabled ? 'Venta habilitada.' : 'Venta deshabilitada.';
        },
        error: error => this.fail(error),
      }));
  }

  canSavePhysical(row: LocalityRow): boolean {
    return !this.loading && !this.saving && row.physicalDraft !== null
      && row.physicalDraft !== row.physicalCapacity && Number.isInteger(row.physicalDraft)
      && row.physicalDraft > 0 && row.physicalDraft <= 4294967295;
  }

  savePhysical(row: LocalityRow): void {
    const venueId = this.setup?.venueId;
    if (venueId == null || row.physicalDraft === null || !this.canSavePhysical(row)) return;
    this.saving = true;
    this.error = this.message = '';
    this.requests.add(this.api.updatePhysicalCapacity(venueId, row.id, row.physicalDraft)
      .pipe(finalize(() => this.saving = false)).subscribe({
        next: ({ capacity }) => {
          row.physicalCapacity = row.physicalDraft = capacity;
          this.message = 'Capacidad física actualizada.';
        },
        error: error => this.fail(error),
      }));
  }

  canSave(row: LocalityRow): boolean {
    return !this.loading && !this.saving && row.active && row.capacityLimit !== null && row.physicalCapacity !== null
      && Number.isInteger(row.capacityLimit) && row.capacityLimit >= 1 && row.capacityLimit <= row.physicalCapacity
      && /^[1-9]\d{0,14}$/.test(row.priceCop);
  }

  save(row: LocalityRow): void {
    if (this.matchId === null || !this.canSave(row) || row.capacityLimit === null) return;
    this.saving = true;
    this.error = '';
    this.message = '';
    this.requests.add(this.api.configure(this.matchId, row.id, row.capacityLimit, row.priceCop)
      .pipe(finalize(() => this.saving = false)).subscribe({
        next: inventory => {
          row.inventory = inventory;
          row.capacityLimit = inventory.capacityLimit;
          row.priceCop = inventory.priceCop;
          this.message = 'Inventario actualizado.';
        },
        error: error => this.fail(error),
      }));
  }

  matchLabel(match: AdminTicketMatch): string {
    const home = match.homeTeamName || match.homeTeam?.name;
    const away = match.awayTeamName || match.awayTeam?.name;
    return home && away ? home + ' vs. ' + away : 'Partido #' + match.id;
  }

  private fail(error: unknown): void { this.error = this.api.errorMessage(error); }

  private reset(): void {
    this.requests.unsubscribe();
    this.requests = new Subscription();
    this.tournamentId = this.matchId = null;
    this.tournaments = [];
    this.matches = [];
    this.rows = [];
    this.sold = [];
    this.setup = null;
    this.error = this.message = '';
  }

  ngOnDestroy(): void { this.reset(); }
}
