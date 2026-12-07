import { Injectable } from '@angular/core';
import { concatMap, exhaustMap, from, map, Subscription, timer, toArray } from 'rxjs';
import {
  MatchTrackingApiService, MatchTrackingPosition, MatchTrackingPositionInput,
} from './match-tracking-api.service';

interface Point {
  x: number;
  y: number;
}

interface SimulationPlayer {
  playerId: number;
  teamId: number;
  side: 'home' | 'away';
  position?: Point | null;
}

interface SimulationBoard {
  match: { status: string };
  tracking: { status: string };
  players: SimulationPlayer[];
  ball: { identifier?: string; name?: string; position?: Point | null } | null;
}

interface SimulationState {
  players: SimulationPlayer[];
  anchors: Map<string, Point>;
  positions: Map<string, Point>;
  ball: Point;
  carrier: SimulationPlayer | null;
  tick: number;
}

const MAX_POSITIONS_PER_REQUEST = 100;
const SIMULATION_INTERVAL_MS = 1000;

@Injectable({ providedIn: 'root' })
export class MatchTrackingSimulatorService {
  private subscription?: Subscription;
  private matchKey?: string;
  private state?: SimulationState;

  constructor(private api: MatchTrackingApiService) {}

  get isRunning(): boolean {
    return !!this.subscription && !this.subscription.closed;
  }

  start(
    tournamentId: number,
    matchId: number,
    board: SimulationBoard,
    onPositions: (positions: MatchTrackingPosition[]) => void,
    onError: (error: unknown) => void,
  ): boolean {
    if (board.match.status !== 'in_progress' || board.tracking.status !== 'active'
        || !board.ball?.identifier || !board.players?.length) return false;

    const key = `${tournamentId}:${matchId}`;
    if (this.isRunning && this.matchKey === key) return false;
    this.stop();

    const state = this.createState(board);
    if (!state) return false;
    this.matchKey = key;
    this.state = state;
    this.subscription = timer(0, SIMULATION_INTERVAL_MS).pipe(
      exhaustMap(() => this.recordTick(tournamentId, matchId, state)),
    ).subscribe({
      next: onPositions,
      error: error => {
        this.stop();
        onError(error);
      },
    });
    return true;
  }

  stop(): void {
    this.subscription?.unsubscribe();
    this.subscription = undefined;
    this.matchKey = undefined;
    this.state = undefined;
  }

  private createState(board: SimulationBoard): SimulationState | null {
    const players = board.players;
    if (!['home', 'away'].every(side => players.some(player => player.side === side))) return null;

    const anchors = new Map<string, Point>();
    for (const side of ['home', 'away'] as const) {
      const team = players.filter(player => player.side === side);
      team.forEach((player, index) => {
        const lane = (index + 1) / (team.length + 1);
        const depth = 12 + (index % 4) * 11;
        anchors.set(this.playerKey(player), {
          x: side === 'home' ? depth + 5 : 95 - depth,
          y: lane * 100,
        });
      });
    }

    const positions = new Map(players.map(player => {
      const anchor = anchors.get(this.playerKey(player))!;
      return [this.playerKey(player), this.validPoint(player.position) ? { ...player.position } : { ...anchor }];
    }));
    return {
      players,
      anchors,
      positions,
      ball: this.validPoint(board.ball?.position) ? { ...board.ball.position } : { x: 50, y: 50 },
      carrier: null,
      tick: 0,
    };
  }

  private recordTick(tournamentId: number, matchId: number, state: SimulationState) {
    const positions = this.nextPositions(state);
    const batches: MatchTrackingPositionInput[][] = [];
    for (let offset = 0; offset < positions.length; offset += MAX_POSITIONS_PER_REQUEST) {
      batches.push(positions.slice(offset, offset + MAX_POSITIONS_PER_REQUEST));
    }
    return from(batches).pipe(
      concatMap(batch => this.api.recordPositions(tournamentId, matchId, batch)),
      toArray(),
      map(results => results.flatMap(result => result.positions)),
    );
  }

  private nextPositions(state: SimulationState): MatchTrackingPositionInput[] {
    state.tick += 1;
    const positions: MatchTrackingPositionInput[] = [];
    const wave = Math.sin(state.tick / 8) * 12;

    for (const player of state.players) {
      const key = this.playerKey(player);
      const anchor = state.anchors.get(key)!;
      const current = state.positions.get(key)!;
      const push = player.side === 'home' ? wave : -wave;
      current.x = this.clamp(current.x + (anchor.x + push - current.x) * 0.25 + this.jitter(2.5));
      current.y = this.clamp(current.y + (anchor.y - current.y) * 0.25 + this.jitter(2.5));
      positions.push({
        subject: 'player',
        playerId: player.playerId,
        teamId: player.teamId,
        x: this.round(current.x),
        y: this.round(current.y),
      });
    }

    if (!state.carrier || Math.random() < 0.15) {
      state.carrier = state.players[Math.floor(Math.random() * state.players.length)];
    }
    const target = state.positions.get(this.playerKey(state.carrier))!;
    state.ball.x = this.clamp(state.ball.x + (target.x - state.ball.x) * 0.6 + this.jitter(1));
    state.ball.y = this.clamp(state.ball.y + (target.y - state.ball.y) * 0.6 + this.jitter(1));
    positions.push({ subject: 'ball', x: this.round(state.ball.x), y: this.round(state.ball.y) });
    return positions;
  }

  private validPoint(point?: Point | null): point is Point {
    return !!point && Number.isFinite(point.x) && Number.isFinite(point.y);
  }

  private playerKey(player: SimulationPlayer): string {
    return `${player.playerId}:${player.teamId}`;
  }

  private clamp(value: number): number {
    return Math.min(100, Math.max(0, value));
  }

  private round(value: number): number {
    return Math.round(value * 100) / 100;
  }

  private jitter(amount: number): number {
    return (Math.random() - 0.5) * 2 * amount;
  }
}
