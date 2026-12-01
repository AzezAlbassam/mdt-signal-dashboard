// When did each company start trading as ITSELF? A company that came to market through a blank-cheque shell (a SPAC)
// has a price history that starts with the shell's months; those are not the company's (the owner, 2026-11-29: «مب شركة
// تم الاستحواذ عليها … تعطيني تاريخها قبل الادراج»). The date is read from the company's own SEC record, never guessed
// from the price: the day its shell name ended, and its 8-K with item 5.06 ("change in shell company status").
//   node scripts/site/listing.js <computed.json> <export dir> [cache dir]   writes <export dir>/meta/azlisted.json
// 2026-12-01 (rule H1a, scripts/site/change.js): a successor issuer (form 8-K12B or 8-K12G3, e.g. a re-domiciled company)
// carries its old shell in its PREDECESSOR's SEC record; change.js finds the predecessor and runs deSpac (SHELL below) on
// it too, and stores the result in azchange/rows (meta/azlisted is unchanged).
// The result holds tickers from the private list: it is saved as the artifact document meta/azlisted, never committed.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { flatRun } from './zones.js'

export const SHELL = /\b(acquisition|merger|blank check|spac)\b|capital corp|holdings corp|investment corp|hedosophia|technology partners|growth (corp|capital)|opportunit|sponsor/i
const day = (x) => String(x).slice(0, 10)

/** { from: 'YYYY-MM', was, src } when the SEC record shows the company took over a listed shell after its saved prices
 *  begin; null otherwise. sub is data.sec.gov/submissions/CIK….json (older: its further filing pages); first is the
 *  first saved price bar, YYYY-MM-DD. The 8-K is filed within four business days of the deal closing; when a shell
 *  name and an 8-K both exist, the later of the two dates is taken. */
export function deSpac(sub, first, older = [], px = null) {
  const pages = [sub?.filings?.recent ?? {}, ...older]
  const k8 = pages.flatMap((r) => (r.form ?? []).map((f, i) => (f.startsWith('8-K') && /(^|,)5\.06(,|$)/.test(r.items?.[i] ?? '') ? r.filingDate[i] : null)))
    .filter((d) => d && d > first).sort()[0] ?? null
  const names = (sub?.formerNames ?? []).filter((n) => n.to && day(n.to) > first)
  const near = (n) => Math.abs(new Date(day(n.to)) - new Date(k8)) <= 45 * 864e5
  const was = names.find((n) => SHELL.test(n.name)) ?? (k8 ? names.find(near) : null) ?? null
  if (!was && !k8) return newRegistrant(sub, first, pages, px) ?? quietShell(sub, first, px)
  const date = [was && day(was.to), k8].filter(Boolean).sort().pop()
  return { from: date.slice(0, 7), was: was?.name ?? null,
    src: [was && `its SEC name "${was.name}" ended ${day(was.to)}`, k8 && `8-K item 5.06 (change in shell company status) filed ${k8}`].filter(Boolean).join('; ') }
}

// A former name with no shell word in it and no 8-K (Spire, once NavSight Holdings): read as a shell only when the price
// agrees, never moving more than 8% a month from its first saved month until that name ended. A change of spelling
// only ("APPLE INC" to "Apple Inc.") is not a former name.
const plain = (x) => String(x).toLowerCase().replace(/[^a-z0-9]/g, '')
function quietShell(sub, first, px) {
  const n = px ? flatRun(px.c, 0.08) : 0
  if (!n) return null
  const months = px.t.map((t) => new Date(t * 1000).toISOString().slice(0, 7)), end = months[n - 1]
  const was = (sub?.formerNames ?? []).find((x) => x.to && day(x.to) > first && plain(x.name) !== plain(sub.name) && Math.abs(new Date(day(x.to).slice(0, 7)) - new Date(end)) <= 62 * 864e5)
  return was ? { from: day(was.to).slice(0, 7), was: was.name, src: `its SEC name "${was.name}" ended ${day(was.to)}, and until then its price never moved more than 8% in a month` } : null
}

// A company registered with the SEC only AFTER its saved prices begin, through a merger filing (form S-4 or F-4): the
// earlier months belong to what it merged with (Grab and Altimeter Growth). Its own shares start the day it filed form
// 8-A12B. A plain holding-company swap (BlackRock 2024) files no S-4 for itself and no new 8-A, and is left alone.
function newRegistrant(sub, first, pages, px) {
  const born = [sub?.filings?.recent?.filingDate?.at(-1), ...(sub?.filings?.files ?? []).map((f) => f.filingFrom)].filter(Boolean).sort()[0]
  if (!born || born <= first) return null
  const all = pages.flatMap((r) => (r.form ?? []).map((f, i) => [f, r.filingDate[i]]))
  const a8 = all.filter(([f, d]) => f === '8-A12B' && d > first).map(([, d]) => d).sort()[0]
  if (!a8 || new Date(a8) - new Date(born) > 730 * 864e5 || !all.some(([f, d]) => /^[SF]-4/.test(f) && d <= a8)) return null
  // a successor filing (8-K12B) means the same listing carried on under a new parent (Broadcom 2018): only a price that
  // sat still like a shell's says otherwise
  if (all.some(([f]) => f.startsWith('8-K12B')) && !(px && flatRun(px.c))) return null
  return { from: a8.slice(0, 7), was: null, src: `it registered with the SEC only on ${born}, through a merger filing, and listed its own shares (form 8-A12B) on ${a8}` }
}

/** True when the filing page already read does not reach back to a name change that happened after the first bar. */
export const needsOlder = (sub, first) => !!sub?.filings?.files?.length && (sub.formerNames ?? []).some((n) => n.to && day(n.to) > first && day(n.to) < (sub.filings.recent?.filingDate ?? []).at(-1))

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, dir, cache = `${dir}/../sec`] = process.argv.slice(2)
  const { getter } = await import('../shariah/sec-lib.js')
  const get = getter(), stocks = JSON.parse(readFileSync(file, 'utf8')).stocks
  mkdirSync(cache, { recursive: true })
  const cik = Object.fromEntries(Object.values(get('https://www.sec.gov/files/company_tickers.json')).map((v) => [v.ticker, v.cik_str]))
  const map = {}, other = []
  let asked = 0
  for (const s of stocks) {
    if (s.market !== 'us' || !s.px?.t?.length) continue
    const c = cik[s.sym.split(':')[1].replace('.', '-')]
    if (!c) continue
    const f = `${cache}/s${c}.json`
    if (!existsSync(f)) writeFileSync(f, JSON.stringify(get(`https://data.sec.gov/submissions/CIK${String(c).padStart(10, '0')}.json`) ?? {}))
    asked += 1
    const sub = JSON.parse(readFileSync(f, 'utf8')), first = new Date(s.px.t[0] * 1000).toISOString().slice(0, 10), older = []
    const born = [sub.filings?.recent?.filingDate?.at(-1), ...(sub.filings?.files ?? []).map((x) => x.filingFrom)].filter(Boolean).sort()[0]
    if (!deSpac(sub, first) && (needsOlder(sub, first) || born > first)) for (const page of sub.filings?.files ?? []) {
      const g = `${cache}/${page.name}`
      if (!existsSync(g)) writeFileSync(g, JSON.stringify(get(`https://data.sec.gov/submissions/${page.name}`) ?? {}))
      older.push(JSON.parse(readFileSync(g, 'utf8')))
    }
    const hit = deSpac(sub, first, older, s.px)
    if (hit) map[s.sym] = hit
    else for (const n of sub.formerNames ?? []) if (n.to && day(n.to) > first) other.push(`${s.sym}: ${n.name} -> ${sub.name} (${day(n.to)})`)
  }
  mkdirSync(`${dir}/meta`, { recursive: true })
  writeFileSync(`${dir}/meta/azlisted.json`, JSON.stringify({ at: Date.now(), map }))
  console.log(`${asked} companies checked at SEC, ${Object.keys(map).length} came through a shell`)
  for (const [k, v] of Object.entries(map)) console.log(' ', k, v.from, '|', v.src)
  console.log('name changes NOT read as a shell (to be looked at):'); for (const o of other) console.log(' ', o)
}
