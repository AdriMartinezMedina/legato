// Arranque en Vercel (Dockerfile.vercel). Los proyectos de la demo y de producción usan la misma imagen:
// - Con NUXT_PUBLIC_DEMO (variable del proyecto de la demo) carga los datos de ejemplo (demo-start.mjs).
// - Sin ella es producción: exige una BD remota (Turso), porque un archivo en /tmp se perdería al cambiar
//   de instancia. Mejor no arrancar que perder datos reales.
const remote =
  !!process.env.TURSO_DATABASE_URL || /^(libsql|https?|wss?):\/\//.test(process.env.LEGATO_DB ?? '')

if (process.env.NUXT_PUBLIC_DEMO) await import('./demo-start.mjs')
else if (!remote) {
  console.error(
    'Producción en Vercel sin BD remota: conecta la BD de Turso al proyecto (TURSO_DATABASE_URL) o define LEGATO_DB.',
  )
  process.exit(1)
} else await import('../.output/server/index.mjs')
