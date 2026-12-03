import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'

/** Arranca el servidor ya compilado (.output) con su propia BD y puerto; cada archivo de test usa los suyos. */
export async function startServer({ port, name, env = {} }) {
  const db = `./data/test-${name}.db`
  for (const s of ['', '-wal', '-shm']) rmSync(db + s, { force: true })
  const base = `http://localhost:${port}`
  const proc = spawn('node', ['.output/server/index.mjs'], {
    env: { ...process.env, PORT: String(port), LEGATO_DB: db, LEGATO_SCHEDULER: 'off', ...env },
    stdio: 'ignore',
  })
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(base + '/api/instruments')
      break
    } catch {
      await new Promise((r) => setTimeout(r, 200))
    }
    if (i === 59) throw new Error('el servidor no arrancó')
  }

  async function api(path, { method = 'GET', body, cookie, headers = {} } = {}) {
    const res = await fetch(base + path, {
      method,
      redirect: 'manual',
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    })
    const json = await res.json().catch(() => ({}))
    return {
      status: res.status,
      json,
      headers: res.headers,
      cookie: res.headers.get('set-cookie')?.split(';')[0],
    }
  }
  let n = 0
  async function user(name) {
    const email = `${name.toLowerCase()}${++n}@t.es`
    const r = await api('/api/auth/register', {
      method: 'POST',
      body: { name, email, password: 'password1' },
    })
    return { cookie: r.cookie, id: r.json.data.id, email, name }
  }
  /** Crea un grupo con un admin y devuelve helpers para añadir músicos. */
  async function group(admin, displayName = 'Grupo') {
    const g = (
      await api('/api/groups', { method: 'POST', cookie: admin.cookie, body: { displayName } })
    ).json.data
    return {
      id: g.id,
      code: g.inviteCode,
      async join(u, mainInstrumentId) {
        await api('/api/groups/join', {
          method: 'POST',
          cookie: u.cookie,
          body: { code: g.inviteCode, mainInstrumentId },
        })
        const members = (await api(`/api/groups/${g.id}/members`, { cookie: admin.cookie })).json
          .data
        return members.find((m) => m.displayName === u.name)
      },
    }
  }
  /** Hora local sin offset (Europe/Madrid) desplazada `hours` desde ahora. */
  const madridIn = (hours) =>
    new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Madrid',
      dateStyle: 'short',
      timeStyle: 'medium',
    })
      .format(new Date(Date.now() + hours * 3600e3))
      .replace(' ', 'T')

  return { base, api, user, group, madridIn, stop: () => proc.kill() }
}
