export default defineEventHandler((event) => {
  setHeaders(event, {
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(self)',
  })
  if (process.env.LEGATO_HSTS === '1')
    setHeader(event, 'strict-transport-security', 'max-age=31536000; includeSubDomains')
  if (event.path.startsWith('/api/') || event.path.startsWith('/oauth/'))
    setHeader(event, 'cache-control', 'no-store')
})
