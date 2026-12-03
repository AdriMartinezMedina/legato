import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  isValidIban,
  normalizeIban,
  maskIban,
  sepaText,
  buildPain008,
  parseCsv,
  periodInterval,
  isoDate,
} from '../server/utils/society.ts'

test('IBAN: válido, espacios, dígitos de control y longitud por país', () => {
  assert.ok(isValidIban('ES91 2100 0418 4502 0005 1332'))
  assert.ok(isValidIban('de89370400440532013000'))
  assert.ok(!isValidIban('ES9121000418450200051333'))
  assert.ok(!isValidIban('ES91210004184502000513'))
  assert.ok(!isValidIban('1234'))
  assert.ok(!isValidIban(''))
  assert.equal(normalizeIban(' es91 2100 '), 'ES912100')
  assert.equal(maskIban('ES9121000418450200051332'), 'ES91••••1332')
  assert.equal(maskIban(null), null)
})

test('sepaText elimina acentos y caracteres no permitidos', () => {
  assert.equal(sepaText('Peña & Ñoño <S.L.>'), 'Pena Nono S.L.')
  assert.equal(sepaText('a'.repeat(100)).length, 70)
})

const creditor = {
  name: 'Agrupación Musical Ñ',
  iban: 'ES9121000418450200051332',
  creditorId: 'ES12ZZZ12345678',
}
const tx = (over = {}) => ({
  endToEnd: 'E1',
  cents: 1050,
  name: 'José <Pérez>',
  iban: 'DE89370400440532013000',
  mandateId: 'M1',
  signedAt: '2024-01-01',
  concept: 'Cuota 2025 & más',
  seq: 'FRST',
  ...over,
})

test('pain.008: totales, separación FRST/RCUR y escape XML', () => {
  const x = buildPain008({
    msgId: 'MSG1',
    createdAt: new Date('2025-01-01T10:00:00Z'),
    collectionDate: '2025-02-01',
    creditor,
    txs: [
      tx(),
      tx({ endToEnd: 'E2', cents: 2000, seq: 'RCUR' }),
      tx({ endToEnd: 'E3', cents: 500, seq: 'RCUR' }),
    ],
  })
  assert.match(x, /<NbOfTxs>3<\/NbOfTxs><CtrlSum>35\.50<\/CtrlSum>/)
  assert.equal((x.match(/<PmtInf>/g) || []).length, 2)
  assert.match(x, /<SeqTp>FRST<\/SeqTp>/)
  assert.match(x, /<SeqTp>RCUR<\/SeqTp>/)
  assert.match(x, /<NbOfTxs>2<\/NbOfTxs><CtrlSum>25\.00<\/CtrlSum>/)
  assert.ok(!x.includes('<Pérez>') && !x.includes('Ñ'))
  assert.match(x, /Cuota 2025 {2}mas|Cuota 2025 mas/)
  assert.match(x, /<IBAN>ES9121000418450200051332<\/IBAN>/)
})

test('pain.008: sin transacciones de un tipo no emite su bloque', () => {
  const x = buildPain008({
    msgId: 'M',
    createdAt: new Date(),
    collectionDate: '2025-02-01',
    creditor,
    txs: [tx()],
  })
  assert.equal((x.match(/<PmtInf>/g) || []).length, 1)
  assert.ok(!x.includes('RCUR'))
})

test('CSV: separadores, comillas, BOM y líneas vacías', () => {
  assert.deepEqual(parseCsv('\uFEFFnombre;email\r\nAna;a@x.es\r\n\r\n"Gil; Luis";l@x.es'), [
    ['nombre', 'email'],
    ['Ana', 'a@x.es'],
    ['Gil; Luis', 'l@x.es'],
  ])
  assert.deepEqual(parseCsv('a,b\n"x ""y""","l1\nl2"'), [
    ['a', 'b'],
    ['x "y"', 'l1\nl2'],
  ])
})

test('periodos y fechas', () => {
  assert.equal(periodInterval('2025'), 'year')
  assert.equal(periodInterval('2025-Q3'), 'quarter')
  assert.equal(periodInterval('2025-12'), 'month')
  for (const bad of ['2025-Q5', '2025-13', '25', 'abc', ''])
    assert.equal(periodInterval(bad), null, bad)
  assert.ok(isoDate('2024-02-29'))
  assert.ok(!isoDate('2025-02-29'))
  assert.ok(!isoDate('2025-2-1'))
})
