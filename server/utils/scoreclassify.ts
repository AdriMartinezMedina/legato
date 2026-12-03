import { inflateSync } from 'node:zlib'

// [instrumentId, peso, patrones]. Los instrumentos con nombre más específico pesan más
// para que «saxofón alto» no se confunda con la voz «alto».
const RULES: [string, number, RegExp][] = [
  ['saxofon', 3, /\b(sax(o|ofon|ofone|ophone|ofono)?|saxof[oó]n)\b/i],
  ['flauta', 2, /\b(flauta|flute|fl[oö]te|flaut[oi]n?|piccolo|fl[uû]te)\b/i],
  ['oboe', 2, /\b(oboe|hautbois|corno ingl[eé]s|english horn)\b/i],
  ['clarinete', 2, /\b(clarinete|clarinet|clarinetto|klarinette|clarinette|requinto)\b/i],
  ['fagot', 2, /\b(fagot|bassoon|fagotto|basson|contrafagot)\b/i],
  ['trompeta', 2, /\b(trompeta|trumpet|tromba|trompette|trompete|fl[uú]gelhorn|fiscorno)\b/i],
  ['trompa', 2, /\b(trompa|french horn|horn in|corno|cor en|waldhorn)\b/i],
  ['trombon', 2, /\b(tromb[oó]n|trombone|posaune|trombon)\b/i],
  ['bombardino', 2, /\b(bombardino|euphonium|eufonio|baritone horn|baritono horn)\b/i],
  ['tuba', 2, /\b(tuba|sousaphone|sousaf[oó]n|bombard[oó]n)\b/i],
  [
    'percusion',
    2,
    /\b(percusi[oó]n|percussion|timbales|timpani|caja|bombo|platillos|batería|bateria|lámina|laminas|xil[oó]fono|glockenspiel|redoblante)\b/i,
  ],
  ['violonchelo', 3, /\b(violonchelo|violoncello|cello|violoncel)\b/i],
  ['contrabajo', 3, /\b(contrabajo|double bass|contrabbasso|kontrabass|contrebasse)\b/i],
  ['viola', 2, /\b(viola|alto viola)\b/i],
  ['violin', 2, /\b(viol[ií]n|violino|violon|geige|violin)\b/i],
  ['soprano', 2, /\b(soprano|sopranos)\b/i],
  ['tenor', 1.5, /\b(tenor|tenores)\b/i],
  ['alto', 1, /\b(alto|altos|contralto)\b/i],
  ['bajo', 1, /\b(bajo|bajos|bass|basso|bajo coral)\b/i],
  [
    'direccion',
    1.5,
    /\b(partitura general|full score|score|conductor|direcci[oó]n|partitur|director)\b/i,
  ],
]

// Extrae el texto de los operadores Tj/TJ de un PDF (admite flujos Flate); solo la parte inicial.
export function extractPdfText(pdf: Buffer, limit = 400_000): string {
  const src = pdf.subarray(0, limit)
  const text = src.toString('latin1')
  const chunks: string[] = []
  const pull = (s: string) => {
    for (const m of s.matchAll(/\(((?:\\.|[^\\()])*)\)\s*T[jJ']?|\[((?:\\.|[^\]])*)\]\s*TJ/g)) {
      const piece = m[1] ?? m[2] ?? ''
      chunks.push(
        piece
          .replace(/\)\s*(-?\d+(?:\.\d+)?)\s*\(/g, (_, n) =>
            Math.abs(Number(n)) >= 200 ? ' ' : '',
          )
          .replace(/[()[\]]/g, '')
          .replace(/\\(.)/g, '$1'),
      )
    }
  }
  pull(text)
  let idx = 0
  while (chunks.join(' ').length < 4000) {
    const s = text.indexOf('stream', idx)
    if (s < 0) break
    const e = text.indexOf('endstream', s)
    if (e < 0) break
    let start = s + 6
    if (text[start] === '\r') start++
    if (text[start] === '\n') start++
    try {
      pull(inflateSync(src.subarray(start, e)).toString('latin1'))
    } catch {
      /* flujo no comprimido o de imagen */
    }
    idx = e + 9
  }
  return chunks.join(' ').replace(/\s+/g, ' ').trim().slice(0, 4000)
}

function score(text: string) {
  const out = new Map<string, number>()
  for (const [id, w, re] of RULES) {
    // \b de JS no reconoce letras acentuadas, así que los límites se hacen con propiedades Unicode.
    const src = re.source
      .replace(/^\\b\(/, '(?<![\\p{L}\\d])(?:')
      .replace(/\)\\b$/, ')(?![\\p{L}\\d])')
    const matches = text.match(new RegExp(src, 'giu'))
    if (matches) out.set(id, (out.get(id) ?? 0) + Math.min(matches.length, 5) * w)
  }
  return out
}

function best(scores: Map<string, number>) {
  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1])
  if (!ranked.length) return null
  const total = ranked.reduce((a, [, v]) => a + v, 0)
  return {
    id: ranked[0][0],
    share: ranked[0][1] / total,
    margin: ranked[0][1] - (ranked[1]?.[1] ?? 0),
  }
}

export type Classification = {
  instrumentId: string | null
  confidence: number
  source: 'filename' | 'text' | 'ai' | 'none'
}

export function classifyHeuristic(filename: string, pdf?: Buffer): Classification {
  const name = filename.replace(/\.pdf$/i, '').replace(/[_\-.]+/g, ' ')
  const f = best(score(name))
  if (f && f.share >= 0.6)
    return {
      instrumentId: f.id,
      confidence: Math.min(0.95, 0.6 + f.share * 0.35),
      source: 'filename',
    }
  const head = pdf ? extractPdfText(pdf) : ''
  // El título de la particella aparece al principio del texto: se pondera la cabecera.
  const t = best(score(head.slice(0, 400) + ' ' + head.slice(0, 400) + ' ' + head))
  if (t && t.share >= 0.5)
    return { instrumentId: t.id, confidence: Math.min(0.9, 0.45 + t.share * 0.4), source: 'text' }
  return { instrumentId: null, confidence: 0, source: 'none' }
}

// Si hay un modelo compatible con la API de chat de OpenAI configurado, se usa cuando la heurística duda.
async function classifyWithModel(
  filename: string,
  text: string,
  valid: string[],
): Promise<Classification | null> {
  const url = process.env.LEGATO_AI_URL
  if (!url) return null
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(process.env.LEGATO_AI_KEY
          ? { authorization: `Bearer ${process.env.LEGATO_AI_KEY}` }
          : {}),
      },
      body: JSON.stringify({
        model: process.env.LEGATO_AI_MODEL || 'gpt-4o-mini',
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: `Clasifica la particella de una partitura. Responde solo JSON {"instrumentId": string|null, "confidence": number 0-1}. instrumentId debe ser uno de: ${valid.join(', ')}.`,
          },
          { role: 'user', content: `Archivo: ${filename}\nTexto: ${text.slice(0, 1500)}` },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return null
    const j: any = await res.json()
    const parsed = JSON.parse(j.choices?.[0]?.message?.content ?? '{}')
    if (!valid.includes(parsed.instrumentId)) return null
    return {
      instrumentId: parsed.instrumentId,
      confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0)),
      source: 'ai',
    }
  } catch {
    return null
  }
}

export const MIN_CONFIDENCE = 0.6

export async function classifyScore(filename: string, pdf: Buffer): Promise<Classification> {
  const h = classifyHeuristic(filename, pdf)
  if (h.confidence >= 0.8) return h
  const valid = all('SELECT id FROM instruments').map((r) => r.id)
  const ai = await classifyWithModel(filename, extractPdfText(pdf), valid)
  if (ai && ai.confidence > h.confidence) return ai
  return h
}
