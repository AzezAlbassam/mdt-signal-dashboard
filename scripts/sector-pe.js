// Sector and industry P/E history for the stock page's sectors tab. Descriptive, NOT a study:
// where a group's P/E sits in its own history says nothing tested about what comes next.
//   node scripts/sector-pe.js → pages/sector-pe.json
// A group's P/E = total market value ÷ total net income of its profitable members, which equals
// the earnings-weighted average of their P/E (price ÷ EPS), so share counts are not needed.
// Each month uses the fiscal year public then (study 7's rule), moved forward a year for a
// company whose latest fiscal year is already out today (mid-year fiscal years), as the page
// does. Members are today's stocks (survivorship: companies that left the market are missing).
import fs from 'node:fs'
import { stateAt, addMonths, lastUsableFiscalYear, liveShift } from '../engine/fairvalue.js'
import { loadUniverse } from './lib/universe.js'
import { secYears, deepYears, startOf, CUT } from './lib/sec-years.js'

// POST-HOC 2026-12-06 (plan B2, the owner): `--sec <SEC out dir> --out <file>` builds the long series for the site
// (scripts/site/data/sector-pe.json): the SEC's fiscal years before 2010 put before TradingView's (scripts/lib/sec-years.js,
// rules Y1-Y4), months from the first one any group has a P/E, and each group's start month with its reason (`from`,
// `why`). Without the flags the output is the stocks page's file exactly as before.
const argv = process.argv.slice(2), opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null }
// Plan A7 (2026-12-06): `--deep <folder>` also puts the azdeep documents' older years before them (rules Y5-Y6).
const DEEPDIR = opt('--deep'), DEEP = {}
// (sorted by document id, as compute.cjs merges them, so a later version of a document wins: '2026-12-06-r2' after '2026-12-06')
if (DEEPDIR) for (const f of fs.readdirSync(DEEPDIR).filter((x) => x.endsWith('.json')).map((x) => x.slice(0, -5)).sort().map((x) => `${x}.json`)) Object.assign(DEEP, JSON.parse(fs.readFileSync(`${DEEPDIR}/${f}`, 'utf8')).rows ?? {})
const SEC = opt('--sec'), OUT = opt('--out') ?? 'pages/sector-pe.json'
const FIRST = SEC ? '2005-12' : '2011-05'
const LAST = '2026-10'
const MIN_PROFITABLE = 5
const MIN_INDUSTRY = 8

const months = []
for (let m = FIRST; m <= LAST; m = addMonths(m, 1)) months.push(m)

const stocks = []
const seen = new Set()
for (const dir of ['data/fv', 'data/fv8']) {
  const industries = JSON.parse(fs.readFileSync(`${dir}/sectors.json`, 'utf8'))
  for (const s of loadUniverse(dir, LAST).stocks) {
    // Two share classes of one company (GOOG/GOOGL) carry the same accounts: keep one.
    const f = s.funds.at(-1)
    const key = `${f.year}|${f.rev}|${f.ni}`
    if (seen.has(s.sym) || seen.has(key)) continue
    seen.add(s.sym)
    seen.add(key)
    const secFile = SEC && `${SEC}/stocks/${s.sym.replace(':', '_')}.json`
    const add = secFile && fs.existsSync(secFile) ? secYears(JSON.parse(fs.readFileSync(secFile, 'utf8')), s.funds) : []
    if (add.length) s.funds = [...add, ...s.funds]
    const deep = DEEPDIR ? deepYears(DEEP[s.sym], s.funds) : []
    if (deep.length) s.funds = [...deep, ...s.funds]
    stocks.push({ ...s, secAdded: add.length, deepAdded: deep.length, industry: industries[s.sym]?.industry ?? null, shift: liveShift(s.funds, LAST) })
  }
}

// P/E of one group per month, with the members counted in the latest month.
function series(members) {
  const pe = months.map((m) => {
    let value = 0
    let income = 0
    let n = 0
    for (const s of members) {
      const c = s.closes.get(m)
      const st = c > 0 && stateAt(s.funds, m, lastUsableFiscalYear(m) + s.shift)
      const ni = st && s.funds.find((f) => f.year === st.fiscalYear)?.ni
      if (!(st?.eps > 0 && ni > 0)) continue
      value += (c / st.eps) * ni
      income += ni
      n += 1
    }
    return n >= MIN_PROFITABLE ? Math.round((value / income) * 10) / 10 : null
  })
  return pe
}

// the companies with a price and a profitable fiscal year on record in month m (the count series() needs 5 of)
const profitable = (members, m) => members.filter((s) => { const c = s.closes.get(m), st = c > 0 && stateAt(s.funds, m, lastUsableFiscalYear(m) + s.shift), ni = st && s.funds.find((f) => f.year === st.fiscalYear)?.ni; return st?.eps > 0 && ni > 0 }).length
// the first month any fiscal year is usable at all: May after the earliest fiscal year held
const EARLIEST = (() => { const y = Math.min(...stocks.map((s) => s.funds[0]?.year ?? Infinity)); return `${y + 1}-05` })()

const pctile = (a, p) => {
  const s = [...a].sort((x, y) => x - y)
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]
}

function group(kind, key, members) {
  const pe = series(members)
  const hist = pe.filter((x) => x != null)
  const now = pe.at(-1)
  if (hist.length < 36 || now == null) return null
  const st = SEC ? startOf(pe, months, EARLIEST, (() => { const i = pe.findIndex((x) => x != null); return i > 0 ? profitable(members, months[i - 1]) : 0 })(), MIN_PROFITABLE, stocks.filter((s) => s.deepAdded).length) : null
  return {
    kind, key, n: members.length, ...(st ?? {}),
    top: [...members].sort((a, b) => (b.closes.get(LAST) ?? 0) * (b.funds.at(-1).shares ?? 0) - (a.closes.get(LAST) ?? 0) * (a.funds.at(-1).shares ?? 0)).slice(0, 5).map((s) => s.sym),
    pe,
    p10: pctile(hist, 0.1), p50: pctile(hist, 0.5), p90: pctile(hist, 0.9),
    // Share of past months with a lower P/E than now.
    rank: hist.filter((x) => x < now).length / hist.length,
  }
}

const by = (field) => {
  const out = new Map()
  for (const s of stocks) if (s[field]) (out.get(s[field]) ?? out.set(s[field], []).get(s[field])).push(s)
  return out
}
const groups = []
for (const [key, members] of by('sector')) groups.push(group('sector', key, members))
for (const [key, members] of by('industry')) if (members.length >= MIN_INDUSTRY) groups.push(group('industry', key, members))
let kept = groups.filter(Boolean), first = FIRST, out = months
if (SEC) { // months from the first one any group has a P/E
  const i0 = Math.min(...kept.map((g) => g.pe.findIndex((x) => x != null)))
  out = months.slice(i0); first = out[0]; kept = kept.map((g) => ({ ...g, pe: g.pe.slice(i0) }))
  if (DEEPDIR) console.log(`Pine years (azdeep) added for ${stocks.filter((s) => s.deepAdded).length} stocks`)
  console.log(`SEC years before ${CUT} added for ${stocks.filter((s) => s.secAdded).length} of ${stocks.length} stocks; first usable month ${EARLIEST}; series from ${first}`)
}
fs.writeFileSync(OUT, JSON.stringify({ asOf: LAST, first, stocks: stocks.length, months: out, groups: kept, ...(SEC ? { sec: { cut: CUT, added: stocks.filter((s) => s.secAdded).length, ...(DEEPDIR ? { deep: stocks.filter((s) => s.deepAdded).length } : {}) } } : {}) }))
console.log(`stocks ${stocks.length}; sectors ${kept.filter((g) => g.kind === 'sector').length}, industries ${kept.filter((g) => g.kind === 'industry').length}`)
for (const g of kept.filter((x) => x.kind === 'sector').sort((a, b) => a.rank - b.rank)) {
  console.log(`${g.key.padEnd(24)}${g.from ? ` from ${g.from}` : ''} n ${String(g.n).padStart(3)}  now ${String(g.pe.at(-1)).padStart(6)}  p10 ${g.p10}  p50 ${g.p50}  p90 ${g.p90}  rank ${(100 * g.rank).toFixed(0)}%`)
}
