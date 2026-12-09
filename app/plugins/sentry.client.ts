/**
 * Errores del navegador a Sentry/GlitchTip con NUXT_PUBLIC_SENTRY_DSN. Sin DSN no se descarga el SDK.
 * Solo errores (sin trazas de rendimiento ni grabación de sesiones), sin datos personales y con los textos limpios.
 */
export default defineNuxtPlugin((nuxtApp) => {
  const { sentryDsn, sentryEnvironment, version } = useRuntimeConfig().public
  if (!sentryDsn) return
  // Sin await: la app arranca sin esperar al SDK
  import('@sentry/vue')
    .then((Sentry) =>
      Sentry.init({
        app: nuxtApp.vueApp,
        dsn: String(sentryDsn),
        environment: String(sentryEnvironment || 'production'),
        release: `legato@${version}`,
        // Nada de datos personales: ni usuario, cookies, cabeceras, cuerpos ni parámetros de la URL
        dataCollection: {
          userInfo: false,
          cookies: false,
          httpHeaders: false,
          httpBodies: [],
          urlQueryParams: false,
          databaseQueryData: false,
        },
        // Las migas de clics y de consola pueden llevar textos de la pantalla: fuera
        beforeBreadcrumb: (b) =>
          b.category?.startsWith('ui.') || b.category === 'console' ? null : b,
        beforeSend: (event) => scrubEvent(event),
      }),
    )
    .catch(() => {
      /* sin monitorización si el SDK no carga (bloqueadores, red) */
    })
})
