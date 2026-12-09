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

### Preparar permisos administrativos de negocio

El catálogo de `BusinessPermissionsInitializer` contiene 133 permisos:
los 23 de `Sport`, `Team`, `TeamSport`, `Player` y `PlayerTeam`, mas las rutas de
torneos, fases, grupos, equipos de grupo, partidos, resultados, anotaciones,
escenarios, localidades, asignaciones de escenarios a torneos, resumen de torneo,
inscripciones de equipos, seguimiento de partidos, metodos de pago, apuestas y
liquidaciones. Usa las rutas
`/negocio` reales de NestJS y `PATCH` para las actualizaciones.
Para registrarlos y agregarlos al Administrador, inicia **ms_security** una vez
con la opcion explicita:

```powershell
cd backend/ms_security
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.arguments=--seed-business-permissions"
```

En Linux/macOS usa `./mvnw` con el mismo argumento. Tambien puedes pasar
`--seed-business-permissions` al ejecutar el JAR ya compilado. Configura primero
la conexion y el esquema de seguridad como en una ejecucion normal. No uses
`--seed-business-permissions=false`: la opcion es una bandera sin valor.

El inicializador se ejecuta despues de los datos base y del aprovisionamiento.
Busca el rol por `AuthService.ADMIN_ROLE` (`Administrador`, sin distinguir
mayusculas); no depende del ID 1. Reutiliza los permisos existentes por URL y
metodo, agrega solo los registros y asociaciones faltantes y conserva todos los
valores y asociaciones previos. No concede permisos a otros roles ni prepara
cuentas, sesiones o datos deportivos. La operacion es transaccional y bloquea
el rol durante la asignacion para serializar ejecuciones concurrentes.

Puedes repetir el comando sin duplicar registros. Tras completar la preparacion,
arranca normalmente sin la bandera: los arranques habituales no restauran
concesiones revocadas. Ejecutar de nuevo la bandera vuelve a conceder cualquier
permiso faltante de este conjunto de 133 al Administrador. No asigna los permisos
administrativos `/api/...`; estos siguen gestionandose explicitamente.

Este paso no sustituye las migraciones de `ms_negocio` ni crea usuarios. Solo
asigna el catalogo completo al rol Administrador. No concede permisos
automaticamente al rol `Usuario`: para habilitar las operaciones de aficionado
en metodos de pago, apuestas y liquidaciones, asigna a los roles apropiados solo
las rutas necesarias mediante los endpoints administrativos de permisos y
asociaciones.

Los permisos de `Player` son POST y GET `/negocio/players`, y GET, PATCH y DELETE
`/negocio/players/{id}`. Para agregar solo los permisos de una historia a una
instalacion existente, utiliza los endpoints administrativos de permisos y
asociaciones. No ejecutes este inicializador completo si necesitas conservar
revocaciones de otros permisos de negocio: la bandera restaura cualquier
asociacion faltante de los 133 permisos del catalogo.

Los cuatro permisos de `PlayerTeam` son:

| Metodo | Ruta |
|---|---|
| POST | `/negocio/player-teams` |
| GET | `/negocio/player-teams/teams/{teamId}` |
| GET | `/negocio/player-teams/players/{playerId}` |
| PATCH | `/negocio/player-teams/{id}/finish` |

La finalizacion usa PATCH y conserva el historial; no se agrega un permiso DELETE.
Las consultas con filtro de estado utilizan el mismo permiso GET de su ruta.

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
