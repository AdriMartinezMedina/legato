// Genera los PNG fuente (icono 1024 y splash 2732) que usa `npm run assets`.
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const c = Buffer.alloc(4)
  c.writeUInt32BE(crc(td))
  return Buffer.concat([len, td, c])
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    for (let x = 0; x < size; x++)
      raw.set(pixel(x / size, y / size), y * (size * 4 + 1) + 1 + x * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const BRAND = [0x6c, 0x5c, 0xe7, 255],
  WHITE = [255, 255, 255, 255],
  CLEAR = [0, 0, 0, 0]
// Corchea simplificada: cabeza elíptica + plica + bandera, dentro de la zona segura.
function note(u, v) {
  const head = ((u - 0.42) / 0.14) ** 2 + ((v - 0.66) / 0.1) ** 2 <= 1
  const stem = u >= 0.52 && u <= 0.57 && v >= 0.26 && v <= 0.66
  const flag = u > 0.57 && u <= 0.72 && v >= 0.26 && v <= 0.5 && v <= 0.26 + (u - 0.57) * 1.6
  return head || stem || flag
}
const small = (u, v) => note(0.5 + (u - 0.5) * 6, 0.5 + (v - 0.5) * 6)

mkdirSync('assets', { recursive: true })
writeFileSync(
  'assets/icon-only.png',
  png(1024, (u, v) => (note(u, v) ? WHITE : BRAND)),
)
writeFileSync(
  'assets/icon-foreground.png',
  png(1024, (u, v) => (note(u, v) ? WHITE : CLEAR)),
)
writeFileSync(
  'assets/icon-background.png',
  png(1024, () => BRAND),
)
writeFileSync(
  'assets/splash.png',
  png(2732, (u, v) => (small(u, v) ? WHITE : BRAND)),
)
writeFileSync(
  'assets/splash-dark.png',
  png(2732, (u, v) => (small(u, v) ? WHITE : BRAND)),
)
console.log('assets generados')
