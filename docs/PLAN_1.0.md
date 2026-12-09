# Plan de la 1.0 de producto: competir con Glissandoo

> Fecha: 2026-12-09 · Punto de partida: v1.1.3 (`master`) · Sustituye como guía de trabajo a las fases 8–15 de
> [ROADMAP.md](./ROADMAP.md), que se escribió antes del rediseño y tiene casillas desactualizadas.
>
> **Numeración.** Ya existen las etiquetas v1.0.0–v1.1.3, así que la "1.0 de producto" se publicará como
> **v2.0.0** (SemVer no permite volver atrás). De cara al público puede llamarse simplemente "Legato".

---

## 1. Dónde estamos

### Lo que ya compite (o gana)

| Área             | Estado                                                                                                         |
| ---------------- | -------------------------------------------------------------------------------------------------------------- |
| Eventos          | Recurrencia, preguntas por bloque, motivos de ausencia, plantillas, temporadas, recordatorios, iCal            |
| Asistencia       | Manual, QR y geolocalización, estadísticas por temporada y músico                                              |
| Repertorio       | PDF por instrumento con clasificación automática (heurística + LLM opcional)                                   |
| Sociedad musical | Socios, alta pública, cuotas, mandatos y remesas SEPA pain.008, junta, documentos, portal del socio            |
| Plano            | Editor drag & drop auditorio/pasacalle, exportar PNG/PDF                                                       |
| Plataforma       | API v1 con OpenAPI, idempotencia y dryRun; MCP con OAuth 2.1/PKCE; Stripe con tramos y referidos; push web/FCM |
| Interfaz         | Rediseño 1.1: sistema de diseño propio, sidebar + barra inferior, modo oscuro, responsive verificado           |
| Calidad          | 90 tests (API, seguridad, e2e responsive, axe), CI, Git Flow                                                   |

### Lo que Glissandoo tiene y Legato no

| Hueco                                                 | Por qué importa                                                                                                                            |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **Apps publicadas en App Store y Google Play**        | Glissandoo es, para el músico, "una app del móvil". Sin ficha en las tiendas no hay credibilidad                                           |
| **7 idiomas** (ES, CA, EU, GL, EN, DE, PT)            | El núcleo del mercado (bandas valencianas y catalanas) espera valenciano/catalán                                                           |
| **Recuperar contraseña y verificar email**            | Hoy un usuario que olvida la contraseña pierde el acceso. Bloqueante                                                                       |
| **Web pública y legales**                             | Un visitante anónimo cae en `/login`. Sin privacidad, términos ni DPA no se puede vender a una sociedad que guarda IBAN y datos de menores |
| **Carpetas/programas, audio y votos en repertorio**   | Parte del contrato público de Glissandoo                                                                                                   |
| **Comentarios, reacciones y vistas en comunicados**   | Es el "muro" que hace que el músico abra la app cada semana                                                                                |
| **Campos personalizados de músico e importación CSV** | Primer paso de cualquier banda que migra: subir su Excel                                                                                   |
| **Categorías de inventario con campos tipados**       | Vestuario, instrumentos y equipamiento se gestionan distinto                                                                               |
| **Reglas de pago configurables**                      | Hoy hay una sola regla fija                                                                                                                |
| **Logros/insignias**                                  | Glissandoo los anuncia como motor de asistencia                                                                                            |
| **Paridad de API v1**                                 | Faltan `/me/events`, métricas, PATCH/DELETE, `players`, `repertoire` del evento y carpetas                                                 |

### Riesgos técnicos y de operación detectados en el código

1. **Vercel Hobby no admite uso comercial.** La demo puede seguir ahí, pero producción con clientes de pago necesita
   Vercel Pro o un VPS/contenedor propio (el `Dockerfile` ya existe).
2. **Ficheros como BLOB en la BD** (`score_files.data`, documentos). Con Turso cada PDF cuenta como almacenamiento y
   tráfico de BD; con audio será inviable. Hace falta almacenamiento de objetos.
3. **IBAN en claro** en `sepa_mandates.iban` y `society_settings.creditor_iban`.
4. **Sin CSP** en [`server/middleware/security.ts`](../server/middleware/security.ts) y sin `audit_log`.
5. **Email solo por webhook**: no hay proveedor real, plantillas HTML ni `List-Unsubscribe`.
6. **Rate limit en memoria** por instancia: con varias instancias no limita de verdad.
7. **Sin backups** documentados ni restauración probada.
8. **164 usos de `any`** en las páginas; no hay `nuxt typecheck` en CI.
9. **Cambio sin confirmar** en `mobile/android/gradle/wrapper/gradle-wrapper.properties` que sube Gradle a 9.7.1,
   justo lo que [mobile/README.md](../mobile/README.md) advierte que rompe AGP 8.x. Descartarlo o actualizar AGP.

---

## 2. Definición de la 1.0

**Promesa:** "Una banda de 40 músicos y su sociedad pueden dejar Glissandoo (o el Excel + WhatsApp) en una tarde, y
cada músico usa Legato desde la app del móvil en su idioma."

**Criterios de salida (todos obligatorios):**

- Apps en Google Play y App Store, con push nativo probado en dispositivo real.
- Interfaz, emails y push en **ES, CA (valenciano) y EN**; arquitectura lista para EU, GL, DE y PT.
- Registro → verificar email → crear agrupación → importar músicos por CSV → primer evento con convocados en **< 10 min**.
- Confirmar asistencia en **≤ 2 toques** desde la pantalla de inicio o la notificación.
- Legales publicados, RGPD (exportar y borrar cuenta), IBAN cifrados, auditoría de acciones sensibles.
- Backups automáticos cada hora con restauración probada.
- Lighthouse ≥ 90 en las 4 categorías en landing, agenda y evento; 0 errores de axe; CI con typecheck.

---

## 3. Alcance

**P0** = sin esto no hay 1.0 · **P1** = necesario para competir de tú a tú, entra en 1.0 · **P2** = después de 1.0.
Esfuerzo: **S** ≤ 2 días · **M** 3–7 días · **L** 2–4 semanas.

### Hito A — Cimientos de producto (P0) · ~3 semanas

**Estado (2026-12-09): completado.** A1–A11 fusionadas en `develop` (#19–#29) y publicadas en v1.2.0.

| #   | Tarea                                                                                                                                                 | Esf.                         |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| A1  | Recuperar contraseña (token de un uso, 1 h, rate limit por IP y email)                                                                                | S                            |
| A2  | Verificación de email obligatoria antes de crear grupo o recibir emails                                                                               | S                            |
| A3  | Cambiar email y contraseña, cerrar el resto de sesiones en `/account`                                                                                 | S                            |
| A4  | Adaptador de email real (SMTP genérico + Resend/Postmark), plantillas HTML con marca, texto plano y `List-Unsubscribe`                                | M                            |
| A5  | Preferencias de aviso por tipo y canal (email, push, in-app)                                                                                          | S                            |
| A6  | CSP estricta, `frame-ancestors`, revisión de cabeceras                                                                                                | S                            |
| A7  | Cifrado AES-GCM de IBAN en reposo (clave en env, migración de datos existentes, rotación documentada)                                                 | S                            |
| A8  | Tabla `audit_log` para pagos, sociedad, permisos y borrados, con vista para el propietario                                                            | M                            |
| A9  | RGPD: exportar mis datos (JSON/ZIP), borrar cuenta con anonimización ("Exmiembro"), registro de consentimientos, consentimiento parental para menores | M                            |
| A10 | Páginas legales: aviso legal, privacidad, cookies, términos y DPA para agrupaciones                                                                   | S (+ revisión legal externa) |
| A11 | `nuxt typecheck` en CI, tipos compartidos server/app y eliminar `any` en páginas                                                                      | M                            |

### Hito B — Infraestructura de producción (P0) · ~2 semanas

**Estado (2026-12-09): B1–B5 completadas.** B1–B4 en v1.2.0 (#30–#33); B5 (límites, turno de tareas y colas compartidos en la BD) en `develop`. B1 decidido: VPS con Docker, SQLite y Litestream hacia R2/S3; la demo sigue en Vercel con Turso. Pendientes: B6 y B7.

| #   | Tarea                                                                                                                                                                  | Esf. |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| B1  | Decidir hosting de producción: **VPS/contenedor con SQLite + Litestream** (recomendado: barato, una instancia basta para cientos de agrupaciones) o Vercel Pro + Turso | S    |
| B2  | Ficheros a almacenamiento de objetos (S3/R2) con URLs firmadas; migrar BLOB existentes                                                                                 | M    |
| B3  | Backups continuos y restauración probada en CI mensualmente                                                                                                            | S    |
| B4  | Sentry (cliente y servidor), logs estructurados con `requestId`, alertas de colas atascadas                                                                            | S    |
| B5  | Rate limit y cola compartidos si hay varias instancias (tabla en BD o Redis)                                                                                           | S    |
| B6  | Entorno de staging desde `develop` (fuera de Vercel Hobby para no gastar despliegues)                                                                                  | S    |
| B7  | Dominio propio, email transaccional con SPF/DKIM/DMARC, comprobación de marca "Legato" (ver §6)                                                                        | S    |

### Hito C — Experiencia del músico (P0/P1) · ~4 semanas

| #   | Tarea                                                                                                                                                                       | Prio. | Esf. |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ---- |
| C1  | **Inicio "Hoy"**: próximos eventos de todas mis agrupaciones con Voy/No voy en la tarjeta, pendientes destacados, pagos pendientes y último anuncio (+ `/api/v1/me/events`) | P0    | M    |
| C2  | Responder desde la notificación push y el email (enlace firmado de un uso)                                                                                                  | P0    | S    |
| C3  | Agenda en vista **mes, semana y lista** con filtros por tipo, temporada y sección                                                                                           | P1    | M    |
| C4  | Visor de partituras in-app (pdf.js) con modo nocturno, pasar página con toque o pedal Bluetooth, y descarga offline de un concierto entero                                  | P1    | L    |
| C5  | Audio de referencia y pistas de ensayo por obra y voz, con velocidad y bucle A-B, offline                                                                                   | P1    | M    |
| C6  | Logros/insignias de asistencia (rachas, temporada completa), desactivables por agrupación                                                                                   | P1    | S    |
| C7  | "Añadir a Google/Apple/Outlook" además del feed iCal                                                                                                                        | P1    | S    |

### Hito D — Paridad funcional con Glissandoo (P1) · ~5 semanas

| #   | Módulo             | Tarea                                                                                                                                                                            | Esf. |
| --- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| D1  | Eventos            | Borradores (no publicados), duplicar, editar "este / siguientes / toda la serie", direcciones guardadas del grupo, `maxAttendance` y `selectionMode`                             | M    |
| D2  | Músicos            | Campos personalizados (`GroupMemberField` con `memberAccess`), ficha completa (nacimiento, localidad, foto), **importar CSV/Excel** con vista previa, exportar, acciones en lote | M    |
| D3  | Repertorio         | Carpetas/programas con disponibilidad, setlist ordenado con duración, votación, metadatos de archivo (arreglista, editorial, plantilla, ubicación física)                        | L    |
| D4  | Comunicación       | Comentarios, reacciones, contador de vistas, anuncios por sección, adjuntos, envío programado                                                                                    | M    |
| D5  | Inventario         | Categorías con campos tipados, estados `onHold` y `retired`, fotos                                                                                                               | M    |
| D6  | Pagos              | Reglas de cobro configurables (por tipo de evento, por rol, solo si asistió), presupuesto por evento, exportar CSV                                                               | M    |
| D7  | Sociedad           | Recibo PDF, pago con tarjeta/Bizum vía Stripe en el portal del socio, renovación automática                                                                                      | M    |
| D8  | Panel del director | Cobertura por sección ("faltan 2 trompetas"), pendientes con "recordar ahora", feed de actividad                                                                                 | M    |
| D9  | API v1 / MCP       | `/me/events`, métricas de grupo y miembro, PATCH/DELETE de eventos y obras, `players`, `repertoire` del evento, carpetas, sociedad y preguntas; tests de contrato contra OpenAPI | L    |
| D10 | Ajustes            | Módulos activables por agrupación (Sociedad, Vacantes, Inventario, Pagos) para no saturar a bandas pequeñas                                                                      | S    |

### Hito E — Idiomas y apps nativas (P0) · ~4 semanas (en paralelo con D)

| #   | Tarea                                                                                                                                                           | Esf. |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| E1  | `@nuxtjs/i18n`: extraer todos los textos de páginas, componentes, emails, push y PDF                                                                            | L    |
| E2  | Traducciones **ES, CA (variante valenciana), EN** revisadas por nativos; EU, GL, DE, PT preparados                                                              | M    |
| E3  | Zona horaria por usuario y por grupo; `Intl` para fechas, números y divisas                                                                                     | S    |
| E4  | Firebase configurado, push nativo probado en Android e iOS reales                                                                                               | S    |
| E5  | Escáner QR nativo y geolocalización con permisos nativos (plugins Capacitor)                                                                                    | S    |
| E6  | Compilar iOS (macOS/Xcode, cuenta Apple Developer), firma, fichas de tienda con capturas y textos en 3 idiomas                                                  | M    |
| E7  | Revisión de las tiendas: Apple rechaza "webs envueltas", así que la app debe aportar push, QR nativo, modo offline de partituras y pantalla sin conexión propia | M    |

### Hito F — Web pública y lanzamiento (P0/P1) · ~3 semanas

| #   | Tarea                                                                                                                                 | Prio. | Esf. |
| --- | ------------------------------------------------------------------------------------------------------------------------------------- | ----- | ---- |
| F1  | Landing `/` para anónimos: hero con capturas, módulos, "gratis hasta 20 músicos", FAQ, CTA                                            | P0    | M    |
| F2  | Páginas por segmento: Bandas, Coros, Orquestas, Sociedades musicales                                                                  | P1    | S    |
| F3  | **Página "Cámbiate desde Glissandoo / Excel"**: guía de importación CSV y comparativa honesta sin usar su marca en reclamos engañosos | P1    | S    |
| F4  | `/developers` con referencia OpenAPI navegable, guía MCP, `/llms.txt` y `/llms-full.txt`                                              | P1    | S    |
| F5  | SEO: `useSeoMeta`, Open Graph, `sitemap.xml`, `robots.txt`, datos estructurados, `hreflang`                                           | P0    | S    |
| F6  | Centro de ayuda (`@nuxt/content`) con 10 guías clave (QR, remesa SEPA, importar músicos…)                                             | P1    | M    |
| F7  | Analítica sin cookies (Plausible/Umami) y embudo registro → grupo → evento → músico invitado                                          | P1    | S    |
| F8  | Página de estado y canal de soporte                                                                                                   | P1    | S    |
| F9  | Beta cerrada con 3–5 agrupaciones reales durante ≥ 4 semanas antes de v2.0.0                                                          | P0    | —    |

---

## 4. Diferenciadores (dónde Legato puede ganar)

Igualar no basta para que una banda cambie. Para 1.0 se eligen **tres** diferenciadores de bajo coste porque se apoyan
en lo ya construido:

1. **Asistente IA dentro de la app** (P1, M): "crea los ensayos de los martes hasta junio para metales", "¿quién ha
   faltado más este trimestre?". Reutiliza las herramientas MCP existentes; solo falta la interfaz de chat y el
   proveedor de LLM.
2. **Partituras + pistas de ensayo offline** (C4 + C5): Glissandoo reparte PDF; Legato permite practicar.
3. **Sociedad musical completa en el mismo plan**: SEPA, portal del socio y cobro con tarjeta/Bizum. Es el módulo que
   más horas ahorra a la junta y el más difícil de copiar.

Para después de 1.0 (P2): WhatsApp/Telegram, sincronización bidireccional con Google Calendar, directorio y mapa de
formaciones, venta de entradas, informe de temporada en PDF, vista de federación, plano con propuesta por LLM,
self-hosting documentado como argumento open source (licencia MIT).

---

## 5. Fuera de alcance de la 1.0

- Migración a PostgreSQL (SQLite + Litestream aguanta el primer año).
- Login social (Google/Apple) y 2FA: P1 alto, primera versión menor tras el lanzamiento (2FA antes que login social,
  por los IBAN).
- Paleta de comandos ⌘K y búsqueda global.
- Idiomas EU, GL, DE, PT (la infraestructura sí entra).

---

## 6. Decisiones que hay que tomar antes de empezar

| Decisión                       | Recomendación                                                                                                                                  |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Nombre de la versión           | Etiqueta **v2.0.0**; en marketing, "Legato" a secas                                                                                            |
| Hosting de producción          | VPS/contenedor con SQLite + Litestream + R2; la demo sigue en Vercel                                                                           |
| Marca "Legato"                 | Comprobar registro en OEPM/EUIPO y dominio: es un nombre muy usado en música. Si no está libre, renombrar **antes** de publicar en las tiendas |
| Proveedor de email             | Resend o Postmark (región UE)                                                                                                                  |
| Proveedor de LLM del asistente | Configurable, con un modelo por defecto; coste incluido en planes de pago                                                                      |
| Precio                         | Mantener "gratis hasta 20" y los tramos actuales (igualan a la competencia); revisar tras la beta                                              |

---

## 7. Calendario orientativo (una persona a tiempo completo)

```
Sem 1-3    A Cimientos de producto
Sem 3-5    B Infraestructura de producción
Sem 4-8    C Experiencia del músico
Sem 6-11   D Paridad funcional          ║  E Idiomas y apps nativas (en paralelo)
Sem 10-12  F Web pública
Sem 12-16  Beta cerrada con agrupaciones reales → correcciones → v2.0.0
```

Unas **16 semanas** hasta el lanzamiento. Si hay que recortar, se aplaza D3 (repertorio avanzado), D5, D7, C5 y el
asistente IA a v2.1, y la 1.0 se queda en A + B + C1–C3 + D1, D2, D4, D6, D9 + E + F (≈ 11–12 semanas).

## 8. Cómo se ejecuta

- Una rama `feature/*` por fila de las tablas (A1, A2…), con su test, desde `develop` (ver [CONTRIBUTING.md](../CONTRIBUTING.md)).
- Versiones menores intermedias (v1.2.0 tras A+B, v1.3.0 tras C…) para que producción avance por pasos.
- `release/2.0.0` cuando se cumplan todos los criterios de salida del §2.
