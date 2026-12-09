# SportManager

Proyecto con **backend** (Spring Boot, `backend/ms_security`) y **frontend** (Angular 20, `frontend`).

Consulta la [guía de migraciones](./GUIA_MIGRACIONES_MODULOS.md) para preparar
la base de `ms_negocio` para competencias, seguimiento, pagos y apuestas.

## 1. Backend (puerto 8181)

Requisitos: Java 25, MySQL con una base `security_ms_db` (o la que indiques en `DB_URL`).
Para la configuración local, copia `backend/ms_security/.env.example` a
`backend/ms_security/.env`, completa `DB_PASSWORD` y `JWT_SECRET` y ejecuta
Spring desde `backend/ms_security`; el archivo local se carga automáticamente y
está excluido de Git.

```bash
cd backend/ms_security
./mvnw spring-boot:run
```

Al iniciar se crean únicamente los permisos faltantes del catálogo y los roles
`Administrador` y `Usuario`. Las asociaciones existentes no se modifican y no se
otorgan permisos automáticamente a ningún rol. Cada usuario registrado
públicamente recibe el rol `Usuario`.

### Habilitar el autoservicio de perfiles

Con `ms_security` actualizado, arranca el servicio una vez con la bandera
`--seed-own-profile-permissions`. En PowerShell, desde `backend/ms_security`:

```powershell
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.arguments=--seed-own-profile-permissions"
```

En Linux/macOS usa `./mvnw` con el mismo argumento. El inicializador registra
`GET` y `PUT /negocio/me/profiles` con el modelo `OwnProfiles` y concede cada
permiso nuevo al rol base `Usuario`. Si un permiso ya existe, respeta su
asignación actual aunque esté revocada. Para conceder un permiso preexistente
o restaurar uno revocado intencionalmente, asígnalo al rol `Usuario` mediante
la gestión administrativa de permisos.

### Habilitar los permisos de equipos seguidos (HU-GE-05)

Configura `ms_security` con la base de seguridad habitual y arráncalo una vez
con esta bandera desde `backend/ms_security` en PowerShell:

```powershell
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.arguments=--seed-team-follow-permissions"
```

En Linux/macOS usa `./mvnw` con el mismo argumento. La bandera añade cinco
permisos `HinchaTeamFollow`. `Usuario` recibe `GET /negocio/me/team-follows/available-teams`,
`GET /negocio/me/team-follows` y `PUT` y `DELETE /negocio/me/team-follows/{teamId}`.
`Administrador` recibe `GET /negocio/teams/{teamId}/followers`.

Los permisos que ya existen conservan sus asignaciones, incluidas las revocaciones.
Si un permiso preexistente debe habilitarse, asígnalo explícitamente desde la gestión
administrativa. Usa esta bandera por separado de `--seed-business-permissions`.
La activación solo prepara permisos en Spring. Para utilizar las rutas también debe
estar disponible la tabla `hincha_team_follows` en `ms_negocio`.

### Aprovisionar los permisos de SportManager

Para una base nueva o para incorporar rutas que todavía no existen en el
catálogo, ejecuta una vez desde backend/ms_security en PowerShell:

```powershell
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.arguments=--seed-sportmanager-permissions"
```

En Linux o macOS usa ./mvnw con el mismo argumento. Este comando combina los
catálogos de negocio, perfiles propios, equipos de interés, chat y entradas.
La bandera --seed-business-permissions sigue disponible para el catálogo
general de negocio y aplica la misma separación por función.

| Función | Concesión al introducir un permiso |
| --- | --- |
| Gestión deportiva, escenarios, localidades, configuración y liquidación de apuestas, inventario y ventas de entradas | Administrador |
| Consultas de torneos y sus partidos, tablero, posiciones y flujo WebSocket de seguimiento | Administrador y Usuario |
| Métodos de pago, apuestas y notificaciones propias, perfiles propios, equipos de interés y compra de entradas | Usuario |
| Chat privado | Usuario, con el perfil Hincha o Jugador que exige la interfaz. Solo Hincha puede iniciar conversaciones. |

El seeder crea las concesiones junto con cada permiso nuevo. Si una ruta ya
está en el catálogo, conserva todas sus concesiones, incluso si falta una.
Los nombres de los parámetros de ruta se normalizan para evitar duplicados.
Para habilitar una ruta ya existente, revisa su concesión en **Seguridad →
Asignar permisos** y concédela explícitamente si corresponde. En una base
anterior donde los GET de torneos y partidos se crearon solo para el
Administrador, revisa esas dos concesiones para el rol Usuario si el
aficionado necesita acceder al seguimiento.

El rol Administrador por sí solo no habilita chat. Para usarlo con esa misma
cuenta, asigna también el rol Usuario si corresponde y completa un perfil
personal. Después vuelve a iniciar sesión. Los endpoints internos de chat,
el webhook firmado y los endpoints propios de sesión conservan su mecanismo
de autenticación y no se aprovisionan como permisos administrativos.

Los permisos de Player incluyen POST y GET /negocio/players, así como GET,
PATCH y DELETE /negocio/players/{id}. Los cuatro permisos de PlayerTeam son:

| Método | Ruta |
| --- | --- |
| POST | /negocio/player-teams |
| GET | /negocio/player-teams/teams/{teamId} |
| GET | /negocio/player-teams/players/{playerId} |
| PATCH | /negocio/player-teams/{id}/finish |

La finalización usa PATCH y conserva el historial. Los filtros de estado
usan el mismo permiso GET de su ruta.

### Corregir concesiones de roles en una base existente

Esta corrección explícita se ejecuta una vez desde backend/ms_security con la
conexión de seguridad habitual. Comprueba primero que apunte a la base deseada.

```powershell
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.arguments=--repair-sportmanager-role-permissions --spring.main.web-application-type=none"
```

En Linux o macOS usa ./mvnw con los mismos argumentos. La operación es
transaccional y se puede repetir. Solo retira a Usuario las concesiones
administrativas conocidas de usuarios, roles, perfiles globales, permisos y
sesiones ajenas. Las operaciones propias siguen disponibles por sus rutas de
sesión y /api/users/me. Agrega a Usuario GET /negocio/tournaments y
GET /negocio/tournaments/{tournamentId}/matches para seleccionar el encuentro
en seguimiento. Agrega a Administrador los dos GET de /api/user-roles para
consultar asignaciones por usuario y por rol. No toca otros roles, perfiles,
permisos del chat ni registros del catálogo existentes. El arranque normal
y el aprovisionamiento general conservan su comportamiento.

### Aprovisionar el primer Administrador

En una instalación nueva, ejecuta el backend una sola vez desde una terminal
interactiva con la opción de aprovisionamiento y modo no web:

```bash
./mvnw package
java -jar target/ms_security-0.0.1-SNAPSHOT.jar --provision-admin --spring.main.web-application-type=none
```

En PowerShell:

```powershell
.\mvnw.cmd package
java -jar target\ms_security-0.0.1-SNAPSHOT.jar --provision-admin --spring.main.web-application-type=none
```

Confirma la acción e introduce el nombre, correo y contraseña dos veces en los
prompts; la contraseña no se muestra. No la pases como argumento ni la guardes
en archivos. El aprovisionamiento crea una cuenta nueva con rol
`Administrador`, no crea una sesión ni concede permisos. Falla si ya existe
cualquier cuenta asociada al rol Administrador o si el correo ya está en uso,
por lo que repetir el comando no crea otra cuenta.

Después, concede explícitamente al Administrador solo los permisos requeridos
mediante un proceso controlado. No se asigna automáticamente todo el catálogo.
La cuenta podrá iniciar sesión y usar operaciones administrativas después de
que se le concedan los permisos necesarios.

## 2. Frontend (puerto 4200)

```bash
cd frontend
npm install
npm start
```

La URL del backend está en `frontend/src/app/api.config.ts` (`http://localhost:8181/api`).

## Endpoints nuevos

| Método | URL | Descripción |
|---|---|---|
| POST | `/api/auth/register` | Registro con nombre, email y contraseña (abre sesión) |
| POST | `/api/auth/login` | Inicio de sesión por credenciales |
| GET | `/api/auth/me` | Usuario, roles y permisos de la sesión (`Authorization: Bearer <token>`) |
| POST | `/api/auth/logout` | Cierra la sesión |
| GET | `/api/role-permissions` | Todas las asignaciones rol-permiso |
| GET | `/api/role-permissions/roles/{roleId}` | Permisos de un rol |
| POST | `/api/role-permissions` | Asigna un permiso a un rol |
| PUT | `/api/role-permissions/roles/{roleId}` | Reemplaza los permisos de un rol (`{"permissionIds":[…]}`) |
| DELETE | `/api/role-permissions/{roleId}/{permissionId}` | Retira un permiso de un rol |

### Administración de sesiones

Las sesiones solo se crean desde el registro o inicio de sesión. Las consultas
administrativas (`GET /api/users/{userId}/sessions` y
`GET /api/users/{userId}/sessions/{sessionId}`) devuelven el identificador,
la fecha de expiración y si la sesión sigue activa; nunca incluyen el token ni
el código 2FA. El usuario puede consultar y revocar sus propias sesiones. Para
consultar o revocar sesiones de otra cuenta se requiere el permiso efectivo de
la operación correspondiente.

`DELETE /api/users/{userId}/sessions/{sessionId}` revoca una sesión propia o,
con el permiso requerido, una sesión de otra cuenta. La creación
(`POST /api/users/{userId}/sessions`) y modificación
(`PUT /api/users/{userId}/sessions/{sessionId}`) administrativas responden
HTTP 405 y no aceptan tokens elegidos por el cliente.
