export default defineNitroPlugin(() => {
  if (process.env.LEGATO_SCHEDULER === 'off') return
  const tick = () => runJobs().catch((e) => console.error('[jobs]', e))
  setTimeout(tick, 5_000).unref()
  setInterval(tick, 5 * 60_000).unref()
})
