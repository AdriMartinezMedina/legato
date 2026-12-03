export default defineEventHandler((event) => {
  const u = requireUser(event)
  const row = one('SELECT notify_email, notify_push, ical_token FROM users WHERE id = ?', u.id)!
  const devices = one('SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = ?', u.id)!.n
  return {
    data: {
      notifyEmail: !!row.notify_email,
      notifyPush: !!row.notify_push,
      pushDevices: devices,
      icalToken: row.ical_token,
    },
  }
})
