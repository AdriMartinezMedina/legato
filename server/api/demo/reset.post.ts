import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'

// Reinicio diario de la demo pública (.github/workflows/demo-reset.yml): vacía la BD compartida y vuelve a
// cargar los datos de ejemplo con scripts/seed.mjs. Desactivado (404) si no hay LEGATO_DEMO_RESET_TOKEN.

/**
 * Tablas que no se vacían: el catálogo fijo que useDb() rellena al arrancar y la configuración del
 * servidor (clave de cifrado, secreto de los enlaces, claves VAPID), que las instancias en marcha
 * tienen en memoria: si se borrara, lo cifrado después no se podría leer tras reiniciarlas.
 */
const KEEP = new Set(['instruments', 'app_config', 'push_config'])

function wipe() {
  const db = useDb()
  let tables = all<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'libsql_%'",
  )
    .map((t) => t.name)
    .filter((t) => !KEEP.has(t))
  // Sin depender de PRAGMA foreign_keys (por conexión, y en remoto no siempre se mantiene): se vacía primero lo que
  // no tiene dependientes y se repite hasta que todo queda vacío.
  for (let pass = 0; tables.length && pass < 20; pass++) {
    tables = tables.filter((t) => {
      try {
        db.exec(`DELETE FROM "${t}"`)
        return false
      } catch {
        return true
      }
    })
  }
  if (tables.length) throw new Error(`No se pudieron vaciar: ${tables.join(', ')}`)
}

function seed(): Promise<void> {
  const base = `http://127.0.0.1:${process.env.PORT || 3000}`
  return new Promise((resolve, reject) => {
    const child = spawn('node', ['scripts/seed.mjs', base], { stdio: 'inherit' })
    child.on('error', reject)
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`seed salió con ${code}`)),
    )
  })
}

export default defineEventHandler(async (event) => {
  const token = process.env.LEGATO_DEMO_RESET_TOKEN
  const given = getHeader(event, 'x-demo-reset-token') ?? ''
  const h = (s: string) => createHash('sha256').update(s).digest('hex')
  if (!token || h(given) !== h(token))
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  wipe()
  await seed()
  return { data: { resetAt: new Date().toISOString() } }
})
