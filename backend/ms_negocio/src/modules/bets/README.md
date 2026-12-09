# HU-GC-11 - Gestionar apuestas sobre partidos

Modulo nuevo `bets`. Un aficionado apuesta sobre un partido habilitado con uno de sus metodos de pago
(HU-GC-10), consulta sus apuestas con su liquidacion y el administrador deportivo consulta las apuestas de
un partido. **No modifica ningun modulo, entidad ni migracion existente**; la unica edicion fuera de esta
carpeta es su registro en `AppModule`. Reutiliza `PaymentMethodsService.assertUsable`, `FanRegistryClient`
y el estado/resultado de `match-management` y `match-results` (solo lectura).

## API protegida (`/negocio`)

Aficionado (`fanId` = id del usuario en ms_security, como en `fans/:fanId/payment-methods`):

| Ruta | Descripcion |
| --- | --- |
| `GET /betting/matches?tournamentId=` | Partidos disponibles para apostar: habilitados, abiertos, programados y con hora futura; con cuotas y limites |
| `POST /fans/:fanId/bets` | `{ matchId, selection: "home"\|"draw"\|"away", stake, paymentMethodId }`. 201. La cuota la fija el servidor |
| `GET /fans/:fanId/bets?status=&matchId=` | Apuestas del aficionado con su estado y liquidacion (`pending`, `won`, `lost`, `void`) |
| `GET /fans/:fanId/bets/:id` | Detalle de una apuesta propia (403 si es de otro aficionado) |
| `PATCH /fans/:fanId/bets/:id` | `{ stake?, paymentMethodId? }` solo antes de que inicie el partido |

Administrador deportivo:

| Ruta | Descripcion |
| --- | --- |
| `POST /matches/:matchId/betting` | Habilita el partido: `{ homeOdd, drawOdd, awayOdd, minStake?, maxStake?, status? }`. 201 |
| `GET /matches/:matchId/betting` | Configuracion, `acceptingBets` y `betsCount` |
| `PATCH /matches/:matchId/betting` | Cambia cuotas, limites o `status` (`open`/`closed`) |
| `GET /matches/:matchId/bets?status=` | Apuestas realizadas sobre el partido, de la mas antigua a la mas reciente |

Respuesta de apuesta: `id, fanId, matchId, tournamentId, phaseId, phaseName, homeTeamId/Name, awayTeamId/Name,
scheduledAt, matchStatus, selection, stake, odd, potentialPayout, paymentMethodId, paymentMethodName, status,
settlement { settled, outcome, homeScore, awayScore, payout }, modifiable, createdAt, updatedAt`.

## Criterios de aceptacion

| Criterio | Como se cumple |
| --- | --- |
| Aficionado registrado | Se consulta en ms_security con el mismo Bearer (`FanRegistryClient`); 404 si no existe, 503 si no se puede comprobar |
| Partido registrado y habilitado | 404 si el partido no existe; 409 si el administrador no lo habilito (`match_betting`) |
| Consultar partidos disponibles | `GET /betting/matches` |
| Seleccionar partido; registrar seleccion, valor y cuota | `POST /fans/:fanId/bets`; `selection` es resultado 1X2 y la cuota se toma de la configuracion vigente |
| Asociada a aficionado y partido | `bets.fan_id` y `bets.match_id` (FK `matches` RESTRICT) |
| Metodo de pago propio, no de otro aficionado | `assertUsable`: 403 si es de otro aficionado, 404 si no existe, 409 si esta desactivado o vencido |
| Valor dentro de las condiciones | Entre `minStake` y `maxStake` del partido (por defecto 1.000 y 5.000.000); 400 si no cumple |
| Sin apuestas con partido iniciado o apuestas cerradas | 409: partido no `scheduled`, hora programada ya alcanzada, o configuracion `closed` |
| Cuota inmutable | `bets.odd` se guarda al apostar; cambiar cuotas despues no afecta apuestas hechas |
| Aficionado consulta sus apuestas y estado | `GET /fans/:fanId/bets` (filtros `status` y `matchId`) |
| Administrador consulta apuestas de un partido | `GET /matches/:matchId/bets` |
| No modificar apuestas con el partido iniciado | `PATCH` responde 409 si el partido esta en juego, finalizado, cancelado o paso su hora |

## Liquidacion

Se deriva al consultar, con el estado del partido y su resultado (`match_results`), sin escribir en ellos:

- `pending`: el partido no ha terminado o aun no tiene resultado; `payout` es null.
- `won`: coincide la seleccion con el marcador (local, empate o visitante); `payout = stake x odd`.
- `lost`: no coincide; `payout = 0`.
- `void`: partido cancelado; `payout = stake` (se devuelve lo apostado).

Si se corrige el marcador de un partido finalizado, la liquidacion consultada refleja el valor vigente.

## Persistencia

Migraciones nuevas, posteriores a `1796515200000-CreatePaymentMethods`:
`1796601600000-CreateMatchBetting` y `1796688000000-CreateBets` (MySQL 8.0.16+).

- `match_betting`: 1-1 con `matches`, FK **CASCADE** (como `match_details`: eliminar un partido sin apuestas
  sigue funcionando). Cuotas y limites con CHECK.
- `bets`: FK a `matches` y a `payment_methods` **RESTRICT**. Un partido con apuestas no se elimina (el
  modulo de partidos ya responde 409 ante referencias) y los metodos de pago solo se desactivan.

## Decisiones propias (el enunciado no las define)

- "Habilitado para apuestas" = el administrador creo la configuracion `match_betting`; el cierre/apertura
  manual es `status`. Solo se puede configurar un partido programado o aplazado que no haya iniciado.
- Mercado unico 1X2 (`home`, `draw`, `away`). El aficionado no envia la cuota: evita cuotas manipuladas.
- "Iniciado" = `in_progress`, `finished`, `cancelled` o `scheduled` con `scheduledAt` ya alcanzado.
  Los partidos aplazados no reciben apuestas nuevas, pero las existentes siguen modificables.
- Modificar una apuesta solo cambia `stake` y `paymentMethodId`; `selection` y `odd` quedan fijos
  (para otro resultado se registra otra apuesta). Cerrar las apuestas no impide modificar antes del inicio.
- No se limita el numero de apuestas por aficionado y partido. No se procesa ningun cobro ni pago.
- Importes en decimal(14,2) y cuotas en decimal(8,2) (entre 1.01 y 1000).

## Pendientes de despliegue

Ejecutar las 2 migraciones. Las rutas nuevas deben registrarse y asignarse en ms_security (catalogo de
permisos): las de aficionado (`/negocio/fans/{id}/bets...` y `/negocio/betting/matches`) y las de
administrador (`/negocio/matches/{id}/betting` y `/negocio/matches/{id}/bets`).
