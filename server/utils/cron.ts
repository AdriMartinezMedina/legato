import { createHash } from 'node:crypto'

const h = (s: string) => createHash('sha256').update(s).digest('hex')

/** Compara un secreto con lo recibido sin filtrar la longitud ni el contenido por el tiempo de respuesta. */
export function secretMatches(secret: string | undefined, given: string | undefined) {
  return !!secret && h(given ?? '') === h(secret)
}
