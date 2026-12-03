import { randomBytes } from 'node:crypto'

// Genera (o rota) el token secreto del feed iCal personal.
export default defineEventHandler((event) => {
  const u = requireUser(event)
  const token = randomBytes(24).toString('hex')
  run('UPDATE users SET ical_token = ? WHERE id = ?', token, u.id)
  return { data: { icalToken: token } }
})
