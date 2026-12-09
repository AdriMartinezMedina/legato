# Roadmap de Legato: de MVP funcional a producto profesional

> **Nota (2026-12-09):** el alcance y el orden de trabajo vigentes están en [PLAN_1.0.md](./PLAN_1.0.md). Este
> documento se conserva como referencia (benchmark y detalle de las fases), pero sus casillas no reflejan el
> rediseño 1.1.

> Fecha: 2026-11-28 · Base: [FUNCIONALIDADES.md](./FUNCIONALIDADES.md) (fases 1–7), [DESPLIEGUE.md](./DESPLIEGUE.md) y la especificación funcional inicial (no incluida en el repositorio).
> Prioridad: **P0** bloquea el lanzamiento público · **P1** necesario para competir · **P2** diferenciador / mejora.
> Esfuerzo: **S** ≤ 2 días · **M** 3–7 días · **L** 2–4 semanas.

---

## 0. Diagnóstico

### Lo que ya está bien

- **Backend muy completo**: 49 tablas y unos 150 handlers Nitro. Cubre eventos con recurrencia, asistencia QR/geo, comunicación, pagos, inventario, vacantes, temporadas, preguntas, sociedad musical con SEPA pain.008, Stripe, referidos, push, API v1 con OpenAPI, OAuth 2.1/PKCE y MCP.
- **Calidad técnica**: 90/90 tests (unitarios, API, seguridad, e2e responsive con Playwright), validación con Zod, idempotencia, rate limiting, iCal, PWA offline.
- **Pocas dependencias** (Nuxt, Zod y qrcode), así que mantenerlo es barato.

### Lo que impide que parezca (y funcione como) un producto profesional

| Área                        | Situación actual                                                                                                                                                                                                          | Impacto                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Diseño                      | Un único `main.css` de 52 líneas, `system-ui`, sin componentes reutilizables, sin iconos, botones y formularios nativos                                                                                                   | Aspecto de prototipo y poca confianza para quien paga                |
| Navegación                  | Barra superior con 6 enlaces y 10 pestañas horizontales dentro del grupo                                                                                                                                                  | No escala, y en móvil hay que hacer scroll lateral entre pestañas    |
| Web pública                 | No existe. Un visitante anónimo va directo a `/login`; solo `/pricing` y `/s/:usuario` son públicas                                                                                                                       | No hay forma de captar clientes ni SEO, y faltan las páginas legales |
| Cuentas                     | Sin recuperación de contraseña, sin verificación de email, sin login social ni 2FA                                                                                                                                        | **Bloqueante**: un usuario que olvida la contraseña pierde el acceso |
| Experiencia del músico      | El inicio es "Mis agrupaciones" y no "qué tengo esta semana"                                                                                                                                                              | La acción más frecuente (confirmar asistencia) cuesta varios clics   |
| Calendario                  | Solo lista                                                                                                                                                                                                                | La especificación pide vista mes, semana y lista                     |
| Cumplimiento                | Sin exportación/borrado RGPD, sin auditoría, sin consentimientos ni CSP                                                                                                                                                   | Riesgo legal: se tratan IBAN y datos de menores                      |
| Idiomas                     | Solo español y con textos en el código                                                                                                                                                                                    | El mercado natural (ES, CA, GL, EU) exige i18n                       |
| Huecos de la especificación | Carpetas, votos y audio en repertorio; comentarios y reacciones; categorías de inventario; reglas de pago configurables; CSV de músicos; `/me/events`; métricas; PATCH/DELETE en v1; sociedad y preguntas fuera de v1/MCP | Funcionalidad por debajo de la de la competencia                     |
| Operación                   | No es repositorio git, no hay CI, el email depende de un webhook, el rate limit está en memoria y solo puede haber una instancia                                                                                          | Riesgo cada vez que se despliega                                     |

---

## 1. Qué hace la competencia (benchmark)

| Producto                                         | Enfoque                                                    | Qué conviene adoptar                                                                                                                                                 |
| ------------------------------------------------ | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Glissandoo** (referencia de la especificación) | Gestión integral con IA y sociedad musical                 | Web de marketing por módulos, calculador de precios, `/developers`, `llms.txt`, mapa de formaciones                                                                  |
| **Konzertmeister** (AT/DE)                       | Agenda y confirmaciones para sociedades musicales          | Confirmar con **un solo toque** desde la lista, importar al calendario personal, **eventos no publicados (borrador)**, roles flexibles, invitar a miembros inactivos |
| **Choir Genius**                                 | Todo en uno para coros grandes                             | **Pistas de ensayo (learning tracks)** y partituras **offline**, pase de lista **por voz o sección** y por QR, setlists                                              |
| **ChoirMate**                                    | Coros, modelo freemium                                     | Setlists, audio y PDF en un solo sitio, **práctica individual**                                                                                                      |
| **Chorus Connection**                            | Socios, comunicación, eventos y cobros                     | Comunicación segmentada y cuotas integradas                                                                                                                          |
| **Orchesi**                                      | Asociaciones musicales amateur (bandas, fanfarrias, coros) | Encaje con bandas de viento, el mismo segmento que Legato                                                                                                            |
| **Musicorum**                                    | Archivo de partituras                                      | Metadatos de archivo: **arreglista, editorial, plantilla, duración, ubicación física**                                                                               |
| **BandHelper**                                   | Bandas profesionales en directo                            | Setlists con duración, marcar "obras que necesitan más trabajo", modo escenario                                                                                      |

**Conclusión:** Legato ya iguala o supera a la mayoría en el backend. La diferencia está en el **pulido de la interfaz**, en la **experiencia móvil del músico** (confirmar, partituras y audio offline) y en la **confianza** que transmiten la web pública, los textos legales y la seguridad de las cuentas.

---

## 2. Principios de diseño y producto

1. **Mobile-first para el músico y desktop-first para el admin.** El músico necesita una pantalla de "Próximos" y confirmar en dos toques. El admin necesita tablas densas, filtros y acciones en lote.
2. **Un sistema de diseño en lugar de estilos sueltos.** Tokens, componentes base y estados vacío, de carga y de error en todas las vistas.
3. **Revelar las funciones poco a poco.** Una banda de 15 músicos no debería ver Sociedad, SEPA o Vacantes hasta que las active (módulos activables en Ajustes).
4. **Accesible y en varios idiomas desde el principio.** WCAG 2.2 AA y textos traducibles.
5. **Mantener la ligereza.** Añadir dependencias solo cuando ahorren semanas de trabajo, y medir el bundle.

---

## 3. Fases

### Fase 8: Cimientos (P0) · ~3 semanas

_Objetivo: poder lanzar sin vergüenza ni riesgo._

**8.1 Repositorio y CI (S, P0)**

- [x] `git init`, `.gitignore` (`data/`, `.output/`, `*.log`, `.env`) y primer commit.
- [x] GitHub Actions: `npm ci`, lint, `nuxt typecheck`, `npm run build` y `npm test` en cada push y PR.
- [x] ESLint (`@nuxt/eslint`) y Prettier. Tipos compartidos server/app (`shared/types/api.ts`) y sin `any` en la app. Pendiente: Dependabot.

**8.2 Cuentas (M, P0)**

- [ ] Recuperar contraseña con un token de un solo uso (caduca en 1 h) y un límite por IP y email.
- [ ] Verificación de email al registrarse, obligatoria antes de crear un grupo o recibir emails.
- [ ] Cambiar email y contraseña en `/account`; cerrar el resto de sesiones.
- [ ] (P1) Enlace mágico por email y login con Google y Apple.
- [ ] (P1) 2FA TOTP para admins con permiso `Payments` o `Society`, ya que manejan IBAN.

**8.3 Seguridad y cumplimiento mínimo (M, P0)**

- [x] Cabeceras CSP, `X-Frame-Options`/`frame-ancestors`, `Referrer-Policy` y `Permissions-Policy` en `server/middleware/security.ts`.
- [ ] Páginas legales: aviso legal, privacidad, cookies y términos (y DPA para quien contrata). Enlaces en el pie.
- [ ] Banner de cookies solo si se añade analítica no esencial (con analítica sin cookies, como Plausible o Umami, no hace falta).
- [ ] RGPD: exportar mis datos (JSON y ZIP), borrar la cuenta con anonimización (conservando el histórico de asistencia como "Exmiembro") y registrar consentimientos.
- [ ] **Tabla `audit_log`** (quién, qué, cuándo, antes y después) para pagos, sociedad, permisos y borrados. Vista para el propietario.
- [ ] Cifrar los IBAN en reposo (AES-GCM con clave en variable de entorno).

**8.4 Email real (S, P0)**

- [ ] Adaptador para Resend, Postmark o SES (o SMTP con `nodemailer`) además del webhook.
- [ ] Plantillas HTML con marca y versión en texto plano, `List-Unsubscribe` y preferencias por tipo de aviso.

---

### Fase 9: Sistema de diseño y estructura de la app (P0) · ~4 semanas

_Objetivo: que la app transmita calidad a primera vista._

**9.1 Identidad visual (S)**

- [ ] Logotipo propio (isotipo y logotipo), paleta, tipografía (por ejemplo **Inter** o **Geist** para la interfaz y una serif para los titulares de marketing, servidas localmente con `@nuxt/fonts`).
- [ ] Unificar el color de marca: ahora `theme-color` es `#6c5ce7` y `--brand` es `#7c3aed`.
- [ ] Iconos con `@nuxt/icon` (Lucide o Phosphor) y una ilustración ligera para los estados vacíos.

**9.2 Design tokens y componentes (L)**
Decisión: **componentes propios** (encaja con la filosofía de pocas dependencias) o **Nuxt UI v3 + Tailwind v4** (más rápido y accesible desde el principio). _Recomendación: Nuxt UI, porque ahorra el trabajo de accesibilidad de modales, menús y comboboxes._

- [ ] Tokens: color (claro y oscuro, con contraste AA), espaciado de 4 px, radios, sombras, escala tipográfica y animación (respetando `prefers-reduced-motion`).
- [ ] Componentes: `Button` (variantes y tamaños, estado de carga), `Input`, `Select`, `Combobox` (instrumentos), `DatePicker`, `Modal`/`Drawer`, `Toast`, `Tabs`, `Badge`, `Avatar`/`AvatarGroup`, `Card`, `DataTable` (ordenar, filtrar, seleccionar en lote, paginar con cursor), `EmptyState`, `Skeleton`, `ConfirmDialog`, `Stat`/`KpiCard`, `ProgressRing`.
- [ ] Modo oscuro con un selector manual (claro, oscuro o del sistema), no solo con media query.
- [ ] Página interna `/dev/ui` (o Histoire) como catálogo de componentes.

**9.3 Estructura de la aplicación (M)**

- [ ] **Sidebar** con secciones (Agenda, Músicos, Repertorio, Comunicación, Asistencia, Pagos, Inventario, Plano, Vacantes, Sociedad, Ajustes), selector de agrupación arriba y usuario, avisos y ayuda abajo.
- [ ] En móvil, **barra inferior** con 5 destinos (Inicio, Agenda, Partituras, Avisos, Más).
- [ ] Migas de pan y cabecera de página con título, acciones principales y acciones secundarias en un menú.
- [ ] **Paleta de comandos ⌘K / búsqueda global** (músicos, obras, eventos, socios y acciones como "Nuevo ensayo").
- [ ] **Módulos activables** por agrupación (Sociedad, Vacantes, Inventario, Pagos) para no saturar la interfaz.
- [ ] Separar `layouts/` en `default` (app), `marketing`, `auth` y `portal`.

**9.4 Refactorizar pantallas (L)**
Rehacer las 22 páginas actuales (unas 1 650 líneas) sobre los nuevos componentes, con estados de carga, vacío y error, validación en línea, toasts de confirmación y **deshacer** en las acciones destructivas.

**Criterios de aceptación:** Lighthouse ≥ 90 en Rendimiento, Accesibilidad y Buenas prácticas en `/`, `/groups/:id` y en un evento; 0 errores de axe-core en los e2e; ninguna página sin estado vacío diseñado.

---

### Fase 10: Web pública y captación (P0/P1) · ~3 semanas

_Objetivo: que alguien que no conoce Legato entienda el producto, confíe en él y se registre._

- [ ] **Landing `/`** para anónimos (los usuarios con sesión van a su panel): hero con captura o vídeo, prueba social, secciones alternas por módulo (3 ventajas y una captura cada una), "gratis hasta 20 músicos", FAQ y CTA.
- [ ] Páginas por segmento: **Bandas**, **Coros**, **Orquestas**, **Sociedades musicales** (SEPA, cuotas, portal del socio).
- [ ] `/pricing` rediseñada con slider de miembros, cambio mensual/anual, tabla comparativa y FAQ de facturación.
- [ ] `/developers`: API v1, MCP ("conecta Legato con Claude o ChatGPT"), referencia OpenAPI navegable (Scalar o Redoc) y **`/llms.txt` y `/llms-full.txt`**.
- [ ] Centro de ayuda y blog con `@nuxt/content` (guías: "cómo pasar lista con QR", "cómo generar una remesa SEPA"…).
- [ ] **SEO**: `useSeoMeta` por página, imágenes Open Graph generadas (`nuxt-og-image`), `sitemap.xml`, `robots.txt`, datos estructurados (`SoftwareApplication`, `FAQPage`) y `hreflang` cuando haya i18n.
- [ ] **Perfiles públicos de agrupación** (`/b/:usuario`, opcionales): próximos conciertos, foto y contacto. También sirven de SEO local y de directorio o mapa de formaciones.
- [ ] Analítica respetuosa con la privacidad (Plausible o Umami) y embudo registro → grupo creado → primer evento → primer músico invitado.
- [ ] Página de estado (`/status` o externa) y pie con enlaces legales y de contacto.

---

### Fase 11: Experiencia del músico y del director (P1) · ~4 semanas

_Objetivo: que se use cada semana, no solo que funcione._

**11.1 Inicio personal "Hoy"**

- [ ] Pantalla de inicio con los **próximos eventos de todas mis agrupaciones**, botones **Voy / No voy** en la propia tarjeta (con motivo en una hoja inferior), lo pendiente de responder destacado, pagos pendientes y último anuncio. Usa el endpoint `/me/events` que falta.
- [ ] Respuesta rápida desde el email y la notificación push (enlace firmado de un solo uso).

**11.2 Agenda**

- [ ] Vista **mes, semana y lista**, con filtros por tipo, temporada y sección y colores por tipo.
- [ ] **Eventos en borrador** (no publicados), como en Konzertmeister.
- [ ] Crear eventos en un asistente de pasos (datos → convocatoria → repertorio → preguntas → notificar) con vista previa de a quién se notifica.
- [ ] Duplicar un evento y editar "este, los siguientes o toda la serie".
- [ ] Botón "Añadir a Google, Apple u Outlook" además del feed iCal.

**11.3 Panel del director**

- [ ] KPIs: asistencia prevista frente a real del próximo evento, **cobertura por sección** ("faltan 2 trompetas"), respuestas pendientes con botón "recordar ahora", tendencia de asistencia por temporada.
- [ ] **Feed de actividad** ("Andrea se ha unido", "Nueva obra en el repertorio").
- [ ] Pase de lista optimizado para tablet: cuadrícula por sección, filtros por voz o instrumento y modo QR a pantalla completa.

**11.4 Partituras y práctica (diferenciador frente a Choir Genius y ChoirMate)**

- [ ] "Mis partituras" por concierto o setlist, **visor PDF in-app** (pdf.js) con modo nocturno y pasar página con un toque o con pedal Bluetooth.
- [ ] **Audio de referencia y pistas de ensayo** por obra y por voz, con reproductor de velocidad y bucle A-B, disponible offline.
- [ ] Descargar un concierto entero para tenerlo offline (PWA y nativa).

**11.5 Gamificación ligera**

- [ ] Insignias de asistencia (rachas, temporada completa) y ranking opcional, desactivable por agrupación.

---

### Fase 12: Completar la funcionalidad (P1) · ~5 semanas

Cierra los huecos entre lo construido y la especificación.

| Módulo         | Tarea                                                                                                                                                                                                                    | Esf. |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- |
| Repertorio     | Carpetas o programas con disponibilidad, **setlists** ordenados con duración total, votación y valoración, audio y vídeo, metadatos de archivo (arreglista, editorial, duración, ubicación física, nº de copias)         | L    |
| Comunicación   | Comentarios, reacciones con emoji, contador de vistas, anuncios por sección, adjuntos, programar envío                                                                                                                   | M    |
| Músicos        | **Importar CSV/Excel** con vista previa (reutilizando `?dryRun` de Sociedad), campos personalizados de miembro (`GroupMemberField`), acciones en lote, exportar                                                          | M    |
| Inventario     | Categorías con campos tipados (texto, número, fecha, selección, imágenes, documento), estados `onHold` y `retired`, fotos                                                                                                | M    |
| Pagos          | **Reglas de cobro configurables** (importe por ensayo o actuación, por rol, solo si asistió), presupuesto por evento, exportar a CSV o contabilidad                                                                      | M    |
| Sociedad       | Pago por Bizum o tarjeta (Stripe) en el portal del socio, recibos en PDF, renovación automática                                                                                                                          | M    |
| Plano          | Propuesta con IA real (LLM sobre los confirmados y las plantillas de colocación), plantillas reutilizables                                                                                                               | M    |
| API v1 / MCP   | `/me/events`, `/events/metrics`, `/members/{id}/events/metrics`, PATCH y DELETE de eventos y obras, `players`, `repertoire` del evento, carpetas, **sociedad y preguntas** en v1 y MCP, tests de contrato contra OpenAPI | L    |
| Notificaciones | Centro de preferencias (por tipo y canal), resumen diario o semanal por email                                                                                                                                            | S    |

---

### Fase 13: Internacionalización y accesibilidad (P1) · ~3 semanas

- [ ] `@nuxtjs/i18n`: extraer todos los textos. Idiomas en orden: **ES → CA → EN → GL → EU → FR/IT/PT**.
- [ ] Formatear fechas, divisas y números con `Intl`; zona horaria por usuario y por grupo.
- [ ] Emails, push y PDF traducidos según el idioma del destinatario.
- [ ] Auditoría WCAG 2.2 AA: foco visible, navegación por teclado completa (incluido el editor de plano), `aria-live` en toasts, contraste y objetivos táctiles de al menos 44 px.
- [ ] Tests automáticos con `@axe-core/playwright` en todas las rutas.

---

### Fase 14: Plataforma y escala (P1/P2) · ~4 semanas

_Las limitaciones actuales están documentadas en DEPLOY.md: una sola instancia, rate limit en memoria y SQLite en un archivo._

- [x] **Backups continuos** con Litestream (SQLite → S3/R2) en la imagen de producción; la CI restaura la réplica en cada PR. Cada mes, un workflow restaura la réplica real de producción y la verifica (integridad, tablas, frescura con un latido y muestra de archivos del bucket); plan de recuperación en DESPLIEGUE §8.2.
- [x] Ficheros (partituras y documentos) en **almacenamiento de objetos** (S3, R2 o MinIO) con URLs firmadas, migración de los que había en la BD y borrado en cascada. El audio llegará con el repertorio avanzado.
- [ ] Capa de datos que permita **migrar a PostgreSQL** cuando haga falta (más de 500 agrupaciones o varias instancias): migraciones versionadas y consultas aisladas por `group_id`.
- [x] Rate limit y cola de trabajos compartidos en la BD (tablas `rate_limits` y `job_leases`, y mensajes reclamados en las colas), sin Redis: funciona con SQLite y con Turso.
- [x] Observabilidad: Sentry o GlitchTip (servidor y navegador, sin datos personales), logs JSON con `requestId` y alertas de colas de email y push atascadas. Pendiente: métricas (OpenTelemetry).
- [ ] Rendimiento: presupuesto de bundle, carga diferida de módulos pesados (StageEditor, visor PDF), caché HTTP de recursos y paginación con cursor en todas las tablas.
- [ ] Entornos _staging_ y producción, despliegue con un clic y migraciones automáticas.

---

### Fase 15: Diferenciación (P2) · continua

- [ ] **Asistente IA dentro de la app**: "Crea los ensayos de los martes hasta junio para metales" o "¿Quién ha faltado más este trimestre?". Reutiliza las herramientas MCP ya existentes.
- [ ] Resúmenes automáticos: informe de temporada en PDF para la junta y para la memoria anual.
- [ ] Sincronización bidireccional con Google Calendar.
- [ ] Integración con **WhatsApp o Telegram** (avisos y confirmación), que es el canal real de muchas bandas.
- [ ] **Directorio y mapa** de formaciones y bolsa de músicos pública indexable.
- [ ] Venta de entradas sencilla para conciertos (Stripe) desde el perfil público.
- [ ] Publicar las apps nativas (Capacitor ya está preparado) en App Store y Google Play, con push FCM verificado en dispositivos reales.
- [ ] Multi-agrupación para federaciones (vista agregada de varias bandas).

---

## 4. Calendario orientativo

```
Mes 1   ████ F8 Cimientos ──────────┐
Mes 1-2      ████████ F9 Diseño y estructura
Mes 2-3              ██████ F10 Web pública      ← lanzamiento beta pública
Mes 3-4                    ████████ F11 Experiencia del músico/director
Mes 4-5                            ██████████ F12 Funcionalidad
Mes 5-6                                  ██████ F13 i18n/a11y (en paralelo desde F9)
Mes 6+                                        ████████ F14 Plataforma · F15 Diferenciación
```

Para el **lanzamiento público** bastan F8, F9, F10 y la parte 11.1–11.2 de F11. El resto puede llegar en iteraciones posteriores.

## 5. Métricas de "profesional"

| Dimensión   | Objetivo                                                                                                                                  |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Rendimiento | LCP < 2,5 s en 4G, INP < 200 ms, CLS < 0,1, JS inicial < 200 KB gzip                                                                      |
| Calidad     | Lighthouse ≥ 90 (×4), 0 errores de axe, CI en verde obligatorio, tests de contrato de la API                                              |
| Producto    | Confirmar asistencia en ≤ 2 toques; crear un evento recurrente en < 60 s; _time-to-value_ (registro → primer evento con músicos) < 10 min |
| Fiabilidad  | Disponibilidad ≥ 99,9 %, backup cada hora con restauración probada mensualmente, RPO < 1 h                                                |
| Negocio     | Conversión landing → registro, % de grupos activos semanales, conversión a plan de pago al superar 20 miembros                            |

## 6. Decisiones abiertas

1. **Librería de UI**: Nuxt UI + Tailwind (más rápido) o componentes propios (más ligero). Se recomienda Nuxt UI.
2. **Base de datos**: ~~seguir con SQLite + Litestream o migrar ya a Postgres~~. **Decidido (dic. 2026):** producción en un VPS con Docker, SQLite y Litestream hacia R2/S3; la demo sigue en Vercel con Turso. La capa se mantiene preparada para migrar.
3. **Marca**: nombre, dominio y registro de "Legato". Es un nombre muy genérico, así que conviene comprobar que esté disponible. Hay que evitar cualquier parecido visual o textual con Glissandoo.
4. **Analítica**: Plausible o Umami (sin cookies) frente a otra con banner.
5. **App nativa**: publicar ya con Capacitor o esperar a que la PWA cubra los casos (push en iOS 16.4+).
