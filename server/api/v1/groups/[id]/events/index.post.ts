export default defineV1(
  (event) => {
    const m = requirePermission(event, 'Events')
    const dryRun = getQuery(event).dryRun === 'true'
    const idemKey = getHeader(event, 'idempotency-key')
    const apiKeyId = (event.context as any).apiKeyId as string

    if (idemKey && !dryRun) {
      const prev = one(
        `SELECT status, response FROM idempotency_keys WHERE key = ? AND api_key_id = ?
                      AND created_at > datetime('now', '-1 day')`,
        idemKey,
        apiKeyId,
      )
      if (prev) {
        setResponseStatus(event, prev.status)
        setHeader(event, 'idempotent-replayed', 'true')
        return JSON.parse(prev.response)
      }
    }
    return readBody(event).then((raw) => {
      const parsed = eventSchema.safeParse(raw)
      if (!parsed.success)
        throw createError({
          statusCode: 400,
          statusMessage: 'Datos inválidos',
          data: parsed.error.issues,
        })
      const result = createEvents(m, parsed.data, dryRun)
      if (dryRun) return { data: result }
      const body = { data: result }
      setResponseStatus(event, 201)
      if (idemKey) {
        run(
          'INSERT OR REPLACE INTO idempotency_keys (key, api_key_id, status, response) VALUES (?,?,?,?)',
          idemKey,
          apiKeyId,
          201,
          JSON.stringify(body),
        )
      }
      return body
    })
  },
  { write: true },
)
