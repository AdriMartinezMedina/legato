import { AwsClient } from 'aws4fetch'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'
import type { H3Event } from 'h3'

/**
 * Almacenamiento de archivos (partituras y documentos de la sociedad).
 *
 * - `s3`: almacenamiento de objetos compatible con S3 (Cloudflare R2, AWS S3, MinIO...). Producción.
 *   Las descargas redirigen a una URL firmada de corta duración.
 * - `fs`: un directorio local (`LEGATO_STORAGE_DIR`). Tests y desarrollo.
 * - `inline`: dentro de la base de datos (columna `data`), como antes. Es el valor por defecto sin bucket, para que
 *   nada se quede fuera de las copias de la BD (Litestream o Turso) por olvidar configurar el almacenamiento.
 *
 * Cada fila guarda `storage_key`: si es NULL, los bytes están en `data`; si no, `data` queda vacío y el archivo vive
 * en el almacenamiento. Al borrar filas (también en cascada), unos triggers encolan la clave en `storage_deletions`
 * y `processStorage()` la borra del almacenamiento; esa misma tarea migra por lotes los archivos antiguos.
 */
export type StorageKind = 'inline' | 'fs' | 's3'

interface Store {
  put(key: string, data: Uint8Array, meta: FileMeta): Promise<void>
  get(key: string): Promise<Buffer>
  delete(key: string): Promise<void>
  /** URL temporal de descarga directa; sin ella, Legato sirve los bytes. */
  signedUrl?(key: string): Promise<string>
}

export interface FileMeta {
  filename: string
  contentType: string
}

/** Fila con un archivo: `storage_key` NULL = bytes en `data`. */
export interface FileRow {
  storage_key: string | null
  data: Uint8Array | null
}

const EMPTY = Buffer.alloc(0)
/** Validez de las URLs firmadas de descarga. */
export const SIGNED_URL_SECONDS = 300

export function storageKind(): StorageKind {
  const v = process.env.LEGATO_STORAGE
  if (v === 'inline' || v === 'fs' || v === 's3') return v
  return process.env.LEGATO_S3_BUCKET ? 's3' : 'inline'
}

export const disposition = (filename: string) =>
  `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`

function fsStore(): Store {
  const root = resolve(process.env.LEGATO_STORAGE_DIR || './data/files')
  const path = (key: string) => {
    const p = resolve(root, key)
    if (!p.startsWith(root + sep)) throw new Error(`Clave de almacenamiento no válida: ${key}`)
    return p
  }
  return {
    async put(key, data) {
      await mkdir(dirname(path(key)), { recursive: true })
      await writeFile(path(key), data)
    },
    get: (key) => readFile(path(key)),
    delete: (key) => rm(path(key), { force: true }),
  }
}

function s3Store(): Store {
  const endpoint = process.env.LEGATO_S3_ENDPOINT?.replace(/\/+$/, '')
  const bucket = process.env.LEGATO_S3_BUCKET
  if (!endpoint || !bucket)
    throw new Error('Almacenamiento S3 sin LEGATO_S3_ENDPOINT o LEGATO_S3_BUCKET')
  const client = new AwsClient({
    accessKeyId: process.env.LEGATO_S3_ACCESS_KEY_ID ?? '',
    secretAccessKey: process.env.LEGATO_S3_SECRET_ACCESS_KEY ?? '',
    service: 's3',
    region: process.env.LEGATO_S3_REGION || 'auto',
  })
  // Estilo de ruta (endpoint/bucket/clave): lo admiten R2, MinIO y S3
  const url = (key: string) =>
    `${endpoint}/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`
  const check = async (r: Response, what: string, key: string) => {
    if (!r.ok)
      throw new Error(`S3 ${what} ${key}: HTTP ${r.status} ${await r.text().catch(() => '')}`)
  }
  return {
    async put(key, data, meta) {
      const r = await client.fetch(url(key), {
        method: 'PUT',
        // Los bytes vienen de un Buffer de Node; los tipos de fetch piden un ArrayBuffer estricto
        body: data as Uint8Array<ArrayBuffer>,
        // Se guardan con el objeto: la descarga por URL firmada sale con el nombre y tipo correctos
        headers: {
          'content-type': meta.contentType,
          'content-disposition': disposition(meta.filename),
        },
      })
      await check(r, 'PUT', key)
    },
    async get(key) {
      const r = await client.fetch(url(key))
      await check(r, 'GET', key)
      return Buffer.from(await r.arrayBuffer())
    },
    async delete(key) {
      const r = await client.fetch(url(key), { method: 'DELETE' })
      if (r.status !== 404) await check(r, 'DELETE', key)
    },
    async signedUrl(key) {
      const u = new URL(url(key))
      u.searchParams.set('X-Amz-Expires', String(SIGNED_URL_SECONDS))
      const signed = await client.sign(u.toString(), { method: 'GET', aws: { signQuery: true } })
      return signed.url
    },
  }
}

let cached: { kind: StorageKind; store: Store | null } | undefined
/** El almacenamiento externo configurado, o null si los archivos van en la BD. */
function store(): Store | null {
  const kind = storageKind()
  if (cached?.kind !== kind)
    cached = { kind, store: kind === 's3' ? s3Store() : kind === 'fs' ? fsStore() : null }
  return cached.store
}

/**
 * Guarda un archivo nuevo. Devuelve lo que hay que escribir en la fila: la clave y `data` vacío con almacenamiento
 * externo, o clave NULL y los bytes en `data` sin él.
 */
export async function storeFile(
  key: string,
  data: Uint8Array,
  meta: FileMeta,
): Promise<{ storageKey: string | null; data: Uint8Array }> {
  const s = store()
  if (!s) return { storageKey: null, data }
  await s.put(key, data, meta)
  return { storageKey: key, data: EMPTY }
}

/** Bytes de un archivo, esté donde esté. */
export async function loadFile(row: FileRow): Promise<Buffer> {
  if (!row.storage_key) return Buffer.from(row.data ?? EMPTY)
  const s = store()
  if (!s)
    throw createError({
      statusCode: 503,
      statusMessage: 'El almacenamiento de archivos no está configurado',
    })
  return s.get(row.storage_key)
}

/** Responde a una descarga: redirige a una URL firmada si el almacenamiento la da, o envía los bytes. */
export async function sendStoredFile(event: H3Event, row: FileRow, meta: FileMeta) {
  setHeader(event, 'cache-control', 'private, no-store')
  const s = row.storage_key ? store() : null
  if (row.storage_key && s?.signedUrl)
    return sendRedirect(event, await s.signedUrl(row.storage_key), 302)
  setHeaders(event, {
    'content-type': meta.contentType,
    'content-disposition': disposition(meta.filename),
    'x-content-type-options': 'nosniff',
  })
  return loadFile(row)
}

/** Tablas con archivos, para la migración y los triggers de borrado. */
export const FILE_TABLES = [
  { table: 'score_files', prefix: 'scores', contentType: () => 'application/pdf' },
  {
    table: 'society_documents',
    prefix: 'documents',
    contentType: () => 'application/octet-stream',
  },
] as const

/** Clave de un archivo: por agrupación e id, sin el nombre original (puede llevar datos personales). */
export const fileKey = (prefix: string, groupId: string, id: string, filename: string) => {
  const ext = /\.([a-z0-9]{1,5})$/i.exec(filename)?.[1]?.toLowerCase()
  return `${prefix}/${groupId}/${id}${ext ? '.' + ext : ''}`
}

/**
 * Tarea programada: borra del almacenamiento los archivos de filas eliminadas y, si hay almacenamiento externo,
 * saca de la BD por lotes los archivos antiguos. Devuelve cuántos ha borrado y migrado.
 */
export async function processStorage(batch = 25) {
  const s = store()
  let deleted = 0,
    migrated = 0
  if (!s) return { deleted, migrated }
  for (const { key } of all<{ key: string }>(
    'SELECT key FROM storage_deletions ORDER BY created_at LIMIT ?',
    batch * 4,
  )) {
    try {
      await s.delete(key)
      run('DELETE FROM storage_deletions WHERE key = ?', key)
      deleted++
    } catch (e) {
      logger.error('storage: no se pudo borrar', { key, err: e })
    }
  }
  for (const t of FILE_TABLES) {
    for (const row of all<{ id: string; group_id: string; filename: string; data: Uint8Array }>(
      `SELECT id, group_id, filename, data FROM ${t.table} WHERE storage_key IS NULL LIMIT ?`,
      batch,
    )) {
      const key = fileKey(t.prefix, row.group_id, row.id, row.filename)
      try {
        await s.put(key, row.data, { filename: row.filename, contentType: t.contentType() })
        const r = run(
          `UPDATE ${t.table} SET storage_key = ?, data = x'' WHERE id = ? AND storage_key IS NULL`,
          key,
          row.id,
        )
        // Borrada (o migrada por otra pasada) mientras se subía: el objeto sobra
        if (!Number(r.changes)) await s.delete(key)
        else migrated++
      } catch (e) {
        logger.error('storage: no se pudo migrar', { table: t.table, id: row.id, err: e })
        break
      }
    }
  }
  return { deleted, migrated }
}
