import handler from '../../../../groups/[id]/communications/index.get'

// Misma lógica y permisos que la API interna, expuesta bajo autenticación por API key/OAuth.
export default defineV1((event) => handler(event) as any)
