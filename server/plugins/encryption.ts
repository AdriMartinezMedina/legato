/** Al arrancar: cifra los datos bancarios que sigan en claro o con una clave antigua. */
export default defineNitroPlugin(() => {
  if (
    process.env.NODE_ENV === 'production' &&
    !process.env.LEGATO_ENCRYPTION_KEY &&
    !process.env.NUXT_PUBLIC_DEMO
  )
    logger.warn(
      '[crypto] Sin LEGATO_ENCRYPTION_KEY: los IBAN se cifran con una clave guardada en la propia BD, que no protege ante una copia de la BD',
    )
  try {
    const n = encryptAtRest()
    if (n) logger.info('[crypto] Campos bancarios cifrados o recifrados', { n })
  } catch (e) {
    logger.error('[crypto] No se pudieron cifrar los datos bancarios', { err: e })
  }
})
