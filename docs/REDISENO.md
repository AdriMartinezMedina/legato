# Rediseño de la interfaz

Análisis del estado actual y plan del rediseño completo de Legato en escritorio (1440 px), tablet (834 px) y móvil
(390 px), en modo claro y oscuro y con las vistas de cada rol (administración, músico y socio).

Las capturas de partida están en [`docs/screenshots/before/`](./screenshots/before/) y las del resultado en
[`docs/screenshots/after/`](./screenshots/after/). Las genera `node scripts/screenshots.mjs --webp --full` contra un
servidor con los datos de ejemplo (`npm run seed`); los nombres son `<vista>-<viewport>-<esquema>.webp`.

## 1. Inventario

### Páginas

| Ruta                            | Archivo                            | Rol que la ve                   | Contenido                                                           |
| ------------------------------- | ---------------------------------- | ------------------------------- | ------------------------------------------------------------------- |
| `/login`, `/register`           | `pages/login.vue`, `register.vue`  | Anónimo                         | Formularios de acceso; aviso de demo                                |
| `/pricing`                      | `pages/pricing.vue`                | Todos                           | Calculadora de precio por número de miembros y tramos               |
| `/s/[username]`                 | `pages/s/[username].vue`           | Anónimo                         | Alta pública de socio de una sociedad musical                       |
| `/oauth/authorize`              | `pages/oauth/authorize.vue`        | Con sesión                      | Consentimiento OAuth para asistentes de IA (MCP)                    |
| `/`                             | `pages/index.vue`                  | Con sesión                      | Mis agrupaciones, crear agrupación, unirse con código               |
| `/welcome`                      | `pages/welcome.vue`                | Administración                  | Guía de primeros pasos con progreso                                 |
| `/account`                      | `pages/account.vue`                | Con sesión                      | Avisos, push, iCal, claves de API y apps conectadas                 |
| `/notifications`                | `pages/notifications.vue`          | Con sesión                      | Bandeja de avisos                                                   |
| `/offers`                       | `pages/offers.vue`                 | Con sesión                      | Bolsa de músicos: vacantes abiertas y postulación                   |
| `/portal`                       | `pages/portal.vue`                 | Socio                           | Mi sociedad: estado, cuotas, junta, documentos, comunicados         |
| `/groups/[id]`                  | `pages/groups/[id].vue`            | Miembros                        | Layout del grupo: cabecera, pestañas, aviso de guía                 |
| `/groups/[id]` (inicio)         | `groups/[id]/index.vue`            | Admin (crea) · músico (RSVP)    | Ensayos y actuaciones, formulario de evento, RSVP rápido            |
| `/groups/[id]/events/[eventId]` | `groups/[id]/events/[eventId].vue` | Admin · músico                  | Convocados, pase de lista, plano, RSVP y preguntas, check-in QR/geo |
| `/groups/[id]/members`          | `groups/[id]/members.vue`          | Admin (gestiona) · músico       | Músicos, alta sin cuenta, roles y permisos                          |
| `/groups/[id]/repertoire`       | `groups/[id]/repertoire.vue`       | Admin (sube) · músico           | Obras y partituras por instrumento (clasificación con IA)           |
| `/groups/[id]/payments`         | `groups/[id]/payments.vue`         | Admin con permiso · músico      | Balance, alta de pago, listado                                      |
| `/groups/[id]/billing`          | `groups/[id]/billing.vue`          | Propietario                     | Plan, suscripción (Stripe) y referidos                              |
| `/groups/[id]/communications`   | `groups/[id]/communications.vue`   | Admin (publica) · músico (vota) | Anuncios y encuestas                                                |
| `/groups/[id]/inventory`        | `groups/[id]/inventory.vue`        | Admin (asigna) · músico         | Material y asignaciones                                             |
| `/groups/[id]/offers`           | `groups/[id]/offers.vue`           | Admin                           | Vacantes del grupo y candidatos                                     |
| `/groups/[id]/society`          | `groups/[id]/society.vue`          | Admin con permiso de sociedad   | Socios, cuotas, cobros y remesas SEPA, junta, documentos, ajustes   |
| `/groups/[id]/stats`            | `groups/[id]/stats.vue`            | Miembros                        | Asistencia por temporada o fechas, por músico y motivos             |

### Componentes y patrones

Solo hay **un componente** (`StageEditor`, el plano de escenario) y el layout está en `app.vue`. Todo lo demás se
repite dentro de cada página; candidatos a componente:

| Patrón repetido                                          | Dónde aparece                                    | Componente propuesto              |
| -------------------------------------------------------- | ------------------------------------------------ | --------------------------------- |
| Título de sección + acción principal a la derecha        | inicio, comunicación, notificaciones, vacantes   | `PageHeader`                      |
| Fila de lista con título, metadatos y acciones           | eventos, músicos, repertorio, inventario, claves | `ListRow` (CSS `.row-item`)       |
| Tabla que en móvil desborda (`overflow-x`)               | evento, pagos, estadísticas, sociedad, portal    | `DataTable` (tarjetas en móvil)   |
| Tarjeta de cifra (balance, % asistencia)                 | pagos, estadísticas                              | `StatCard`                        |
| Estado con texto en inglés (`active`, `pending`, `paid`) | sociedad, pagos, portal, inventario, vacantes    | `StatusBadge` (traduce y colorea) |
| Conmutador Voy / No voy                                  | inicio, evento                                   | `RsvpToggle`                      |
| Formulario desplegable con «Nuevo»                       | inicio, comunicación, vacantes, sociedad         | `FormPanel` / hoja inferior       |
| Estado vacío en texto gris                               | todas                                            | `EmptyState`                      |
| Pestañas (enlaces o botones)                             | grupo, sociedad                                  | `TabNav`                          |
| Avatar con iniciales y color por instrumento             | plano de escenario (solo ahí)                    | `Avatar`                          |

## 2. Tokens actuales

Todo está en `app/assets/css/main.css` (258 líneas), sin escala de espaciado ni tipográfica.

| Token           | Claro                                                                                   | Oscuro    | Observaciones                                                         |
| --------------- | --------------------------------------------------------------------------------------- | --------- | --------------------------------------------------------------------- |
| `--bg`          | `#f6f4ef`                                                                               | `#14151a` |                                                                       |
| `--fg`          | `#1f2430`                                                                               | `#ececf1` |                                                                       |
| `--muted`       | `#6b7280`                                                                               | `#9ca3af` |                                                                       |
| `--brand`       | `#7c3aed`                                                                               | (igual)   | En oscuro, los enlaces violeta sobre `#14151a` dan ≈ 3,2:1: **no AA** |
| `--card`        | `#fff`                                                                                  | `#1d1f27` |                                                                       |
| `--line`        | `#e5e1d8`                                                                               | `#2d303b` |                                                                       |
| `--red`         | `#dc2626`                                                                               | (igual)   |                                                                       |
| Tipografía      | `system-ui`                                                                             |           | Sin escala: `h1` del navegador, `0.875rem` para el texto secundario   |
| Radios          | 6 px (controles), 8 px (filas), 10 px (tarjetas), 99 px (insignias)                     |           |                                                                       |
| Sombras         | Ninguna                                                                                 |           | Todo se separa con bordes de 1 px                                     |
| PWA / Capacitor | `theme_color` y splash `#6c5ce7`                                                        |           | No coincide con `--brand` (`#7c3aed`)                                 |
| Colores fijos   | `#e8e8f0`, `#2e9e5b`, `#ccc` en `welcome.vue`; `hsl()` por instrumento en `StageEditor` |           | Fuera de los tokens; no cambian en oscuro                             |

## 3. Problemas detectados

### Globales

1. **Navegación plana y sin jerarquía.** La barra superior mezcla siete enlaces de igual peso (Primeros pasos, Precios,
   Bolsa, Mi sociedad, Avisos, Cuenta, Salir) y el nombre del usuario. Nada indica la página activa.
2. **El grupo no tiene identidad.** Cabecera con nombre, estilo y código de invitación suelto; diez pestañas de texto
   que en móvil se cortan sin indicar que hay más.
3. **Todo es una lista de bordes.** Tarjetas, filas y formularios usan el mismo borde de 1 px y el mismo blanco: no
   hay jerarquía contenedor → tarjeta → fila, ni cifras destacadas.
4. **Formularios siempre abiertos y sin estructura.** Alta de socio, CSV, cuotas, remesas, temporadas: campos en
   línea sin etiqueta visible (solo `placeholder`), que se pierden al escribir y no cumplen AA.
5. **Datos sin formatear.** Estados en inglés (`active`, `pending`, `paid`, `settled`), fechas ISO o con segundos
   (`4/11/2026, 18:00:00`), importes como `-120 EUR`, resumen de RSVP como `✓ 0 ✗ 0 ? 14`.
6. **Emojis como iconos** (🎶 📅 🎼 📍 ✔) que dependen del sistema y no tienen texto alternativo coherente.
7. **Contraste.** Enlaces y pestañas `#7c3aed` sobre fondo oscuro ≈ 3,2:1; `.muted` de 14 px en oscuro justo en el
   límite; la insignia gris `.badge` sobre `--line` en oscuro queda casi invisible.
8. **Diálogos del navegador** (`prompt`, `confirm`, `alert`) para el motivo de ausencia, cancelar un evento, borrar
   socios o temporadas: no se pueden estilar y en la app de Capacitor se ven fuera de lugar.
9. **Sin estados de carga ni error**; los vacíos son una línea gris.

### Escritorio (1440 px)

- Contenedor de 960 px: en pantallas grandes, dos tercios vacíos; tablas de sociedad y estadísticas apretadas.
- Inicio del grupo: diez filas idénticas con «Voy / No voy» repetidos; no se distingue la próxima cita ni el tipo
  (ensayo/actuación) salvo por una insignia gris. No hay vista de calendario aunque la pestaña se llame «Calendario».
- Evento (admin): tabla de 14 filas con dos botones por fila, el plano de escenario con once botones en dos filas y,
  debajo, «Mi respuesta» y el check-in: tres tareas distintas apiladas sin orden.
- Mis agrupaciones: una tarjeta y dos formularios a la vista permanentemente; la tarea frecuente (entrar en el
  grupo) pesa lo mismo que la rara (crear uno).

### Tablet (834 px)

- La barra superior se parte en dos líneas («Primeros / pasos», «Mi / sociedad»).
- La pestaña «Plan» queda cortada en el borde derecho.
- Sociedad: la tabla de socios rompe las celdas en dos líneas («Al / corriente», «Socio / mensual») y las acciones
  Activar/Borrar se apilan.
- La casilla «Solo morosos» aparece encima de su texto.

### Móvil (390 px)

- La barra superior ocupa 210 px en tres líneas antes de cualquier contenido.
- Inicio del grupo: el primer evento empieza a 1000 px (barra, cabecera, código, pestañas, aviso de guía, título y
  botón). Los títulos de evento se parten palabra a palabra para dejar sitio a «Voy / No voy».
- Tablas con scroll horizontal interno (evento, pagos, sociedad, estadísticas): las columnas de acción quedan fuera.
- El plano de escenario cabe, pero sus controles ocupan media pantalla.
- Objetivos táctiles: los botones miden 40 px (2,5 rem); las insignias-enlace («Responder») y los enlaces de texto
  («Ocultar», «Eliminar») quedan por debajo de 44 px.

### Modo oscuro

- Funciona por `prefers-color-scheme`, pero la marca violeta no se ajusta: botones primarios correctos, enlaces y
  pestañas sin contraste suficiente.
- `welcome.vue` usa grises fijos (`#e8e8f0`) que en oscuro se ven como manchas claras.

## 4. Restricciones que se mantienen

- **Español** en toda la interfaz; no se introduce i18n en este cambio.
- **PWA** (manifiesto, service worker, iconos) y **apps Capacitor** (`mobile/`): `viewport-fit=cover` y _safe areas_;
  `theme_color`, splash y barra de estado se alinean con la nueva marca.
- **Accesibilidad WCAG 2.1 AA**: contraste, foco visible, etiquetas reales en todos los campos, objetivos de 44 px.
- **Sin librerías de UI nuevas**: CSS propio con variables. Única dependencia nueva: `@axe-core/playwright` (solo
  desarrollo) para la auditoría. Las fuentes se sirven desde `public/` (sin peticiones a terceros).
- **Rendimiento en móviles modestos**: sin animaciones costosas ni JS de presentación; CSS < 30 kB.
- **Sin cambios** de lógica de negocio, API (`server/`), API pública/OpenAPI, MCP, base de datos ni rutas.
- Los `data-testid` y los nombres accesibles que usan los tests se conservan.

## 5. Diseño

### Design system

[**Legato**](https://claude.ai/artifact/9upqdwbG6SoDBcZaNKTsHU) (artefacto Design System): brand book, tokens de color
claro/oscuro, tipografía (Fraunces para títulos y cifras, Inter para el resto, servidas desde `public/fonts`),
espaciado, radios, sombras, tamaños de control y componentes base (`Button`, `Badge`, `Field`, `DateTile`,
`RsvpToggle`, `EventRow`, `StatCard`, `Avatar`, `Navigation`, `Sheet`). Concepto: **papel pautado** — papel cálido,
tinta, líneas finas; violeta (`brand`) para la marca y los ensayos, latón (`brass`) para las actuaciones, verde y rojo
solo para estados. Todos los pares de texto cumplen AA en ambos temas (comprobado con script).

### Diseños por página

Cinco canvas de Claude Design generados en paralelo con el mismo brief y el mismo design system, cada página en
escritorio 1440, tablet 834 y móvil 390, más variantes por rol, diálogos, estados y una artboard en oscuro por canvas.

| Página / pieza                   | Diseño (canvas)                                                                                                                              | Componentes afectados                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `/login`, `/register`            | [Públicas, acceso y cuenta](https://claude.ai/artifact/PnzvvyDEP65P2qRUFboKga) · Entrar, Registro                                            | `layouts/auth` (nuevo, dos paneles), `StaffMotif` (nuevo), `Field`, `Alert`                       |
| `/pricing`                       | [Públicas, acceso y cuenta](https://claude.ai/artifact/PnzvvyDEP65P2qRUFboKga) · Precios                                                     | `pages/pricing.vue`, `NumberStepper`, `PublicTopBar`                                              |
| `/s/[username]`                  | [Públicas, acceso y cuenta](https://claude.ai/artifact/PnzvvyDEP65P2qRUFboKga) · Alta de socio                                               | `pages/s/[username].vue`, `RadioCard` (nuevo)                                                     |
| `/oauth/authorize`               | [Públicas, acceso y cuenta](https://claude.ai/artifact/PnzvvyDEP65P2qRUFboKga) · OAuth                                                       | `pages/oauth/authorize.vue`, `RadioCard`                                                          |
| `/` Mis agrupaciones             | [Públicas, acceso y cuenta](https://claude.ai/artifact/PnzvvyDEP65P2qRUFboKga) · Agrupaciones (+ crear, unirme, vacío, cargando, oscuro)     | `pages/index.vue`, `GroupCard`, `AppDialog`, `Fab`, `EmptyState`                                  |
| `/welcome`                       | [Públicas, acceso y cuenta](https://claude.ai/artifact/PnzvvyDEP65P2qRUFboKga) · Bienvenida                                                  | `pages/welcome.vue`, `utils/onboarding.ts` (iconos en lugar de emojis)                            |
| `/account`                       | [Públicas, acceso y cuenta](https://claude.ai/artifact/PnzvvyDEP65P2qRUFboKga) · Cuenta (+ revocar, sin push)                                | `pages/account.vue`, `SettingsSection`, `CopyField`                                               |
| `/notifications`                 | [Públicas, acceso y cuenta](https://claude.ai/artifact/PnzvvyDEP65P2qRUFboKga) · Avisos (+ vacío, error)                                     | `pages/notifications.vue`                                                                         |
| Layout y navegación              | [Agenda y asistencia](https://claude.ai/artifact/CSLkrCRZWPNZbGrx2pRSbc) · Estructura (lateral, barra superior, barra inferior, cajón «Más») | `app.vue`, `AppSidebar`, `AppTopbar`, `AppBottomNav`, `AppIcon` (nuevos), `pages/groups/[id].vue` |
| `/groups/[id]` Agenda            | [Agenda y asistencia](https://claude.ai/artifact/CSLkrCRZWPNZbGrx2pRSbc) · Agenda (admin, músico, oscuro, vacío/cargando/error)              | `groups/[id]/index.vue`, `DateTile`, `RsvpToggle`, `AttendanceBar`, `StatusBadge`                 |
| Nuevo evento, «No voy», cancelar | [Agenda y asistencia](https://claude.ai/artifact/CSLkrCRZWPNZbGrx2pRSbc) · Nuevo evento, No voy, Cancelar                                    | `EventForm` en `AppDialog`, `ConfirmDialog` (sustituyen a `prompt`/`confirm`)                     |
| `/groups/[id]/events/[eventId]`  | [Agenda y asistencia](https://claude.ai/artifact/CSLkrCRZWPNZbGrx2pRSbc) · Detalle (admin, músico, respuestas)                               | `events/[eventId].vue`, `RsvpToggle`, `Avatar`, pestañas                                          |
| Plano de colocación              | [Repertorio y escenario](https://claude.ai/artifact/D6wyReJtz3JunP1szAPgHe) · Plano (escenario, pasacalle, eliminar)                         | `components/StageEditor.vue`                                                                      |
| `/groups/[id]/repertoire`        | [Repertorio y escenario](https://claude.ai/artifact/D6wyReJtz3JunP1szAPgHe) · Repertorio (admin, músico, oscuro, estados)                    | `groups/[id]/repertoire.vue`, `AppDialog`                                                         |
| `/groups/[id]/payments`          | [Pagos, plan y sociedad](https://claude.ai/artifact/8XV4GJ6EE73fwiJb8iLMYn) · Pagos (admin, músico)                                          | `groups/[id]/payments.vue`, `StatCard`, `StatusBadge`                                             |
| `/groups/[id]/billing`           | [Pagos, plan y sociedad](https://claude.ai/artifact/8XV4GJ6EE73fwiJb8iLMYn) · Plan                                                           | `groups/[id]/billing.vue`                                                                         |
| `/groups/[id]/society`           | [Pagos, plan y sociedad](https://claude.ai/artifact/8XV4GJ6EE73fwiJb8iLMYn) · Sociedad (5 pestañas, oscuro, diálogos)                        | `groups/[id]/society.vue`, `AppDialog`, `ConfirmDialog`                                           |
| `/portal`                        | [Pagos, plan y sociedad](https://claude.ai/artifact/8XV4GJ6EE73fwiJb8iLMYn) · Mi sociedad                                                    | `pages/portal.vue`                                                                                |
| `/groups/[id]/members`           | [Comunidad](https://claude.ai/artifact/EJK5qjgKpdu3pEdZsnNY5z) · Músicos (admin, músico, permisos, oscuro)                                   | `groups/[id]/members.vue`, `Avatar`                                                               |
| `/groups/[id]/communications`    | [Comunidad](https://claude.ai/artifact/EJK5qjgKpdu3pEdZsnNY5z) · Comunicación                                                                | `groups/[id]/communications.vue`                                                                  |
| `/groups/[id]/offers`            | [Comunidad](https://claude.ai/artifact/EJK5qjgKpdu3pEdZsnNY5z) · Vacantes                                                                    | `groups/[id]/offers.vue`                                                                          |
| `/offers` Bolsa                  | [Comunidad](https://claude.ai/artifact/EJK5qjgKpdu3pEdZsnNY5z) · Bolsa                                                                       | `pages/offers.vue`                                                                                |
| `/groups/[id]/stats`             | [Comunidad](https://claude.ai/artifact/EJK5qjgKpdu3pEdZsnNY5z) · Estadísticas                                                                | `groups/[id]/stats.vue`, `StatCard`                                                               |
| `/groups/[id]/inventory`         | [Comunidad](https://claude.ai/artifact/EJK5qjgKpdu3pEdZsnNY5z) · Inventario                                                                  | `groups/[id]/inventory.vue`                                                                       |

### Revisión de coherencia

Al poner los cinco canvas juntos aparecieron diferencias que se unificaron (y se iteraron en los canvas):

1. **Color de los músicos.** Tres propuestas distintas (12 tonos por hash, tokens por sección, tonos por familia).
   Queda uno: **color por familia de instrumento** (`section` de `/api/instruments`), relleno fijo en ambos temas con
   texto blanco ≥ 5,3:1 — Madera `#1f7a4a`, Metal `#8a5300`, Percusión `#4a31b5`, Cuerda `#8e2c55`, Voz `#1f5a85`,
   Dirección y sin instrumento `#5f5a66`. Lo usan avatares, plano de escenario y su exportación PNG.
2. **Barra superior en tablet/móvil:** dentro de una agrupación, su avatar y nombre; la sección va en la cabecera de
   página. Fuera, marca y sección.
3. **Acciones de fila en móvil:** botones visibles si son una o dos; menú con hoja solo a partir de tres.
4. **Botón flotante** para «crear» en móvil (nuevo evento, añadir obra, músico, material, pago, vacante, publicar).
5. **Estados traducidos** en un único mapa (`utils/labels.ts`) y **nombres de instrumento** legibles con tilde.
6. **Sin cambios de comportamiento:** se descartan las propuestas que lo cambiaban (ocultar los botones de pago con
   plan activo, la fecha de respuesta en el resumen de «Mi respuesta», corregir el instrumento de una partitura) y los
   atajos de motivo. Copiar al portapapeles sí se añade (solo cliente).

## 6. Implementación y verificación

Rama `feature/rediseno-ui`, en este orden: tokens y tema → componentes compartidos y navegación → páginas → pruebas.

### Qué se ha implementado

- **Tema** (`app/assets/css/main.css`): tokens del design system en claro y oscuro (`prefers-color-scheme`), Inter y
  Fraunces en `public/fonts` (OFL, ~85 KB, `font-display: swap` y precarga de Inter), clases base (`.btn`, `.badge`,
  `.card`, `.field`, `.seg`, `.tabs`, `.date-tile`, `.event-row`, `.stat`, `.avatar`, `.rows`, `.rtable`, `.dlg`…).
  Color de marca `#5b3fd1` unificado en `theme-color`, manifest, Capacitor, splash e iconos (regenerados).
- **Navegación**: barra lateral (≥ 1024 px), barra superior con avisos y menú, barra inferior de 5 destinos dentro de
  una agrupación y cajón «Más» (`AppSidebar`, `AppBottomNav`, `NavDrawer`). Safe areas en todas las barras.
- **Componentes**: `AppDialog` (`<dialog>` nativo; hoja inferior en móvil), `UiHost` + `useUi()` (confirmaciones,
  motivo de ausencia y avisos emergentes: ya no hay `alert`/`confirm`/`prompt`), `PageHeader`, `StatusBadge`,
  `DateTile`, `RsvpToggle`, `MemberAvatar`, `StatCard`, `EmptyState`, `CopyField`, `ScoreList`, `PaymentFields`,
  `OfferApplications`, `AuthLayout`, `AppIcon`, `BrandMark`; `utils/labels.ts` (estados, instrumentos, familias,
  fechas, importes) y `useCurrentGroup()`/`useIsDesktop()`.
- **Páginas**: todas las del alcance. Tablas reales en ≥ 640 px y tarjetas en móvil (`.rtable` + `data-label`); la
  tabla de respuestas a preguntas, que puede tener muchas columnas, usa desplazamiento interno accesible
  (`tabindex="0"` y `aria-label`).

### Verificación

- `npm run lint`: 0 errores (los avisos son `no-explicit-any`, como antes).
- `npm run build` y `npm test`: en verde, incluida la nueva `tests/e2e-a11y.test.mjs` (axe-core, WCAG 2.1 A/AA,
  todas las páginas y los diálogos principales, claro/oscuro, escritorio/móvil: 0 violaciones graves o críticas).
- `tests/e2e-responsive.test.mjs` (5 dispositivos, sin desbordes ni objetivos táctiles < 36 px) en verde; el test del
  plano abre antes su pestaña «Plano» (mismo comprobante: cabe en el móvil y se coloca tocando).
- `mobile/`: `npm run assets` y `npm run sync` correctos (iconos y splash con la nueva marca).

### Antes y después

Capturas completas en `docs/screenshots/before/` y `docs/screenshots/after/` (`<vista>-<desktop|tablet|mobile>-<light|dark>.webp`).

| Vista               | Antes                                                  | Después                                               |
| ------------------- | ------------------------------------------------------ | ----------------------------------------------------- |
| Agenda (escritorio) | ![](screenshots/before/group-home-desktop-light.webp)  | ![](screenshots/after/group-home-desktop-light.webp)  |
| Agenda (móvil)      | ![](screenshots/before/group-home-mobile-light.webp)   | ![](screenshots/after/group-home-mobile-light.webp)   |
| Evento (escritorio) | ![](screenshots/before/event-admin-desktop-light.webp) | ![](screenshots/after/event-admin-desktop-light.webp) |
| Músicos (tablet)    | ![](screenshots/before/members-tablet-light.webp)      | ![](screenshots/after/members-tablet-light.webp)      |
| Sociedad (oscuro)   | ![](screenshots/before/society-desktop-dark.webp)      | ![](screenshots/after/society-desktop-dark.webp)      |
| Entrar (escritorio) | ![](screenshots/before/login-desktop-light.webp)       | ![](screenshots/after/login-desktop-light.webp)       |

### Desviaciones respecto a los diseños

- **Plano en móvil**: «Exportar PNG» e «Imprimir / PDF» son botones pequeños visibles en vez de un menú «…» (son dos
  acciones; regla 3 de coherencia).
- **Repertorio en tablet**: las partituras se abren en hoja a pantalla completa, igual que en móvil; el panel lateral
  queda para escritorio (≥ 1024 px), donde cabe junto a la tabla.
- **Cabecera de agrupación** (nombre, estilo y código de invitación) solo en Agenda en tablet y escritorio; en móvil el
  código está en el cajón «Más» y, para administración, en «Invitar» de Músicos.
- Los estados de carga se ven en las partes que cargan en el cliente (partituras, candidatos); el resto de páginas se
  renderiza en el servidor y no tiene un estado de carga visible.
