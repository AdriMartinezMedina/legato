export default defineEventHandler((): Api<Instrument[]> => ({
  data: all('SELECT id, section FROM instruments ORDER BY section, id'),
}))
