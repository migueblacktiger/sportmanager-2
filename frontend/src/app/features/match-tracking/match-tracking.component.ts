import { CommonModule } from '@angular/common';
import { Component, Input, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription, interval } from 'rxjs';
import { NEGOCIO_API_URL } from '../../negocio-api.config';
import { TOKEN_KEY } from '../../api.config';
import { MatchTrackingApiService } from './match-tracking-api.service';
import { MatchTrackingSimulatorService } from './match-tracking-simulator.service';

@Component({
  selector: 'app-match-tracking',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './match-tracking.component.html',
  styleUrl: './match-tracking.component.css',
})
export class MatchTrackingComponent implements OnInit, OnDestroy {
  @Input() fanId = 0;
  @Input() admin = false;

  tournaments: any[] = [];
  matches: any[] = [];
  eligiblePlayers: any[] = [];
  tournamentId: number | null = null;
  matchId: number | null = null;
  board: any = null;
  history: any[] = [];
  loading = false;
  busy = false;
  simulationActive = false;
  error = '';
  message = '';
  ballIdentifier = '';
  ballName = '';
  ballConfigurationDirty = false;
  private abort?: AbortController;
  private poll?: Subscription;
  private matchStatusPoll?: Subscription;
  private statusRequest?: Subscription;
  private statusRefreshing = false;
  lastId = 0;

  constructor(private api: MatchTrackingApiService, private simulator: MatchTrackingSimulatorService) {}

  get rosterReady(): boolean {
    const match = this.board?.match;
    const teamIds = new Set((this.board?.players ?? []).map((player: any) => player.teamId));
    return !!match && teamIds.has(match.homeTeam.id) && teamIds.has(match.awayTeam.id);
  }

  get trackingStartBlockReason(): string {
    if (!this.board) return '';
    if (this.board.match?.status === 'finished') return 'El partido finalizó. El seguimiento ya no acepta posiciones nuevas.';
    if (this.board.match?.status === 'cancelled') return 'El partido fue cancelado. El seguimiento ya no acepta posiciones nuevas.';
    if (this.board.match?.status !== 'in_progress') {
      return 'El seguimiento se habilitará cuando Gestión de competencias marque el partido en curso.';
    }
    const missing: string[] = [];
    if (!this.board.ball) missing.push('asignar la pelota');
    if (!this.rosterReady) missing.push('convocar al menos un jugador de cada equipo');
    return missing.length ? `Para iniciar el seguimiento, falta ${missing.join(' y ')}.` : '';
  }

  get canSaveParticipants(): boolean {
    const match = this.board?.match;
    if (!match) return false;
    const selectedTeamIds = new Set(this.eligiblePlayers.filter(player => player.selected).map(player => player.teamId));
    return selectedTeamIds.has(match.homeTeam.id) && selectedTeamIds.has(match.awayTeam.id);
  }

  ngOnInit(): void {
    this.loading = true;
    this.api.tournaments().subscribe({
      next: rows => {
        this.tournaments = rows ?? [];
        this.loading = false;
      },
      error: error => this.fail(error),
    });
  }

  ngOnDestroy(): void {
    this.stopStream();
    this.stopMatchStatusPolling();
    this.stopAutoSimulation();
  }

  onTournamentChange(): void {
    this.stopAutoSimulation();
    this.matchId = null;
    this.matches = [];
    this.board = null;
    this.history = [];
    this.eligiblePlayers = [];
    this.ballConfigurationDirty = false;
    this.stopStream();
    this.stopMatchStatusPolling();
    if (!this.tournamentId) return;
    this.api.matches(this.tournamentId).subscribe({
      next: rows => this.matches = rows ?? [],
      error: error => this.fail(error),
    });
  }

  selectMatch(): void {
    this.stopAutoSimulation();
    this.board = null;
    this.history = [];
    this.eligiblePlayers = [];
    this.ballConfigurationDirty = false;
    this.stopStream();
    this.stopMatchStatusPolling();
    if (!this.tournamentId || !this.matchId) return;
    this.loading = true;
    this.api.board(this.tournamentId, this.matchId).subscribe({
      next: board => {
        this.board = board;
        this.ballConfigurationDirty = false;
        this.startMatchStatusPolling();
        this.lastId = board.tracking?.lastPositionId ?? 0;
        this.ballIdentifier = board.ball?.identifier ?? '';
        this.ballName = board.ball?.name ?? '';
        this.loading = false;
        this.api.positions(this.tournamentId!, this.matchId!).subscribe({
          next: rows => this.applyPositions(rows ?? []),
          error: error => this.fail(error),
        });
        if (this.admin && board.tracking?.status === 'not_started') this.loadEligiblePlayers();
        if (board.tracking?.status === 'active' && board.match?.status === 'in_progress') this.connectStream();
        this.syncAutoSimulation();
      },
      error: error => this.fail(error),
    });
  }

  saveParticipants(): void {
    if (!this.tournamentId || !this.matchId) return;
    const participants = this.eligiblePlayers
      .filter(player => player.selected)
      .map(player => ({ playerId: player.playerId, teamId: player.teamId }));
    this.busy = true;
    this.error = '';
    this.api.configureParticipants(this.tournamentId, this.matchId, participants).subscribe({
      next: rows => {
        this.eligiblePlayers = rows ?? [];
        this.message = 'Convocatoria del partido guardada.';
        this.busy = false;
        this.selectMatch();
      },
      error: error => this.fail(error),
    });
  }

  assignBall(): void {
    if (!this.tournamentId || !this.matchId) return;
    this.busy = true;
    this.error = '';
    this.api.assignBall(this.tournamentId, this.matchId, {
      identifier: this.ballIdentifier.trim(),
      name: this.ballName.trim(),
    }).subscribe({
      next: board => {
        this.board = board;
        this.ballConfigurationDirty = false;
        this.message = `Pelota ${board.ball?.identifier} asignada al partido.`;
        this.busy = false;
      },
      error: error => this.fail(error),
    });
  }

  start(): void {
    if (!this.tournamentId || !this.matchId || !this.admin || this.trackingStartBlockReason) return;
    this.busy = true;
    this.error = '';
    this.api.start(this.tournamentId, this.matchId).subscribe({
      next: board => {
        this.board = board;
        this.lastId = board.tracking?.lastPositionId ?? 0;
        this.message = 'Seguimiento iniciado. Esperando posiciones del simulador.';
        this.busy = false;
        this.connectStream();
        this.syncAutoSimulation();
      },
      error: error => this.fail(error),
    });
  }

  finish(): void {
    if (!this.tournamentId || !this.matchId || !this.admin) return;
    this.busy = true;
    this.stopAutoSimulation();
    this.api.finish(this.tournamentId, this.matchId).subscribe({
      next: board => {
        this.board = board;
        this.message = 'Seguimiento finalizado. El historial se conserva.';
        this.busy = false;
        this.stopStream();
      },
      error: error => {
        this.fail(error);
        this.syncAutoSimulation();
      },
    });
  }

  private loadEligiblePlayers(): void {
    if (!this.tournamentId || !this.matchId) return;
    this.api.eligiblePlayers(this.tournamentId, this.matchId).subscribe({
      next: rows => this.eligiblePlayers = rows ?? [],
      error: error => this.fail(error),
    });
  }

  private startMatchStatusPolling(): void {
    this.stopMatchStatusPolling();
    this.matchStatusPoll = interval(10000).subscribe(() => this.refreshMatchStatus());
  }

  private stopMatchStatusPolling(): void {
    this.matchStatusPoll?.unsubscribe();
    this.matchStatusPoll = undefined;
    this.statusRequest?.unsubscribe();
    this.statusRequest = undefined;
    this.statusRefreshing = false;
  }

  private refreshMatchStatus(): void {
    if (!this.tournamentId || !this.matchId || !this.board || this.statusRefreshing) return;
    this.statusRefreshing = true;
    this.statusRequest = this.api.board(this.tournamentId, this.matchId).subscribe({
      next: latest => {
        this.statusRefreshing = false;
        this.statusRequest = undefined;
        const previousMatchStatus = this.board?.match?.status;
        this.board = latest;
        if (!this.ballConfigurationDirty) {
          this.ballIdentifier = latest.ball?.identifier ?? '';
          this.ballName = latest.ball?.name ?? '';
        }
        this.matches = this.matches.map(match => match.id === this.matchId
          ? { ...match, status: latest.match?.status }
          : match);
        const shouldStream = latest.match?.status === 'in_progress' && latest.tracking?.status === 'active';
        if (shouldStream && !this.abort) this.connectStream();
        else if (!shouldStream && this.abort) this.stopStream();
        this.syncAutoSimulation();
        if (previousMatchStatus !== latest.match?.status
            && ['finished', 'cancelled'].includes(latest.match?.status)
            && latest.tracking?.status === 'active') this.loadMissingPositions();
        this.error = '';
      },
      error: error => {
        this.statusRefreshing = false;
        this.statusRequest = undefined;
        this.error = `No se pudo actualizar el estado del partido: ${
          error?.error?.message || error?.message || 'verifica la conexión y los permisos.'
        }`;
        this.stopMatchStatusPolling();
      },
    });
  }

  private connectStream(): void {
    this.stopStream();
    if (!this.tournamentId || !this.matchId || this.board?.match?.status !== 'in_progress') return;
    this.abort = new AbortController();
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return;
    const url = `${NEGOCIO_API_URL}/tournaments/${this.tournamentId}/matches/${this.matchId}/tracking/stream`;
    void this.readStream(url, token, this.abort.signal);
    this.poll = interval(12000).subscribe(() => this.recoverPositions());
  }

  private async readStream(url: string, token: string, signal: AbortSignal): Promise<void> {
    try {
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
        signal,
      });
      if (!response.ok || !response.body) throw new Error('No fue posible abrir el seguimiento en vivo.');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (!signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() ?? '';
        for (const chunk of chunks) this.handleEvent(chunk);
      }
    } catch {
      if (!signal.aborted) this.recoverPositions();
    }
  }

  private handleEvent(raw: string): void {
    const dataLine = raw.split('\n').find(line => line.startsWith('data:'));
    if (!dataLine) return;
    try {
      const event = JSON.parse(dataLine.slice(5).trim());
      if (event.positions) this.applyPositions(event.positions);
      if (event.tracking && this.board) this.board.tracking = event.tracking;
    } catch {
      this.error = 'Se recibió una actualización de seguimiento no válida.';
    }
  }

  private recoverPositions(): void {
    if (!this.tournamentId || !this.matchId || !this.board || this.board.match?.status !== 'in_progress'
        || this.board.tracking?.status !== 'active') return;
    this.loadMissingPositions();
  }

  private loadMissingPositions(): void {
    if (!this.tournamentId || !this.matchId || !this.board) return;
    this.api.positions(this.tournamentId, this.matchId, this.lastId).subscribe({
      next: rows => this.applyPositions(rows ?? []),
      error: error => this.fail(error),
    });
  }

  private syncAutoSimulation(): void {
    if (!this.admin || !this.tournamentId || !this.matchId || !this.board
        || this.board.match?.status !== 'in_progress' || this.board.tracking?.status !== 'active') {
      this.stopAutoSimulation();
      return;
    }
    const started = this.simulator.start(
      this.tournamentId,
      this.matchId,
      this.board,
      positions => this.applyPositions(positions),
      error => {
        this.simulationActive = false;
        this.fail(error);
      },
    );
    this.simulationActive = this.simulator.isRunning;
    if (started) this.message = 'Simulación automática activa: se generan posiciones ficticias cada segundo.';
  }

  private stopAutoSimulation(): void {
    this.simulator.stop();
    this.simulationActive = false;
  }

  private applyPositions(rows: any[]): void {
    if (!this.board || !rows?.length) return;
    const known = new Set(this.history.map(row => row.id));
    for (const position of rows) {
      this.lastId = Math.max(this.lastId, Number(position.id) || 0);
      if (!known.has(position.id)) this.history.push(position);
      if (position.subject === 'ball') {
        if (this.board.ball) this.board.ball.position = position;
        continue;
      }
      const player = this.board.players?.find(
        (item: any) => item.playerId === position.playerId && item.teamId === position.teamId,
      );
      if (player) player.position = position;
    }
    this.history = this.history.slice(-200);
  }

  private stopStream(): void {
    this.abort?.abort();
    this.abort = undefined;
    this.poll?.unsubscribe();
    this.poll = undefined;
  }

  playerStyle(player: any): Record<string, string> {
    return {
      left: `${player.position?.x ?? -20}%`,
      top: `${player.position?.y ?? -20}%`,
      background: player.color || '#54f05d',
    };
  }

  ballStyle(): Record<string, string> {
    const position = this.board?.ball?.position;
    return { left: `${position?.x ?? -20}%`, top: `${position?.y ?? -20}%` };
  }

  subjectLabel(position: any): string {
    if (position.subject === 'ball') return this.board?.ball?.name ?? 'Pelota';
    const player = this.board?.players?.find(
      (item: any) => item.playerId === position.playerId && item.teamId === position.teamId,
    );
    return player ? `${player.name} · ${player.teamName}` : `Jugador #${position.playerId}`;
  }

  private fail(error: any): void {
    const message = error?.error?.message;
    this.error = Array.isArray(message)
      ? message.join(' · ')
      : typeof message === 'string'
        ? message
        : error?.message || 'No se pudo completar la operación. Verifica el partido, los permisos y la conexión.';
    this.loading = false;
    this.busy = false;
  }
}
