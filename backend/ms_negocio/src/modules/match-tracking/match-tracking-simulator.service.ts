import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { join } from 'node:path';
import { Subscription } from 'rxjs';
import { TrackingSubject } from './match-tracking.constants';
import { MatchTrackingEventsService, TrackingEvent } from './match-tracking-events.service';
import { MatchTrackingService } from './match-tracking.service';
import { MatchTrackingRepository } from './repositories/match-tracking.repository';

const RECONCILE_INTERVAL_MS = 10000;
const WORKER_RESTART_DELAY_MS = 3000;
const MAX_WORKER_MESSAGE_LENGTH = 1024 * 1024;

interface SimulationTarget {
  tournamentId: number;
  matchId: number;
}

interface WorkerPositionMessage extends SimulationTarget {
  type: 'positions';
  positions: Array<{ subject: TrackingSubject; playerId?: number; teamId?: number; x: number; y: number }>;
}

@Injectable()
export class MatchTrackingSimulatorService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MatchTrackingSimulatorService.name);
  private readonly activeMatches = new Map<number, SimulationTarget>();
  private worker?: ChildProcessWithoutNullStreams;
  private workerStarting?: Promise<void>;
  private workerRestart?: ReturnType<typeof setTimeout>;
  private reconcileTimer?: ReturnType<typeof setInterval>;
  private eventSubscription?: Subscription;
  private stdoutBuffer = '';
  private reconciling = false;
  private shuttingDown = false;
  private enabled = false;

  constructor(
    private readonly config: ConfigService,
    private readonly repository: MatchTrackingRepository,
    private readonly tracking: MatchTrackingService,
    private readonly events: MatchTrackingEventsService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const configured = this.config.get<string>('MATCH_TRACKING_SIMULATOR_ENABLED');
    this.enabled = configured === undefined
      ? process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test'
      : configured.toLowerCase() === 'true';
    if (!this.enabled) return;

    this.eventSubscription = this.events.subscribeAll().subscribe(event => {
      if (event.type === 'tracking') void this.onTrackingEvent(event);
    });

    await this.startWorker();
    await this.syncPersistedMatches();
    this.reconcileTimer = setInterval(() => void this.syncPersistedMatches(), RECONCILE_INTERVAL_MS);
    this.reconcileTimer.unref();
    this.logger.log('Simulador local de seguimiento deportivo activo.');
  }

  async onModuleDestroy(): Promise<void> {
    this.shuttingDown = true;
    this.eventSubscription?.unsubscribe();
    if (this.reconcileTimer) clearInterval(this.reconcileTimer);
    if (this.workerRestart) clearTimeout(this.workerRestart);
    const worker = this.worker;
    this.worker = undefined;
    if (worker && !worker.stdin.destroyed) {
      worker.stdin.write('{"type":"shutdown"}\n');
      worker.stdin.end();
      await new Promise<void>(resolve => {
        const timeout = setTimeout(() => {
          worker.kill();
          resolve();
        }, 2000);
        worker.once('exit', () => {
          clearTimeout(timeout);
          resolve();
        });
      });
    }
  }

  private async startWorker(): Promise<void> {
    if (this.shuttingDown || this.worker || this.workerStarting) {
      return this.workerStarting ?? Promise.resolve();
    }

    this.workerStarting = new Promise<void>((resolve, reject) => {
      const executable = this.config.get<string>('PYTHON_EXECUTABLE') || 'python';
      const script = join(process.cwd(), 'scripts', 'simulate-match-tracking.py');
      const worker = spawn(executable, [script, '--worker'], {
        cwd: process.cwd(),
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
      this.worker = worker;
      let started = false;

      worker.stdout.on('data', chunk => this.readWorkerOutput(chunk.toString()));
      worker.stderr.on('data', chunk => {
        const message = chunk.toString().trim();
        if (message) this.logger.warn(`Simulador Python: ${message}`);
      });
      worker.once('spawn', () => {
        started = true;
        this.logger.log(`Simulador Python iniciado (${executable}).`);
        resolve();
        void this.replayActiveMatches();
      });
      worker.on('error', error => {
        this.logger.error(`No se pudo ejecutar el simulador Python: ${error.message}`);
        if (!started) reject(error);
      });
      worker.once('exit', (code, signal) => {
        if (this.worker !== worker) return;
        this.worker = undefined;
        this.stdoutBuffer = '';
        if (!this.shuttingDown) {
          this.logger.error(`El simulador Python terminó (código ${code ?? 'n/a'}, señal ${signal ?? 'n/a'}).`);
          this.scheduleWorkerRestart();
        }
      });
    }).finally(() => {
      this.workerStarting = undefined;
    });

    return this.workerStarting;
  }

  private scheduleWorkerRestart(): void {
    if (this.shuttingDown || this.workerRestart) return;
    this.workerRestart = setTimeout(() => {
      this.workerRestart = undefined;
      void this.startWorker().catch(error => {
        this.logger.error(`No se pudo reiniciar el simulador Python: ${String(error)}`);
        this.scheduleWorkerRestart();
      });
    }, WORKER_RESTART_DELAY_MS);
    this.workerRestart.unref();
  }

  private async onTrackingEvent(event: TrackingEvent): Promise<void> {
    const data = event.data;
    const status = typeof data === 'object' && data !== null && 'status' in data ? data.status : undefined;
    const target = this.activeMatches.get(event.matchId);
    if (status !== 'active') {
      this.stopMatch(event.matchId);
      return;
    }
    if (target) return;

    try {
      const match = await this.repository.findMatch(event.matchId);
      const tournamentId = match?.phase?.tournamentId;
      if (tournamentId) await this.syncMatch({ tournamentId, matchId: event.matchId });
    } catch (error) {
      this.logger.error(`No se pudo iniciar la simulación del partido ${event.matchId}: ${String(error)}`);
    }
  }

  private async syncPersistedMatches(): Promise<void> {
    if (this.reconciling || this.shuttingDown) return;
    this.reconciling = true;
    try {
      const targets = await this.repository.findActiveTrackingMatches();
      const activeIds = new Set(targets.map(target => Number(target.matchId)));
      for (const target of targets) {
        await this.syncMatch({ tournamentId: Number(target.tournamentId), matchId: Number(target.matchId) });
      }
      for (const matchId of this.activeMatches.keys()) {
        if (!activeIds.has(matchId)) this.stopMatch(matchId);
      }
    } catch (error) {
      this.logger.error(`No se pudieron reconciliar los seguimientos activos: ${String(error)}`);
    } finally {
      this.reconciling = false;
    }
  }

  private async syncMatch(target: SimulationTarget): Promise<void> {
    const board = await this.tracking.getBoard(target.tournamentId, target.matchId);
    if (board.match.status !== 'in_progress' || board.tracking.status !== 'active') {
      this.stopMatch(target.matchId);
      return;
    }
    if (this.activeMatches.has(target.matchId)) return;
    this.activeMatches.set(target.matchId, target);
    this.sendCommand({ type: 'start', ...target, board });
    this.logger.log(`Simulación automática iniciada para el partido ${target.matchId}.`);
  }

  private async replayActiveMatches(): Promise<void> {
    for (const target of this.activeMatches.values()) {
      try {
        const board = await this.tracking.getBoard(target.tournamentId, target.matchId);
        if (board.match.status === 'in_progress' && board.tracking.status === 'active') {
          this.sendCommand({ type: 'start', ...target, board });
        } else {
          this.stopMatch(target.matchId);
        }
      } catch (error) {
        this.logger.error(`No se pudo restaurar la simulación del partido ${target.matchId}: ${String(error)}`);
      }
    }
  }

  private stopMatch(matchId: number): void {
    if (!this.activeMatches.delete(matchId)) return;
    this.sendCommand({ type: 'stop', matchId });
    this.logger.log(`Simulación automática detenida para el partido ${matchId}.`);
  }

  private sendCommand(command: object): void {
    const worker = this.worker;
    if (!worker || worker.stdin.destroyed) return;
    worker.stdin.write(`${JSON.stringify(command)}\n`, error => {
      if (error) this.logger.error(`No se pudo enviar un comando al simulador: ${error.message}`);
    });
  }

  private readWorkerOutput(chunk: string): void {
    this.stdoutBuffer += chunk;
    if (this.stdoutBuffer.length > MAX_WORKER_MESSAGE_LENGTH && !this.stdoutBuffer.includes('\n')) {
      this.logger.error('El simulador produjo un mensaje demasiado grande; se reiniciará.');
      this.worker?.kill();
      this.stdoutBuffer = '';
      return;
    }

    const lines = this.stdoutBuffer.split('\n');
    this.stdoutBuffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const message = JSON.parse(line) as WorkerPositionMessage;
        if (message.type !== 'positions' || !Number.isSafeInteger(message.matchId)
            || !Number.isSafeInteger(message.tournamentId) || !Array.isArray(message.positions)
            || message.positions.length === 0 || message.positions.length > 100) {
          throw new Error('Formato de posiciones inválido');
        }
        void this.tracking.record(message.tournamentId, message.matchId, { positions: message.positions })
          .catch(error => this.logger.warn(
            `No se guardaron las posiciones simuladas del partido ${message.matchId}: ${String(error)}`,
          ));
      } catch (error) {
        this.logger.error(`Salida inválida del simulador Python: ${String(error)}`);
      }
    }
  }
}
