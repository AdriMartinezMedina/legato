import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { startServer } from './helpers.mjs'

// Vercel arranca varias instancias a la vez sobre la misma BD vacía: todas migran el esquema al mismo
// tiempo y ninguna puede quedarse rota (1.3.0 fallaba con «duplicate column name» y luego en cada escritura).
const servers = []
after(() => servers.forEach((s) => s.stop()))

test('tres instancias que arrancan a la vez sobre una BD vacía funcionan todas', async () => {
  for (const x of ['', '-wal', '-shm'])
    rmSync(`./data/test-concurrent-start.db${x}`, { force: true })
  const started = await Promise.all(
    [3976, 3977, 3978].map((port) => startServer({ port, name: 'concurrent-start', keepDb: true })),
  )
  servers.push(...started)
  for (const [i, s] of started.entries()) {
    const u = await s.user(`Instancia${i}`)
    assert.ok(u.cookie, `la instancia ${i} registra usuarios`)
    const r = await s.api('/api/auth/login', {
      method: 'POST',
      body: { email: u.email, password: 'mala-clave' },
    })
    assert.equal(r.status, 401, `la instancia ${i} escribe el límite de intentos`)
  }
})
