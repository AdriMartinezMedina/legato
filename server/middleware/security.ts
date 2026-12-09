export default defineEventHandler((event) => {
  const isApi = event.path.startsWith('/api/')
  setHeaders(event, {
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy':
      'camera=(), microphone=(), geolocation=(self), payment=(), usb=(), interest-cohort=()',
    'cross-origin-opener-policy': 'same-origin',
  })
  // Desarrollo: Vite inyecta scripts y websockets propios; la CSP solo se aplica al build
  const mode = import.meta.dev ? 'off' : cspMode()
  if (mode !== 'off') {
    const header =
      mode === 'report-only' ? 'content-security-policy-report-only' : 'content-security-policy'
    if (isApi) setHeader(event, header, API_CSP)
    else {
      const nonce = cspNonce()
      ;(event.context as any).cspNonce = nonce
      setHeader(event, header, pageCsp(nonce))
    }
  }
  if (process.env.LEGATO_HSTS === '1')
    setHeader(event, 'strict-transport-security', 'max-age=31536000; includeSubDomains')
  if (isApi || event.path.startsWith('/oauth/')) setHeader(event, 'cache-control', 'no-store')
})
