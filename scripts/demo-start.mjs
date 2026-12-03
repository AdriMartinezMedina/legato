// Arranque de la demo pública (Dockerfile.vercel): levanta el servidor compilado sobre una BD
// efímera y, cuando responde, carga los datos de ejemplo con scripts/seed.mjs. Mientras tanto,
// server/middleware/demo-seeding.ts responde 503 a las visitas para que no vean la demo vacía.
// No usar en producción: la BD vive en /tmp y se pierde al reiniciar el contenedor.
import { spawn } from 'node:child_process'
import { rmSync, writeFileSync } from 'node:fs'

const port = process.env.PORT || '3000'
const base = `http://127.0.0.1:${port}`
const flag = '/tmp/legato-demo-seeding'
writeFileSync(flag, '')
const done = () => rmSync(flag, { force: true })

const server = spawn('node', ['.output/server/index.mjs'], {
  stdio: 'inherit',
  env: { ...process.env, LEGATO_DEMO_SEEDING_FLAG: flag },
})
server.on('exit', (code) => process.exit(code ?? 1))
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.kill(sig))

for (let i = 0; i < 100; i++) {
  try {
    await fetch(`${base}/api/instruments`)
    break
  } catch {
    await new Promise((r) => setTimeout(r, 200))
  }
}
// Pase lo que pase con el seed, la demo deja de bloquear al terminar.
spawn('node', ['scripts/seed.mjs', base], { stdio: 'inherit' }).on('exit', done)
setTimeout(done, 120_000).unref()
