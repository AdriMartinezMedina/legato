export default defineEventHandler((event): Api<AccountPreferences> => {
  const u = requireUser(event)
  const row = one(
    'SELECT notify_email, notify_push, notify_prefs, ical_token FROM users WHERE id = ?',
    u.id,
  )!
  const devices = one('SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = ?', u.id)!.n
  return {
    data: {
      notifyEmail: !!row.notify_email,
      notifyPush: !!row.notify_push,
      channels: notifyMatrix(row.notify_prefs),
      categories: Object.entries(NOTIFY_CATEGORIES).map(([key, c]) => ({
        key,
        label: c.label,
        description: c.description,
      })),
      pushDevices: devices,
      icalToken: row.ical_token,
    },
  }
})
