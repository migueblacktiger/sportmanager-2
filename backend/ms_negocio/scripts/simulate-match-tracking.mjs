#!/usr/bin/env node
/**
 * Simulador de posiciones para HU-GC-09. Requiere Node 18+ y un partido en estado in_progress.
 *
 * Bash:
 *   TOKEN=<jwt> node scripts/simulate-match-tracking.mjs --tournament 1 --match 5
 * PowerShell:
 *   $env:TOKEN='<jwt>'; node scripts/simulate-match-tracking.mjs --tournament 1 --match 5
 */
const args = process.argv.slice(2);
const booleanOptions = new Set(['--finish', '--help']);
const valueOptions = new Set(['--base', '--token', '--tournament', '--match', '--ticks', '--interval', '--log-every']);
const values = new Map();

for (let index = 0; index < args.length; index += 1) {
  const name = args[index];
  if (booleanOptions.has(name)) continue;
  if (!valueOptions.has(name)) throw new Error(`Opción desconocida: ${name}`);
  const value = args[index + 1];
  if (value === undefined || value.startsWith('--')) throw new Error(`Falta el valor para ${name}`);
  if (values.has(name)) throw new Error(`La opción ${name} no puede repetirse`);
  values.set(name, value);
  index += 1;
}

if (args.includes('--help')) {
  console.log(`Uso: node scripts/simulate-match-tracking.mjs --tournament <id> --match <id> [opciones]

Opciones (o variables de entorno):
  --base       URL del backend (BASE_URL, http://localhost:3001; acepta también /negocio)
  --token      JWT (TOKEN)
  --tournament torneo (TOURNAMENT_ID)
  --match      partido (MATCH_ID)
  --ticks      actualizaciones (TICKS, 60; 0 = hasta Ctrl+C)
  --interval   pausa entre actualizaciones en ms (INTERVAL_MS, 1000)
  --log-every  mostrar progreso cada N ticks (LOG_EVERY, 10)
  --finish     finalizar el seguimiento al salir`);
  process.exit(0);
}

const option = (name, env, fallback) => values.get(`--${name}`) ?? process.env[env] ?? fallback;
const parsePositiveId = (value, name) => {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 2147483647) {
    throw new Error(`${name} debe ser un entero entre 1 y 2147483647`);
  }
  return parsed;
};
const parseInteger = (value, name, min) => {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < min) throw new Error(`${name} debe ser un entero >= ${min}`);
  return parsed;
};

const token = option('token', 'TOKEN', '').replace(/^Bearer\s+/i, '').trim();
const tournamentId = parsePositiveId(option('tournament', 'TOURNAMENT_ID', ''), 'tournament');
const matchId = parsePositiveId(option('match', 'MATCH_ID', ''), 'match');
const ticks = parseInteger(option('ticks', 'TICKS', '60'), 'ticks', 0);
const intervalMs = parseInteger(option('interval', 'INTERVAL_MS', '1000'), 'interval', 1);
const logEvery = parseInteger(option('log-every', 'LOG_EVERY', '10'), 'log-every', 1);
const baseUrl = new URL(option('base', 'BASE_URL', 'http://localhost:3001'));

if (!token) throw new Error('Falta el token. Usa --token o define TOKEN en el entorno.');
if (!['http:', 'https:'].includes(baseUrl.protocol) || baseUrl.username || baseUrl.password
    || baseUrl.search || baseUrl.hash) {
  throw new Error('--base debe ser una URL HTTP(S) sin credenciales, query ni fragmentos');
}
const basePath = baseUrl.pathname.replace(/\/+$/, '').replace(/\/negocio$/, '');
const trackingUrl = `${baseUrl.origin}${basePath}/negocio/tournaments/${tournamentId}/matches/${matchId}/tracking`;
const MAX_POSITIONS_PER_REQUEST = 100;

async function call(path, method = 'GET', body) {
  let response;
  try {
    response = await fetch(`${trackingUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    throw new Error(`${method} ${path || '/'}: no se pudo conectar con ${baseUrl.origin}: ${error.message}`);
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!response.ok) {
    const message = typeof data?.message === 'string'
      ? data.message
      : Array.isArray(data?.message) ? data.message.join('; ') : text || response.statusText;
    const error = new Error(`${method} ${path || '/'} -> ${response.status}: ${message}`);
    error.status = response.status;
    throw error;
  }
  if (text && typeof data === 'string') throw new Error(`${method} ${path || '/'} devolvió una respuesta JSON inválida`);
  return data;
}

const clamp = (value, min = 0, max = 100) => Math.min(max, Math.max(min, value));
const round = value => Math.round(value * 100) / 100;
const jitter = amount => (Math.random() - 0.5) * 2 * amount;
const playerKey = player => `${player.playerId}:${player.teamId}`;
const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

/** Posicion base de cada jugador: el local ocupa la mitad izquierda y el visitante la derecha. */
function anchors(players) {
  const result = new Map();
  for (const side of ['home', 'away']) {
    const team = players.filter(player => player.side === side);
    team.forEach((player, index) => {
      const lane = (index + 1) / (team.length + 1);
      const depth = 12 + (index % 4) * 11;
      result.set(playerKey(player), {
        x: side === 'home' ? depth + 5 : 95 - depth,
        y: lane * 100,
      });
    });
  }
  return result;
}

function assertReady(board) {
  if (!board?.match || !board.tracking || !Array.isArray(board.players)) {
    throw new Error('El backend devolvió una pizarra incompleta');
  }
  if (board.match.status !== 'in_progress') {
    throw new Error(`El partido está '${board.match.status}'. Inícialo en Gestión de competencias antes de simular.`);
  }
  if (!board.players.length || !['home', 'away'].every(side => board.players.some(player => player.side === side))) {
    throw new Error('El administrador debe guardar la convocatoria con al menos un jugador de cada equipo');
  }
  if (!board.ball?.identifier || !board.ball?.name) {
    throw new Error('El administrador debe registrar y asignar la pelota oficial antes de simular');
  }
  if (!['not_started', 'active'].includes(board.tracking.status)) {
    throw new Error('El seguimiento ya fue finalizado y no puede recibir posiciones');
  }
}

async function startTracking(board) {
  if (board.tracking.status === 'active') return board;
  try {
    const started = await call('', 'POST', {});
    console.log(`Seguimiento iniciado con la pelota ${started.ball.identifier} (${started.ball.name})`);
    return started;
  } catch (error) {
    if (error.status !== 409) throw error;
    const latest = await call();
    if (latest.match?.status === 'in_progress' && latest.tracking?.status === 'active') {
      console.log('El seguimiento ya había sido iniciado por otro cliente.');
      return latest;
    }
    throw error;
  }
}

async function main() {
  let board = await call();
  assertReady(board);
  console.log(`Partido ${board.match.id}: ${board.match.homeTeam.name} vs ${board.match.awayTeam.name} `
    + `(${board.field?.name ?? 'campo'}, ${board.players.length} convocados)`);
  board = await startTracking(board);

  const basePositions = anchors(board.players);
  const state = new Map(board.players.map(player => [playerKey(player), { ...basePositions.get(playerKey(player)) }]));
  const ball = { x: 50, y: 50 };
  let carrier = null;
  let tick = 0;
  let stop = false;
  let simulationError;
  process.once('SIGINT', () => { stop = true; });

  try {
    while (!stop && (ticks === 0 || tick < ticks)) {
      tick += 1;
      const positions = [];
      const wave = Math.sin(tick / 8) * 12;
      for (const player of board.players) {
        const key = playerKey(player);
        const anchor = basePositions.get(key);
        const current = state.get(key);
        const push = player.side === 'home' ? wave : -wave;
        current.x = clamp(current.x + (anchor.x + push - current.x) * 0.25 + jitter(2.5));
        current.y = clamp(current.y + (anchor.y - current.y) * 0.25 + jitter(2.5));
        positions.push({
          subject: 'player', playerId: player.playerId, teamId: player.teamId, x: round(current.x), y: round(current.y),
        });
      }

      if (!carrier || Math.random() < 0.15) carrier = board.players[Math.floor(Math.random() * board.players.length)];
      const target = state.get(playerKey(carrier));
      ball.x = clamp(ball.x + (target.x - ball.x) * 0.6 + jitter(1));
      ball.y = clamp(ball.y + (target.y - ball.y) * 0.6 + jitter(1));
      positions.push({ subject: 'ball', x: round(ball.x), y: round(ball.y) });

      let recorded = 0;
      let lastPositionId = null;
      for (let offset = 0; offset < positions.length; offset += MAX_POSITIONS_PER_REQUEST) {
        const batch = positions.slice(offset, offset + MAX_POSITIONS_PER_REQUEST);
        const result = await call('/positions', 'POST', { positions: batch });
        recorded += result.recorded ?? batch.length;
        const lastPosition = result.positions?.[result.positions.length - 1];
        if (lastPosition) lastPositionId = lastPosition.id;
      }
      if (tick % logEvery === 0 || (ticks > 0 && tick === ticks)) {
        console.log(`tick ${tick}: ${recorded} posiciones (último id ${lastPositionId}); `
          + `pelota (${round(ball.x)}, ${round(ball.y)})`);
      }
      if (ticks === 0 || tick < ticks) await sleep(intervalMs);
    }
    if (stop) console.log('Simulación detenida por el usuario.');
  } catch (error) {
    simulationError = error;
  }

  if (args.includes('--finish')) {
    try {
      await call('/finish', 'PATCH');
      console.log('Seguimiento finalizado; se conservaron el partido y las posiciones.');
    } catch (error) {
      if (!simulationError) simulationError = error;
      else console.error(`No se pudo finalizar el seguimiento: ${error.message}`);
    }
  }
  if (simulationError) throw simulationError;
}

main().catch(error => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});
