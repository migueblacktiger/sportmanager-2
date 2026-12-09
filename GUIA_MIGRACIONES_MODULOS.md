# Guía de migraciones para los módulos deportivos

Esta guía prepara la base de datos de `ms_negocio` para gestión de competencias,
escenarios, perfiles propios, seguimiento de partidos, métodos de pago y
apuestas deportivas. No ejecuta migraciones ni modifica datos.

## Alcance y requisitos

- Las migraciones de negocio son TypeORM y están en
  [`backend/ms_negocio/src/migrations`](./backend/ms_negocio/src/migrations).
- Se ejecutan sobre la base exclusiva de `ms_negocio`, configurada en
  `DB_DATABASE`. No debe apuntar a la base de `ms_security`.
- Se requiere MySQL 8.0.16 o superior, por las restricciones `CHECK`.
- `synchronize` y `migrationsRun` están desactivados: arrancar el servicio no
  crea tablas ni aplica cambios. La ejecución es explícita.
- La base y el usuario de MySQL deben existir; el usuario necesita permisos para
  crear y modificar tablas, índices y claves foráneas.

## Migraciones por módulo

Las funcionalidades comparten tablas base y referencias entre módulos. Para
evitar omitir una dependencia, ejecute todas las migraciones pendientes en el
orden cronológico del inventario de abajo.

| Módulo | Dependencias y migraciones principales |
|---|---|
| Gestión de competencias | Deportes, equipos, torneos, jugadores, inscripciones, fases, grupos y partidos; también escenarios, detalles del partido, asistencias, resultados, anotaciones, audiencias, localidades y asignación de escenarios a torneos. La base llega hasta `1796342400000-CreateMatchAudiences`; las extensiones son `1796428800000-AddVenueHierarchy`, `1796515200000-CreateTournamentVenues` y `1796601600000-CreateVenueLocalities`. |
| Perfiles propios | `1796428800000-CreateUserProfileLinks` crea la tabla `hinchas` y vincula opcionalmente un `Player` con un usuario. Los identificadores de usuarios pertenecen a `ms_security`; no hay claves foráneas entre bases. |
| Equipos seguidos | `1796688000000-CreateHinchaTeamFollows` vincula hinchas con equipos después de crear `hinchas`. |
| Seguimiento deportivo | La cadena base de competencias, contratos de jugadores (`CreatePlayerTeams`) y partidos; además `1796428800000-CreateMatchTracking` y `1796860800000-CreateMatchTrackingRosterAndBalls`. |
| Métodos de pago | `1796515200000-CreatePaymentMethods`. Los identificadores de aficionados pertenecen a `ms_security`; no hay una clave foránea entre ambas bases. |
| Apuestas deportivas | Partidos y métodos de pago; `1796601600000-CreateMatchBetting` y `1796688000000-CreateBets`. |
| Administración y liquidación de apuestas | Apuestas, partidos y resultados; `1796774400000-CreateBetSettlements` y `1796947200000-CreateBetNotifications`. |

`CreateSkills` y `CreatePlayerSkills` forman parte del inventario general de
negocio, aunque no son dependencias directas de los módulos enumerados. Al
ejecutar la cadena completa se aplican en su posición cronológica junto con las
demás migraciones.

## Inventario completo y orden

TypeORM aplica las migraciones pendientes ordenadas por su timestamp. Este es el
inventario de 31 migraciones que debe quedar registrado como ejecutado:

1. `1795046400000-CreateSports`
2. `1795132800000-CreateTeams`
3. `1795219200000-CreateTeamSports`
4. `1795290287000-CreateSkills`
5. `1795300000000-CreateTournaments`
6. `1795305600000-CreatePlayers`
7. `1795386400000-CreateTournamentRegistrations`
8. `1795390000000-CreatePlayerSkills`
9. `1795478400000-CreatePlayerTeams`
10. `1795564800000-CreateTournamentPhases`
11. `1795651200000-CreateCompetitionGroups`
12. `1795737600000-CreateGroupTeams`
13. `1795824000000-CreateMatches`
14. `1795910400000-CreateVenues`
15. `1795996800000-CreateMatchDetails`
16. `1796083200000-CreateMatchAttendances`
17. `1796169600000-CreateMatchResults`
18. `1796256000000-CreateMatchAnnotations`
19. `1796342400000-CreateMatchAudiences`
20. `1796428800000-AddVenueHierarchy`
21. `1796428800000-CreateMatchTracking`
22. `1796428800000-CreateUserProfileLinks`
23. `1796515200000-CreatePaymentMethods`
24. `1796515200000-CreateTournamentVenues`
25. `1796601600000-CreateMatchBetting`
26. `1796601600000-CreateVenueLocalities`
27. `1796688000000-CreateBets`
28. `1796688000000-CreateHinchaTeamFollows`
29. `1796774400000-CreateBetSettlements`
30. `1796860800000-CreateMatchTrackingRosterAndBalls`
31. `1796947200000-CreateBetNotifications`

Algunas migraciones comparten timestamp. TypeORM ordena por timestamp y no
define un orden funcional entre esas migraciones empatadas; cada grupo empatado
es independiente y no tiene claves foráneas entre sus miembros.

## Procedimiento de ejecución con PowerShell

1. Haga un respaldo verificable de la base destino y pruebe primero en desarrollo
   o staging. Detenga las escrituras de la aplicación durante la actualización.
2. Desde la raíz del repositorio, configure `backend/ms_negocio/.env` con los
   valores correctos de `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD` y
   `DB_DATABASE`. No registre ese archivo ni incluya credenciales en comandos.
3. Ejecute:

   ```powershell
   Set-Location .\backend\ms_negocio
   npm run migration:show
   ```

   `migration:show` permite revisar qué migraciones aparecen como ejecutadas
   (`[X]`) y cuáles están pendientes (`[ ]`). Confirme que la conexión apunta a
   la base de negocio esperada antes de continuar. Si aún no están instaladas
   las dependencias, ejecute `npm ci` en esa carpeta antes de consultar el
   estado.
4. Si el inventario es el esperado, aplique las migraciones pendientes:

   ```powershell
   npm run migration:run
   npm run migration:show
   ```

5. Confirme que las 31 migraciones figuran ejecutadas, que el proceso terminó
   sin errores y que el servicio de negocio puede iniciar. En una instalación
   nueva, la base de datos debe existir antes de ejecutar el comando.

Los comandos de migración están definidos en
[`backend/ms_negocio/package.json`](./backend/ms_negocio/package.json) y la
configuración de conexión en
[`backend/ms_negocio/typeorm.config.ts`](./backend/ms_negocio/typeorm.config.ts).

### Precauciones

- No use `synchronize`, no cree tablas manualmente y no modifique a mano la tabla
  de historial de TypeORM.
- Si existen tablas deportivas creadas manualmente pero no hay historial de
  migraciones, deténgase: `migration:run` puede fallar al intentar recrearlas.
  Haga una evaluación y un plan de reconciliación con respaldo antes de seguir;
  no marque migraciones como aplicadas sin verificar el esquema y los datos.
- No use `migration:revert` como procedimiento rutinario de rollback en
  producción. Revierte la última migración y puede eliminar objetos o datos.
  Si una migración falla, conserve el error y restaure o repare según el plan
  aprobado para ese entorno.

## Catálogo de permisos en `ms_security`

Las migraciones TypeORM anteriores crean el esquema de negocio, no autorizan
rutas. El catálogo de permisos es un paso separado: `BusinessPermissionsInitializer`
registra los permisos de negocio y los asocia al rol `Administrador` cuando se
inicia `ms_security` con la bandera explícita.

Desde la raíz del repositorio, en PowerShell:

```powershell
Set-Location .\backend\ms_security
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.arguments=--seed-business-permissions"
```

Use una conexión válida a la base de `ms_security`. La bandera es de una sola
ejecución; después, inicie el servicio normalmente sin ella. Es una operación
aditiva e idempotente para los registros existentes, pero vuelve a conceder al
Administrador cualquier permiso faltante del catálogo. Si se revocaron permisos
deliberadamente, revise el impacto antes de ejecutarla.

Este paso no asigna permisos al rol `Usuario`, no crea cuentas y no prepara
datos deportivos. Asigne manualmente a los roles de aficionados solo los
permisos necesarios para consultar partidos/seguimiento y administrar sus
métodos de pago, apuestas, liquidaciones y notificaciones. Reserve las
operaciones administrativas —como gestionar competencias, configurar apuestas
y escribir posiciones— a los roles autorizados. La descripción y precauciones
del inicializador están en la sección **Preparar permisos de negocio** del
[`README.md`](./README.md).

Las sentencias SQL de `backend/ms_security/db/migration` son independientes de
TypeORM y no se ejecutan con `npm run migration:run`. Las guías de recuperación
de contraseña, 2FA y fotos de perfil indican sus propios requisitos de
aplicación manual. Esas tablas no sustituyen ni crean las tablas deportivas.

## Validación funcional posterior

Después de migrar y asignar permisos, use una cuenta válida y compruebe en
desarrollo o staging:

1. Crear un escenario, asociarlo a un torneo y crear una localidad; luego crear
   fases, grupos y un partido.
2. Completar los perfiles propios de una cuenta y verificar que el jugador y el
   perfil de hincha se consulten para el usuario autenticado.
3. Registrar el resultado y una anotación; verificar que el marcador refleje la
   anotación.
4. Pasar el partido a `in_progress`, preparar convocatoria y balón, iniciar el
   seguimiento y comprobar que se consultan posiciones. La hora programada por
   sí sola no cambia el estado del partido.
5. Registrar un método de pago del aficionado y habilitar apuestas para un
   partido; comprobar las consultas de apuestas, liquidaciones y notificaciones
   con los roles correspondientes.

Las solicitudes protegidas sin sesión o sin permiso pueden responder `401` o
`403`; eso no indica por sí solo un fallo de migración. Las apuestas del módulo
registran importes y liquidaciones, pero no procesan cobros ni pagos reales.

## Referencias

- [Migraciones de `ms_negocio`](./backend/ms_negocio/src/migrations/README.md)
- [Gestión de partidos](./backend/ms_negocio/src/modules/match-management/README.md)
- [Resultados y anotaciones](./backend/ms_negocio/src/modules/match-results/README.md)
- [Seguimiento deportivo](./backend/ms_negocio/src/modules/match-tracking/README.md)
- [Métodos de pago](./backend/ms_negocio/src/modules/payment-methods/README.md)
- [Apuestas deportivas](./backend/ms_negocio/src/modules/bets/README.md)
- [Administración y liquidación de apuestas](./backend/ms_negocio/src/modules/bet-settlements/README.md)
