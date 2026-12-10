# Tecnologías de Legato

## Lenguajes

| Lenguaje             | Dónde se usa                                                                       |
| -------------------- | ---------------------------------------------------------------------------------- |
| **TypeScript**       | Servidor (`server/`), composables y utilidades del cliente (`app/`)                |
| **Vue 3 (SFC)**      | Páginas y componentes de la interfaz (`app/pages`, `app/components`)               |
| **SQL (SQLite)**     | Esquema y consultas, escritos a mano en `server/utils/db.ts` y en los handlers     |
| **JavaScript (ESM)** | Tests (`tests/*.test.mjs`), scripts (`scripts/`) y service worker (`public/sw.js`) |
| **CSS**              | Hoja única con variables (`app/assets/css/main.css`)                               |

## Stack

| Capa                 | Tecnología                                                        | Por qué                                                                                                                             |
| -------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Framework full-stack | **Nuxt 4** (Vue 3 + Nitro)                                        | Una sola aplicación con SSR para la interfaz y rutas de API en el mismo repositorio                                                 |
| Servidor HTTP        | **Nitro / h3**                                                    | Handlers por archivo (`server/api/**/[método].ts`), middleware y plugins                                                            |
| Base de datos        | **SQLite** con `node:sqlite`, o **Turso** (libSQL) con `libsql`   | Archivo en modo WAL en local; BD remota compartida cuando hay varias instancias (producción en Vercel). Misma API síncrona en ambos |
| Validación           | **Zod 4**                                                         | Esquemas de entrada compartidos en `server/utils/schemas.ts`                                                                        |
| Contraseñas          | `scrypt` de `node:crypto`                                         | Hash con sal y comparación en tiempo constante, sin librerías externas                                                              |
| QR                   | **qrcode**                                                        | Códigos QR de check-in generados en el servidor                                                                                     |
| Push                 | Web Push (VAPID, RFC 8291) implementado sobre `node:crypto` y FCM | Notificaciones sin dependencias en la web; FCM para las apps nativas                                                                |
| Pagos                | **Stripe** (API REST con `fetch`)                                 | Suscripciones, checkout y webhooks firmados                                                                                         |
| IA (opcional)        | Cualquier API compatible con OpenAI                               | Clasificación de partituras cuando la heurística no basta                                                                           |
| Integración IA       | **MCP** (JSON-RPC sobre HTTP) + **OAuth 2.1 con PKCE**            | Asistentes de IA pueden consultar y operar la API v1                                                                                |
| Apps móviles         | **Capacitor 8** (`mobile/`)                                       | Envoltorio nativo Android/iOS de la web desplegada                                                                                  |
| PWA                  | Manifest + service worker propio                                  | Instalable y con calendario/repertorio sin conexión                                                                                 |

## Calidad y herramientas

| Herramienta                    | Uso                                                                       |
| ------------------------------ | ------------------------------------------------------------------------- |
| `node:test`                    | Runner de tests (unitarios, API, seguridad, funcionalidades)              |
| **Playwright**                 | Tests e2e responsive (iPhone SE, iPhone 13, Pixel 7, iPad, escritorio)    |
| **ESLint** (`@nuxt/eslint`)    | Linter; `npm run lint`                                                    |
| **Prettier**                   | Formato común a todos mis proyectos Nuxt (`.prettierrc`)                  |
| **GitHub Actions**             | CI: lint, build y tests en cada push y pull request                       |
| **Docker**                     | Imágenes de producción: VPS (`Dockerfile`) y Vercel (`Dockerfile.vercel`) |
| **Vercel** (Container runtime) | Hosting de producción                                                     |

## Dependencias

Deliberadamente pocas: en producción solo `nuxt`, `vue`, `vue-router`, `zod`, `qrcode`, `libsql` (solo se carga con una BD remota) y `nodemailer` (solo con el transporte SMTP; no tiene dependencias propias). Todo lo demás (SQLite,
criptografía, push, Stripe, Resend y Postmark, SEPA XML, iCal, OAuth) se implementa con la librería estándar de Node.
