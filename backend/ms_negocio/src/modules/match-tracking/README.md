# HU-GC-09 - Seguimiento deportivo del partido

Modulo nuevo `match-tracking`: pizarra con el campo del deporte, los jugadores que participan en el
partido (diferenciados por equipo) y la pelota por separado, con posiciones que se registran desde un
script simulador y se reflejan en la pizarra. No cambia entidades ni migraciones; integra WebSocket al arranque
del backend y reemplaza el simulador Node por uno en Python.

## API protegida (`/negocio`)

Base: `/tournaments/:tournamentId/matches/:matchId/tracking`

| Ruta | Descripcion |
| --- | --- |
| `GET /eligible-players` | Jugadores con contrato vigente en uno de los equipos del partido |
| `PUT /participants` | `{ participants: [{ playerId, teamId }] }`. Reemplaza la convocatoria antes de iniciar |
| `PUT /ball` | `{ identifier, name }`. Registra o reutiliza el balón y lo asigna al partido |
| `POST` | `{}`. Inicia el seguimiento con convocatoria de ambos equipos y balón asignado. 201 |
| `GET` | Pizarra: partido, campo, estado, equipos, jugadores y pelota con su ultima posicion |
| `POST /positions` | `{ positions: [{ subject: "player"\|"ball", playerId?, teamId?, x, y }] }` (1-100). 201 |
| `GET /positions?afterId=&subject=&playerId=&limit=` | Historial en orden de registro (limite 200 por defecto, max. 1000) |
| WebSocket `/stream` | Eventos JSON `positions` y `tracking`; la conexion se autentica con el primer mensaje |
| `PATCH /finish` | Finaliza el seguimiento sin eliminar nada |

`x` e `y` son porcentajes 0-100 del largo y del ancho del campo (maximo 2 decimales), por lo que sirven para
cualquier deporte. `x` crece de izquierda a derecha y `y` de arriba hacia abajo; el equipo local es el `home`.

Respuesta de la pizarra: `match`, `field { key, name, length, width, unit, markings[] }`,
`tracking { status: not_started|active|finished, startedAt, finishedAt, lastPositionId }`,
`teams[{ id, name, side, color }]`, `players[{ playerId, name, label, teamId, teamName, side, color, position|null }]`
y `ball { id, identifier, name, color, position|null }` (null si aún no hay una asignación o seguimiento).

`field.markings` dibuja la cancha en el mismo sistema de coordenadas (`line`, `rect`, `ellipse`; el contorno es
siempre el rectangulo completo). Campos reconocidos por el nombre del deporte del torneo (o de sus deportes
padre): futbol, futbol sala, baloncesto, voleibol, tenis y balonmano; otro deporte usa un campo generico.

## Como se mantiene actualizada la pizarra

1. Cargar `GET` y dibujar campo, jugadores y pelota. Guardar `tracking.lastPositionId`.
2. Abrir un WebSocket en `/stream` y, al conectar, enviar `{"type":"authenticate","token":"<jwt>"}`.
   El servidor valida el permiso `GET /stream` con `ms_security`. Los eventos llegan como JSON:
   `{"type":"positions","data":{"positions":[...]}}` o `{"type":"tracking","data":{...}}`.
3. Si se pierde la conexion, recuperar lo perdido con `GET /positions?afterId=<ultimo id visto>`.

El bus de eventos es en memoria: con varias instancias del servicio cada una notifica a sus propios clientes; el
paso 3 recupera las posiciones persistidas que no llegaron en vivo.

## Criterios de aceptacion

| Criterio | Como se cumple |
| --- | --- |
| Partido previamente registrado | 404 si falta el torneo o el partido no es de ese torneo |
| Pizarra del espacio de juego del deporte | `field` segun el deporte del torneo, con marcas dibujables |
| Jugadores que participan, y solo ellos | Convocatoria explícita del partido, elegida desde los contratos (`player_teams`) vigentes de sus dos equipos |
| Identificar y diferenciar jugadores y equipos | `name`, `label` (iniciales), `teamId`, `side` y `color` por equipo |
| Pelota independiente y la del partido | `match_balls.identifier` identifica el balón; `match_ball_assignments` lo asigna al partido y la sesión conserva una copia |
| Registrar y actualizar posicion (script) | `POST /positions` y `scripts/simulate-match-tracking.py` |
| La pizarra refleja los cambios | WebSocket `positions`, la ultima posicion en `GET` y el incremental con `afterId` |
| Posiciones asociadas al partido | `match_positions.match_id` (FK) y `session_id` |
| Identificar jugador o pelota | `subject_type` + `player_id` + `team_id`; CHECK: jugador con ambos, pelota sin ninguno |
| Conservar los registros | Cada actualizacion agrega una fila; nada se sobrescribe |
| Finalizar sin eliminar informacion | `PATCH /finish` solo cambia el estado de la sesion; todas las FK son RESTRICT |

## Reglas y decisiones propias (el enunciado no las define)

- El seguimiento se inicia y se actualiza solo con el partido `in_progress` (409 en otro caso). Ver el tablero
  siempre es posible. Si el partido se finaliza o cancela por `match-management`, las posiciones nuevas se rechazan
  aunque la sesion siga `active`; `PATCH /finish` la cierra.
- `PUT /participants` reemplaza la convocatoria antes de iniciar el seguimiento. Solo acepta jugadores con
  contrato vigente para su equipo en la fecha del partido y exige al menos un convocado por cada equipo.
  Los registros de posición solo aceptan jugadores de esta convocatoria.
- `PUT /ball` registra o reutiliza un balón mediante su identificador y lo asigna al partido. No se puede
  cambiar la convocatoria ni el balón después de iniciar el seguimiento; ambos quedan ligados al historial.
- Si un jugador aparece convocado con ambos equipos, `teamId` es obligatorio al registrar su posición.
- Un lote se guarda completo o no se guarda (una transaccion); un solo jugador no valido rechaza el lote (409).
- La "posicion actual" es la fila con mayor `id` de cada jugador/equipo o de la pelota. La hora es la del servidor.
- Una pelota asignada por partido. La asignación puede corregirse antes del inicio; el seguimiento guarda
  la identidad del balón que se usó.

## Persistencia

`1796428800000-CreateMatchTracking.ts` crea `match_tracking_sessions` y `match_positions`.
`1796860800000-CreateMatchTrackingRosterAndBalls.ts` crea la convocatoria, el catálogo/asignación de balones
y agrega la identidad del balón a la sesión. En cada entorno, ejecute `npm run migration:run` y confirme con
`npm run migration:show`. Requiere MySQL 8.0.16+ por los CHECK.

Antes de iniciar: seleccione el torneo y partido, guarde una convocatoria con jugadores de ambos equipos y
registre/asigne el balón desde la interfaz de administrador. Gestión de competencias controla el estado del
partido (`in_progress`, `finished` o `cancelled`); el modulo consulta la pizarra cada 10 segundos para detectar
los cambios, habilitar el inicio y detener la vista en vivo cuando corresponda. La hora programada no cambia el
estado automáticamente. Los aficionados pueden consultar el tablero, las posiciones y el flujo WebSocket; solo
un administrador puede configurar, iniciar y finalizar el seguimiento. Un simulador Python externo puede enviar
posiciones.
La consulta del deporte usa `WITH RECURSIVE` (MySQL 8).

## Simulador Python automático (desarrollo local)

Al iniciar el backend en desarrollo (`npm run start:dev` desde `backend/ms_negocio`), se inicia el worker
Python automáticamente, sin JWT ni comandos PowerShell adicionales. Al iniciar un seguimiento desde la interfaz,
el backend le envía el tablero; el worker genera posiciones y el propio backend las valida, persiste y publica
por WebSocket. Solo simula partidos en curso con seguimiento activo.

Al finalizar el seguimiento, o cuando el partido deja de estar en curso, la simulación se detiene. Si se reinicia
el backend, recupera los seguimientos activos; si el worker Python falla, el backend lo reinicia. La simulación
se desactiva por defecto en producción para evitar generar datos ficticios allí. En desarrollo local se puede
desactivar con `MATCH_TRACKING_SIMULATOR_ENABLED=false`. Se requiere Python 3 disponible como `python`; se puede
configurar otra ruta con `PYTHON_EXECUTABLE`.

El frontend solo recibe coordenadas mediante WebSocket; no representa datos reales de GPS ni eventos deportivos.

## Pendientes de despliegue

En cada entorno ejecutar la migracion y `--seed-business-permissions` en `ms_security`. Asignar al rol
`Usuario` solamente los permisos de lectura necesarios (`GET /tournaments`, partidos del torneo, tablero,
posiciones y WebSocket); las escrituras y el control del seguimiento quedan para `Administrador`.
Hay una coleccion Postman en `postman/ms_negocio.hu-gc-09.postman_collection.json`.
