// Datos de ejemplo para Legato. Uso: node scripts/seed.mjs [URL]   (por defecto http://localhost:3000)
// Usa la API real, así que el servidor debe estar en marcha. Con LEGATO_REGISTER_LIMIT alto si se repite mucho.
const BASE = (process.argv[2] || process.env.LEGATO_URL || 'http://localhost:3000').replace(
  /\/$/,
  '',
)
const PASSWORD = 'legato-demo'
const ADMIN = 'admin@legato.demo'

async function api(path, { method = 'GET', body, cookie } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  return { status: res.status, json, cookie: res.headers.get('set-cookie')?.split(';')[0] }
}
async function ok(path, opts) {
  const r = await api(path, opts)
  if (r.status >= 300)
    throw new Error(`${opts?.method ?? 'GET'} ${path} -> ${r.status} ${JSON.stringify(r.json)}`)
  return r
}

const local = (days, hour, min = 0) => {
  const d = new Date(Date.now() + days * 864e5)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(hour)}:${p(min)}:00`
}
const ymd = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10)

async function account(name, email) {
  const r = await api('/api/auth/register', {
    method: 'POST',
    body: { name, email, password: PASSWORD, acceptTerms: true },
  })
  if (r.status === 409 || r.status === 400)
    throw new Error(`${email} ya existe: parece que los datos de ejemplo ya se cargaron`)
  if (r.status >= 300)
    throw new Error(`registro de ${email}: ${r.status} ${JSON.stringify(r.json)}`)
  return { cookie: r.cookie, id: r.json.data.id, name, email }
}

async function main() {
  console.log(`Sembrando datos en ${BASE} ...`)
  if (
    (await api('/api/auth/login', { method: 'POST', body: { email: ADMIN, password: PASSWORD } }))
      .status === 200
  ) {
    console.log('Los datos de ejemplo ya existen. Entra con', ADMIN, '/', PASSWORD)
    return
  }
  const admin = await account('Marta Directora', ADMIN)
  const players = [
    await account('Luis Trompeta', 'luis@legato.demo'),
    await account('Carmen Clarinete', 'carmen@legato.demo'),
    await account('Pablo Percusión', 'pablo@legato.demo'),
  ]

  const g = (
    await ok('/api/groups', {
      method: 'POST',
      cookie: admin.cookie,
      body: {
        displayName: 'Banda Municipal La Armonía',
        musicStyle: 'Banda sinfónica',
        locality: 'Valencia',
        country: 'España',
      },
    })
  ).json.data
  const gid = g.id
  const G = (p) => `/api/groups/${gid}${p}`
  const post = (p, body) => ok(G(p), { method: 'POST', cookie: admin.cookie, body })

  // Músicos: tres con cuenta y el resto sin cuenta (placeholders)
  const instruments = (await api('/api/instruments')).json.data.map((i) => i.id)
  const pick = (...c) => c.find((i) => instruments.includes(i)) ?? instruments[0]
  const instOf = {
    trompeta: pick('trompeta'),
    clarinete: pick('clarinete'),
    percusion: pick('percusion', 'bombo', 'caja'),
  }
  for (const [u, i] of [
    [players[0], instOf.trompeta],
    [players[1], instOf.clarinete],
    [players[2], instOf.percusion],
  ]) {
    await ok('/api/groups/join', {
      method: 'POST',
      cookie: u.cookie,
      body: { code: g.inviteCode, mainInstrumentId: i },
    })
  }
  const names = [
    'Ana Flauta',
    'Bruno Fagot',
    'Clara Saxo',
    'David Trombón',
    'Elena Oboe',
    'Fran Tuba',
    'Gloria Trompa',
    'Hugo Caja',
    'Irene Flautín',
    'Jorge Bombardino',
  ]
  const inst = [
    'flauta',
    'fagot',
    'saxofon',
    'trombon',
    'oboe',
    'tuba',
    'trompa',
    'caja',
    'flautin',
    'bombardino',
  ]
  for (let i = 0; i < names.length; i++)
    await post('/members', { displayName: names[i], mainInstrumentId: pick(inst[i]) })
  const members = (await ok(G('/members'), { cookie: admin.cookie })).json.data
  console.log(`  ${members.length} músicos`)

  // Repertorio
  for (const [title, composer, tags] of [
    ['Pasodoble Valencia', 'J. Padilla', ['pasodoble']],
    ['Himno de la Comunidad Valenciana', 'J. Serrano', ['himno']],
    ['Pepita Greus', 'J. Serrano', ['pasodoble']],
    ['Marcha Real', 'Anónimo', ['himno']],
    ['Suite Mediterránea', 'A. Pérez', ['concierto']],
  ]) {
    await post('/repertoire', { title, composer, tags })
  }

  // Eventos: ensayos semanales (serie con pasado y futuro) y dos actuaciones
  await post('/events', {
    type: 'practice',
    title: 'Ensayo general',
    startsAt: local(-14, 20),
    endsAt: local(-14, 22),
    locality: 'Local de ensayo',
    repeat: { frequency: 'weekly', until: local(35, 20) },
  })
  await post('/events', {
    type: 'performance',
    title: 'Concierto de Navidad',
    startsAt: local(21, 19),
    endsAt: local(21, 21),
    locality: 'Teatro Principal',
    description: 'Traje de gala. Llegada 18:00.',
  })
  await post('/events', {
    type: 'performance',
    title: 'Desfile de Fallas',
    startsAt: local(-30, 18),
    endsAt: local(-30, 21),
    locality: 'Centro histórico',
  })
  const evs = (await ok(G('/events'), { cookie: admin.cookie })).json.data
  console.log(`  ${evs.length} eventos`)
  const upcoming = evs
    .filter((e) => e.startsAt > local(0, 0))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0]
  if (upcoming) {
    await ok(G(`/events/${upcoming.id}/rsvp`), {
      method: 'PUT',
      cookie: players[0].cookie,
      body: { forecast: 'confirmed' },
    })
    await ok(G(`/events/${upcoming.id}/rsvp`), {
      method: 'PUT',
      cookie: players[1].cookie,
      body: { forecast: 'declined', declineReason: 'Trabajo' },
    })
  }

  // Comunicación, inventario y pagos
  await post('/communications', {
    format: 'post',
    title: 'Bienvenidos a Legato',
    body: 'Aquí publicaremos los avisos de la banda.',
  })
  await post('/communications', {
    format: 'survey',
    title: '¿Qué día prefieres para el ensayo extra?',
    options: ['Martes', 'Jueves', 'Sábado'],
  })
  for (const [category, name, serial] of [
    ['Viento metal', 'Trompeta Yamaha YTR-2330', 'YT-0012'],
    ['Percusión', 'Bombo 28"', 'BO-0003'],
    ['Uniformidad', 'Chaqueta de gala talla M', 'UN-0101'],
  ]) {
    await post('/inventory', { category, name, serial })
  }
  await post('/payments', {
    type: 'income',
    concept: 'Subvención ayuntamiento',
    amount: 1500,
    method: 'transfer',
  })
  await post('/payments', {
    type: 'expense',
    concept: 'Alquiler del local',
    amount: 300,
    method: 'transfer',
  })

  // Sociedad musical
  const S = (p, body, method = 'POST') =>
    ok(G('/society' + p), { method, cookie: admin.cookie, body })
  await S(
    '/settings',
    {
      creditorName: 'Sociedad Musical La Armonia',
      creditorIban: 'ES9121000418450200051332',
      creditorId: 'ES12ZZZ12345678',
      publicSignup: true,
      welcome: 'Hazte socio y apoya a tu banda.',
    },
    'PUT',
  )
  const anual = (await S('/plans', { name: 'Socio anual', amountCents: 6000, interval: 'year' }))
    .json.data.id
  const mensual = (
    await S('/plans', { name: 'Socio mensual', amountCents: 500, interval: 'month' })
  ).json.data.id
  const ibans = [
    'ES9121000418450200051332',
    'DE89370400440532013000',
    'FR1420041010050500013M02606',
    'ES7921000813610123456789',
  ]
  const socios = []
  const surnames = [
    'García',
    'López',
    'Martínez',
    'Sánchez',
    'Pérez',
    'Gómez',
    'Ruiz',
    'Díaz',
    'Moreno',
    'Alonso',
    'Navarro',
    'Torres',
  ]
  for (let i = 0; i < surnames.length; i++) {
    const s = (
      await S('/members', {
        fullName: `Socio ${surnames[i]}`,
        email: `socio${i + 1}@legato.demo`,
        nif: `${10000000 + i}${'TRWAGMYFPDXB'[i]}`,
        phone: `6000000${String(i).padStart(2, '0')}`,
        feePlanId: i % 3 === 0 ? mensual : anual,
        ...(i < ibans.length + 2 ? { iban: ibans[i % ibans.length] } : {}),
      })
    ).json.data
    socios.push(s)
  }
  await S('/members', {
    fullName: 'Solicitante Pendiente',
    email: 'pendiente@legato.demo',
    status: 'pending',
    feePlanId: anual,
  })
  // Un socio vinculado al músico con cuenta, para ver el portal
  await S(
    `/members/${socios[0].id}`,
    { membershipId: members.find((m) => m.displayName === players[0].name)?.id },
    'PATCH',
  )
  const year = String(new Date().getFullYear())
  await S('/fees/generate', { period: year, dueDate: ymd(20) })
  const pays = (await ok(G('/society/payments'), { cookie: admin.cookie })).json.data
  for (const p of pays.slice(0, 3)) await S(`/payments/${p.id}`, { status: 'paid' }, 'PATCH')
  await S('/payments', {
    memberId: socios[2].id,
    concept: 'Cuota atrasada',
    amountCents: 6000,
    method: 'transfer',
    dueDate: ymd(-20),
  })
  await S('/sepa/batches', { collectionDate: ymd(7) })
  await S('/board', { memberId: socios[1].id, role: 'Presidente' })
  await S('/board', { memberId: socios[2].id, role: 'Tesorero' })
  await S('/mailings', {
    subject: 'Asamblea general',
    body: 'Os convocamos a la asamblea anual el próximo mes.',
  })

  console.log('\nListo. Credenciales (contraseña para todos: ' + PASSWORD + '):')
  console.log(`  Administradora: ${ADMIN}`)
  for (const p of players) console.log(`  Músico:         ${p.email}`)
  console.log(
    `  Alta pública:   ${BASE}/s/${(await ok(G(''), { cookie: admin.cookie })).json.data.username}`,
  )
}

main().catch((e) => {
  console.error('Error:', e.message)
  process.exit(1)
})
