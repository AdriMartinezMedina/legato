import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { deflateSync } from 'node:zlib'
import {
  quote,
  tierFor,
  verifyStripeSignature,
  FREE_LIMIT,
  TIERS,
} from '../server/utils/billing.ts'
import { classifyHeuristic, extractPdfText } from '../server/utils/scoreclassify.ts'

const pdf = (content, compress = false) => {
  const body = compress
    ? deflateSync(Buffer.from(content, 'latin1'))
    : Buffer.from(content, 'latin1')
  return Buffer.concat([
    Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Length ' +
        body.length +
        (compress ? ' /Filter /FlateDecode' : '') +
        ' >>\nstream\n',
    ),
    body,
    Buffer.from('\nendstream\nendobj\n%%EOF'),
  ])
}

test('precios: gratis hasta 20 y tramos por miembros', () => {
  assert.deepEqual(
    [0, 1, 20].map((n) => quote(n).free),
    [true, true, true],
  )
  assert.equal(quote(21).yearly, 9900)
  assert.equal(quote(40).yearly, 9900)
  assert.equal(quote(41).yearly, 14900)
  assert.equal(quote(300).yearly, 39900)
  assert.equal(quote(301).custom, true)
  assert.equal(quote(-5).members, 0)
  assert.equal(tierFor(FREE_LIMIT), null)
  // anual = 10 mensualidades ("2 meses gratis")
  for (const t of TIERS) assert.equal(t.yearly, t.monthly * 10)
  assert.equal(quote(30).monthlyEquivalent, 825)
})

test('firma del webhook de Stripe', () => {
  const secret = 'whsec_test',
    payload = '{"id":"evt_1"}',
    now = 1_700_000_000_000
  const t = Math.floor(now / 1000)
  const sig = createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex')
  assert.equal(verifyStripeSignature(payload, `t=${t},v1=${sig}`, secret, now), true)
  assert.equal(
    verifyStripeSignature(payload, `t=${t},v1=${'0'.repeat(64)},v1=${sig}`, secret, now),
    true,
  ) // varias firmas
  assert.equal(verifyStripeSignature(payload + ' ', `t=${t},v1=${sig}`, secret, now), false) // cuerpo alterado
  assert.equal(verifyStripeSignature(payload, `t=${t},v1=${sig}`, 'otro', now), false)
  assert.equal(verifyStripeSignature(payload, `t=${t},v1=${sig}`, secret, now + 301_000), false) // repetición tardía
  assert.equal(verifyStripeSignature(payload, `t=${t},v1=abc`, secret, now), false)
  assert.equal(verifyStripeSignature(payload, undefined, secret, now), false)
  assert.equal(verifyStripeSignature(payload, `t=${t},v1=${sig}`, '', now), false)
})

test('clasificación por nombre de archivo', () => {
  const cases = {
    'Marcha - Clarinete 1.pdf': 'clarinete',
    'trombón_2.pdf': 'trombon',
    'Trumpet in Bb.pdf': 'trompeta',
    'Saxofón alto.pdf': 'saxofon',
    'Violoncello.pdf': 'violonchelo',
    'Contrabajo.pdf': 'contrabajo',
    'Bombardino 1º.pdf': 'bombardino',
    'Flute 2.pdf': 'flauta',
    'Tuba.pdf': 'tuba',
    'Coro - Sopranos.pdf': 'soprano',
    'Viola.pdf': 'viola',
    'Violín I.pdf': 'violin',
    'Percusión.pdf': 'percusion',
    'Euphonium.pdf': 'bombardino',
  }
  for (const [name, expected] of Object.entries(cases)) {
    const c = classifyHeuristic(name)
    assert.equal(c.instrumentId, expected, name)
    assert.equal(c.source, 'filename')
    assert.ok(c.confidence >= 0.6 && c.confidence <= 0.95)
  }
  assert.equal(classifyHeuristic('scan0001.pdf').instrumentId, null)
  assert.equal(classifyHeuristic('scan0001.pdf').confidence, 0)
})

test('clasificación por texto del PDF (sin comprimir y con Flate)', () => {
  const plain = pdf('BT /F1 24 Tf (Marcha Real) Tj ET BT (Clarinete en Sib 1) Tj ET')
  assert.match(extractPdfText(plain), /Clarinete en Sib 1/)
  const a = classifyHeuristic('scan.pdf', plain)
  assert.equal(a.instrumentId, 'clarinete')
  assert.equal(a.source, 'text')
  const packed = pdf('BT [(Trombón) -250 (2º)] TJ ET BT (Pasodoble) Tj ET', true)
  assert.equal(classifyHeuristic('scan.pdf', packed).instrumentId, 'trombon')
  // el nombre manda sobre el texto
  assert.equal(classifyHeuristic('Tuba.pdf', plain).instrumentId, 'tuba')
  // basura y PDF sin texto no revientan
  assert.equal(
    classifyHeuristic('x.pdf', Buffer.from('%PDF-1.4\nstream\nxxxx\nendstream')).instrumentId,
    null,
  )
  assert.equal(classifyHeuristic('x.pdf', Buffer.from('%PDF-1.4')).instrumentId, null)
})
