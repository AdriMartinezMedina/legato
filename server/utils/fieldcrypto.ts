import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

/**
 * Cifrado en reposo de datos bancarios con AES-256-GCM.
 *
 * Formato: `enc:v1:<idClave>:<iv>:<cifrado+etiqueta>` (base64url). El id de la clave son los 8
 * primeros caracteres hex de su SHA-256, así se sabe con qué clave descifrar tras una rotación.
 *
 * Claves:
 * - `LEGATO_ENCRYPTION_KEY`: la actual (32 bytes en base64 o en hex). Es la que debe usarse en producción.
 * - `LEGATO_ENCRYPTION_KEYS_OLD`: anteriores, separadas por comas, solo para descifrar.
 * - Sin `LEGATO_ENCRYPTION_KEY` se genera una y se guarda en la BD (`app_config`). Sirve para
 *   desarrollo y la demo, pero no protege ante una copia de la BD. Al definir la variable, los datos
 *   se vuelven a cifrar con ella y la clave guardada en la BD se borra.
 */
const PREFIX = 'enc:v1:'

/** Campos cifrados: tabla, clave primaria y columna. La columna es también el AAD. */
export const ENCRYPTED_FIELDS = [
  { table: 'sepa_mandates', pk: 'id', column: 'iban' },
  { table: 'society_settings', pk: 'group_id', column: 'creditor_iban' },
  { table: 'sepa_batches', pk: 'id', column: 'xml' },
] as const
export type EncryptedField =
  `${(typeof ENCRYPTED_FIELDS)[number]['table']}.${(typeof ENCRYPTED_FIELDS)[number]['column']}`

const keyId = (key: Buffer) => createHash('sha256').update(key).digest('hex').slice(0, 8)

export function parseEncryptionKey(raw: string): Buffer {
  const s = raw.trim()
  const key = /^[0-9a-f]{64}$/i.test(s) ? Buffer.from(s, 'hex') : Buffer.from(s, 'base64')
  if (key.length !== 32)
    throw new Error('La clave de cifrado debe tener 32 bytes (64 caracteres hex o 44 en base64)')
  return key
}

interface Keyring {
  current: { id: string; key: Buffer }
  byId: Map<string, Buffer>
  /** La clave actual está guardada en la BD (no en una variable de entorno). */
  stored: boolean
}
let ring: Keyring | null = null

function keyring(): Keyring {
  if (ring) return ring
  const byId = new Map<string, Buffer>()
  const add = (k: Buffer) => (byId.set(keyId(k), k), { id: keyId(k), key: k })
  for (const raw of (process.env.LEGATO_ENCRYPTION_KEYS_OLD ?? '').split(',').filter(Boolean))
    add(parseEncryptionKey(raw))
  const saved = one<{ value: string }>(
    `SELECT value FROM app_config WHERE key = 'encryption_key'`,
  )?.value
  if (saved) add(parseEncryptionKey(saved))
  if (process.env.LEGATO_ENCRYPTION_KEY) {
    const current = add(parseEncryptionKey(process.env.LEGATO_ENCRYPTION_KEY))
    return (ring = { current, byId, stored: false })
  }
  if (!saved) {
    run(
      `INSERT OR IGNORE INTO app_config (key, value) VALUES ('encryption_key', ?)`,
      randomBytes(32).toString('base64'),
    )
    // Otra instancia pudo guardarla a la vez: manda la que quedó en la BD
    return ((ring = null), keyring())
  }
  return (ring = { current: add(parseEncryptionKey(saved)), byId, stored: true })
}

/** Para los tests y tras cambiar las variables de entorno. */
export const resetKeyring = () => (ring = null)

export const isEncrypted = (v: unknown): v is string =>
  typeof v === 'string' && v.startsWith(PREFIX)

export function encryptField(plain: string, field: EncryptedField): string {
  const { current } = keyring()
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', current.key, iv)
  c.setAAD(Buffer.from(field))
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final(), c.getAuthTag()])
  return `${PREFIX}${current.id}:${iv.toString('base64url')}:${body.toString('base64url')}`
}

/** Descifra; los valores sin cifrar (anteriores a la migración) se devuelven tal cual. */
export function decryptField(value: string, field: EncryptedField): string
export function decryptField(value: string | null | undefined, field: EncryptedField): string | null
export function decryptField(value: string | null | undefined, field: EncryptedField) {
  if (value == null || !isEncrypted(value)) return value ?? null
  const [id, ivB64, bodyB64] = value.slice(PREFIX.length).split(':')
  const key = keyring().byId.get(id!)
  if (!key) {
    logger.error('crypto: falta la clave para descifrar', { keyId: id, field })
    throw createError({
      statusCode: 500,
      statusMessage: 'No se pueden leer los datos bancarios: falta la clave de cifrado',
    })
  }
  try {
    const body = Buffer.from(bodyB64!, 'base64url')
    const d = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64!, 'base64url'))
    d.setAAD(Buffer.from(field))
    d.setAuthTag(body.subarray(-16))
    return Buffer.concat([d.update(body.subarray(0, -16)), d.final()]).toString('utf8')
  } catch {
    logger.error('crypto: no supera la comprobación de integridad', { field })
    throw createError({ statusCode: 500, statusMessage: 'Datos bancarios dañados o manipulados' })
  }
}

/**
 * Cifra lo que siga en claro y vuelve a cifrar lo que use una clave antigua. Idempotente: cada
 * UPDATE comprueba que el valor no haya cambiado entre medias (varias instancias a la vez).
 */
export function encryptAtRest() {
  const { current, stored } = keyring()
  let changed = 0
  for (const f of ENCRYPTED_FIELDS) {
    const name = `${f.table}.${f.column}` as EncryptedField
    const rows = all<{ pk: string; v: string }>(
      `SELECT ${f.pk} AS pk, ${f.column} AS v FROM ${f.table}
       WHERE ${f.column} IS NOT NULL AND ${f.column} <> '' AND ${f.column} NOT LIKE ?`,
      `${PREFIX}${current.id}:%`,
    )
    for (const r of rows) {
      const next = encryptField(decryptField(r.v, name), name)
      changed += Number(
        run(
          `UPDATE ${f.table} SET ${f.column} = ? WHERE ${f.pk} = ? AND ${f.column} = ?`,
          next,
          r.pk,
          r.v,
        ).changes,
      )
    }
  }
  // Con la clave ya en una variable de entorno y todo migrado, la BD deja de guardar la suya.
  // Solo si no queda nada con otra clave: si no, esas filas no se podrían descifrar.
  if (!stored) {
    const pending = ENCRYPTED_FIELDS.some((f) =>
      one(
        `SELECT 1 FROM ${f.table} WHERE ${f.column} LIKE ? AND ${f.column} NOT LIKE ? LIMIT 1`,
        `${PREFIX}%`,
        `${PREFIX}${current.id}:%`,
      ),
    )
    if (!pending) run(`DELETE FROM app_config WHERE key = 'encryption_key'`)
  }
  return changed
}
