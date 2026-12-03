import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startServer } from './helpers.mjs'

let s
before(async () => {
  s = await startServer({ port: 3940, name: 'onboarding' })
})
after(() => s.stop())

test('la guía de primeros pasos refleja el progreso real del grupo', async () => {
  const admin = await s.user('Ana'),
    mus = await s.user('Bea')
  const g = await s.group(admin, 'Banda')
  const url = `/api/groups/${g.id}/onboarding`
  const get = async () => (await s.api(url, { cookie: admin.cookie })).json.data

  let d = await get()
  assert.equal(d.completed, 0)
  assert.equal(d.total, 5)

  await g.join(mus)
  await s.api(`/api/groups/${g.id}/repertoire`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { title: 'Marcha' },
  })
  d = await get()
  assert.equal(d.steps.find((x) => x.key === 'members').done, true)
  assert.equal(d.steps.find((x) => x.key === 'repertoire').done, true)
  assert.equal(d.steps.find((x) => x.key === 'scores').done, false)
  assert.equal(d.completed, 2)
})

test('solo los administradores acceden a la guía', async () => {
  const admin = await s.user('Carl'),
    mus = await s.user('Dora')
  const g = await s.group(admin)
  await g.join(mus)
  assert.equal((await s.api(`/api/groups/${g.id}/onboarding`, { cookie: mus.cookie })).status, 403)
  assert.equal((await s.api(`/api/groups/${g.id}/onboarding`)).status, 401)
})
