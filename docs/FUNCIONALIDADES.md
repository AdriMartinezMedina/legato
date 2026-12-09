# Funcionalidades de Legato

Inventario completo de lo que hace la aplicación, agrupado por las fases en que se construyó. Para la parte técnica ver [ARQUITECTURA.md](./ARQUITECTURA.md) y [TECNOLOGIAS.md](./TECNOLOGIAS.md).

## Fase 1: MVP

- Auth por email/contraseña (sesión por cookie), grupos, membresías y roles (`admin|member|guest`), código de invitación.
- Eventos (ensayo/actuación/otro) con recurrencia semanal/quincenal/mensual (máx. 50), previsión RSVP con motivo de ausencia, cancelación (soft-delete) y pase de lista manual.
- Músicos (incluye placeholders sin cuenta) y repertorio básico.

## Fase 2

- Check-in por QR (token del evento, QR generado en servidor) y por geolocalización (radio 150 m, ventana de −2 h/+1 h del evento).
- Estadísticas de asistencia (global, por músico, motivos de ausencia; un miembro raso solo ve las suyas).
- Anuncios y encuestas (anónimas o no, cierre programado) y plantillas de músicos para convocar eventos.

## Fase 3

- Pagos (ingreso/gasto, pendiente/pagado, resumen por divisa); regla de cobro que genera pagos pendientes para quienes asistieron (idempotente). Un miembro solo ve sus pagos.
- Inventario con historial de asignaciones (un miembro solo ve lo suyo).
- Vacantes: bolsa pública para usuarios autenticados, candidaturas y gestión (visto/seleccionado/descartado).
- Plano de escenario: propuesta heurística por secciones (no es IA) y planos guardados. El editor drag & drop se añadió en la Fase 7.

## Fase 4

- API pública REST `v1` (`/api/v1`) con API keys (`x-api-key` o `Authorization: Bearer`, scopes read/write, creadas en `/account`). Los permisos efectivos son los del usuario en el grupo.
- Respuestas `{data}` / `{data, pagination}` con cursor, errores `{error, requestId}`, `updatedSince`, rango máx. 366 días, rate limit (429, `LEGATO_RATE_LIMIT` por minuto, def. 120), `Idempotency-Key` (24 h) y `?dryRun=true` en escrituras.
- Contrato OpenAPI 3.1 en `/api/v1/openapi.json`.
- Servidor MCP en `POST /mcp` (JSON-RPC) que delega en la API v1; las herramientas de escritura solo aparecen con una clave write.

- OAuth 2.1 con PKCE (S256) para clientes MCP/IA: descubrimiento en `/.well-known/oauth-authorization-server` y `/.well-known/oauth-protected-resource`, registro dinámico en `POST /oauth/register`, consentimiento en `/oauth/authorize`, `POST /oauth/token` (authorization_code y refresh_token). Access token 1 h (`lgo_…`), refresh 30 días con rotación y revocación de la cadena si se reutiliza. Scopes `public-api:read` y `public-api:write`. `POST /mcp` responde 401 con `WWW-Authenticate` apuntando al recurso protegido.

Pendiente: más endpoints v1 (asistencia, inventario, vacantes, comunicaciones), pantalla para revocar concesiones OAuth, notificaciones/recordatorios, PDFs por instrumento, planes, sociedad musical.

## Producción y endurecimiento

Variables de entorno: `LEGATO_DB`, `LEGATO_SECURE_COOKIES`, `LEGATO_HSTS=1`, `LEGATO_TRUST_PROXY=1` (detrás de proxy), `LEGATO_RATE_LIMIT`, `LEGATO_LOGIN_LIMIT`, `LEGATO_REGISTER_LIMIT`, `LEGATO_SCHEDULER=off`, `LEGATO_CRON_SECRET` (habilita `POST /api/jobs/run` con cabecera `x-cron-secret`), `LEGATO_BASE_URL`, `LEGATO_MAIL_TRANSPORT` (`smtp`, `resend`, `postmark`, `webhook` o `log`) con sus credenciales, `LEGATO_MAIL_FROM`, `LEGATO_SECRET`.

Incluye: avisos in-app y por email (outbox), recordatorios automáticos, feed iCal personal, permisos parciales de admin, partituras PDF por instrumento, gestión de concesiones OAuth, endpoints v1/MCP ampliados.

**Registro de actividad** (`/groups/:id/audit`, solo propietarios): quién cambió qué y cuándo en pagos y cobros, sociedad (ajustes, socios, mandatos, planes, remesas, importaciones, envíos, documentos y junta), roles y permisos, y borrados. Cada entrada guarda autor, email, IP, si fue desde la app o la API, y el antes/después de los campos cambiados (IBAN y secretos enmascarados). Se filtra por área, persona y fechas, se exporta a CSV y no se puede editar ni borrar por la API; se purga pasado `LEGATO_AUDIT_DAYS` (730 días).

Limitaciones: límites de peticiones en memoria (no compartidos entre instancias).

Tests: `npm run build; npm test` (unitarios, API, seguridad, funcionalidades y e2e responsive con Playwright; la primera vez ejecuta `npx playwright install chromium`).

## Fase 5: IA, planes y referidos

- **Planes**: gratis hasta 20 miembros activos; al superar el límite arranca una prueba de 30 días y después hace falta plan (tramos 40/80/150/300; anual = 10 mensualidades). Sin plan vigente se bloquean las altas (402), no el uso. `GET /api/pricing?members=N` es público; página `/pricing` con calculador y pestaña **Plan** para propietarios.
- **Stripe**: `STRIPE_SECRET_KEY` y `STRIPE_WEBHOOK_SECRET` (webhook en `POST /api/billing/webhook`, eventos `checkout.session.completed`, `customer.subscription.updated|deleted`, `invoice.payment_failed`). `STRIPE_API_BASE` solo para pruebas.
- **Referidos**: cada grupo tiene un código; al crear un grupo con `referralCode`, ambas formaciones reciben 50 € de crédito en el primer pago de la referida, descontado como cupón en el siguiente checkout.
- **Clasificación de partituras**: subir PDF con `autoClassify=true` deduce el instrumento por nombre de archivo y texto del PDF; si hay dudas usa un modelo compatible con OpenAI (`LEGATO_AI_URL`, `LEGATO_AI_KEY`, `LEGATO_AI_MODEL`). `PATCH .../scores/[id]` corrige a mano o reclasifica (`{"reclassify":true}`).

## Fase 6: módulo de sociedad musical

Pestaña **Sociedad** (admins con el permiso `Society`, o propietarios) con:

- **Socios**: alta manual, solicitudes públicas (`/s/<usuario>`, activable en Ajustes) pendientes de aprobación, estados `pending|active|inactive`, historial, campos personalizados (texto, número, fecha, selección) y filtros (estado, morosos, búsqueda). "Al corriente" = ningún cobro `pending|failed` vencido.
- **Importación CSV** (`POST /society/import`, `?dryRun=true` para validar). Columnas: nombre, email, teléfono, nif, dirección, plan, iban, alta (`AAAA-MM-DD`); separador `,` o `;`. Máx. 2000 filas; si hay algún error no se importa nada.
- **Cuotas y cobros**: planes (anual/trimestral/mensual), generación idempotente por periodo (`2025`, `2025-Q1`, `2025-03`), cobros manuales y cambio de estado.
- **Domiciliación SEPA**: mandatos con IBAN validado (mod-97), remesas `pain.008.001.02` CORE (FRST→RCUR automático), descarga XML y liquidación con devoluciones. Los IBAN solo aparecen completos en el XML; la API los enmascara. En la BD, los IBAN y el XML de las remesas se guardan **cifrados con AES-256-GCM** (`LEGATO_ENCRYPTION_KEY`, con rotación de claves; ver DESPLIEGUE.md §8).
- **Junta, documentos y comunicados**: cargos, documentos (≤10 MB, extensiones permitidas) con visibilidad `admins|board|members`, y comunicados por email a socios (cola `email_outbox`).
- **Portal del socio** (`/portal`): datos, cuotas, mandato, junta, documentos y comunicados. El socio solo se vincula a una cuenta por decisión de un admin (`PATCH members/:sid {membershipId}`), nunca por email.

Alta pública limitada por IP (`LEGATO_JOIN_LIMIT`, 10/hora por defecto). No expuesto aún en `/api/v1` ni MCP.

## Fase 7: temporadas, preguntas, editor de plano y móvil

- **Temporadas**: CRUD en Estadísticas (permiso `Events` para editar, lectura para todos los miembros) y filtro `?seasonId=` en `/attendance`.
- **Preguntas personalizadas en eventos**: hasta 20 por bloque (`confirm` = "Voy", `decline` = "No voy"), con opciones, selección múltiple y notas. Se copian a toda la serie. El músico responde en "Mi respuesta"; el admin ve todas las respuestas y cada miembro solo las suyas. No están en `/api/v1` ni MCP.
- **Editor de plano drag & drop** (`StageEditor.vue`): escenario o pasacalle, bandeja de músicos sin colocar, propuesta automática (heurística), planos guardados (guardar/actualizar/borrar), exportar PNG e imprimir/PDF.
- **PWA**: instalable (`manifest.webmanifest`, iconos), service worker con calendario, repertorio y partituras disponibles sin conexión; la caché se borra al cerrar sesión. Requiere HTTPS.
- **Responsive**: probado con Playwright en iPhone SE (320 px), iPhone 13, Pixel 7, iPad y escritorio (sin desbordes horizontales, sin errores JS, objetivos táctiles ≥ 36 px) en todas las páginas. Soporte de _safe-area_ (notch iOS).
- **Apps nativas Android/iOS**: proyectos Capacitor en [`mobile/`](../mobile/README.md) que envuelven la webapp desplegada. Falta compilarlas y publicarlas (ver su guía).

- **Notificaciones push**: Web Push (VAPID, RFC 8291, sin dependencias) para navegador/PWA y FCM para las apps nativas. Se envían junto a los avisos in-app/email (cola `push_outbox`). Cada usuario las activa por dispositivo en Mi cuenta (con "Enviar prueba"), puede desactivarlas globalmente (`notifyPush`) y el dispositivo se da de baja al cerrar sesión. Las suscripciones caducadas (404/410) se eliminan solas. Las claves VAPID se generan y guardan en la BD si no se definen. En iOS requiere 16.4+ con la PWA instalada. Endpoints: `/api/push/{config,subscribe,unsubscribe,test}`.

Limitaciones: la "IA" de colocación es una heurística; las apps nativas y el push FCM necesitan verificación en dispositivo real.

## Cuentas

- **Recuperar la contraseña** (`/forgot-password` → email → `/reset-password`): `POST /api/auth/forgot` responde siempre igual, exista o no el email, y está limitado por email y por IP (`LEGATO_RESET_LIMIT`). El enlace usa `LEGATO_BASE_URL`, caduca en 1 hora y sirve una sola vez; pedir otro invalida el anterior y en la BD solo se guarda el hash SHA-256 del token. `POST /api/auth/reset` cambia la contraseña, cierra todas las sesiones del usuario y abre una nueva.
- **Verificación del email**: al registrarse llega un enlace (`/verify-email`, válido 3 días, firmado con `LEGATO_SECRET` y ligado al email, así que deja de valer si este cambia). Sin verificar no se puede crear una agrupación (403 con `code: email_unverified`) ni se reciben avisos por email; sí se puede entrar, unirse con código y ver los avisos en la app. Un aviso arriba permite reenviar el enlace (3 por hora). Restablecer la contraseña por email también verifica. Solo se exige con un transporte de email configurado (en desarrollo y en la demo no hay forma de recibirlo); las cuentas anteriores se dieron por verificadas.
- **Mi cuenta → Email, Contraseña y Sesiones abiertas** (solo con sesión de navegador, nunca con API key u OAuth; en la demo pública las cuentas `@legato.demo` no se pueden modificar):
  - **Cambiar la contraseña** exige la actual (5 intentos cada 15 min), cierra las demás sesiones y avisa por email.
  - **Cambiar el email** exige la contraseña. El enlace llega a la dirección nueva (`/confirm-email`, 24 h) y se avisa a la antigua al pedirlo y al aplicarlo. El enlace va ligado al email y a la contraseña actuales: cambiar la contraseña lo anula. Sin transporte de email el cambio es inmediato.
  - **Sesiones**: lista de dispositivos (navegador y sistema, fecha de entrada), cerrar una o todas las demás. Las sesiones se identifican con un hash, nunca con el token de la cookie.
- **Páginas legales** (`/legal/aviso-legal`, `privacidad`, `cookies`, `terminos` y `dpa`, públicas y enlazadas en el pie): el titular sale de `LEGATO_LEGAL_*`, y los plazos de conservación y los subencargados (alojamiento, email, Stripe, FCM, IA) se calculan a partir de la configuración real (`GET /api/legal`). Los plazos se aplican de verdad: avisos 365 días, registro de emails 90, de push 30, auditoría `LEGATO_AUDIT_DAYS`. Solo hay una cookie técnica, así que no hace falta banner de cookies. Quien crea una agrupación acepta el contrato de encargo del tratamiento (art. 28 RGPD), que queda en `consents` (`kind = 'dpa'`). Son plantillas: revísalas con un profesional antes de producción.
- **Consentimientos**: al registrarse hay que aceptar los términos y la política de privacidad. Cada aceptación se guarda en `consents` con la versión de los textos (`LEGAL_VERSION` en `server/utils/legal.ts`), la IP y el navegador.
- **Menores de 14 años** (art. 7 LOPDGDD): al registrarse indican el nombre y el email de su madre, padre o tutor, que recibe un enlace firmado (`/parental-consent`, 30 días). Abrir el enlace no autoriza nada: el tutor ve el nombre del menor y pulsa un botón, y la autorización queda en `consents`. Mientras tanto, el menor puede entrar pero no unirse a agrupaciones, crearlas ni presentarse a vacantes (403 con `code: parental_consent_pending`). Un aviso arriba permite reenviar la solicitud (3 por hora). Como la verificación del email, solo se exige con un transporte de email configurado.
- **Tus datos** (Mi cuenta, solo con sesión de navegador):
  - **Exportar** (arts. 15 y 20 RGPD): con la contraseña, un JSON con la cuenta, consentimientos, sesiones, claves API, apps conectadas, agrupaciones (asistencia, respuestas, votos, pagos, inventario), fichas de socio con mandatos (IBAN completo) y cobros, candidaturas, avisos y sus acciones en la auditoría.
  - **Borrar la cuenta** (art. 17): con la contraseña y escribiendo `BORRAR`. Se borran la cuenta y sus datos personales; el historial de las agrupaciones queda a nombre de «Exmiembro» (sin notas ni observaciones), y en la auditoría, sin email ni IP. Las fichas de socio son de la sociedad: se desvinculan, no se borran. Si es el único propietario de una agrupación con más músicos, o con suscripción de pago activa, debe resolverlo antes; las agrupaciones en las que solo queda esa persona se borran con la cuenta (se avisa antes). Llega un email de confirmación.
- **Preferencias de aviso** (Mi cuenta → Avisos): matriz por categoría (eventos, recordatorios, comunicados, bolsa de músicos y sociedad) y canal (app, email y push). Por defecto todo está activado y solo se guardan las excepciones (`users.notify_prefs`). Los interruptores generales de email y push siguen mandando sobre la matriz. Sin «App», el aviso no aparece en la campana. API: `PUT /api/account/preferences` con `{ channels: { events: { push: false } } }`.

## Datos de ejemplo

Con el servidor en marcha (`npm run dev` o el build), ejecuta `npm run seed` (o `node scripts/seed.mjs https://tu-url`). Crea una banda con 14 músicos, ensayos y actuaciones, repertorio, comunicados, inventario, pagos y una sociedad musical completa (planes, 12 socios con mandato SEPA, cuotas, una remesa, junta y comunicado). Es idempotente: si ya existe, no hace nada.

Acceso: `admin@legato.demo` (administradora), `luis@legato.demo`, `carmen@legato.demo`, `pablo@legato.demo`; contraseña `legato-demo`. Pensado solo para desarrollo y demos: no lo ejecutes en producción.

## Email

- Transportes SMTP (`nodemailer`), Resend, Postmark, webhook y log, con reintentos (5) desde la cola `email_outbox`.
- Plantilla HTML con la marca y versión en texto plano; el remitente muestra el nombre de la agrupación.
- Baja con un clic (`List-Unsubscribe`, RFC 8058) en avisos y comunicados, con enlace firmado y página `/unsubscribe`
  que pide confirmación. En avisos desactiva solo esa categoría por email (los enlaces antiguos, todos los avisos por email); en comunicados de la sociedad, solo los de esa
  sociedad (la junta lo ve como «Sin comunicados»).
