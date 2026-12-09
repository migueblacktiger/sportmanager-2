# HU-GC-09, HU-GC-10 y HU-GC-11

## Integración común

Las áreas Angular usan `NEGOCIO_API_URL` y `negocioAuthInterceptor`, que adjunta el token de sesión:

- `src/app/features/match-tracking/`: pizarra, convocatoria y asignación del balón.
- `src/app/features/payment-methods/`: métodos de pago del aficionado.
- `src/app/features/betting/`: apuestas, liquidaciones y avisos.

## HU-GC-09 — Seguimiento deportivo

El administrador selecciona el torneo y partido, configura los jugadores convocados desde los contratos vigentes
de ambos equipos y registra/asigna el balón con su identificador y nombre. Solo entonces puede iniciar el
seguimiento. La pizarra muestra únicamente esa convocatoria y el balón asociado al partido. El aficionado puede
consultar el tablero, el historial y los cambios en tiempo real por WebSocket, pero no configurar ni escribir posiciones.

En desarrollo local, el backend inicia automáticamente el worker Python al ejecutar `npm run start:dev`.
Al iniciar el seguimiento desde la interfaz, el worker simula las coordenadas y el backend las difunde a la
pizarra mediante WebSocket. No requiere token manual ni comandos adicionales. La simulación automática se
desactiva por defecto en producción; requiere Python accesible como `python` en la máquina local.

## HU-GC-10 — Métodos de pago

El aficionado puede registrar, consultar, actualizar campos permitidos y desactivar tarjetas, cuentas bancarias
y billeteras digitales propias. La interfaz nunca solicita número completo de tarjeta ni CVV; para tarjetas y
cuentas solo se capturan los últimos cuatro dígitos. Desactivar conserva la fila para que futuras operaciones
puedan mantener su referencia histórica.

## HU-GC-11 — Apuestas y liquidaciones

El aficionado consulta partidos habilitados, elige resultado 1X2, importe y uno de sus métodos de pago. El backend
fija y conserva la cuota, valida que el partido siga abierto y que el método pertenezca al aficionado. La interfaz
muestra historial, estado, liquidación y avisos persistentes, y permite solicitar cancelación cuando se autoriza.

El administrador configura cuotas y límites, consulta las apuestas por partido y puede solicitar liquidación.
El estado y el importe final quedan persistidos; se envía correo como canal adicional cuando está configurado.
No se integra una pasarela: la plataforma no ejecuta cargos ni pagos reales.

## Migraciones y permisos

En cada entorno ejecute las migraciones de `ms_negocio` y luego el inicializador
`--seed-business-permissions` de `ms_security`. El inicializador agrega el catálogo y asigna permisos al rol
`Administrador`; no concede acceso automáticamente al rol `Usuario`. Asigne a este rol solo permisos de lectura
para la pizarra y los permisos de autoservicio de métodos de pago, apuestas, liquidaciones y avisos. La
comprobación de identidad del aficionado usa `GET /api/auth/me`; no necesita conceder lectura global de
`GET /api/users/{id}`.

En el entorno local las migraciones de negocio están aplicadas hasta `1796947200000-CreateBetNotifications`.
Las migraciones y permisos deben validarse independientemente en cada ambiente desplegado.

## Configuración local

El frontend conserva `NEGOCIO_API_URL = http://localhost:3001/negocio`. Ajuste ese valor en
`src/app/negocio-api.config.ts` si el servicio se ejecuta en otra dirección.
