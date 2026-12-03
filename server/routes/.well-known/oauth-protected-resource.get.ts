export default defineEventHandler((event) => {
  const o = getRequestURL(event).origin
  return {
    resource: `${o}/mcp`,
    authorization_servers: [o],
    scopes_supported: SCOPES,
    bearer_methods_supported: ['header'],
  }
})
