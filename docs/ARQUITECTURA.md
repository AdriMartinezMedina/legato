# Arquitectura de Legato

Legato es **una única aplicación Nuxt 4**: la interfaz (Vue, renderizada en servidor) y la API (Nitro) se despliegan
juntas como un proceso Node con una base de datos SQLite en un archivo.

```
Navegador / PWA / app Capacitor ──┐
Asistente IA (MCP + OAuth 2.1) ───┼──► Nitro (server/) ──► SQLite (node:sqlite, WAL)
Integraciones (API v1 + API key) ─┘        │
                                           ├──► Stripe (checkout, webhooks)
                                           ├──► Web Push / FCM
                                           └──► Email: SMTP, Resend, Postmark o webhook (cola email_outbox)
```

## Estructura de carpetas

```
app/                      Interfaz (Nuxt)
  pages/                  Rutas por archivo: /groups/[id]/{events,members,payments,society,...}
  components/             Componentes reutilizables (StageEditor: editor de plano drag & drop)
  composables/            useAuth (sesión), useNotifications
  middleware/             auth.global.ts: redirige a /login las rutas privadas
  plugins/                Registro del service worker y de push (solo cliente)
  utils/                  Lógica de cliente sin estado (onboarding, push)
server/                   Backend (Nitro)
  api/                    API interna de la app, un archivo por ruta y método (index.get.ts, [id].patch.ts...)
    groups/[id]/...       Todo lo que cuelga de una agrupación: eventos, asistencia, pagos, sociedad...
    v1/                   API pública versionada (API key / OAuth), contrato en /api/v1/openapi.json
  routes/                 Rutas fuera de /api: MCP, OAuth 2.1, .well-known, feed iCal
  middleware/security.ts  Cabeceras de seguridad, CSP con nonce y no-store en la API
  plugins/csp.ts          Pone el nonce de la CSP en los <script> del HTML de Nuxt
  plugins/jobs.ts         Planificador interno (recordatorios, colas de email y push)
  utils/                  Dominio y servicios compartidos (auto-importados por Nitro)
    db.ts                 Conexión, esquema (49 tablas) y migraciones idempotentes
    auth.ts               Sesiones por cookie, hash scrypt, guards requireUser/requirePermission
    apiauth.ts, oauth.ts  API keys, tokens OAuth, rate limit e idempotencia de la API v1
    schemas.ts            Esquemas Zod de entrada
    events.ts, society.ts, billing.ts, notify.ts, push.ts, scoreclassify.ts ...
shared/types/api.ts       Contrato de la API interna: tipos de las respuestas, usados por server/ y app/
public/                   Manifest, iconos y service worker (sw.js)
deploy/                   Producción: entrypoint de Docker, configuración de Litestream y Caddyfile
scripts/                  seed.mjs (datos de ejemplo), demo-start.mjs (demo en Vercel)
tests/                    node:test + Playwright, cada archivo arranca su servidor con su propia BD
mobile/                   Proyecto Capacitor (Android/iOS) que envuelve la web desplegada
docs/                     Esta documentación
```

## Decisiones de diseño

- **Handlers finos, utilidades de dominio compartidas.** Cada handler valida con Zod (`parseBody`), comprueba
  permisos (`requirePermission(event, 'Payments')`) y ejecuta SQL parametrizado con los helpers `one`, `all` y `run`.
- **Permisos por agrupación.** Roles `admin | member | guest` más permisos granulares de admin (`Events`, `Members`,
  `Payments`, `Society`...). Un miembro raso solo ve sus propios pagos, asignaciones y respuestas.
- **SQLite embebido.** Sin servidor de BD ni ORM: menos piezas y arranque instantáneo. Con archivo local, **una sola
  instancia**. Para escalar (o en Vercel, que reparte entre instancias), `LEGATO_DB` admite una URL de **Turso**: el
  cliente `libsql` tiene la misma API síncrona que `node:sqlite`, así que solo cambia `open()` en
  `server/utils/db.ts`. Los límites de peticiones (`rate_limits`), el turno de las tareas (`job_leases`) y la reclamación
  de mensajes de las colas viven en la BD (`server/utils/throttle.ts` y `leases.ts`), así que se comparten entre
  instancias.
- **Migraciones idempotentes en código.** `useDb()` crea las tablas con `CREATE TABLE IF NOT EXISTS` y añade
  columnas nuevas al arrancar; no hay paso manual de migración.
- **Colas en BD.** Emails (`email_outbox`) y push (`push_outbox`) se encolan en la misma transacción que el cambio y
  los procesa el planificador, o un cron externo vía `POST /api/jobs/run`.
- **API pública separada de la interna.** `/api/v1` tiene contrato OpenAPI 3.1, paginación por cursor, `Idempotency-Key`,
  `dryRun` y errores `{error, requestId}`; la interna puede cambiar libremente con la interfaz.
- **MCP sobre la API v1.** El servidor MCP (`POST /mcp`) no tiene lógica propia: traduce herramientas a llamadas v1, así
  que los permisos y validaciones son los mismos.
- **Datos sensibles.** IBAN validados (mod-97) y enmascarados en la API; solo aparecen completos en el XML SEPA. En la BD, los IBAN y el XML de las remesas van cifrados con AES-256-GCM (`server/utils/fieldcrypto.ts`); los datos antiguos en claro se cifran solos al arrancar.
- **Auditoría.** `server/utils/audit.ts` escribe en `audit_log` desde cada handler que cambia pagos, sociedad, permisos o borra datos (`audit(event, {...})`, con el diff antes/después y las claves sensibles enmascaradas). Solo hay lectura (`GET /api/groups/:id/audit`, propietarios); la purga va en `purgeExpired()`.
- **RGPD.** `server/utils/gdpr.ts` reúne la exportación (`exportUserData`) y el borrado (`deletionPlan`, `deleteAccount`). Al borrar, primero se anonimizan las `memberships` (`user_id = NULL`, «Exmiembro»), porque su clave a `users` es `ON DELETE CASCADE` y se llevaría el historial de las agrupaciones. Los consentimientos y la autorización parental están en `server/utils/legal.ts`.
- **Producción.** En Vercel (recomendada): la misma imagen que la demo (`Dockerfile.vercel`), en un proyecto aparte con su BD de Turso en la UE y los archivos en R2; `scripts/vercel-start.mjs` arranca en modo demo solo con `NUXT_PUBLIC_DEMO` y se niega a arrancar sin BD remota, y el cron de Vercel lanza las tareas (`GET /api/jobs/run`). Alternativa: una sola instancia en un VPS (imagen `Dockerfile`), con SQLite en un volumen y Litestream replicando cada cambio a un almacenamiento de objetos (`deploy/litestream.yml`); si el volumen está vacío, el arranque restaura la BD desde la réplica. Caddy termina TLS. La demo de Vercel usa otra imagen (`Dockerfile.vercel`) con Turso porque allí hay varias instancias. `/api/health` comprueba la BD para el `HEALTHCHECK` y la monitorización. Las tareas programadas escriben un latido (`app_config.heartbeat_at`) cada 5 minutos; `scripts/verify-backup.mjs` lo usa para medir la frescura de una copia restaurada, y un workflow mensual restaura y verifica la réplica real.
- **Archivos.** Partituras y documentos pasan por `server/utils/storage.ts`: con bucket S3/R2 se guardan fuera de la BD (`storage_key`) y la descarga redirige a una URL firmada de 5 minutos tras comprobar permisos; sin bucket siguen en la columna `data`. Unos triggers de SQLite encolan en `storage_deletions` las claves de las filas borradas (también en cascada) y `processStorage()`, dentro de las tareas programadas, las borra y migra por lotes los archivos antiguos.
- **Observabilidad.** `server/middleware/00.request.ts` da a cada petición un `requestId` (cabecera `x-request-id`). `server/utils/log.ts` escribe logs JSON con él; `server/plugins/monitoring.ts` manda los 5xx al log y a Sentry (`server/utils/monitoring.ts`, cargado solo con `SENTRY_DSN`), y `app/plugins/sentry.client.ts` hace lo mismo en el navegador. Todo lo que sale pasa por `shared/utils/scrub.ts`, que quita emails, IBAN, tokens, cookies y cabeceras secretas. `checkQueues()` (`server/utils/queues.ts`) avisa de colas atascadas en cada pasada de las tareas.
- **Tipos compartidos.** `shared/types/api.ts` describe las respuestas de la API interna (`Api<T>` = `{ data: T }`, `GroupDetail`, `EventDetail`, `Socio`...). Nuxt lo auto-importa en `app/` y en `server/`. Los handlers `GET` declaran su tipo de retorno (`defineEventHandler((event): Api<Piece[]> => ...)`), así que si el servidor cambia una respuesta, `npm run typecheck` señala las páginas afectadas. En la app no se permite `any` (ESLint lo trata como error en `app/**` y `shared/**`); en el servidor queda como aviso para las filas de SQLite.
- **CSP.** Las páginas llevan `script-src 'self' 'nonce-…'` con un nonce nuevo por petición: el middleware lo genera y `server/plugins/csp.ts` lo añade a los `<script>` que escribe Nuxt (hook `render:html`). Sin `unsafe-inline` ni `eval` en scripts. Los estilos admiten `unsafe-inline` por el CSS crítico incrustado y los atributos `style` de Vue. También se fijan `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'none'` y `form-action 'self'`. La API responde con `default-src 'none'; sandbox`. En desarrollo (Vite) no se aplica.

## Tests

`npm run build && npm test` arranca el servidor compilado una vez por archivo de test, con su propia base de datos
(`data/test-*.db`), y prueba la API real: unitarios, permisos, seguridad (CSRF, rate limit, cabeceras), facturación con
un Stripe simulado, push, sociedad musical y e2e responsive con Playwright.

## Deuda técnica conocida

- Las filas de SQLite se leen sin esquema (`all<any>`), así que en `server/` quedan `any` (ESLint lo marca como
  _warning_). Los tipos de `shared/types/api.ts` cubren la frontera con la app, no el acceso a la BD.
- Textos de la interfaz en español y en el código (sin i18n).
- Ver el plan completo en [ROADMAP.md](./ROADMAP.md).
