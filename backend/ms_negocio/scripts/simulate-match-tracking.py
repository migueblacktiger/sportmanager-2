#!/usr/bin/env python3
"""Simulate player and ball coordinates for an active match."""

import argparse
import json
import math
import os
import queue
import random
import signal
import sys
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit, urlunsplit
from urllib.request import Request, urlopen

MAX_DATABASE_ID = 2_147_483_647
MAX_POSITIONS_PER_REQUEST = 100
stop_requested = False


class ApiError(Exception):
    def __init__(self, message, status=None):
        super().__init__(message)
        self.status = status


def parse_args():
    parser = argparse.ArgumentParser(
        description="Simula posiciones de jugadores y pelota para un partido en curso."
    )
    parser.add_argument("--base", default=os.getenv("BASE_URL", "http://localhost:3001"))
    parser.add_argument("--token", default=os.getenv("TOKEN", ""))
    parser.add_argument("--tournament", default=os.getenv("TOURNAMENT_ID"))
    parser.add_argument("--match", default=os.getenv("MATCH_ID"))
    parser.add_argument("--ticks", default=os.getenv("TICKS", "60"))
    parser.add_argument("--interval", default=os.getenv("INTERVAL_MS", "1000"))
    parser.add_argument("--log-every", default=os.getenv("LOG_EVERY", "10"))
    parser.add_argument("--finish", action="store_true", help="Finaliza el seguimiento al salir.")
    parser.add_argument("--worker", action="store_true", help=argparse.SUPPRESS)
    return parser.parse_args()


def positive_id(value, name):
    try:
        parsed = int(value)
    except (TypeError, ValueError) as error:
        raise ValueError(f"{name} debe ser un entero entre 1 y {MAX_DATABASE_ID}") from error
    if str(parsed) != str(value).strip() or parsed < 1 or parsed > MAX_DATABASE_ID:
        raise ValueError(f"{name} debe ser un entero entre 1 y {MAX_DATABASE_ID}")
    return parsed


def integer_at_least(value, name, minimum):
    try:
        parsed = int(value)
    except (TypeError, ValueError) as error:
        raise ValueError(f"{name} debe ser un entero >= {minimum}") from error
    if str(parsed) != str(value).strip() or parsed < minimum:
        raise ValueError(f"{name} debe ser un entero >= {minimum}")
    return parsed


def validate_base(value):
    try:
        parts = urlsplit(value)
        port = parts.port
    except ValueError as error:
        raise ValueError("--base debe ser una URL HTTP(S) valida") from error
    if parts.scheme not in ("http", "https") or not parts.hostname or parts.username or parts.password:
        raise ValueError("--base debe ser una URL HTTP(S) valida sin credenciales")
    if parts.query or parts.fragment:
        raise ValueError("--base no admite query ni fragmentos")
    host = parts.hostname
    if ":" in host:
        host = f"[{host}]"
    netloc = f"{host}:{port}" if port else host
    path = parts.path.rstrip("/")
    if path.endswith("/negocio"):
        path = path[:-len("/negocio")]
    return urlunsplit((parts.scheme, netloc, path, "", ""))


def call(url, token, path="", method="GET", body=None):
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode("utf-8")
    request = Request(f"{url}{path}", data=data, headers=headers, method=method)
    try:
        with urlopen(request, timeout=15) as response:
            text = response.read().decode("utf-8")
    except HTTPError as error:
        text = error.read().decode("utf-8", errors="replace")
        try:
            details = json.loads(text)
        except json.JSONDecodeError:
            details = None
        message = details.get("message") if isinstance(details, dict) else None
        if isinstance(message, list):
            message = "; ".join(str(item) for item in message)
        raise ApiError(
            f"{method} {path or '/'} -> {error.code}: {message or text or error.reason}",
            error.code,
        ) from error
    except (URLError, TimeoutError, OSError) as error:
        raise ApiError(f"{method} {path or '/'}: no se pudo conectar: {error}") from error
    if not text:
        return None
    try:
        return json.loads(text)
    except json.JSONDecodeError as error:
        raise ApiError(f"{method} {path or '/'} devolvio una respuesta JSON invalida") from error


def clamp(value, minimum=0, maximum=100):
    return min(maximum, max(minimum, value))


def round_coordinate(value):
    return round(value + 1e-10, 2)


def jitter(amount):
    return (random.random() - 0.5) * 2 * amount


def player_key(player):
    return f"{player['playerId']}:{player['teamId']}"


def anchors(players):
    result = {}
    for side in ("home", "away"):
        team = [player for player in players if player["side"] == side]
        for index, player in enumerate(team):
            lane = (index + 1) / (len(team) + 1)
            depth = 12 + (index % 4) * 11
            result[player_key(player)] = {
                "x": depth + 5 if side == "home" else 95 - depth,
                "y": lane * 100,
            }
    return result


def assert_ready(board):
    if not isinstance(board, dict) or not board.get("match") or not board.get("tracking"):
        raise ValueError("El backend devolvio una pizarra incompleta")
    players = board.get("players")
    if not isinstance(players, list):
        raise ValueError("El backend devolvio una pizarra incompleta")
    if board["match"].get("status") != "in_progress":
        raise ValueError(
            f"El partido esta '{board['match'].get('status')}'. "
            "Inicialo en Gestion de competencias antes de simular."
        )
    if not players or any(not any(player.get("side") == side for player in players) for side in ("home", "away")):
        raise ValueError("El administrador debe guardar jugadores de ambos equipos")
    ball = board.get("ball")
    if not isinstance(ball, dict) or not ball.get("identifier") or not ball.get("name"):
        raise ValueError("El administrador debe asignar la pelota oficial antes de simular")
    if board["tracking"].get("status") not in ("not_started", "active"):
        raise ValueError("El seguimiento ya finalizo y no puede recibir posiciones")


def start_tracking(url, token, board):
    if board["tracking"]["status"] == "active":
        return board
    try:
        started = call(url, token, method="POST", body={})
        print(f"Seguimiento iniciado con la pelota {started['ball']['identifier']} ({started['ball']['name']})")
        return started
    except ApiError as error:
        if error.status != 409:
            raise
        latest = call(url, token)
        if latest.get("match", {}).get("status") == "in_progress" and latest.get("tracking", {}).get("status") == "active":
            print("El seguimiento ya habia sido iniciado por otro cliente.")
            return latest
        raise


def next_positions(players, base_positions, state, ball, tick, carrier):
    positions = []
    wave = math.sin(tick / 8) * 12
    for player in players:
        key = player_key(player)
        anchor = base_positions[key]
        current = state[key]
        push = wave if player["side"] == "home" else -wave
        current["x"] = clamp(current["x"] + (anchor["x"] + push - current["x"]) * 0.25 + jitter(2.5))
        current["y"] = clamp(current["y"] + (anchor["y"] - current["y"]) * 0.25 + jitter(2.5))
        positions.append({
            "subject": "player",
            "playerId": player["playerId"],
            "teamId": player["teamId"],
            "x": round_coordinate(current["x"]),
            "y": round_coordinate(current["y"]),
        })

    if carrier[0] is None or random.random() < 0.15:
        carrier[0] = random.choice(players)
    target = state[player_key(carrier[0])]
    ball["x"] = clamp(ball["x"] + (target["x"] - ball["x"]) * 0.6 + jitter(1))
    ball["y"] = clamp(ball["y"] + (target["y"] - ball["y"]) * 0.6 + jitter(1))
    positions.append({"subject": "ball", "x": round_coordinate(ball["x"]), "y": round_coordinate(ball["y"])})
    return positions


def handle_signal(_signum, _frame):
    global stop_requested
    stop_requested = True


def create_worker_state(board):
    players = board.get("players")
    if not isinstance(players, list) or not players:
        raise ValueError("El tablero no contiene jugadores convocados")
    if any(not any(player.get("side") == side for player in players) for side in ("home", "away")):
        raise ValueError("El tablero debe incluir jugadores de ambos equipos")

    base_positions = anchors(players)
    positions = {}
    for player in players:
        key = player_key(player)
        position = player.get("position")
        positions[key] = (
            {"x": position["x"], "y": position["y"]}
            if isinstance(position, dict) and isinstance(position.get("x"), (int, float))
            and isinstance(position.get("y"), (int, float))
            else dict(base_positions[key])
        )

    ball_position = board.get("ball", {}).get("position") if isinstance(board.get("ball"), dict) else None
    ball = (
        {"x": ball_position["x"], "y": ball_position["y"]}
        if isinstance(ball_position, dict) and isinstance(ball_position.get("x"), (int, float))
        and isinstance(ball_position.get("y"), (int, float))
        else {"x": 50.0, "y": 50.0}
    )
    return {
        "players": players,
        "base_positions": base_positions,
        "positions": positions,
        "ball": ball,
        "carrier": [None],
        "tick": 0,
    }


def run_worker():
    commands = queue.Queue()
    simulations = {}

    def read_commands():
        for line in sys.stdin:
            commands.put(line)
        commands.put(None)

    threading.Thread(target=read_commands, daemon=True).start()
    signal.signal(signal.SIGINT, handle_signal)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, handle_signal)
    running = True

    while running and not stop_requested:
        while True:
            try:
                line = commands.get_nowait()
            except queue.Empty:
                break
            if line is None:
                running = False
                break
            try:
                command = json.loads(line)
                command_type = command.get("type")
                if command_type == "shutdown":
                    running = False
                    break
                match_id = positive_id(command.get("matchId"), "match")
                if command_type == "start":
                    tournament_id = positive_id(command.get("tournamentId"), "tournament")
                    simulations[match_id] = {
                        "tournamentId": tournament_id,
                        **create_worker_state(command.get("board", {})),
                    }
                elif command_type == "stop":
                    simulations.pop(match_id, None)
                else:
                    raise ValueError("Comando de simulacion desconocido")
            except (AttributeError, TypeError, ValueError, json.JSONDecodeError) as error:
                print(f"Comando del simulador invalido: {error}", file=sys.stderr, flush=True)

        if not running or stop_requested:
            break
        for match_id, state in list(simulations.items()):
            state["tick"] += 1
            positions = next_positions(
                state["players"],
                state["base_positions"],
                state["positions"],
                state["ball"],
                state["tick"],
                state["carrier"],
            )
            for offset in range(0, len(positions), MAX_POSITIONS_PER_REQUEST):
                print(json.dumps({
                    "type": "positions",
                    "tournamentId": state["tournamentId"],
                    "matchId": match_id,
                    "positions": positions[offset:offset + MAX_POSITIONS_PER_REQUEST],
                }, separators=(",", ":")), flush=True)
        time.sleep(1)


def main():
    args = parse_args()
    if args.worker:
        run_worker()
        return
    token = args.token.removeprefix("Bearer ").strip()
    if not token:
        raise ValueError("Falta el token. Usa --token o define TOKEN en el entorno.")
    tournament_id = positive_id(args.tournament, "tournament")
    match_id = positive_id(args.match, "match")
    ticks = integer_at_least(args.ticks, "ticks", 0)
    interval_ms = integer_at_least(args.interval, "interval", 1)
    log_every = integer_at_least(args.log_every, "log-every", 1)
    base_url = validate_base(args.base)
    tracking_url = (
        f"{base_url}/negocio/tournaments/{tournament_id}/matches/{match_id}/tracking"
    )

    board = call(tracking_url, token)
    assert_ready(board)
    print(
        f"Partido {board['match']['id']}: {board['match']['homeTeam']['name']} vs "
        f"{board['match']['awayTeam']['name']} ({board.get('field', {}).get('name', 'campo')}, "
        f"{len(board['players'])} convocados)"
    )
    board = start_tracking(tracking_url, token, board)

    players = board["players"]
    base_positions = anchors(players)
    state = {
        player_key(player): dict(base_positions[player_key(player)])
        for player in players
    }
    ball = {"x": 50.0, "y": 50.0}
    carrier = [None]
    tick = 0
    simulation_error = None
    signal.signal(signal.SIGINT, handle_signal)

    try:
        while not stop_requested and (ticks == 0 or tick < ticks):
            tick += 1
            positions = next_positions(players, base_positions, state, ball, tick, carrier)
            recorded = 0
            last_position_id = None
            for offset in range(0, len(positions), MAX_POSITIONS_PER_REQUEST):
                batch = positions[offset:offset + MAX_POSITIONS_PER_REQUEST]
                result = call(tracking_url, token, "/positions", "POST", {"positions": batch})
                recorded += result.get("recorded", len(batch))
                saved = result.get("positions", [])
                if saved:
                    last_position_id = saved[-1].get("id")
            if tick % log_every == 0 or (ticks > 0 and tick == ticks):
                print(
                    f"tick {tick}: {recorded} posiciones (ultimo id {last_position_id}); "
                    f"pelota ({round_coordinate(ball['x'])}, {round_coordinate(ball['y'])})"
                )
            if not stop_requested and (ticks == 0 or tick < ticks):
                time.sleep(interval_ms / 1000)
        if stop_requested:
            print("Simulacion detenida por el usuario.")
    except Exception as error:
        simulation_error = error

    if args.finish:
        try:
            call(tracking_url, token, "/finish", "PATCH")
            print("Seguimiento finalizado; se conservaron el partido y las posiciones.")
        except Exception as error:
            if simulation_error is None:
                simulation_error = error
            else:
                print(f"No se pudo finalizar el seguimiento: {error}", file=sys.stderr)
    if simulation_error:
        raise simulation_error


if __name__ == "__main__":
    try:
        main()
    except (ApiError, ValueError) as error:
        print(f"Error: {error}", file=sys.stderr)
        sys.exit(1)
