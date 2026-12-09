// Pone el nonce de la CSP (lo genera el middleware security.ts) en los scripts del HTML de Nuxt.
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('render:html', (html, { event }) => {
    const nonce = (event.context as any).cspNonce as string | undefined
    if (!nonce) return
    for (const part of ['head', 'bodyPrepend', 'body', 'bodyAppend'] as const)
      html[part] = html[part].map((chunk) => addNonce(chunk, nonce))
  })
})
