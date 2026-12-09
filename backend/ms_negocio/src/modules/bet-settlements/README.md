# HU-GC-11 (liquidacion) - Liquidar, cancelar y notificar apuestas

Modulo `bet-settlements`, integrado con `bets` mediante servicios e interceptores. Completa la liquidacion,
cancelacion y notificacion de HU-GC-11; reutiliza las reglas de `bets` (`settleBet`, `payoutOf`,
`hasMatchStarted`), `FanRegistryClient`, `FanDirectoryClient` y `MailSenderClient`.

## Que agrega

`bets` deriva la liquidacion al consultar y no la guarda, no permite cancelar y no notifica. Este modulo agrega:

- **Liquidacion persistida** (`bet_settlements`, 1-1 con `bets`): estado final, valor pagado o devuelto y marcador.
- **Liquidacion automatica** al finalizar o cancelar el partido, idempotente (una apuesta nunca se liquida dos veces).
- **Cancelacion** de la apuesta por el aficionado cuando las reglas lo permiten.
- **Notificacion persistente en la aplicacion** al registrar y liquidar una apuesta, con correo como canal adicional.

## API protegida (`/negocio`)

Aficionado (`fanId` = id del usuario en ms_security):

| Ruta | Descripcion |
| --- | --- |
| `PATCH /fans/:fanId/bets/:id/cancel` | Cancela una apuesta propia. Queda `void` y se registra la devolucion del valor apostado |
| `GET /fans/:fanId/bets/:id/settlement` | Resultado y liquidacion de una apuesta propia (403 si es de otro aficionado) |
| `GET /fans/:fanId/bet-settlements?status=&matchId=` | Liquidacion de todas sus apuestas |
| `GET /fans/:fanId/bet-notifications` | Lista hasta 100 avisos del aficionado, del mas reciente al mas antiguo |
| `PATCH /fans/:fanId/bet-notifications/:id/read` | Marca como leido un aviso propio |

Administrador deportivo:

| Ruta | Descripcion |
| --- | --- |
| `POST /matches/:matchId/bets/settlement` | Liquida las apuestas pendientes del partido (200). Idempotente. Devuelve `{ total, settled, alreadySettled, pending, notification }` |
| `GET /matches/:matchId/bets/settlements?status=` | Liquidacion de las apuestas del partido |

Respuesta: `betId, fanId, matchId, tournamentId, homeTeamName, awayTeamName, scheduledAt, matchStatus, selection,
stake, odd, potentialPayout, status, statusLabel, settled, reason, outcome, homeScore, awayScore, payout, settledAt,
cancellable`. Estados: `pending` (pendiente), `won` (ganada), `lost` (perdida), `void` (anulada).

## Integracion con lo existente (sin tocarlo)

Se registran globalmente desde `BetSettlementsModule` (`APP_INTERCEPTOR` / `APP_GUARD`), cada uno limitado a sus rutas:

| Pieza | Rutas | Efecto |
| --- | --- | --- |
| `BetSettlementEventsInterceptor` | `POST /fans/:id/bets` | Persiste el aviso antes de responder y envia el correo "Apuesta registrada" en segundo plano |
| | `PATCH .../matches/:id/status`, `POST/PATCH .../matches/:id/result` | Tras la operacion, liquida las apuestas del partido si quedo finalizado con resultado o cancelado |
| `BetSettlementOverlayInterceptor` | `GET /fans/:id/bets`, `GET /fans/:id/bets/:betId`, `GET /matches/:id/bets` | Reemplaza la liquidacion derivada por la almacenada y persiste antes la de partidos ya cerrados |
| `SettledBetUpdateGuard` | `PATCH /fans/:id/bets/:betId` | 409 si la apuesta ya esta liquidada o cancelada |

Un fallo de estos enganches nunca altera la respuesta de la operacion original. Ademas, toda consulta de este
modulo y las consultas de `bets` liquidan de forma perezosa los partidos ya finalizados o cancelados, de modo que
una liquidacion perdida se recupera sola o con `POST /matches/:matchId/bets/settlement`.

`SettledBetUpdateGuard` se registra despues de `SecurityGuard` (el modulo se importa al final de `AppModule`), asi
solo ve peticiones ya autorizadas.

## Criterios de aceptacion

| Criterio | Como se cumple |
| --- | --- |
| Cancelar solo si las reglas lo permiten | `PATCH .../cancel`: 409 si ya esta liquidada/cancelada o el partido inicio, termino o fue cancelado (misma regla que modificar). 403 si es de otro aficionado |
| Liquidar solo con partido finalizado y resultado oficial | `draftSettlement`: sin partido `finished` con fila en `match_results` (o `cancelled`) la apuesta sigue `pending` |
| Comparar seleccion con el resultado oficial | `outcomeOf(marcador)` contra `selection`; marcador y resultado se guardan |
| Coincide -> ganada; no coincide -> perdida | `won` / `lost` |
| Partido cancelado o condicion que invalida -> anulada | `void`: partido cancelado (`match_cancelled`) o apuesta cancelada por el aficionado (`bet_cancelled`) |
| Ganadora paga valor apostado x cuota | `payout = stake x odd` (redondeo al centavo) |
| Perdida paga cero | `payout = 0` |
| Anulada devuelve lo apostado | `payout = stake` |
| Liquida con la cuota registrada al apostar | Se usa `bets.odd`, que no cambia, y se copia en `bet_settlements.odd` |
| No liquidar dos veces | Unicidad de `bet_id`, bloqueo de las apuestas del partido y omision de las ya liquidadas; la segunda llamada devuelve `settled: 0` y no notifica |
| Almacenar estado final y valor pagado o devuelto | `bet_settlements.status` y `payout`; es definitivo aunque luego se corrija el marcador |
| Aficionado consulta resultado y liquidacion | Rutas de este modulo y respuestas de `GET /fans/:id/bets` con la liquidacion almacenada |
| Notificar al registrar y al liquidar | `BetNotificationService` guarda un aviso idempotente para cada apuesta; el correo se envia como canal adicional |

## Decisiones propias (el enunciado no las define)

- Se conservan los codigos `won/lost/void` de HU-GC-11; `statusLabel` da el nombre en espanol (ganada, perdida,
  anulada, pendiente).
- La cancelacion por el aficionado es una liquidacion `void` con motivo `bet_cancelled`, valida solo antes de que
  el partido inicie. No se procesa ningun cobro ni devolucion: solo se registra el valor.
- Una vez liquidada, la apuesta es definitiva: si despues se corrige el marcador, la liquidacion almacenada no cambia.
- Los correos usan el directorio de aficionados con el Bearer de la peticion que dispara la liquidacion (un
  administrador, para la liquidacion automatica) y formatean los importes en pesos colombianos y la hora de Colombia.
  Sin `MAIL_SERVICE_URL` los correos se omiten con un aviso, igual que en HU-GC-06. Nunca deshacen la operacion.
- Los avisos se guardan en `bet_notifications`, con unicidad por apuesta y tipo de evento. La lectura y el marcado
  como leido se limitan al aficionado autenticado/indicado; las operaciones nunca afectan apuestas de otros usuarios.
- La liquidacion automatica envia los correos en segundo plano; `POST .../bets/settlement` los espera y devuelve el
  resumen de envio en `notification`.

## Persistencia

Migraciones nuevas, posteriores a `1796688000000-CreateBets`: `1796774400000-CreateBetSettlements` y
`1796947200000-CreateBetNotifications` (MySQL 8.0.16+).
`bet_settlements` tiene FK a `bets` **RESTRICT** (una apuesta liquidada no se elimina) y unicidad de `bet_id`.
`bet_notifications` conserva los avisos con FK a `bets` **RESTRICT** y unicidad por apuesta/tipo de evento.

## Pendientes de despliegue

En cada entorno ejecutar las migraciones y `--seed-business-permissions` en `ms_security`. El inicializador
registra el catalogo y da acceso administrativo al rol `Administrador`; para habilitar autoservicio, asignar
explicitamente al rol `Usuario` solo las rutas de metodos de pago, apuestas, liquidaciones y avisos, ademas de
las rutas de lectura requeridas por la pizarra. La asignacion del rol de aficionado permanece manual.
