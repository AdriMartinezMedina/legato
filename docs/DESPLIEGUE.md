# Despliegue de Legato

## 0. Vercel: despliegues y limpieza

Legato no tiene demo pública: el único despliegue es producción en Vercel (§1.1), en
[legato.adrianmartinezmedina.dev](https://legato.adrianmartinezmedina.dev). Para probar con datos de ejemplo, en local:
`npm run dev` y `node scripts/seed.mjs`.

- Cada push a `master` (al publicar una versión) despliega en producción. Las demás ramas no despliegan
  (`git.deploymentEnabled` en `vercel.json`): el plan Hobby permite 100 despliegues al día para toda la cuenta y el
  04/12/2026 las vistas previas lo agotaron. Para una vista previa puntual, `vercel` desde la CLI. Ver
  [CONTRIBUTING.md](../CONTRIBUTING.md).
- **Limpieza de imágenes** (`.github/workflows/vercel-image-cleanup.yml`): cada despliegue deja una imagen en el
  Vercel Container Registry y Vercel no borra las antiguas, que acaban llenando el espacio del plan. Tras cada push a
  `master` espera a que ese commit esté en producción y borra las imágenes más antiguas que la de producción (las más
  nuevas, de previews, se conservan). Corre también los lunes a las 05:00 UTC y a mano desde Actions. Necesita el
  secreto `VERCEL_TOKEN` (token de Vercel con acceso al equipo); sin él no hace nada.

Legato es una única aplicación Node (Nuxt/Nitro) con base de datos SQLite en un archivo. Requiere **Node 24** (usa `node:sqlite`). Con un archivo SQLite funciona como **una sola instancia**: no la escales horizontalmente. Para varias instancias,
apunta `LEGATO_DB` a una BD libSQL remota (Turso): los límites de peticiones, el turno de las tareas programadas y las
colas de email y push se coordinan en esa BD compartida (§6.2).

## 1. Producción

### 1.1 En Vercel (recomendada)

Es el despliegue de producción de la 1.0: el proyecto de Vercel `legato-prod`, con la imagen
[`Dockerfile.vercel`](../Dockerfile.vercel), su propia BD de Turso y los archivos en R2. Vercel reparte las
peticiones entre varias instancias, que se coordinan en la BD (§6.2).

| Pieza                          | Qué es                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Proyecto `legato-prod`         | Framework _Container_, región **`dub1`** (Dublín, junto a la BD), rama de producción `master`                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| BD Turso `legato-prod`         | Integración del Marketplace, región `dub1`, conectada solo al entorno _Production_                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Bucket R2 `legato-files`       | Partituras y documentos (§8.1), jurisdicción UE                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Resend `legato-mail`           | Integración del Marketplace, plan gratuito (3.000 emails al mes, 100 al día), región `eu-west-1`, dominio de envío `legato.adrianmartinezmedina.dev`. La integración añade en el DNS de Vercel los registros de envío (SPF) y DKIM; el de DMARC (`_dmarc.legato`) se añade a mano. El subdominio necesita su propio registro (`legato` CNAME `cname.vercel-dns-016.com`): con registros debajo de él, el comodín `*` del DNS deja de cubrirlo y la web no resuelve. Lo que pase del límite diario se queda en la cola y sale al día siguiente |
| Sentry                         | Integración del Marketplace, plan Developer gratuito (5.000 errores al mes), datos en la región `de` (Alemania). Crea `SENTRY_DSN`, que usan el servidor y el navegador                                                                                                                                                                                                                                                                                                                                                                       |
| Cron de Vercel (`vercel.json`) | `GET /api/jobs/run` cada 5 minutos con `Authorization: Bearer $CRON_SECRET`                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

Las instancias se apagan tras unos minutos sin tráfico, así que el planificador interno no es fiable: en producción va
`LEGATO_SCHEDULER=off` y las tareas las lanza el cron de Vercel. El cron se declara en `vercel.json`; sin `CRON_SECRET` la
ruta responde 404.

Variables del proyecto (entorno _Production_):

| Variable                                                     | Valor                                                                           |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`                     | Las pone la integración de Turso al conectar la BD                              |
| `LEGATO_BASE_URL`                                            | `https://legato.adrianmartinezmedina.dev`                                       |
| `LEGATO_SCHEDULER`                                           | `off`                                                                           |
| `CRON_SECRET`                                                | Aleatorio y largo; Vercel lo envía en las llamadas del cron                     |
| `LEGATO_SECRET`, `LEGATO_ENCRYPTION_KEY`                     | Aleatorios (§4). Guarda la clave de cifrado también en tu gestor de contraseñas |
| `LEGATO_S3_ENDPOINT`, `LEGATO_S3_BUCKET`, `LEGATO_S3_REGION` | `https://<cuenta>.eu.r2.cloudflarestorage.com`, `legato-files`, `auto`          |
| `LEGATO_S3_ACCESS_KEY_ID`, `LEGATO_S3_SECRET_ACCESS_KEY`     | Clave de R2 de lectura y escritura limitada a `legato-files`                    |
| `RESEND_API_KEY`, `RESEND_EMAIL_DOMAIN`                      | Las pone la integración de Resend                                               |
| `LEGATO_MAIL_TRANSPORT`, `LEGATO_MAIL_FROM`                  | `resend`, `Legato <notificaciones@legato.adrianmartinezmedina.dev>`             |
| `SENTRY_DSN` y demás `SENTRY_*`                              | Las pone la integración de Sentry                                               |
| `LEGATO_LEGAL_*`…                                            | Como en cualquier instalación (§4, §6.1)                                        |

Sin BD remota, `scripts/vercel-start.mjs`
se niega a arrancar en vez de usar un archivo efímero.

**Copias**: Turso guarda copias y permite restaurar a un momento anterior dentro del periodo de su plan (panel de Turso →
la BD → _Restore_). Litestream (§1.2) no se usa aquí.

**Coste**: el proyecto se factura por uso (CPU activa, memoria e invocaciones) contra el saldo incluido en Vercel Pro;
pon un límite en _Settings → Billing → Spend Management_. El plan gratuito de Turso lo comparten todas las BD de la
cuenta.

### 1.2 En un VPS con Docker, SQLite y Litestream

Alternativa sin Vercel: un servidor pequeño con **una instancia** de Legato, la base SQLite
en un volumen local y [Litestream](https://litestream.io) copiando cada cambio a un almacenamiento de objetos. Así se
evita depender de Vercel y de una BD gestionada. Un VPS de 2 vCPU y
2–4 GB (Hetzner, OVH, Scaleway… en la UE, por el RGPD) aguanta cientos de agrupaciones.

| Pieza                                                           | Qué hace                                                                                                     |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| [`Dockerfile`](../Dockerfile)                                   | Imagen de Legato con el binario de Litestream (versión fijada) y `HEALTHCHECK` contra `/api/health`          |
| [`deploy/docker-entrypoint.sh`](../deploy/docker-entrypoint.sh) | Si el volumen está vacío restaura la BD desde la réplica; después arranca Legato bajo `litestream replicate` |
| [`deploy/litestream.yml`](../deploy/litestream.yml)             | Réplica continua (cada segundo), instantánea diaria y 7 días de historial                                    |
| [`docker-compose.yml`](../docker-compose.yml)                   | Legato + Caddy (HTTPS automático con Let's Encrypt)                                                          |

Pasos:

1. Crea dos buckets privados, por ejemplo en **Cloudflare R2** (sin coste de salida): uno para la réplica de la BD y
   otro para las partituras y documentos (sección 8.1). Crea una clave de lectura y escritura para cada uno, limitada
   a su bucket.
2. En el servidor, con Docker instalado y el dominio apuntando a su IP:

   ```bash
   git clone <repo> legato && cd legato
   cp .env.example .env   # rellena LEGATO_DOMAIN, LEGATO_BASE_URL, LITESTREAM_*, LEGATO_S3_*, secretos y claves (sección 4)
   docker compose up -d --build
   docker compose logs -f legato   # debe aparecer litestream replicando y Legato escuchando
   ```

3. Comprueba `https://<tu dominio>/api/health` (`{"status":"ok"}`) y apúntalo en tu monitor de disponibilidad.

Para R2: `LITESTREAM_REPLICA_URL=s3://<bucket>/prod`, `LITESTREAM_ENDPOINT=https://<cuenta>.r2.cloudflarestorage.com`
(`https://<cuenta>.eu.r2.cloudflarestorage.com` si el bucket es de jurisdicción UE)
y `LITESTREAM_REGION=auto`. Sin `LITESTREAM_REPLICA_URL` la imagen funciona igual, pero sin copia continua (lo avisa al
arrancar).

**Actualizar**: `git pull && docker compose up -d --build`. El volumen se conserva y Litestream sigue la réplica donde
la dejó. Durante el reinicio hay unos segundos sin servicio.

**Una sola instancia.** Con SQLite en archivo no escales horizontalmente ni arranques dos contenedores sobre la misma
réplica: Litestream supone un único escritor.

## 2. Alternativa: Node directo (sin Docker)

```bash
npm ci
npm run build
PORT=3000 HOST=127.0.0.1 NODE_ENV=production LEGATO_DB=/var/lib/legato/legato.db \
  node .output/server/index.mjs
```

Ejecútalo bajo systemd o pm2 con reinicio automático. El directorio de `LEGATO_DB` debe ser escribible y persistente.

## 3. Proxy inverso y HTTPS

El `docker-compose.yml` de la sección 1.2 ya incluye Caddy ([`deploy/Caddyfile`](../deploy/Caddyfile)) y fija las tres variables siguientes. Sin Docker, termina TLS con Caddy o nginx y reenvía a `127.0.0.1:3000`. Con Caddy:

```
legato.tudominio.com {
    reverse_proxy 127.0.0.1:3000
}
```

Con proxy delante, define `LEGATO_TRUST_PROXY=1` (para que los límites usen la IP real del cliente; **solo** si el proxy sobrescribe `X-Forwarded-For`), `LEGATO_SECURE_COOKIES=1` y `LEGATO_HSTS=1`.

## 4. Variables de entorno

| Variable                                                                | Descripción                                                                                                    | Por defecto                                |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `LEGATO_DB`                                                             | Ruta del archivo SQLite, o URL `libsql://` / `https://` de Turso o sqld                                        | `./data/legato.db`                         |
| `LITESTREAM_REPLICA_URL`                                                | Réplica continua de la BD (imagen Docker): `s3://bucket/ruta` o `file:///ruta`. Sin ella no hay copia continua | —                                          |
| `LITESTREAM_ENDPOINT`, `LITESTREAM_REGION`                              | Endpoint y región S3 compatibles (R2: `https://<cuenta>[.eu].r2.cloudflarestorage.com` y `auto`)               | —                                          |
| `LITESTREAM_ACCESS_KEY_ID`, `LITESTREAM_SECRET_ACCESS_KEY`              | Credenciales del bucket de la réplica                                                                          | —                                          |
| `LEGATO_S3_ENDPOINT`, `LEGATO_S3_BUCKET`, `LEGATO_S3_REGION`            | Almacenamiento de partituras y documentos (sección 8.1). Con bucket, los archivos salen de la BD               | — (en la BD)                               |
| `LEGATO_S3_ACCESS_KEY_ID`, `LEGATO_S3_SECRET_ACCESS_KEY`                | Credenciales del bucket de archivos                                                                            | —                                          |
| `LEGATO_STORAGE`, `LEGATO_STORAGE_DIR`                                  | Forzar `inline` (BD), `fs` (directorio local, solo desarrollo y tests) o `s3`                                  | según `LEGATO_S3_BUCKET`                   |
| `LEGATO_DOMAIN`                                                         | Dominio que sirve Caddy en `docker-compose.yml`                                                                | —                                          |
| `LEGATO_DB_TOKEN`                                                       | Token de la BD remota. Alternativas: `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` (mandan)                        | —                                          |
| `LEGATO_BASE_URL`                                                       | URL pública (enlaces de emails, Stripe, iCal)                                                                  | `http://localhost:3000`                    |
| `LEGATO_SECURE_COOKIES`                                                 | Cookies `Secure`                                                                                               | `1` en producción                          |
| `LEGATO_CSP`                                                            | Content-Security-Policy: `on`, `report-only` (solo informa) u `off`                                            | `on`                                       |
| `LEGATO_CSP_REPORT_URI`                                                 | URL que recibe los informes de violación de la CSP                                                             | —                                          |
| `LEGATO_HSTS`                                                           | Cabecera HSTS (`1` para activar)                                                                               | desactivado                                |
| `LEGATO_TRUST_PROXY`                                                    | Confiar en `X-Forwarded-For`                                                                                   | desactivado                                |
| `LEGATO_RATE_LIMIT_STORE`                                               | `db` (compartido entre instancias, §6.2) o `memory` (por proceso)                                              | `db`                                       |
| `LEGATO_RATE_LIMIT`                                                     | Peticiones/min por API key                                                                                     | 120                                        |
| `LEGATO_LOGIN_LIMIT`                                                    | Intentos de login/hora/IP                                                                                      | 10                                         |
| `LEGATO_REGISTER_LIMIT`                                                 | Registros/hora/IP                                                                                              | 30                                         |
| `LEGATO_RESET_LIMIT`                                                    | Emails de recuperación de contraseña/hora/email (×4 por IP)                                                    | 5                                          |
| `LEGATO_JOIN_LIMIT`                                                     | Altas públicas de socios/hora/IP                                                                               | 10                                         |
| `LEGATO_SCHEDULER`                                                      | `off` desactiva las tareas internas                                                                            | activo                                     |
| `SENTRY_DSN`                                                            | Errores del servidor a Sentry/GlitchTip (§6.1)                                                                 | —                                          |
| `NUXT_PUBLIC_SENTRY_DSN`                                                | Errores del navegador (se añade a `connect-src` de la CSP)                                                     | el de `SENTRY_DSN`                         |
| `SENTRY_ENVIRONMENT`, `NUXT_PUBLIC_SENTRY_ENVIRONMENT`                  | Entorno en Sentry (`production`, `staging`...)                                                                 | `NODE_ENV` / `production`                  |
| `LEGATO_LOG_FORMAT`, `LEGATO_LOG_LEVEL`                                 | `json` o `pretty`; nivel mínimo `debug`, `info`, `warn` o `error`                                              | `json` en producción; `info`               |
| `LEGATO_ACCESS_LOG`                                                     | `1` registra cada petición                                                                                     | desactivado                                |
| `LEGATO_QUEUE_STUCK_MINUTES`, `LEGATO_QUEUE_FAILED_ALERT`               | Umbrales de alerta de las colas de email y push                                                                | `30`; `10`                                 |
| `LEGATO_CRON_SECRET`                                                    | Habilita `POST /api/jobs/run` (cabecera `x-cron-secret`)                                                       | desactivado                                |
| `CRON_SECRET`                                                           | Habilita `GET /api/jobs/run` con `Authorization: Bearer` (Vercel Cron, §1.1)                                   | desactivado                                |
| `LEGATO_MAIL_TRANSPORT`                                                 | `smtp`, `resend`, `postmark`, `webhook` o `log` (ver §5)                                                       | `webhook` si hay webhook; si no, sin envío |
| `LEGATO_SMTP_URL` / `LEGATO_RESEND_KEY` / `LEGATO_POSTMARK_TOKEN`       | Credenciales del transporte elegido                                                                            | —                                          |
| `LEGATO_MAIL_WEBHOOK`                                                   | URL que recibe cada email (JSON `from,to,subject,text,html,headers`)                                           | —                                          |
| `LEGATO_SECRET`                                                         | Firma de los enlaces de baja                                                                                   | se genera y guarda en la BD                |
| `LEGATO_ENCRYPTION_KEY`                                                 | Clave AES-256 de los datos bancarios (ver §8)                                                                  | se genera y guarda en la BD                |
| `LEGATO_ENCRYPTION_KEYS_OLD`                                            | Claves anteriores, separadas por comas, solo para descifrar tras una rotación                                  | —                                          |
| `LEGATO_LEGAL_NAME`                                                     | Titular del servicio (aviso legal, privacidad y DPA)                                                           | —                                          |
| `LEGATO_LEGAL_NIF`                                                      | NIF/CIF del titular                                                                                            | —                                          |
| `LEGATO_LEGAL_ADDRESS`                                                  | Domicilio del titular                                                                                          | —                                          |
| `LEGATO_LEGAL_EMAIL`                                                    | Email de contacto para privacidad                                                                              | —                                          |
| `LEGATO_LEGAL_DPO_EMAIL`                                                | Email del delegado de protección de datos (opcional)                                                           | —                                          |
| `LEGATO_LEGAL_REGISTRY`                                                 | Inscripción registral (opcional)                                                                               | —                                          |
| `LEGATO_LEGAL_MONITORING`                                               | Nombre del servicio de errores en la lista de subencargados (si no, se deduce del DSN)                         | —                                          |
| `LEGATO_LEGAL_STORAGE`                                                  | Nombre del proveedor de almacenamiento en la lista de subencargados (si no, se deduce del endpoint)            | —                                          |
| `LEGATO_LEGAL_HOSTING`                                                  | Proveedor de alojamiento y país (se lista como subencargado)                                                   | —                                          |
| `LEGATO_AUDIT_DAYS`                                                     | Días que se conserva el registro de actividad                                                                  | 730                                        |
| `LEGATO_MAIL_FROM`                                                      | Remitente                                                                                                      | `Legato <no-reply@legato.local>`           |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET`                           | Facturación                                                                                                    | sin facturación                            |
| `LEGATO_AI_URL` / `LEGATO_AI_KEY` / `LEGATO_AI_MODEL`                   | Clasificación de partituras con IA (si no, heurística)                                                         | heurística                                 |
| `LEGATO_VAPID_PUBLIC` / `LEGATO_VAPID_PRIVATE` / `LEGATO_VAPID_SUBJECT` | Claves Web Push (`subject` = `mailto:…`)                                                                       | se generan y guardan en la BD              |
| `LEGATO_FCM_SERVICE_ACCOUNT`                                            | JSON (o ruta) de la cuenta de servicio de Firebase para push nativo                                            | sin push nativo                            |

Push web: necesita HTTPS y que el servidor salga a Internet hacia los servicios push de los navegadores. Si cambias las claves VAPID, los usuarios deberán reactivar las notificaciones. No definas `LEGATO_PUSH_ALLOW_HTTP` en producción (solo tests).

## 5. Email

Los emails se encolan en `email_outbox` y los envía el planificador (o `POST /api/jobs/run`) con el transporte de
`LEGATO_MAIL_TRANSPORT`:

| Transporte | Variables                                                                                                                    | Notas                                                                                                     |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `smtp`     | `LEGATO_SMTP_URL` (`smtps://usuario:clave@smtp.ejemplo.com:465` o `smtp://…:587` con STARTTLS)                               | Cualquier proveedor: OVH, Google Workspace, SES, Mailgun… Usa `nodemailer`                                |
| `resend`   | `LEGATO_RESEND_KEY` o `RESEND_API_KEY` (integración de Resend en Vercel)                                                     | API HTTP de Resend                                                                                        |
| `postmark` | `LEGATO_POSTMARK_TOKEN`, opcionales `LEGATO_POSTMARK_STREAM` (`outbound`) y `LEGATO_POSTMARK_BROADCAST_STREAM` (`broadcast`) | Los avisos y comunicados van por el stream de envíos masivos                                              |
| `webhook`  | `LEGATO_MAIL_WEBHOOK`                                                                                                        | POST JSON `{from,to,subject,text,html,headers}`. Es el valor por defecto si solo está definido el webhook |
| `log`      | —                                                                                                                            | Solo escribe destinatario y asunto en el log (desarrollo y tests)                                         |

Sin transporte, los emails se quedan en la cola. Cada email lleva **HTML con la marca y versión en texto plano**. Hay
tres tipos:

- **De cuenta** (recuperar contraseña…): sin enlace de baja.
- **Avisos** de la agrupación: el remitente es `"Nombre de la agrupación vía Legato" <dirección de LEGATO_MAIL_FROM>`.
  Llevan `List-Unsubscribe` y `List-Unsubscribe-Post` (baja con un clic, RFC 8058, que Gmail y Yahoo exigen a quien
  envía en volumen). La baja desactiva los avisos por email del usuario.
- **Comunicados de la sociedad** a sus socios: igual, pero la baja solo afecta a esa sociedad (`email_opt_out` del
  socio, visible para la junta y que se reinicia si cambia el email).

Los enlaces de baja van firmados con HMAC usando `LEGATO_SECRET`. Si no se define, se genera uno y se guarda en la BD
(tabla `app_config`); en producción conviene fijarlo. Tras 5 fallos un email pasa a `failed` con el error guardado.

**Entregabilidad:** usa un dominio propio en `LEGATO_MAIL_FROM` y configura **SPF, DKIM y DMARC** según tu proveedor.
Sin ellos, los avisos acaban en spam.

## 6. Tareas programadas

Por defecto corre un planificador interno (recordatorios, envío de emails, etc.). Si tu hosting duerme el proceso, usa un cron externo cada 5 minutos:

```bash
curl -fsS -X POST -H "x-cron-secret: $LEGATO_CRON_SECRET" https://legato.tudominio.com/api/jobs/run
```

En Vercel lo hace el cron de `vercel.json` (`GET /api/jobs/run` cada 5 minutos, con `CRON_SECRET`; §1.1). Si dos
disparos coinciden, el turno de §6.2 deja pasar solo uno.

### 6.1 Monitorización, logs y alertas

**Logs.** En producción cada línea es un JSON (`time`, `level`, `msg`, `requestId` y campos), legible con
`docker compose logs legato | jq` o enviable a cualquier agregador. Los textos salen sin emails, IBAN ni tokens.
`LEGATO_LOG_FORMAT=pretty` los deja legibles y `LEGATO_LOG_LEVEL` fija el mínimo (`info` por defecto).
`LEGATO_ACCESS_LOG=1` registra además cada petición (método, ruta sin query, estado y milisegundos).

**requestId.** Cada respuesta lleva `x-request-id`, que aparece en los logs y en Sentry; los errores de la API v1 lo
devuelven en el cuerpo. Con `LEGATO_TRUST_PROXY=1` se respeta el que mande el proxy, para seguir una petición de punta
a punta.

**Errores (Sentry o GlitchTip).** Con `SENTRY_DSN`, los errores 5xx del servidor y las excepciones no capturadas se
envían con su `requestId`, método y ruta; con `NUXT_PUBLIC_SENTRY_DSN` (si falta, el de `SENTRY_DSN`; puede ser otro proyecto), también
los del navegador. Solo errores: ni trazas de rendimiento ni grabación de sesiones. No se recogen usuario, cookies,
cabeceras, cuerpos ni parámetros de la URL, y los textos se limpian antes de salir. El SDK del navegador solo se
descarga si hay DSN. Para datos en la UE usa la región europea de Sentry (`*.de.sentry.io`) o
[GlitchTip](https://glitchtip.com) autoalojado; el servicio aparece solo entre los subencargados de `/legal`.

Para comprobar la configuración, lanza un error de prueba y búscalo en Sentry por su `x-request-id`:

```bash
curl -si -X POST -H "x-cron-secret: $LEGATO_CRON_SECRET" https://legato.tudominio.com/api/jobs/error-test
```

**Colas atascadas.** En cada pasada de las tareas se revisan las colas de email (si hay transporte) y push. Hay alerta
—en el log como `error` y en Sentry como «Cola de email/push atascada»— si hay mensajes pendientes de más de
`LEGATO_QUEUE_STUCK_MINUTES` (30) o si en 24 h han fallado definitivamente `LEGATO_QUEUE_FAILED_ALERT` (10) o más. Se
avisa como mucho una vez por hora y cola. Crea en Sentry una regla de alerta (email o Slack) para esos mensajes.

**Disponibilidad.** Vigila `/api/health` desde fuera (UptimeRobot, Better Stack, Uptime Kuma…).

### 6.2 Varias instancias

Todo lo que antes vivía en la memoria del proceso se coordina ahora en la base de datos, así que varias instancias
sobre la misma BD (producción en Vercel con Turso, o réplicas detrás de un balanceador) se comportan como una sola:

- **Límites de peticiones** (login, registro, recuperación de contraseña, API v1...): un contador por clave en la
  tabla `rate_limits`, que se incrementa con un único `UPSERT` atómico. Los intentos se suman entre instancias.
  `LEGATO_RATE_LIMIT_STORE=memory` vuelve al contador por proceso.
- **Tareas programadas**: cada pasada toma un turno (`job_leases`) de 10 minutos; si otra instancia lo tiene, la
  pasada se salta (`{ skipped: true }`). Si la instancia muere, el turno caduca solo.
- **Colas de email y push**: cada mensaje se reclama (`status = 'sending'`) antes de enviarlo, así que nunca sale dos
  veces. Si la instancia que lo reclamó muere, vuelve a la cola a los 10 minutos.

Con SQLite en un archivo local esto no permite escalar: el archivo no se comparte entre servidores (§1.2).

## 7. Stripe

1. Define `STRIPE_SECRET_KEY`.
2. En Stripe crea un webhook a `https://legato.tudominio.com/api/billing/webhook` con los eventos `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted` e `invoice.payment_failed`; copia su secreto en `STRIPE_WEBHOOK_SECRET`.
3. Prueba con claves `sk_test_` antes de pasar a producción.

## 8. Copias de seguridad

En Vercel (§1.1) las copias de la BD las hace Turso; esta sección describe el VPS (§1.2) y los archivos (§8.1).

Con la imagen del VPS y `LITESTREAM_REPLICA_URL` (sección 1.2), la copia es **continua**: cada cambio llega a la
réplica en un segundo, con una instantánea diaria y 7 días de historial.

**Restaurar** (en otro servidor o tras perder el volumen): basta con arrancar la imagen con un volumen vacío y las mismas
variables `LITESTREAM_*`; el entrypoint recupera el último estado antes de abrir Legato. Para sacar una copia a un
archivo, o volver a un momento concreto:

```bash
docker compose run --rm --entrypoint litestream legato restore -o /data/restaurada.db /data/legato.db
docker compose run --rm --entrypoint litestream legato restore -timestamp 2026-12-01T10:00:00Z -o /data/ayer.db /data/legato.db
```

Después de cualquier restauración, compruébala antes de abrir el servicio:

```bash
docker compose run --rm --entrypoint node -v "$PWD/scripts:/scripts:ro" legato /scripts/verify-backup.mjs /data/restaurada.db
```

[`scripts/verify-backup.mjs`](../scripts/verify-backup.mjs) revisa la integridad de SQLite y las claves foráneas, que
estén las tablas principales y la **frescura**: las tareas programadas escriben un latido cada 5 minutos y la copia
falla si el último tiene más de `BACKUP_MAX_AGE_MINUTES` (60 por defecto, el RPO objetivo). Con `LEGATO_S3_*` comprueba
además que una muestra de los archivos referenciados existe en el bucket.

**Pruebas de restauración**:

- En cada PR, la CI construye la imagen, replica a disco, restaura la réplica, la pasa por el verificador y arranca un
  servidor con el volumen vacío desde ella.
- Cada mes (día 1, 05:00 UTC, y a mano desde Actions), el workflow
  [`backup-restore.yml`](../.github/workflows/backup-restore.yml) restaura la **réplica real de producción** en un runner
  temporal y la verifica. Necesita estos secretos del repositorio, con claves de **solo lectura**:
  `LITESTREAM_REPLICA_URL`, `LITESTREAM_ENDPOINT`, `LITESTREAM_REGION`, `LITESTREAM_ACCESS_KEY_ID`,
  `LITESTREAM_SECRET_ACCESS_KEY` y, para la muestra de archivos, `LEGATO_S3_ENDPOINT`, `LEGATO_S3_BUCKET`,
  `LEGATO_S3_REGION`, `LEGATO_S3_ACCESS_KEY_ID` y `LEGATO_S3_SECRET_ACCESS_KEY`. Sin ellos el workflow avisa y no hace
  nada. La copia restaurada se borra al terminar y no se sube como artefacto. Si falla, GitHub lo notifica por email;
  el resumen de la ejecución dice qué comprobación falló.

**Sin Litestream** (Node directo, sección 2), la base es un solo archivo en modo WAL. Haz copias consistentes, no
copies el archivo en caliente a ciegas:

```bash
sqlite3 /var/lib/legato/legato.db ".backup '/backups/legato-$(date +%F).db'"
```

Con Docker: `docker compose exec legato node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('/data/legato.db').exec(\"VACUUM INTO '/data/backup.db'\")"` y copia `backup.db` fuera. Programa la copia a diario y **prueba la restauración**.

### 8.1 Partituras y documentos

Con `LEGATO_S3_BUCKET`, las partituras y los documentos de la sociedad se guardan en el almacenamiento de objetos y no
en la BD, que se queda pequeña (y su réplica, ligera). Las descargas pasan por Legato, que comprueba los permisos y
redirige a una **URL firmada válida 5 minutos**; el bucket debe ser **privado**. Las claves de los objetos
(`scores/<agrupación>/<id>.pdf`, `documents/<agrupación>/<id>.<ext>`) no llevan el nombre original del archivo.

Para R2: `LEGATO_S3_ENDPOINT=https://<cuenta>.r2.cloudflarestorage.com`, `LEGATO_S3_BUCKET=<bucket>` y
`LEGATO_S3_REGION=auto`. Si el bucket es de jurisdicción UE (recomendado por el RGPD), el endpoint lleva `.eu.`:
`https://<cuenta>.eu.r2.cloudflarestorage.com`. Para S3 de AWS: `https://s3.<región>.amazonaws.com` y la región.

- **Migración**: al activar el bucket en una instalación con archivos dentro de la BD, la tarea programada los sube
  por lotes (25 de cada tabla por pasada, cada 5 minutos) y vacía su columna en la BD. El espacio liberado se reutiliza;
  para devolverlo al disco, ejecuta `VACUUM` con Legato parado.
- **Borrado**: al borrar una partitura, un documento, una obra o una agrupación entera, un trigger de SQLite encola la
  clave del archivo y la tarea programada lo borra del bucket.
- **Sin bucket** los archivos siguen dentro de la BD, para no dejarlos fuera de las copias; en producción se avisa al
  arrancar. Las copias del bucket de archivos son cosa del proveedor: activa el versionado de objetos si lo ofrece.

### 8.2 Plan de recuperación

Objetivos: **RPO** (datos que se pueden perder) **< 1 hora**, en la práctica segundos; **RTO** (tiempo sin servicio)
**< 1 hora**.

| Situación                                                             | Qué hacer                                                                                                                                                                                                                                                                                           |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Se pierde el servidor o su disco                                      | Nuevo VPS → `git clone`, mismo `.env` → `docker compose up -d --build`. El entrypoint restaura la BD desde la réplica al ver el volumen vacío. Apunta el DNS a la nueva IP.                                                                                                                         |
| Datos borrados o estropeados por error (de una agrupación o de todas) | `docker compose stop legato` → restaura a un archivo con `-timestamp` anterior al error → verifícalo → sustituye `/data/legato.db` (borra también `-wal` y `-shm`) → `docker compose start legato`. Si solo afecta a una agrupación, extrae sus filas de la copia en vez de sustituir la BD entera. |
| La réplica está dañada o se ha perdido                                | Mientras el servidor siga vivo no se pierde nada: crea un bucket nuevo, cambia `LITESTREAM_REPLICA_URL` y reinicia; Litestream sube una instantánea completa.                                                                                                                                       |
| Falta un archivo en el bucket                                         | Recupéralo del versionado de objetos del proveedor (actívalo); el verificador mensual detecta claves que faltan.                                                                                                                                                                                    |
| Se pierde `LEGATO_ENCRYPTION_KEY`                                     | No hay recuperación posible de los IBAN cifrados (ver abajo): guárdala en un gestor de secretos, fuera del servidor y de las copias.                                                                                                                                                                |

Tras cualquier recuperación: comprueba `/api/health`, entra con una cuenta de prueba, abre una partitura y anota en
el registro de incidentes qué pasó, cuánto duró y cuántos datos se perdieron.

### Datos bancarios cifrados

Los IBAN de los mandatos, el IBAN del acreedor y el XML de las remesas SEPA se guardan cifrados con **AES-256-GCM**
(`enc:v1:<idClave>:…`). La clave va en `LEGATO_ENCRYPTION_KEY` (32 bytes):

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

- **Guarda la clave en un gestor de secretos y fuera de las copias de la BD.** Una copia sin la clave no deja leer
  los IBAN, y sin la clave no hay forma de recuperarlos.
- Sin la variable, Legato genera una clave y la guarda en la BD: vale para desarrollo, pero no protege
  ante una copia de la base (en producción se avisa en el log). Al definir la variable, los datos se vuelven a cifrar con
  ella al arrancar y la clave guardada en la BD se borra.
- **Rotar la clave**: pon la nueva en `LEGATO_ENCRYPTION_KEY` y la anterior en `LEGATO_ENCRYPTION_KEYS_OLD`, y
  reinicia. Al arrancar (y en cada pasada de las tareas programadas) se recifra todo con la nueva. Después puedes quitar
  la antigua.
- Los datos que estuvieran en claro de versiones anteriores se cifran solos al arrancar.

## 9. Primer arranque

1. Abre la web y regístrate; crea tu agrupación (serás su administrador/propietario).
2. Sigue la guía de **Primeros pasos** (`/welcome`).
3. No ejecutes `npm run seed` en producción (son datos de demostración).

## 10. App móvil (PWA y nativa)

- **PWA**: con HTTPS, los usuarios pueden "Añadir a pantalla de inicio". No requiere nada más.
- **Apps nativas** (Android/iOS): las compilas tú con el proyecto de [`mobile/`](../mobile/README.md), apuntando a la URL pública de tu despliegue (`LEGATO_APP_URL`). Cualquier actualización de la web llega a las apps sin republicarlas.

## 11. Lista previa a producción

- [ ] HTTPS activo; `LEGATO_SECURE_COOKIES=1`, `LEGATO_HSTS=1` (imprescindible también para la PWA y las apps nativas)
- [ ] `LEGATO_BASE_URL` con la URL pública correcta
- [ ] `LEGATO_TRUST_PROXY=1` solo si el proxy sobrescribe `X-Forwarded-For`
- [ ] Vercel: BD de Turso propia conectada solo a producción, `LEGATO_SCHEDULER=off` y `CRON_SECRET`; restauración de Turso probada en una BD aparte
- [ ] VPS: volumen persistente para `LEGATO_DB` y `LITESTREAM_REPLICA_URL` definida (bucket privado, clave solo para él); restauración probada en un servidor aparte
- [ ] `/api/health` vigilado por un monitor de disponibilidad
- [ ] `SENTRY_DSN` (el navegador lo usa si no hay `NUXT_PUBLIC_SENTRY_DSN`) con un error de prueba recibido y una regla de alerta para las colas atascadas (§6.1)
- [ ] VPS: secretos de solo lectura del workflow de restauración mensual definidos y una primera ejecución manual en verde
- [ ] `LEGATO_S3_*` definidas con un bucket **privado** para partituras y documentos (versionado activado si el proveedor lo permite)
- [ ] `LEGATO_CRON_SECRET` largo y aleatorio (o planificador interno activo)
- [ ] Transporte de email configurado y probado, con SPF, DKIM y DMARC en el dominio del remitente
- [ ] `LEGATO_SECRET` largo y aleatorio
- [ ] CSP activa (`LEGATO_CSP` sin definir u `on`); si un proxy o CDN reescribe el HTML, comprueba que no inyecta scripts sin nonce
- [ ] `LEGATO_ENCRYPTION_KEY` definida y guardada en un gestor de secretos, fuera de las copias de la BD
- [ ] Stripe en modo live con webhook verificado (si cobras)
- [ ] VPS: una sola instancia en ejecución
- [ ] `npm run build && npm test` en verde antes de cada despliegue
- [ ] Datos de seeds ausentes
- [ ] `LEGATO_LEGAL_*` definidas (sin ellas el arranque avisa y las páginas legales lo advierten) y los textos de `/legal` revisados por un profesional
- [ ] Aviso de privacidad/RGPD revisado (se tratan datos personales y bancarios); si cambian los textos, sube `LEGAL_VERSION` en `server/utils/legal.ts`
