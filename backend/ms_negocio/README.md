# SportManager - ms_negocio

Proyecto NestJS independiente, basado en el ms_cinema del profesor. Requiere
Node.js 24 o superior y MySQL. Incluye módulos deportivos y migraciones TypeORM;
consulta la [guía de migraciones](../../GUIA_MIGRACIONES_MODULOS.md) antes de
preparar la base de negocio.

## Estructura

- `src/main.ts`: prefijo global `/negocio` y ValidationPipe global con
  whitelist, forbidNonWhitelisted y transform, como ms_cinema.
- `src/app.*`: modulo principal y GET publico `/negocio`, que identifica el
  servicio; no representa una comprobacion de disponibilidad de ms_security.
- `src/config`: validacion de entorno, opciones MySQL compartidas y DatabaseModule.
- `src/common`: CommonModule registra SecurityGuard global via APP_GUARD,
  decorador Public y contratos de validacion remota.
- `src/migrations`: migraciones TypeORM con timestamp, `MigrationInterface`,
  `QueryRunner`, `up` y `down`; se ejecutan explícitamente con los scripts
  `migration:*`.
- `src/modules`: módulos deportivos organizados por funcionalidad, con sus
  entidades, servicios, controladores y documentación.
- `typeorm.config.ts`: DataSource independiente para la CLI de migraciones.

Se mantienen las versiones principales del ejemplo y su configuracion TypeScript
estricta/Nest CLI. Se omiten cine, WebSockets, despliegue y telemetria. No se copia
el .env del profesor. Runtime y CLI comparten opciones; ambos desactivan
`synchronize` y `migrationsRun`, incluso en desarrollo. La CLI usa ts-node como
el patron TypeORM del ejemplo y carga `src/migrations/*{.ts,.js}`.

## Entorno y ejecucion

Desde `backend/ms_negocio`:

```powershell
npm ci
Copy-Item .env.example .env
# Editar .env con valores locales antes de arrancar.
npm run build
npm run typecheck
npm test
npm run start:dev
# Para ejecutar el build: npm run start:prod
```

No registrar `.env` en Git. El lockfile permite instalar las versiones resueltas.
Las dependencias utilizadas para verificar esta estructura provienen del
node_modules incluido en el ZIP de referencia; no es necesario conservarlo en Git.

| Variable | Uso |
| --- | --- |
| PORT | Puerto de negocio; ejemplo 3001 |
| CORS_ORIGINS | Origenes del frontend separados por comas; por defecto `http://localhost:4200,http://127.0.0.1:4200` |
| DB_HOST | Host MySQL; por defecto 127.0.0.1 |
| DB_PORT | Puerto MySQL; por defecto 3306 |
| DB_USERNAME | Usuario MySQL propio de negocio, obligatorio |
| DB_PASSWORD | Contrasena local, obligatoria; sin valor real en el ejemplo |
| DB_DATABASE | Base independiente: sportmanager_negocio_db en el ejemplo |
| MS_SECURITY | Origen de seguridad, por ejemplo http://localhost:8181, sin /api |
| SECURITY_TIMEOUT_MS | Timeout remoto; por defecto 5000 ms, rango 1-60000 |

Para arrancar se necesita una base de negocio existente y accesible. Su creacion
manual y la asignacion de un usuario propio quedan para la preparacion del entorno;
esta tarea no las ejecuta. Nunca configurar DB_DATABASE con la base de ms_security.
El arranque abre conexion MySQL, pero no crea tablas ni aplica migraciones.
La compilacion, typecheck y las pruebas unitarias no necesitan MySQL ni ms_security.

## Autorización remota

Las rutas protegidas (salvo las marcadas `@Public`) usan el guard, que reenvía exactamente
el mismo encabezado Bearer recibido a:

`POST ${MS_SECURITY}/api/internal/security/permissions-validation`

```json
{"url":"/negocio/sports/15","method":"DELETE"}
```

Se usa request.path, sin query y conservando `/negocio`. ms_security normaliza
los segmentos numericos a variables como `{id}`; no se elimina el prefijo.
No se recibe userId ni se decodifica JWT localmente: ms_security valida la sesion.

- Bearer ausente o mal formado: 401 sin llamada remota.
- Respuesta 200 con allowed true: continua al controller.
- Respuesta 200 con allowed false: 403.
- Respuesta remota 401: 401; respuesta remota 403: 403.
- Timeout, fallo de red, redireccion, 5xx, estado inesperado o JSON invalido: 503;
  no se ejecuta la operacion. No hay reintentos ni cache de decisiones.

`GET http://localhost:3001/negocio` es un endpoint público de identificación del
servicio y responde `{"service":"ms_negocio"}`. Los endpoints deportivos están
documentados en los README de sus módulos y requieren sesión y permisos en
`ms_security`; consulta el README raíz para el procedimiento de registro del
catálogo de permisos.

## Migraciones

```powershell
npm run migration:create -- src/migrations/Nombre
npm run migration:generate -- src/migrations/Nombre
npm run migration:show
npm run migration:run
npm run migration:revert
```

`generate`, `show`, `run` y `revert` requieren conexion a la base configurada.
Revisa el estado con `npm run migration:show` y valida las migraciones antes de
ejecutarlas. El inventario actual, las dependencias y el procedimiento de
despliegue están descritos en la
[guía de migraciones](../../GUIA_MIGRACIONES_MODULOS.md).

## Perfiles propios

`User` en `ms_security` es la identidad común. En `ms_negocio`, `Hincha` y
`Player` son especializaciones independientes y pueden coexistir para la misma
cuenta. El vínculo lógico es `User.id = user_id`, con un máximo de una fila por
usuario en cada tabla y sin claves foráneas entre las bases. `Player.id` sigue
siendo la clave del jugador para sus relaciones deportivas.

| Método | Ruta | Operación |
| --- | --- | --- |
| `GET` | `/negocio/me/profiles` | Consulta los dos perfiles de la cuenta autenticada. |
| `PUT` | `/negocio/me/profiles` | Crea los perfiles seleccionados que falten. |

Envía el token Bearer en ambas solicitudes. Los cuerpos válidos de `PUT` son
`{"hincha":true}`, `{"jugador":{"name":"Ana"}}` y
`{"hincha":true,"jugador":{"name":"Ana"}}`. El objeto `jugador` acepta los
campos de creación de `Player`, incluidos `identification` y `description`
opcionales. NestJS obtiene el ID de la sesión validada por `ms_security`.

Ambas rutas devuelven `hincha` como booleano y `jugador` con los datos del
jugador o `null`. El `PUT` conserva los perfiles existentes aunque se omitan
del cuerpo y devuelve la ficha ya vinculada en reintentos. Si se eligen ambos,
las altas se realizan en la misma transacción. Una identificación de jugador
que ya está en uso devuelve `409`. La vinculación de fichas históricas queda
reservada para un flujo administrativo posterior.

Habilita los dos permisos `OwnProfiles` para el rol `Usuario` con
[`--seed-own-profile-permissions`](../../README.md#habilitar-el-autoservicio-de-perfiles).
