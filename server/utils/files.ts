/** Caracteres de control (U+0000–U+001F) y comillas: no deben llegar a cabeceras ni a la BD. */
// eslint-disable-next-line no-control-regex -- es justo lo que se quiere eliminar
const UNSAFE_FILENAME_CHARS = /[\x00-\x1f"]/g

/** Nombre de archivo subido sin rutas ni caracteres peligrosos, limitado a 120 caracteres. */
export function safeFilename(name: string): string {
  return (name.split(/[\\/]/).pop() ?? '').replace(UNSAFE_FILENAME_CHARS, '').slice(0, 120)
}
