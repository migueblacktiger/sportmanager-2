# HU-GE-04 — Mercado Pago Checkout Pro Colombia

El flujo usa la API de Preferencias de Checkout Pro. Crea una preferencia por
reserva con los precios y cantidades persistidos, en COP, y devuelve la URL
alojada de pruebas. El comprador elige un método registrado: tarjeta de crédito/débito o cuenta
bancaria para PSE. SportManager valida el propietario, la vigencia y el canal,
y guarda el ID del método en el intento. En el checkout alojado el comprador
introduce o elige el instrumento. El catálogo guarda metadatos y no permite
preseleccionar ni cargar ese instrumento por token. Apuestas conserva su flujo.
La cartera existente usa INT; si User.id supera su rango se rechaza la
selección sin truncar la identidad BIGINT de la reserva.

- [API de preferencias](https://www.mercadopago.com.co/developers/es/docs/checkout-pro-preferences/create-payment-preference)
- [Cuentas de prueba](https://www.mercadopago.com.co/developers/es/docs/checkout-pro-preferences/test-accounts)
- [Webhooks y tópicos](https://www.mercadopago.com.co/developers/es/docs/checkout-pro-orders/resources/notifications/webhooks)
- [Compras de prueba en Colombia](https://www.mercadopago.com.co/developers/es/docs/checkout-pro-preferences/integration-test/test-purchases)

## Configuración

En Tus integraciones → SportManager, verifica que el país sea Colombia y que
la aplicación tenga Checkout Pro. Consulta las credenciales de **prueba**
del vendedor que Mercado Pago crea para la aplicación. El prefijo APP_USR
por sí solo no identifica si el token es productivo o de pruebas.

Configura en el entorno de ms_negocio:

| Variable | Valor |
| --- | --- |
| MERCADO_PAGO_TEST_MODE | true para habilitar esta integración. |
| MERCADO_PAGO_ACCESS_TOKEN | Access Token de la sección Credenciales de prueba. |
| MERCADO_PAGO_COLLECTOR_ID | User ID decimal del vendedor de prueba asociado con ese token. También se puede verificar consultando GET https://api.mercadopago.com/users/me con el mismo Bearer en privado. |
| MERCADO_PAGO_WEBHOOK_SECRET | Opcional en localhost. Firma secreta de Webhooks de SportManager para un entorno con webhook público. |
| MERCADO_PAGO_RETURN_URL | Opcional en localhost. URL HTTPS pública de regreso en un entorno desplegado. |

La Public Key se reserva para futuras integraciones del navegador. La
redirección mediante checkoutUrl no la necesita. Las variables EPAYCO_* ya
no se leen. No compartas el token ni la firma en Git o Postman exportado.

### Prueba en localhost sin webhook público

1. En **Tus integraciones → SportManager → Cuentas de prueba**, elige **Crear
   cuenta de prueba**. Selecciona Colombia, tipo **Comprador**, agrega la
   descripción y confirma. Conserva el usuario y contraseña generados. Usa
   el vendedor de pruebas de la aplicación y un comprador separado del mismo
   país. El panel muestra el código de verificación si se solicita.
2. Deja vacías MERCADO_PAGO_WEBHOOK_SECRET y MERCADO_PAGO_RETURN_URL. La
   preferencia omite back_urls. Mercado Pago no admite localhost en ese
   atributo. Completa el pago en la pestaña alojada y vuelve manualmente
   a la pestaña de SportManager; no hace falta redirigir a localhost.
   [Guía oficial de retorno](https://www.mercadopago.com.co/developers/es/docs/checkout-pro-preferences/configure-back-urls)
3. Mantén ms_negocio en ejecución y con salida HTTPS a api.mercadopago.com.
   La consulta de estado de la reserva y la reconciliación en segundo plano
   buscan pagos por external_reference y vendedor. Luego verifican el pago
   por ID y, antes de emitir, la orden comercial y su preferencia. No se usan
   datos del retorno del navegador.
   [API oficial de búsqueda](https://www.mercadopago.com.co/developers/es/reference/online-payments/checkout-api-payments/search-payments/get)

### Webhook para despliegues públicos

1. Expón una URL HTTPS accesible por Mercado Pago que reenvíe el POST a
   /negocio/ticket-sales/mercado-pago/webhook. El proxy debe conservar
   data.id en la query y los encabezados x-signature y x-request-id.
2. En **Webhooks → Configurar notificaciones**, selecciona el entorno de
   **pruebas**, registra esa URL y activa **Pagos**, tópico payment.
   Guarda, revela la firma secreta y configura MERCADO_PAGO_WEBHOOK_SECRET.
   La preferencia usa el webhook registrado en el panel.
3. Después de una compra de prueba revisa la entrega en **Webhooks**.
   Para repetir una notificación usa **Reenviar** sobre ese pago. La
   notificación de un ID ficticio puede llegar correctamente, pero el
   backend solo confirma pagos que pueda consultar y cotejar.

## Límites de reconciliación

Por proceso, el backend intenta barrer cada 10 segundos hasta dos preferencias.
Usa la misma cuota para el barrido y para el GET autenticado de estado.
Comparte consultas en vuelo de la misma reserva, espera al menos 20 segundos
entre verificaciones de una reserva y admite hasta 12 verificaciones por
minuto y dos simultáneas. Cada verificación tiene hasta 10 segundos de
consulta externa, busca los 20 pagos más recientes por referencia y verifica
hasta tres candidatos por vez, con prioridad para los aprobados.

El barrido incluye reservas con preferencia que vencen o vencieron en las
últimas 24 horas, incluso canceladas o confirmadas, para registrar
aprobaciones tardías o adicionales. Fuera de esa ventana se puede consultar
la reserva manualmente. Si hay un fallo transitorio, la consulta conserva
el estado registrado y permite volver a intentarlo. En un despliegue con
varias instancias la cuota se aplica por proceso, y MySQL sigue protegiendo
la emisión frente a verificaciones concurrentes.

## Base de datos y permisos

Con las 35 migraciones anteriores aplicadas, verifica desde backend/ms_negocio:

    npm run migration:show

La migración nueva es 1797206400000-AddMercadoPagoTicketCheckout.ts. Cuando
estés listo, aplica las pendientes revisadas manualmente con
npm run migration:run. Añade proveedor y URL de checkout a ticket_payments.
Los pagos de ePayco conservan su proveedor histórico. Se reutiliza session_id
para el ID de preferencia de Mercado Pago, y sus transacciones usan el
prefijo MP- para evitar colisiones con las históricas. Los intentos antiguos
no se convierten en preferencias nuevas. Si una reserva conserva un intento
del proveedor anterior debes verificarlo antes de cancelar o crear otra.

La migración 1797292800000-AddRegisteredMethodToTicketPayments.ts añade una
referencia nullable a payment_methods. Los intentos anteriores siguen siendo
consultables y la preferencia vigente puede asociarse al método compatible
del mismo canal al reabrirla. La migración no modifica las anteriores.

Arranca ms_security una vez, desde backend/ms_security, con:

    .\\mvnw.cmd spring-boot:run "-Dspring-boot.run.arguments=--seed-ticket-sales-permissions"

La bandera incorpora GET /negocio/me/ticket-payment-methods para Usuario y
GET /negocio/matches/{matchId}/ticket-sale para Administrador. Mantiene los
permisos existentes, incluidas las revocaciones. Después arranca Spring
normalmente. Para usar las pantallas completas verifica también las
concesiones existentes: el Administrador necesita listar torneos y partidos,
y editar localidades mediante PATCH /negocio/venues/{venueId}/localities/{id}
para cambiar su capacidad física. El Hincha necesita los permisos de su
pantalla Métodos de pago si va a registrar o administrar su cartera.
synchronize y migrationsRun se mantienen desactivados.

## API

Todas las rutas llevan /negocio. Las rutas de usuario usan la identidad de
la sesión. La consulta de vendidos conserva el permiso administrativo.

| Método y ruta | Contrato |
| --- | --- |
| POST /me/ticket-reservations/:reservationId/checkout | Recibe {"channel":"pse","paymentMethodId":12} o el canal card con el ID de la tarjeta propia. Devuelve invoice, preferenceId, checkoutUrl, channel, totalCop, expiresAt y test: true. |
| GET /me/ticket-payment-methods | Métodos propios activos, vigentes y compatibles, con id, label y channel. |\n| GET /matches/:matchId/ticket-sale | Estado de venta, escenario y localidades del partido para Administrador. |\n| GET /me/ticket-reservations/:reservationId/payment | Devuelve reservationId, reservationStatus, provider, channel, paymentMethodId, status y reason. |
| POST /ticket-sales/mercado-pago/webhook | Confirmación autenticada mediante firma HMAC-SHA256. Consulta el pago en Mercado Pago y, para aprobaciones, la orden comercial. Responde 200 al procesar. |
| GET /me/tickets | Boletos propios emitidos, con id, reservationId, matchId, localityId y userId decimal. |
| GET /matches/:matchId/sold-tickets | Boletos emitidos para el partido con autorización administrativa. |

### Probar desde Angular

Arranca ms_negocio con npm run start:dev. Desde frontend ejecuta npm start y
abre http://localhost:4200. Si usas otro origen de Angular, agrégalo a
CORS_ORIGINS de ms_negocio. Usa una cuenta SportManager con perfil Hincha
y permisos de venta. Para que aparezca un partido debe estar programado,
tener escenario asignado, localidades activas con cupo y venta habilitada.

1. Abre **Entradas**, elige partido, localidad y cantidad, y reserva.
2. En **Mis reservas**, selecciona un método registrado y prepara el checkout.
   Pulsa **Pagar en Mercado Pago** e inicia sesión allí con el comprador de
   pruebas, separado del vendedor. El checkout se abre en otra pestaña.
3. Usa los instrumentos de prueba oficiales. En tarjeta, APRO, OTHE y CONT
   permiten probar aprobación, rechazo y pendiente. Para PSE sigue la prueba
   documentada por Mercado Pago.
4. Vuelve a la pestaña de SportManager. Volver a enfocarla consulta el
   estado del servidor. También puedes pulsar **Consultar estado**.
   **Mis boletos** se actualiza cuando el servidor confirma la reserva.
   Puedes volver a abrir una reserva desde el listado si recargas Angular.

Para probar por API, crea la reserva con Idempotency-Key y abre checkoutUrl
desde la respuesta de checkout. Después consulta las rutas de estado y boletos.
La misma preferencia se reutiliza cuando la reserva todavía permite pago.

### Administración

En **Administrar entradas**, selecciona un torneo y un partido. Guarda la
capacidad física de una localidad cuando haga falta, configura su cupo de
venta y precio COP positivo para ese partido, y habilita o deshabilita la
venta. La tabla de inventario muestra reservas, ventas y disponibilidad.
**Boletos vendidos** lista los identificadores de boleto, partido, localidad,
aficionado y reserva. El límite del escenario para este flujo se deriva de
las capacidades físicas de sus localidades. Cada cupo individual queda
limitado por la localidad correspondiente. Si el escenario cambia antes de
confirmar una compra, el pago se registra para conciliación sin emitir un
boleto para la localidad anterior.

Solo se devuelve sandbox_init_point. El webhook valida firma, coincidencia
del ID de pago, comercio, modo de prueba, importe, moneda y método. Para
emitir, además coteja la preferencia de la orden comercial con la de la
reserva. La URL de retorno no cambia ningún estado.

Una reserva solo abre una preferencia. Una solicitud de resultado incierto
queda CHECKOUT_INDETERMINATE o CREATING si se interrumpió el proceso. Antes
de iniciar otro intento, verifica su resultado con Mercado Pago. Un rechazo
con reserva vigente conserva el cupo hasta cancelación o vencimiento y
permite reintentar en la misma preferencia. Los pagos pendientes mantienen
la reserva por el plazo original de 15 minutos. La primera aprobación
vigente confirma y emite en una sola transacción. Los reenvíos no vuelven a
emitir. Si el proveedor aprueba otro pago para la misma reserva o uno tardío,
se registra para conciliación manual sin emisión adicional. Las devoluciones
y contracargos se gestionan en el comercio.

Pruebas locales sin comunicación con el proveedor:

    npm run build
    npm test -- ticket-inventory CreateTicketReservations

Para las pruebas enfocadas de Angular, desde frontend:

    node --test src/app/features/ticket-sales/ticket-sales.test.mjs
    npm run build -- --configuration development
