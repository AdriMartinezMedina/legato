// Arranque en Vercel (Dockerfile.vercel). Exige una BD remota (Turso), porque un archivo en /tmp se
// perdería al cambiar de instancia. Mejor no arrancar que perder datos reales.
const remote =
  !!process.env.TURSO_DATABASE_URL || /^(libsql|https?|wss?):\/\//.test(process.env.LEGATO_DB ?? '')

if (!remote) {
  console.error(
    'Producción en Vercel sin BD remota: conecta la BD de Turso al proyecto (TURSO_DATABASE_URL) o define LEGATO_DB.',
  )
  process.exit(1)
} else await import('../.output/server/index.mjs')
