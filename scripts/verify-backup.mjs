// Comprueba una copia restaurada de la base de datos. Uso: node scripts/verify-backup.mjs <ruta.db>
//
// Lo ejecuta cada mes .github/workflows/backup-restore.yml tras restaurar la réplica de producción con Litestream,
// y se puede lanzar a mano tras cualquier restauración. Comprueba:
//   1. integridad de SQLite (integrity_check) y claves foráneas (foreign_key_check);
//   2. que están las tablas principales, y cuenta sus filas;
//   3. frescura: el latido que escriben las tareas programadas cada 5 minutos no puede ser más antiguo que
//      BACKUP_MAX_AGE_MINUTES (60 por defecto, el RPO objetivo);
//   4. con LEGATO_S3_*: que una muestra de los archivos de partituras y documentos existe en el bucket.
//
// Solo lee: no modifica la copia. No imprime datos personales ni valores de app_config (hay claves).
// Sale con código 1 si falla alguna comprobación. Si existe GITHUB_STEP_SUMMARY, escribe ahí el informe.
import { DatabaseSync } from 'node:sqlite'
import { appendFileSync, existsSync } from 'node:fs'

const file = process.argv[2]
const MAX_AGE_MIN = Number(process.env.BACKUP_MAX_AGE_MINUTES || 60)
const SAMPLE = Number(process.env.BACKUP_FILE_SAMPLE || 20)
const TABLES = [
  'users',
  'groups',
  'memberships',
  'events',
  'repertoire',
  'score_files',
  'payments',
  'society_members',
  'society_documents',
  'audit_log',
  'app_config',
]

const results = []
const check = (ok, name, detail = '') => {
  results.push({ ok, name, detail })
  console.log(
    `${ok === true ? '✔' : ok === null ? '⚠' : '✖'} ${name}${detail ? ` — ${detail}` : ''}`,
  )
}

/** Fechas de SQLite: ISO con Z, o `YYYY-MM-DD HH:MM:SS` en UTC (datetime('now')). */
const parseDate = (s) => {
  if (!s) return null
  const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T') + 'Z'
  const t = Date.parse(iso)
  return Number.isNaN(t) ? null : t
}
const minutesAgo = (t) => Math.round((Date.now() - t) / 60_000)

async function main() {
  if (!file || !existsSync(file)) {
    check(false, 'Archivo de la copia', file ? `no existe: ${file}` : 'falta la ruta')
    return
  }
  const db = new DatabaseSync(file, { readOnly: true })

  const integrity = db.prepare('PRAGMA integrity_check').all()
  const intOk = integrity.length === 1 && integrity[0].integrity_check === 'ok'
  check(intOk, 'Integridad de SQLite', intOk ? 'ok' : `${integrity.length} problemas`)

  const fk = db.prepare('PRAGMA foreign_key_check').all()
  check(fk.length === 0, 'Claves foráneas', fk.length ? `${fk.length} filas huérfanas` : 'ok')

  const have = new Set(
    db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((r) => r.name),
  )
  const missing = TABLES.filter((t) => !have.has(t))
  check(
    !missing.length,
    'Tablas principales',
    missing.length ? `faltan ${missing.join(', ')}` : `${have.size} tablas`,
  )
  const counts = TABLES.filter((t) => have.has(t)).map(
    (t) => `${t}: ${db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n}`,
  )
  check(true, 'Filas', counts.join(' · '))

  if (have.has('app_config')) {
    const hb = db.prepare("SELECT value FROM app_config WHERE key = 'heartbeat_at'").get()
    const t = parseDate(hb?.value)
    if (t === null)
      check(null, 'Frescura', 'sin latido (las tareas programadas no han corrido nunca en esta BD)')
    else {
      const age = minutesAgo(t)
      check(
        age <= MAX_AGE_MIN,
        'Frescura',
        `último latido hace ${age} min (máximo ${MAX_AGE_MIN}): ${new Date(t).toISOString()}`,
      )
    }
  }

  const endpoint = process.env.LEGATO_S3_ENDPOINT?.replace(/\/+$/, '')
  const bucket = process.env.LEGATO_S3_BUCKET
  const keys = ['score_files', 'society_documents']
    .filter((t) => have.has(t))
    .flatMap((t) =>
      db
        .prepare(
          `SELECT storage_key AS k FROM ${t} WHERE storage_key IS NOT NULL ORDER BY random() LIMIT ?`,
        )
        .all(SAMPLE)
        .map((r) => r.k),
    )
  if (!endpoint || !bucket)
    check(
      null,
      'Archivos en el bucket',
      keys.length ? `${keys.length} en la muestra, sin LEGATO_S3_* para comprobarlos` : 'no hay',
    )
  else if (!keys.length) check(true, 'Archivos en el bucket', 'la copia no referencia ninguno')
  else {
    // Solo hace falta con bucket: así el script también corre dentro de la imagen de producción
    const { AwsClient } = await import('aws4fetch')
    const client = new AwsClient({
      accessKeyId: process.env.LEGATO_S3_ACCESS_KEY_ID ?? '',
      secretAccessKey: process.env.LEGATO_S3_SECRET_ACCESS_KEY ?? '',
      service: 's3',
      region: process.env.LEGATO_S3_REGION || 'auto',
    })
    const lost = []
    for (const k of keys) {
      const url = `${endpoint}/${bucket}/${k.split('/').map(encodeURIComponent).join('/')}`
      const r = await client.fetch(url, { method: 'HEAD' })
      if (!r.ok) lost.push(`${k} (HTTP ${r.status})`)
    }
    check(
      !lost.length,
      'Archivos en el bucket',
      lost.length
        ? `${lost.length} de ${keys.length} no están: ${lost.slice(0, 5).join(', ')}`
        : `${keys.length} de ${keys.length} presentes`,
    )
  }
  db.close()
}

try {
  await main()
} catch (e) {
  check(false, 'Error al verificar', e instanceof Error ? e.message : String(e))
}

const failed = results.filter((r) => r.ok === false)
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    [
      `## Restauración de la copia: ${failed.length ? '❌ con fallos' : '✅ correcta'}`,
      '',
      '| | Comprobación | Detalle |',
      '| --- | --- | --- |',
      ...results.map(
        (r) =>
          `| ${r.ok === true ? '✅' : r.ok === null ? '⚠️' : '❌'} | ${r.name} | ${r.detail} |`,
      ),
      '',
    ].join('\n'),
  )
process.exit(failed.length ? 1 : 0)
