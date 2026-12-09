# HU-GC-10 - Gestionar metodos de pago

Modulo nuevo `payment-methods`: cada aficionado administra sus metodos de pago (tarjeta de credito o
debito, cuenta bancaria y billetera digital). **No modifica ningun modulo, entidad ni migracion
existente**; la unica edicion fuera de esta carpeta es su registro en `AppModule` (mas la migracion
nueva y una coleccion Postman). Capas del proyecto: DTO, entity, mapper, repository con unidad de trabajo
transaccional, service, controller, errores propios y filtro HTTP.

## API protegida (`/negocio`)

`fanId` es el id del aficionado (usuario) en ms_security.

| Ruta | Descripcion |
| --- | --- |
| `POST /fans/:fanId/payment-methods` | Registra un metodo. 201 |
| `GET /fans/:fanId/payment-methods?status=active\|inactive` | Metodos del aficionado (sin filtro, todos). El predeterminado va primero |
| `GET /fans/:fanId/payment-methods/:id` | Detalle |
| `PATCH /fans/:fanId/payment-methods/:id` | Actualiza los datos modificables |
| `DELETE /fans/:fanId/payment-methods/:id` | **Desactiva** el metodo (no borra la fila) |

Cuerpo de `POST` segun `type` (todos aceptan ademas `alias` e `isDefault`):

| `type` | Obligatorios | No admitidos |
| --- | --- | --- |
| `credit_card`, `debit_card` | `holderName`, `brand` (`visa`, `mastercard`, `american_express`, `diners_club`, `other`), `lastDigits` (4 digitos), `expirationMonth`, `expirationYear` | `bankName`, `accountType`, `walletProvider`, `phoneNumber` |
| `bank_account` | `holderName`, `bankName`, `accountType` (`savings`, `checking`), `lastDigits` | `brand`, `expirationMonth`, `expirationYear`, `walletProvider`, `phoneNumber` |
| `digital_wallet` | `holderName`, `walletProvider`, `phoneNumber` (7-15 digitos, `+` opcional) | `brand`, `lastDigits`, `expirationMonth`, `expirationYear`, `bankName`, `accountType` |

**Nunca se recibe ni se guarda el numero completo de la tarjeta ni el CVV**: solo los ultimos 4 digitos.
Cualquier propiedad desconocida (`cardNumber`, `cvv`...) se rechaza con 400 por el `ValidationPipe` global.

Respuesta: `id, fanId, type, alias, holderName, displayName` (por ejemplo `visa **** 4242`), `brand, lastDigits,
expirationMonth, expirationYear, expired` (solo tarjetas), `bankName, accountType, walletProvider, phoneNumber,
isDefault, status` (`active` / `inactive`), `deactivatedAt, createdAt, updatedAt` (ISO UTC).

Errores: 400 datos invalidos o no correspondientes al tipo; 403 el metodo pertenece a otro aficionado;
404 aficionado no registrado o metodo inexistente; 409 duplicado, limite, metodo desactivado o vencido;
503 no se pudo comprobar el registro del aficionado en ms_security.

## Criterios de aceptacion

| Criterio | Como se cumple |
| --- | --- |
| El aficionado debe ser el usuario autenticado | Antes de cualquier operacion se consulta `GET ${MS_SECURITY}/api/auth/me` con el mismo Bearer y se compara `user.id` con `fanId`. Un id distinto no se acepta; un fallo de ms_security produce 503 y la operacion no se ejecuta |
| Registrar uno o varios metodos | `POST` repetido; hasta 10 activos por aficionado. Un metodo identico y activo se rechaza (409) |
| Asociado al aficionado | `payment_methods.fan_id` y ruta `/fans/:fanId/...` |
| Consultar | `GET` lista (filtro `status`) y `GET :id` |
| Actualizar cuando corresponda | `PATCH` de `alias`, `holderName`, vencimiento (tarjetas), `accountType` (cuentas) e `isDefault`. Solo metodos activos (409 si no); una tarjeta no puede quedar vencida |
| Eliminar o desactivar sin restricciones | `DELETE` desactiva: `status = inactive`, `deactivatedAt`, deja de ser predeterminado. Repetirlo da 409 |
| Datos obligatorios segun el tipo | Tabla anterior: `payment-methods.rules.ts` (400 con todos los problemas) y `CHECK` `CHK_payment_methods_type_fields` en MySQL |
| No usar un metodo ajeno | Toda ruta por id exige que pertenezca al `fanId` de la ruta (403 si no). `PaymentMethodsService.assertUsable(fanId, id)` aplica la misma regla, mas activo y no vencido, a cualquier operacion de pago |
| Eliminar no borra operaciones previas | Nunca se hace `DELETE` fisico: la fila se conserva y las operaciones que la referencien siguen validas |
| Cambios almacenados | Transacciones con bloqueo de la cartera del aficionado; la respuesta se lee de la base despues de confirmar; indices unicos en MySQL como respaldo |

## Reglas y decisiones propias (el enunciado no las define)

- **Identidad inmutable**: `type`, `brand`, `lastDigits`, `bankName`, `walletProvider` y `phoneNumber` no se
  modifican (cambiarlos es otro metodo: se registra de nuevo). Un `PATCH` con ellos da 400; sin campos, 400.
- **Predeterminado**: el primer metodo activo lo es automaticamente; `isDefault: true` mueve la marca y deja a
  los demas en `false`. Un indice unico generado (`default_key`) garantiza uno solo por aficionado. Al desactivar
  el predeterminado no se promueve otro.
- **Duplicados**: solo entre metodos activos (`active_fingerprint` unico por aficionado); uno desactivado puede
  registrarse otra vez.
- **Vencimiento**: una tarjeta vale hasta el fin de su mes de vencimiento, con calendario de Bogota (UTC-5).
  No se admite crear ni actualizar con fecha pasada; `expired` se calcula al consultar.
- **Limite**: 10 metodos activos por aficionado (`MAX_ACTIVE_METHODS_PER_FAN`).
- **Eliminar = desactivar**: no hay modulo de operaciones de pago aun, y desactivar es la unica forma de cumplir
  "no eliminar las operaciones previas" sin conocer su tabla.

## Integracion con operaciones de pago (futuras historias)

- Importar `PaymentMethodsModule` y llamar `PaymentMethodsService.assertUsable(fanId, paymentMethodId)` antes de
  registrar la operacion (lanza 403/404/409).
- La tabla de operaciones debe referenciar `payment_methods.id` con FK `ON DELETE RESTRICT`.

## Seguridad y limites conocidos

- El permiso de cada ruta lo decide ms_security (`/negocio/fans/{id}/payment-methods[/{id}]` con GET, POST, PATCH
  y DELETE); hay que registrarlas y asignarlas a los roles en ese servicio.
- La comprobacion utiliza `GET /api/auth/me`; no requiere ni concede lectura global de usuarios.
- Como en el resto del servicio, no se decodifica el JWT: ms_security determina la identidad y este modulo exige
  que `fanId` coincida con el id autenticado, ademas de comprobar la propiedad del metodo.
- No se verifica que el usuario tenga rol de aficionado, solo que exista.

## Persistencia

`1796515200000-CreatePaymentMethods.ts` (tabla `payment_methods`; columnas generadas `active_fingerprint` y
`default_key`; `CHECK` de tipo, estado, vencimiento y campos por tipo). En cada entorno, ejecute
`npm run migration:run` y confirme con `npm run migration:show`. Requiere MySQL 8.0.16+.
