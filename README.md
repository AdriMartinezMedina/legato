# Legato

[![CI](https://github.com/AdriMartinezMedina/legato/actions/workflows/ci.yml/badge.svg)](https://github.com/AdriMartinezMedina/legato/actions/workflows/ci.yml)
![Nuxt 4](https://img.shields.io/badge/Nuxt-4-00DC82)
![Node 24](https://img.shields.io/badge/Node-24-339933)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57)

**Software de gestión para bandas, coros y orquestas**: ensayos y actuaciones, asistencia (RSVP, QR y geolocalización),
repertorio y partituras por instrumento, pagos, inventario, vacantes, plano de escenario y un módulo completo de
**sociedad musical** con cuotas y remesas SEPA. Incluye una **API REST pública** con OpenAPI, un **servidor MCP** con
OAuth 2.1 para asistentes de IA, PWA instalable y apps nativas con Capacitor.

🌐 [legato.adrianmartinezmedina.dev](https://legato.adrianmartinezmedina.dev)

## Capturas

![Agenda de la agrupación en escritorio](./docs/screenshots/group-home-desktop.webp)

<p>
  <img src="./docs/screenshots/event-attendance-mobile.webp" alt="Detalle de un evento con la convocatoria en móvil" width="24%">
  <img src="./docs/screenshots/group-home-mobile-dark.webp" alt="Agenda en móvil, modo oscuro" width="24%">
  <img src="./docs/screenshots/stage-plan-tablet.webp" alt="Editor de plano de escenario en tablet" width="47%">
</p>

![Sociedad musical en escritorio, modo oscuro](./docs/screenshots/society-desktop-dark.webp)

El sistema visual, las decisiones de diseño y la comparativa antes/después están en
[docs/REDISENO.md](./docs/REDISENO.md).

## Documentación

| Documento                                            | Contenido                                                           |
| ---------------------------------------------------- | ------------------------------------------------------------------- |
| [docs/FUNCIONALIDADES.md](./docs/FUNCIONALIDADES.md) | Todas las funcionalidades, por fases                                |
| [docs/TECNOLOGIAS.md](./docs/TECNOLOGIAS.md)         | Lenguajes, stack, herramientas y por qué                            |
| [docs/ARQUITECTURA.md](./docs/ARQUITECTURA.md)       | Estructura de carpetas, capas, decisiones y tests                   |
| [docs/DESPLIEGUE.md](./docs/DESPLIEGUE.md)           | Vercel, Docker, variables de entorno, backups y Stripe              |
| [docs/PLAN_1.0.md](./docs/PLAN_1.0.md)               | Alcance de la 1.0 de producto (v2.0.0) para competir con Glissandoo |
| [docs/ROADMAP.md](./docs/ROADMAP.md)                 | Plan para pasar de MVP a producto                                   |
| [docs/REDISENO.md](./docs/REDISENO.md)               | Sistema de diseño de la interfaz y rediseño 1.1                     |
| [mobile/README.md](./mobile/README.md)               | Apps nativas Android e iOS                                          |
| [CONTRIBUTING.md](./CONTRIBUTING.md)                 | Ramas (`master`, `develop`, `feature/*`) y cómo publicar            |

## Puesta en marcha

Requisitos: **Node 24** (usa `node:sqlite`).

```bash
npm install
npm run dev            # http://localhost:3000
npm run seed           # en otra terminal: datos de ejemplo (servidor arrancado)
```

La base de datos se crea sola en `data/legato.db` (variable `LEGATO_DB` para cambiarla). Variables opcionales en
[.env.example](./.env.example).

## Scripts

| Script                              | Acción                                                                                   |
| ----------------------------------- | ---------------------------------------------------------------------------------------- |
| `npm run dev` / `build` / `preview` | Desarrollo, build de producción y previsualización                                       |
| `npm run lint` / `lint:fix`         | ESLint                                                                                   |
| `npm run typecheck`                 | Comprobación de tipos (`vue-tsc`) de app y servidor                                      |
| `npm run format`                    | Prettier                                                                                 |
| `npm test`                          | Tests (requiere `npm run build` antes; la primera vez `npx playwright install chromium`) |
| `npm run seed`                      | Datos de ejemplo contra el servidor en marcha                                            |

## Calidad

90 tests con `node:test` y Playwright sobre la build real: API, permisos y multi-tenant, seguridad (sesiones, rate limit,
OAuth, SSRF), facturación con Stripe simulado, push, sociedad musical y e2e responsive en 5 dispositivos.
GitHub Actions ejecuta lint, typecheck, build y tests en cada push.

## Autor

**Adrián Martínez Medina** · [Portfolio](https://adrimartinezmedina.github.io/react-portfolio-cv/) ·
[GitHub](https://github.com/AdriMartinezMedina) · Licencia [MIT](./LICENSE)
