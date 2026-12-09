import pkg from './package.json'

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  modules: ['@nuxt/eslint'],
  runtimeConfig: {
    // NUXT_PUBLIC_DEMO=1 muestra las credenciales de la demo en /login (solo para la demo pública)
    // NUXT_PUBLIC_SENTRY_DSN: errores del navegador a Sentry/GlitchTip (el servidor usa SENTRY_DSN)
    public: { demo: false, version: pkg.version, sentryDsn: '', sentryEnvironment: '' },
  },
  css: ['~/assets/css/main.css'],
  app: {
    head: {
      title: 'Legato',
      htmlAttrs: { lang: 'es' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'description', content: 'Gestión para bandas, coros y orquestas' },
        { name: 'theme-color', content: '#5b3fd1' },
        { name: 'mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-title', content: 'Legato' },
      ],
      link: [
        { rel: 'manifest', href: '/manifest.webmanifest' },
        {
          rel: 'preload',
          href: '/fonts/InterVariable-latin.woff2',
          as: 'font',
          type: 'font/woff2',
          crossorigin: '',
        },
        { rel: 'icon', type: 'image/png', href: '/icon-192.png' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      ],
    },
  },
  nitro: {
    externals: { external: ['node:sqlite'] },
  },
})
