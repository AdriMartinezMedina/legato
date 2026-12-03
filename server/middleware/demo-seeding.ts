// Solo en la demo pública (scripts/demo-start.mjs): mientras se cargan los datos de ejemplo en una
// instancia recién arrancada, las peticiones de fuera reciben un 503 que se recarga solo, para que
// nadie vea la demo vacía. El seed llama desde 127.0.0.1 y pasa.
import { existsSync } from 'node:fs'

const flag = process.env.LEGATO_DEMO_SEEDING_FLAG
let seeding = Boolean(flag)

export default defineEventHandler((event) => {
  if (!seeding) return
  if (!existsSync(flag!)) {
    seeding = false
    return
  }
  const ip = event.node.req.socket.remoteAddress ?? ''
  if (ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1') return

  setResponseStatus(event, 503)
  setResponseHeader(event, 'retry-after', 3)
  setResponseHeader(event, 'cache-control', 'no-store')
  if (event.path.startsWith('/api/'))
    return { error: 'La demo se está preparando, inténtalo en unos segundos.' }
  setResponseHeader(event, 'content-type', 'text/html; charset=utf-8')
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta http-equiv="refresh" content="3"><title>Legato</title></head><body style="font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0;color:#444"><p>Preparando la demo con datos de ejemplo…</p></body></html>`
})
