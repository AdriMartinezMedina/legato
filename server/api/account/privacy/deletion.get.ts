/** Qué pasaría al borrar la cuenta: agrupaciones que lo impiden y las que se borrarían con ella. */
export default defineEventHandler((event): Api<DeletionPlan> => {
  const { user } = requireSession(event)
  return { data: deletionPlan(user.id) }
})
