# ms_comunicacion

Servicio NestJS independiente de SportManager. Incluye la persistencia y
mensajería WebSocket del chat individual. El prefijo global es
`/comunicacion` y el puerto predeterminado es `3002`.

## Instalación y ejecución local desde cero

Requiere Node.js 24 o superior, MySQL 8.0.16 o superior y Java 25 para
`ms_security`. Usa el [README principal](../../README.md) y la
[guía de migraciones del proyecto](../../GUIA_MIGRACIONES_MODULOS.md) para preparar
las bases existentes de `ms_security` y `ms_negocio`. El chat usa los perfiles
propios y la [migración de fotos de perfil](../ms_security/PROFILE_PHOTO.md).
Para probar la interfaz con cuentas reales, habilita los permisos OwnProfiles
según el README principal y completa perfiles Hincha o Jugador para esas cuentas.

### 1. Crear la base e instalar dependencias

Desde una sesión administrativa de MySQL:

```sql
CREATE DATABASE IF NOT EXISTS sportmanager_comunicacion_db
  CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
```

Usa una cuenta con acceso a ese esquema. Para aplicar las migraciones y operar
los repositorios necesita `CREATE`, `INDEX`, `REFERENCES`, `SELECT`, `INSERT` y
`UPDATE` en esa base. Desde la raíz del repositorio, en PowerShell:

```powershell
npm --prefix backend/ms_negocio ci
npm --prefix backend/ms_comunicacion ci
npm --prefix frontend ci
```

Spring resuelve sus dependencias mediante el Maven Wrapper en el paso 4.

### 2. Configurar el entorno de los tres servicios

Crea `backend/ms_comunicacion/.env`, `backend/ms_negocio/.env` y
`backend/ms_security/.env` a partir de sus respectivos `.env.example` si aún no
existen. Conserva la configuración local existente. `ms_security` carga su
`.env` ignorado al ejecutarse desde su directorio; los otros dos servicios lo
cargan mediante dotenv.

| Servicio | Variables |
| --- | --- |
| `ms_comunicacion` | `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE` (por defecto `sportmanager_comunicacion_db`), `PORT` (por defecto `3002`), `MS_SECURITY` (por ejemplo `http://127.0.0.1:8181`), `MS_NEGOCIO` (por ejemplo `http://127.0.0.1:3001`), `CORS_ORIGINS`, `CHAT_SECURITY_TOKEN`, `CHAT_NEGOCIO_TOKEN`, `CHAT_INTERNAL_TIMEOUT_MS` (por defecto `5000`), `CHAT_SOCKET_TICKET_TTL_MS` y `CHAT_SOCKET_REVALIDATE_MS` (ambos `30000` por defecto). |
| `ms_negocio` | `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE`, `PORT` (normalmente `3001`), `CORS_ORIGINS`, `MS_SECURITY`, `SECURITY_TIMEOUT_MS` y `CHAT_NEGOCIO_TOKEN`. |
| `ms_security` | `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `JWT_SECRET` (clave Base64 de al menos 32 bytes), `CORS_ORIGINS` y `CHAT_SECURITY_TOKEN`. El puerto habitual es `8181`. |

Genera dos valores aleatorios distintos de 32 bytes, por ejemplo con
`node -p "require('node:crypto').randomBytes(32).toString('base64url')"` una vez
por credencial. El formato admite de 43 a 128 caracteres base64url o hexadecimales.
Usa el mismo `CHAT_SECURITY_TOKEN` en comunicación y en el entorno de Spring,
y el mismo `CHAT_NEGOCIO_TOKEN` en comunicación y negocio. Mantén estos valores
en el entorno local y fuera de Git y Angular. Los servicios internos reciben
`X-Chat-Service-Token` y la sesión delegada en `Authorization: Bearer …`.
Restringe las rutas internas a la red de servicios y usa TLS fuera del entorno local.

Configura `CORS_ORIGINS` con el origen real de Angular. El ejemplo de comunicación
admite `http://localhost:4200` y `http://127.0.0.1:4200`; si usas otro origen,
actualiza las listas de los servicios que consume el navegador. Si cambias
`PORT` de `ms_comunicacion`, ajusta `COMUNICACION_ORIGIN` en
[`comunicacion-api.config.ts`](../../frontend/src/app/comunicacion-api.config.ts)
para que coincida con el origen accesible desde el navegador, por ejemplo
`http://localhost:3012`. La misma constante configura HTTP y WebSocket.
Reinicia Angular o vuelve a compilar si sirves archivos estáticos.

### 3. Aplicar las dos migraciones de comunicación

Desde `backend/ms_comunicacion`:

```powershell
npm run migration:show
npm run migration:run
npm run migration:show
```

Comprueba que ambas queden aplicadas en este orden:

1. `1797033600000-CreateDirectChat.ts`, que crea `chat_conversations` y `chat_messages`.
2. `1797120000000-CreateChatReadCursors.ts`, que crea `chat_read_cursors`.

La CLI requiere únicamente el entorno de base de datos. `synchronize` y
`migrationsRun` están desactivados. En una instalación existente, los mensajes
históricos recibidos cuentan como no leídos hasta que se avance el cursor.
Revertir la primera migración elimina las tablas y su historial.

### 4. Aprovisionar los seis permisos DirectChat

Desde `backend/ms_security`, con el entorno de Spring configurado, inicia una vez:

```powershell
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.arguments=--seed-direct-chat-permissions"
```

En Linux/macOS usa `./mvnw` con el mismo argumento. En una instalación nueva,
la bandera registra y asigna al rol `Usuario` estos seis permisos:

| Método | Ruta |
| --- | --- |
| `POST` | `/comunicacion/me/chat/conversations` |
| `GET` | `/comunicacion/me/chat/conversations` |
| `GET` | `/comunicacion/me/chat/conversations/{conversationId}/messages` |
| `POST` | `/comunicacion/me/chat/socket-ticket` |
| `PUT` | `/comunicacion/me/chat/conversations/{conversationId}/read` |
| `GET` | `/comunicacion/me/chat/conversations/{conversationId}/peer-photo` |

Los permisos existentes conservan sus asignaciones y revocaciones. Si uno ya
existe y debe volver a concederse, usa la gestión administrativa de permisos.

### 5. Arrancar los servicios y Angular

Después del aprovisionamiento, detén esa ejecución de Spring y abre una
terminal por proceso. Ejecuta cada comando desde su directorio:

| Directorio | Comando |
| --- | --- |
| `backend/ms_security` | `.\mvnw.cmd spring-boot:run` (o `./mvnw spring-boot:run`) |
| `backend/ms_negocio` | `npm run start:dev` |
| `backend/ms_comunicacion` | `npm run start:dev` |
| `frontend` | `npm start` |

Abre Angular en `http://localhost:4200` e inicia sesión con un perfil Hincha o
Jugador para acceder a **Chat**. En comunicación, `npm run build` compila el
servicio, `npm test` ejecuta las pruebas sin MySQL y `npm run start:prod` arranca
el compilado.

## Contratos internos del chat

- `POST /api/internal/security/chat/recipients/lookup` recibe `{"email":"ana@example.com"}`
  y devuelve `{"recipient":{"userId":"25","displayName":"Ana"}}` o
  `{"recipient":null}` si no hay una cuenta habilitada con ese correo.
- `POST /negocio/internal/chat/profiles/eligibility` recibe `{"userIds":["25","26"]}`
  y devuelve `{"profiles":[{"userId":"25","hincha":true,"jugador":false},
  {"userId":"26","hincha":false,"jugador":true}]}`. Acepta uno o dos IDs
  decimales distintos.

El guard del nuevo servicio reutiliza `POST /api/internal/security/permissions-validation`
para las rutas `/comunicacion`. La CLI de migraciones solo requiere la
configuración de base de datos. Los servicios receptores pueden arrancar sin
credenciales de chat. En ese caso rechazan la operación interna con `503`.

## API HTTP de conversaciones

| Método y ruta | Contrato |
| --- | --- |
| `POST /comunicacion/me/chat/conversations` | Recibe `{"email":"ana@example.com"}`. Devuelve `200` con `id`, `peerUserId`, `createdAt` y `updatedAt`, tanto para conversaciones nuevas como existentes. |
| `GET /comunicacion/me/chat/conversations` | Devuelve ese mismo formato en una lista de conversaciones del participante autenticado. |
| `GET /comunicacion/me/chat/conversations/:conversationId/messages` | Acepta `beforeId` exclusivo y `limit` de 1 a 100 (50 por defecto). Devuelve `messages` del más reciente al más antiguo y `nextBeforeId`, que es `null` en la última página. |

Las tres rutas requieren Bearer. El `POST` requiere perfil Hincha y admite un
máximo de 10 intentos por sesión por minuto en memoria de la instancia.
Un destinatario inexistente, deshabilitado o sin perfil elegible devuelve el
mismo `404 Destinatario no disponible`. Una conversación ajena se responde como
no disponible. Los IDs conservan su representación decimal y las fechas de
respuesta usan ISO 8601 en UTC.

## Mensajería en tiempo real

Todos los sockets usan el transporte `websocket`, con el path
`/comunicacion/socket.io`. El servidor rechaza el polling y rechaza los
handshakes sin un `Origin` de la lista `CORS_ORIGINS`. En producción usa WSS.

1. Envía `POST /comunicacion/me/chat/socket-ticket` con el Bearer de la sesión.
   Requiere el permiso del mismo método y ruta. Responde `200` con `ticket` y
   `expiresAt` en UTC. El ticket es opaco y se consume en el primer intento
   autenticado de conexión. Un reintento requiere un ticket nuevo.
2. Conecta el cliente de Socket.IO con `transports: ['websocket']`,
   `path: '/comunicacion/socket.io'` y `auth: { ticket }`. No incluyas el Bearer,
   la identidad ni secretos internos en el payload del socket. Un handshake
   rechazado devuelve `connect_error` con `message` y `data.statusCode` si
   alcanzó la autenticación de Socket.IO.
3. Emite `chat:send` con `{ conversationId, content, clientMessageId }` y un
   callback de confirmación. El contenido debe tener texto y ocupar hasta
   4096 bytes UTF-8. `clientMessageId` conserva el formato de la persistencia.

La confirmación exitosa es `{ ok: true, created, message }`. `created: false`
indica un reintento del mismo mensaje, que no vuelve a emitirse. Si se reutiliza
el mismo identificador con otro contenido, devuelve `409`. Los demás rechazos
de envío usan `{ ok: false, error: { statusCode, message } }` si la conexión sigue
activa. Solo los dos participantes reciben `chat:message`, después del commit.
El objeto `message` tiene `id`, `conversationId`, `senderUserId`, `content` y
`createdAt`. El remitente puede recibir el mismo `id` por evento y por confirmación.

`CHAT_SOCKET_TICKET_TTL_MS` y `CHAT_SOCKET_REVALIDATE_MS` tienen valor
predeterminado de `30000`. El permiso de `socket-ticket` se verifica de nuevo
al enviar y antes de entregar a cada socket, además de la revisión periódica.
El directorio interno de Spring `POST /api/internal/security/chat/accounts/status`
recibe `{ userId }` y devuelve `{ available }` con la misma protección que la
búsqueda por correo. Una sesión revocada, permiso retirado o fallo de validación
cierra su socket. Una cuenta de destino deshabilitada o eliminada bloquea el envío.

Los tickets y las salas de entrega son locales al proceso. Con varias instancias
se necesita un almacén de tickets compartido y un mecanismo de distribución de
eventos. Si una entrega se pierde tras el commit, el historial se recupera al
reconectar.

## Persistencia

- El par ordenado de participantes es único. Los identificadores de cuenta,
  conversación y mensaje se manejan como cadenas decimales en TypeScript y como
  `BIGINT` en MySQL.
- `chat_messages` tiene una clave foránea local hacia `chat_conversations`.
  Los IDs de cuenta son referencias lógicas a `ms_security`.
- `clientMessageId` admite de 1 a 64 caracteres ASCII alfanuméricos, guion y
  guion bajo. Se puede usar un UUID. Repetir el identificador con el mismo
  texto devuelve el mensaje existente. Reutilizarlo con otro texto se rechaza.
- El repositorio serializa los envíos de una conversación dentro de una
  transacción. Comprueba el remitente, guarda el mensaje y actualiza la fecha de
  actividad. Las fechas se almacenan en UTC con precisión de milisegundos.
- El historial se pagina por ID dentro de la conversación, desde los mensajes
  más recientes. El repositorio limita las consultas a los participantes.

## Bandeja, interlocutores y lectura

GET /comunicacion/me/chat/conversations incluye peerName, unreadCount y, si existe,
lastMessage (id, senderUserId, content y createdAt en UTC). Para cuentas no disponibles
se omite el nombre. La bandeja se ordena por actividad, con desempate por mensaje y conversación.

- GET /comunicacion/me/chat/conversations/:conversationId/peer-photo devuelve JPEG o
  PNG (404 si la foto o conversación no está disponible). El servidor deriva el interlocutor
  de la conversación; la petición no acepta un ID de usuario.
- PUT /comunicacion/me/chat/conversations/:conversationId/read recibe { "messageId": "123" }
  y devuelve 204. Solo acepta mensajes de esa conversación y un participante autenticado.
  El cursor por participante únicamente avanza. No se emiten confirmaciones de lectura al interlocutor.
- chat:inbox es un evento sin payload que pide recargar la bandeja. Se envía a ambos
  participantes al abrir una conversación y solamente al lector al marcar mensajes como leídos.
  chat:message conserva su contrato. La conexión permanece activa al cambiar de sección;
  la bandeja y el historial abierto se recuperan tras reconectar, sin polling.

Se reutilizan CHAT_SECURITY_TOKEN y la sesión delegada para consultar nombres y fotos
por POST /api/internal/security/chat/peers/names y POST /api/internal/security/chat/peers/photo.
El primer endpoint admite lotes de hasta 100 IDs y ambos se invocan desde ms_comunicacion
después de comprobar la participación. No hay nuevas credenciales ni acceso entre bases de datos.
