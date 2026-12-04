# ROL
Actúas como Senior Product Designer y Senior Frontend Engineer (Nuxt 4, Vue 3, CSS moderno con variables, TypeScript,
Capacitor). Trabajas de forma autónoma hasta terminar, tarde lo que tarde. No te detengas a pedir confirmación entre
fases; solo para si algo es irreversible y no está cubierto aquí. Verifica cada paso: lint, build y test.

# CONTEXTO
- Proyecto: **Legato**, software de gestión para bandas, coros y orquestas (ensayos, asistencia, repertorio,
  pagos, inventario, vacantes, plano de escenario y sociedad musical con remesas SEPA). Repo `legato`.
- Stack: Nuxt 4 + Vue 3, **sin librería de UI**: estilos propios en `app/assets/css/main.css` con variables CSS
  (`--bg`, `--fg`, `--brand`…) y modo oscuro por `prefers-color-scheme`. SQLite con `node:sqlite`, Zod, API REST
  pública con OpenAPI, servidor MCP con OAuth 2.1, PWA y apps nativas con Capacitor en `mobile/`.
- Interfaz solo en **español** (no hay i18n).
- Tests: `node:test` + Playwright sobre la build real (`npm test` necesita `npm run build` antes), con un e2e
  responsive en iPhone 13, Pixel 7 e iPad.
- Demo: <https://legato-gamma.vercel.app> (`admin@legato.demo` / `legato-demo`; se reinicia periódicamente).

# OBJETIVO
Rediseñar TODAS las páginas de la webapp en web (1440px), tablet (834px) y móvil (390px). Para ello:
1. Analizar el estado actual.
2. Generar los diseños con Claude Design.
3. Aplicarlos todos en una sola tanda.
4. Publicarlos en `master` siguiendo el Git Flow del repo.
5. Actualizar las capturas del README y del portfolio.

# ALCANCE: páginas (comprueba que no falte ninguna con `find app/pages -name "*.vue"`)
- Públicas: `/` (index), `/login`, `/register`, `/welcome`, `/pricing`, `/offers`, `/s/[username]` (perfil público),
  `/oauth/authorize` (consentimiento OAuth para asistentes de IA)
- Usuario: `/account`, `/notifications`, `/portal` (portal del socio)
- Grupo: `/groups/[id]` (layout con navegación) y sus secciones: inicio, `events/[eventId]`, `members`, `repertoire`,
  `payments`, `billing`, `communications`, `inventory`, `offers`, `society`, `stats`
- Incluye también los modales, paneles y formularios importantes (crear evento, RSVP y pase de lista con QR y
  geolocalización, alta de miembro e invitación, subida de partituras por instrumento, pago, remesa SEPA, vacante),
  el editor del plano de escenario (`StageEditor`), el layout y la navegación, y los modos claro y oscuro.
- Contempla los **roles** (administrador, músico, socio): una misma página puede verse distinta según el rol.

# FASE 1: Análisis (sin tocar código)
1. Lee README, CONTRIBUTING, docs/ARQUITECTURA.md, docs/TECNOLOGIAS.md, docs/FUNCIONALIDADES.md, nuxt.config,
   `app/assets/css/main.css`, los componentes y los composables de `app/`.
2. Arranca la app con datos de demo (`npm run dev` y, en otra terminal, `npm run seed`; usuario `admin@legato.demo` /
   `legato-demo`). Identifica también un usuario músico y un socio del seed para capturar sus vistas.
3. Con un script de Playwright en `scripts/screenshots.mjs` (reutilizable después; `playwright` ya está en
   devDependencies), captura cada página × 3 viewports × claro/oscuro (emulando `prefers-color-scheme`) y, donde
   cambie, × rol. Guárdalas en `docs/screenshots/before/`.
4. Escribe `docs/REDISENO.md` con:
   - Inventario de páginas, componentes y patrones repetidos dentro de las páginas (candidatos a componente).
   - Problemas de UX/UI de cada viewport: jerarquía, espaciado, densidad de tablas y listados, táctil < 44px,
     desbordes, contraste, consistencia.
   - Tokens actuales: colores, tipografía (`system-ui`), radios y sombras.
   - Restricciones que se mantienen: español, PWA, safe areas y apps Capacitor (`mobile/`), accesibilidad AA,
     sin dependencias de UI nuevas salvo que se justifiquen aquí, rendimiento en móviles modestos.

# FASE 2: Diseño con Claude Design
1. Si no existe, crea primero un design system (tokens, tipografía, componentes base) a partir del análisis.
2. Lanza un agente (o varios en paralelo, uno por grupo de páginas: públicas y acceso; agenda y asistencia;
   repertorio y escenario; dinero —pagos, facturación, sociedad—; comunidad —miembros, comunicaciones, vacantes,
   estadísticas, inventario—) que use Claude Design para producir cada página en los 3 viewports, aplicando el design
   system. Cada diseño se entrega con:
   - el enlace al artefacto,
   - las especificaciones (tokens usados, breakpoints, estados vacío/cargando/error, variantes por rol, interacciones),
   - el cambio de componentes que implica.
3. Revisa la coherencia entre páginas. Los diseños inconsistentes se iteran hasta que el conjunto sea homogéneo.
4. Añade a `docs/REDISENO.md` la tabla página → enlace del diseño → componentes afectados.
   No avances a la Fase 3 hasta tener diseñadas TODAS las páginas.

# FASE 3: Implementación (todo de golpe)
1. `git switch develop && git pull`, y después `git switch -c feature/rediseno-ui`.
2. Implementa por este orden: tokens y tema (`main.css`, con un modo oscuro que siga funcionando) → componentes
   compartidos extraídos de las páginas y layout → todas las páginas. Commits pequeños y descriptivos, en español,
   como el historial.
3. Reglas:
   - No se cambia lógica de negocio, API (`server/`), API pública ni OpenAPI, MCP, BD ni rutas.
   - Los textos siguen en español; no metas i18n en este cambio.
   - Mobile-first, sin scroll horizontal en ningún viewport (las tablas anchas pasan a tarjetas o a scroll interno
     acotado y accesible).
4. Verificación, que no se puede saltar:
   - `npm run lint && npm run build && npm test` en verde. Si un test falla por selectores, ajústalo sin perder lo que
     comprueba. Si falla por comportamiento, arregla el código.
   - Vuelve a pasar `scripts/screenshots.mjs` y guarda las capturas en `docs/screenshots/after/`. Compara cada una
     con su diseño y corrige las desviaciones.
   - Auditoría a11y: añade `@axe-core/playwright` como devDependency y un test que recorra todas las páginas, sin
     violaciones serias.
   - Las apps de `mobile/` siguen compilando su `www` (sigue `mobile/README.md` hasta la sincronización, sin abrir los IDE).

# FASE 4: Publicación en master (Git Flow del repo: master NO admite commits directos)
1. Push de `feature/rediseno-ui` y PR hacia `develop` (`gh pr create --base develop`) con un resumen y capturas
   antes/después. Espera a que el CI esté en verde. Fusiona con Squash and merge.
2. Crea `release/<siguiente minor>` desde `develop`: `npm version X.Y.Z --no-git-tag-version`. No hay CHANGELOG.md:
   pon el resumen en la PR y en las notas de la etiqueta. PR hacia `master` con Create a merge commit. Con el CI en
   verde, fusiona.
3. Pon la etiqueta `vX.Y.Z` en master, súbela y devuelve `master` a `develop`, tal como indica CONTRIBUTING.md.
4. Comprueba que el despliegue de Vercel terminó y que <https://legato-gamma.vercel.app> muestra el diseño nuevo.

# FASE 5: Capturas del README y del portfolio
1. Con la demo de producción ya actualizada, genera las capturas finales con los datos de demo (banda ficticia,
   sin datos personales reales) en `docs/screenshots/`. Formato webp, ancho ≤ 1600px y nombres estables
   (`group-home-desktop.webp`, `event-attendance-mobile.webp`, `stage-plan-tablet.webp`, `society-desktop-dark.webp`…).
2. README: añade la sección «Capturas» (ahora no hay) con una imagen principal de escritorio y una fila de móvil y
   tablet. Esto va por el flujo normal: `feature/docs-capturas` → develop → (siguiente release o hotfix de docs) → master.
3. Portfolio (repo `react-portfolio-cv`, ruta local `C:\Users\amart\Documents\Proyectos\react_portfolio_cv`): sustituye
   `public/projects/legato.jpg` respetando el formato que ya usa (JPEG, 1280px de ancho; ahora 1280×1204) y actualiza la
   descripción del proyecto en `src/data/projects.ts` **y** en `src/data/en.ts` si ha cambiado. Rama, PR y fusión según
   su CONTRIBUTING. Verifica que `npm test` pasa y que el despliegue de GitHub Pages muestra la imagen nueva.

# ENTREGA FINAL
Un informe con:
- Enlaces de los diseños.
- PRs y la etiqueta de la versión.
- Resultado de los tests.
- Tabla de capturas antes/después.
- Desviaciones respecto al diseño y su motivo.
- Pendientes, si quedan.
