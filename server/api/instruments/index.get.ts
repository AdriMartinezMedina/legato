export default defineEventHandler(() => ({
  data: all('SELECT id, section FROM instruments ORDER BY section, id'),
}))
