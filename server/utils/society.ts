const IBAN_LEN: Record<string, number> = {
  ES: 24,
  FR: 27,
  DE: 22,
  PT: 25,
  IT: 27,
  NL: 18,
  BE: 16,
  GB: 22,
  AD: 24,
  IE: 22,
  AT: 20,
  CH: 21,
  LU: 20,
}

export const normalizeIban = (s: string) => s.replace(/\s+/g, '').toUpperCase()

export function isValidIban(raw: string): boolean {
  const iban = normalizeIban(raw)
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false
  const expected = IBAN_LEN[iban.slice(0, 2)]
  if (expected && iban.length !== expected) return false
  const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) =>
    String(c.charCodeAt(0) - 55),
  )
  let rem = 0
  for (const ch of digits) rem = (rem * 10 + Number(ch)) % 97
  return rem === 1
}

export const maskIban = (iban?: string | null) =>
  iban ? `${iban.slice(0, 4)}••••${iban.slice(-4)}` : null

/** Texto permitido en SEPA: sin acentos, solo el juego de caracteres básico. */
export const sepaText = (s: string, max = 70) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9/\-?:().,'+ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)

const xml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export type SepaTx = {
  endToEnd: string
  cents: number
  name: string
  iban: string
  mandateId: string
  signedAt: string
  concept: string
  seq: 'FRST' | 'RCUR'
}
export type SepaCreditor = { name: string; iban: string; creditorId: string }

const eur = (c: number) => (c / 100).toFixed(2)

/** Remesa de adeudo directo SEPA CORE (pain.008.001.02), una orden de pago por tipo de secuencia. */
export function buildPain008(opts: {
  msgId: string
  createdAt: Date
  collectionDate: string
  creditor: SepaCreditor
  txs: SepaTx[]
}): string {
  const { msgId, createdAt, collectionDate, creditor, txs } = opts
  const total = txs.reduce((a, t) => a + t.cents, 0)
  const cdtr = sepaText(creditor.name)
  const infs = (['FRST', 'RCUR'] as const)
    .map((seq) => {
      const list = txs.filter((t) => t.seq === seq)
      if (!list.length) return ''
      const sum = list.reduce((a, t) => a + t.cents, 0)
      return (
        `<PmtInf><PmtInfId>${xml(msgId.slice(0, 28) + '-' + seq)}</PmtInfId><PmtMtd>DD</PmtMtd><NbOfTxs>${list.length}</NbOfTxs><CtrlSum>${eur(sum)}</CtrlSum>` +
        `<PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl><LclInstrm><Cd>CORE</Cd></LclInstrm><SeqTp>${seq}</SeqTp></PmtTpInf>` +
        `<ReqdColltnDt>${collectionDate}</ReqdColltnDt><Cdtr><Nm>${xml(cdtr)}</Nm></Cdtr><CdtrAcct><Id><IBAN>${normalizeIban(creditor.iban)}</IBAN></Id></CdtrAcct>` +
        `<CdtrAgt><FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId></CdtrAgt><ChrgBr>SLEV</ChrgBr>` +
        `<CdtrSchmeId><Id><PrvtId><Othr><Id>${xml(creditor.creditorId)}</Id><SchmeNm><Prtry>SEPA</Prtry></SchmeNm></Othr></PrvtId></Id></CdtrSchmeId>` +
        list
          .map(
            (t) =>
              `<DrctDbtTxInf><PmtId><EndToEndId>${xml(t.endToEnd.slice(0, 35))}</EndToEndId></PmtId><InstdAmt Ccy="EUR">${eur(t.cents)}</InstdAmt>` +
              `<DrctDbtTx><MndtRltdInf><MndtId>${xml(t.mandateId.slice(0, 35))}</MndtId><DtOfSgntr>${t.signedAt}</DtOfSgntr></MndtRltdInf></DrctDbtTx>` +
              `<DbtrAgt><FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId></DbtrAgt><Dbtr><Nm>${xml(sepaText(t.name))}</Nm></Dbtr>` +
              `<DbtrAcct><Id><IBAN>${normalizeIban(t.iban)}</IBAN></Id></DbtrAcct><RmtInf><Ustrd>${xml(sepaText(t.concept, 140))}</Ustrd></RmtInf></DrctDbtTxInf>`,
          )
          .join('') +
        '</PmtInf>'
      )
    })
    .join('')
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.008.001.02"><CstmrDrctDbtInitn>` +
    `<GrpHdr><MsgId>${xml(msgId.slice(0, 35))}</MsgId><CreDtTm>${createdAt.toISOString().slice(0, 19)}</CreDtTm><NbOfTxs>${txs.length}</NbOfTxs><CtrlSum>${eur(total)}</CtrlSum>` +
    `<InitgPty><Nm>${xml(cdtr)}</Nm></InitgPty></GrpHdr>${infs}</CstmrDrctDbtInitn></Document>`
  )
}

/** CSV con separador `,` o `;`, comillas dobles y saltos de línea dentro de campos. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '')
  const first = src.split(/\r?\n/, 1)[0] ?? ''
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ','
  const rows: string[][] = []
  let row: string[] = [],
    cell = '',
    q = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (q) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"'
          i++
        } else q = false
      } else cell += c
    } else if (c === '"') q = true
    else if (c === sep) {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      cell = ''
      if (row.some((v) => v.trim())) rows.push(row)
      row = []
    } else cell += c
  }
  row.push(cell)
  if (row.some((v) => v.trim())) rows.push(row)
  return rows.map((r) => r.map((v) => v.trim()))
}

export const periodInterval = (period: string): 'year' | 'quarter' | 'month' | null =>
  /^\d{4}$/.test(period)
    ? 'year'
    : /^\d{4}-Q[1-4]$/.test(period)
      ? 'quarter'
      : /^\d{4}-(0[1-9]|1[0-2])$/.test(period)
        ? 'month'
        : null

export const isoDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  !Number.isNaN(Date.parse(s + 'T00:00:00Z')) &&
  new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s
export const today = () => new Date().toISOString().slice(0, 10)

export function logSociety(
  groupId: string,
  societyMemberId: string,
  action: string,
  detail?: string,
) {
  run(
    'INSERT INTO society_history (id, group_id, society_member_id, action, detail) VALUES (?,?,?,?,?)',
    uid(),
    groupId,
    societyMemberId,
    action,
    detail ?? null,
  )
}
