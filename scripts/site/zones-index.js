// Index zones tested on past years (plan B1; the owner's #10 and #11). The rules are PROTOCOL-INDEX-ZONES.md, committed
// (3d2f880) before this code was run on real data; they are repeated here. Not to be confused with scripts/site/zones.js
// (a stock's multiple against its own history) or engine/zones.js.
//   node scripts/site/zones-index.js ingest <spx.json> <ndx.json> <ixic.json> [at=<ISO time>]
//       three mcp-tv-get-ohlcv answers (SP:SPX, NASDAQ:NDX, NASDAQ:IXIC; interval 1M, format columns, count 8000,
//       date_from 1871-01-01; the raw tool answer or a saved { input, answer }) plus FRED CPIAUCSL from 1947 (fetched
//       here) -> scripts/site/data/indexes.json (public index and consumer prices, committed). The month of `at` (default
//       now) is still forming and is left out.
//   node scripts/site/zones-index.js        prints the tables, the verdicts and the hand recount (RESULTS-INDEX-ZONES.md).
//
// RULES (PROTOCOL-INDEX-ZONES.md; nothing below was tuned on the real series):
// Z1 Month m's boxes are built at the START of month m from the closes of months before it and the CPI levels published
//    by then (month m - 2 and earlier; a month without a published level takes the last one before it). L(m) = CPI(m - 2).
// Z2 Real peak PK(m) = the largest C(k) x L(m) / CPI(min(k, m - 2)) over k from the first month with a CPI level (or the
//    index's first month, if later) to m - 1.
// Z3 Growth path GP(m) = exp(a + b x m), the least-squares line of ln C(k) on k over k = m - 120 ... m - 1.
// Z4 Month m has boxes when its 120 months before all have a close and the real peak has been tracked 120 months
//    (m - 120 at or after the first month with a CPI level). The month in progress gets its boxes too (today's position).
// Z5 Zones (nested): accumulation C <= min(0.80 PK, GP); deep accumulation C <= min(0.60 PK, 0.80 GP);
//    risk C >= max(0.95 PK, 1.25 GP); high risk C >= max(0.95 PK, 1.50 GP).
// Z6 Month m ENTERS zone Z when its close is in Z and month m - 1 has boxes and its close was not in Z. Month-end closes.
// Z7 Outcomes: C(m + h) / C(m) - 1 for h = 12 and 36 months, price only, nominal; "not yet" when m + h is not finished.
// Z8 Benchmark: every month of the test period with an outcome at h. p: 10,000 draws (seededRng(20261201), restarted for
//    each index, zone and horizon) of as many such months as the zone has outcomes, without replacement; accumulation:
//    the share of draw medians >= the zone's median; risk: <=. Reading: "too few" (< 3 outcomes), "better" (p <= 0.10),
//    "no better". A zone WORKS when "better" at both horizons in at least 2 of the 3 indexes; MIXED when better
//    somewhere without that; otherwise it DOES NOT WORK.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { seededRng } from '../../engine/null-models.js'
import { monthly } from './market.js'

export const WIN = 120, HORIZONS = [12, 36], DRAWS = 10000, SEED = 20261201, P_MAX = 0.1
export const ZONES = [
  { k: 'acc', name: 'Accumulation', side: 'low', rule: 'at least 20% under its inflation-adjusted peak and at or under its 10-year growth path' },
  { k: 'deep', name: 'Deep accumulation', side: 'low', rule: 'at least 40% under its inflation-adjusted peak and at least 20% under its 10-year growth path' },
  { k: 'risk', name: 'Risk', side: 'high', rule: 'within 5% of its inflation-adjusted peak (or above it) and at least 25% over its 10-year growth path' },
  { k: 'high', name: 'High risk', side: 'high', rule: 'within 5% of its inflation-adjusted peak (or above it) and at least 50% over its 10-year growth path' },
]
export const INDEXES = [['spx', 'SP:SPX', 'S&P 500'], ['ndx', 'NASDAQ:NDX', 'Nasdaq-100'], ['comp', 'NASDAQ:IXIC', 'Nasdaq Composite']]

const mi = (ym) => +ym.slice(0, 4) * 12 + +ym.slice(5, 7) - 1
const ym = (i) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`
export const median = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : null }

/** Z1-Z5 on { 'YYYY-MM': close } and { 'YYYY-MM': CPI }: one row per month from the first close to the month after the
 *  last (the month in progress): { m, c (null when none), box: { acc, deep, risk, high } or null, pk, gp, in: {...} } */
export function boxes(closes, cpi) {
  const ms = Object.keys(closes).filter((m) => Number.isFinite(closes[m]) && closes[m] > 0).sort()
  if (!ms.length) return []
  const i0 = mi(ms[0]), i1 = mi(ms.at(-1)) + 1, C = (i) => closes[ym(i)] ?? null
  const known = Object.keys(cpi).filter((m) => Number.isFinite(cpi[m])).sort()
  if (!known.length) return []
  const levels = new Map(), lv = (i) => { if (!levels.has(i)) { let last = null; for (const k of known) { if (k > ym(i)) break; last = cpi[k] } levels.set(i, last) } return levels.get(i) }
  const p0 = Math.max(i0, mi(known[0])) // Z2: the real peak is tracked from here
  const rows = []
  let realMax = -Infinity // max of C(k) / CPI(k) over p0 <= k <= m - 2
  for (let m = i0; m <= i1; m += 1) {
    if (m - 2 >= p0 && C(m - 2) != null) realMax = Math.max(realMax, C(m - 2) / lv(m - 2))
    const row = { m: ym(m), c: m < i1 ? C(m) : null, box: null }
    let ok = m - WIN >= p0 && C(m - 1) != null && lv(m - 2) != null // Z4
    for (let k = m - WIN; ok && k < m; k += 1) if (C(k) == null) ok = false
    if (ok) {
      const pk = lv(m - 2) * Math.max(realMax, C(m - 1) / lv(m - 2)) // Z2
      let sx = 0, sy = 0, sxx = 0, sxy = 0 // Z3, x measured from m so the numbers stay small
      for (let k = m - WIN; k < m; k += 1) { const x = k - m, y = Math.log(C(k)); sx += x; sy += y; sxx += x * x; sxy += x * y }
      const b = (WIN * sxy - sx * sy) / (WIN * sxx - sx * sx), gp = Math.exp((sy - b * sx) / WIN) // the line at x = 0, month m
      row.pk = pk; row.gp = gp
      row.box = { acc: Math.min(0.8 * pk, gp), deep: Math.min(0.6 * pk, 0.8 * gp), risk: Math.max(0.95 * pk, 1.25 * gp), high: Math.max(0.95 * pk, 1.5 * gp) } // Z5
      if (row.c != null) row.in = { acc: row.c <= row.box.acc, deep: row.c <= row.box.deep, risk: row.c >= row.box.risk, high: row.c >= row.box.high }
    }
    rows.push(row)
  }
  return rows
}

/** Z6: the row indexes at which zone k is entered */
export const entries = (rows, k) => rows.flatMap((r, i) => (r.in?.[k] && rows[i - 1]?.in && !rows[i - 1].in[k] ? [i] : []))

/** Z8: the share of DRAWS random draws of n values from pool whose median is >= (side 'low') or <= ('high') med */
export function pValue(pool, n, med, side) {
  const a = [...pool], rnd = seededRng(SEED)
  let hit = 0
  for (let d = 0; d < DRAWS; d += 1) {
    for (let j = 0; j < n; j += 1) { const r = j + Math.floor(rnd() * (a.length - j)); [a[j], a[r]] = [a[r], a[j]] } // partial Fisher-Yates
    const m = median(a.slice(0, n))
    if (side === 'low' ? m >= med - 1e-12 : m <= med + 1e-12) hit += 1
  }
  return hit / DRAWS
}

/** Z6-Z8 for one index: { from, to, rows, table: [{ k, name, side, entries: [{ m, c, edge, r12, r36 }], months, now, h12, h36 }] } */
export function study(closes, cpi) {
  const rows = boxes(closes, cpi), test = rows.map((r, i) => (r.in ? i : -1)).filter((i) => i >= 0)
  if (!test.length) return { none: 'Not enough months for a single box (120 months with a close and with consumer prices are needed first)' }
  const ret = (i, h) => (rows[i + h]?.c != null ? rows[i + h].c / rows[i].c - 1 : null)
  const pool = Object.fromEntries(HORIZONS.map((h) => [h, test.map((i) => ret(i, h)).filter((x) => x != null)]))
  const last = test.at(-1)
  const table = ZONES.map((z) => {
    const ent = entries(rows, z.k).map((i) => ({ m: rows[i].m, c: rows[i].c, edge: rows[i].box[z.k], r12: ret(i, 12), r36: ret(i, 36) }))
    const hz = Object.fromEntries(HORIZONS.map((h) => {
      const xs = ent.map((e) => e[`r${h}`]).filter((x) => x != null), med = median(xs), base = median(pool[h])
      const p = xs.length >= 3 ? pValue(pool[h], xs.length, med, z.side) : null
      return [`h${h}`, { n: xs.length, med, lo: xs.length ? Math.min(...xs) : null, hi: xs.length ? Math.max(...xs) : null, base, pool: pool[h].length, p, read: p == null ? 'too few' : p <= P_MAX ? 'better' : 'no better' }]
    }))
    return { k: z.k, name: z.name, side: z.side, rule: z.rule, entries: ent, months: test.filter((i) => rows[i].in[z.k]).length, now: rows[last].in[z.k], ...hz }
  })
  return { from: rows[test[0]].m, to: rows[last].m, rows, table }
}

/** Z8: the verdict of each zone across the indexes, from { key: study } */
export function verdicts(studies) {
  const done = Object.values(studies).filter((s) => !s.none)
  return Object.fromEntries(ZONES.map((z) => {
    const t = done.map((s) => s.table.find((x) => x.k === z.k)), both = t.filter((x) => x.h12.read === 'better' && x.h36.read === 'better').length
    const some = t.some((x) => x.h12.read === 'better' || x.h36.read === 'better')
    return [z.k, { works: both >= 2 ? 'works' : some ? 'mixed' : 'does not work', both, of: done.length }]
  }))
}

const sig = (x) => (x == null ? null : +x.toPrecision(5)), r4 = (x) => (x == null ? null : +x.toFixed(4))
/** What the Market page draws, from indexes.json: { idx: { key: { name, from, to, c, b: { zone: [edge per month] }, ... } }, verdicts } */
export function izonesPanel(data) {
  const studies = Object.fromEntries(INDEXES.filter(([k]) => data?.idx?.[k]).map(([k]) => [k, study(data.idx[k].c, data.cpi)]))
  if (!Object.keys(studies).length) return { none: 'No index history has been saved for the zones yet' }
  const idx = Object.fromEntries(Object.entries(studies).map(([k, s]) => {
    const x = data.idx[k]
    if (s.none) return [k, { name: x.name, none: s.none }]
    const rows = s.rows.slice(s.rows.findIndex((r) => r.m === s.from)), live = rows.at(-1), lastC = rows.at(-2)
    return [k, {
      name: x.name, src: x.src, from: s.from, to: s.to, c: rows.slice(0, -1).map((r) => sig(r.c)),
      b: Object.fromEntries(ZONES.map((z) => [z.k, rows.map((r) => sig(r.box?.[z.k]))])), // the last one is the month in progress
      now: { m: lastC.m, c: lastC.c, zone: ['deep', 'acc', 'high', 'risk'].find((z) => lastC.in[z]) ?? null, pkM: sig(lastC.pk), gpM: sig(lastC.gp), live: live.m, pk: sig(live.pk), gp: sig(live.gp) },
      table: s.table.map((t) => ({ k: t.k, name: t.name, side: t.side, rule: t.rule, n: t.entries.length, at: t.entries.map((e) => e.m), months: t.months, now: t.now,
        ...Object.fromEntries(HORIZONS.map((h) => { const v = t[`h${h}`]; return [`h${h}`, { n: v.n, med: r4(v.med), lo: r4(v.lo), hi: r4(v.hi), base: r4(v.base), p: v.p, read: v.read }] })) })),
    }]
  }))
  return { idx, verdicts: verdicts(studies), cpiSrc: data.cpiSrc, fetched: data.fetched, draws: DRAWS, pMax: P_MAX }
}

/** one ohlcv answer -> { symbol, name, c: { 'YYYY-MM': close } }, the month of `now` (still forming) left out */
export function monthsOf(res, now = Date.now()) {
  const a = res?.answer ?? res
  if (!INDEXES.some(([, s]) => s === a?.symbol) || !['1M', '1mo'].includes(a?.interval) || !a?.bars?.t?.length) throw new Error(`expected a monthly SP:SPX, NASDAQ:NDX or NASDAQ:IXIC result, got ${a?.symbol} ${a?.interval}`)
  if (a.has_more) throw new Error(`${a.symbol}: the answer says older bars exist (has_more); ask with count 8000 and date_from 1871-01-01`)
  const cur = new Date(now).toISOString().slice(0, 7), c = {}
  a.bars.t.forEach((t, i) => { const m = new Date(t * 1000).toISOString().slice(0, 7); if (m < cur && Number.isFinite(a.bars.c[i])) c[m] = a.bars.c[i] })
  return { symbol: a.symbol, name: a.description, c }
}

const FILE = new URL('./data/indexes.json', import.meta.url)
const pc = (x) => (x == null ? '   n/a' : `${x >= 0 ? '+' : ''}${(100 * x).toFixed(1)}%`.padStart(7))
if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === 'ingest') {
  const at = process.argv.find((x) => x.startsWith('at=')), now = at ? Date.parse(at.slice(3)) : Date.now(), fetched = new Date(now).toISOString().slice(0, 10), idx = {}
  for (const file of process.argv.slice(3).filter((x) => !x.startsWith('at='))) {
    const s = monthsOf(JSON.parse(readFileSync(file, 'utf8')), now), [k, , name] = INDEXES.find(([, sym]) => sym === s.symbol), ms = Object.keys(s.c).sort()
    idx[k] = { name, symbol: s.symbol, src: `TradingView mcp-tv-get-ohlcv ${s.symbol} 1M (month-end close, price only), fetched ${fetched}`, c: s.c }
    console.log(`${s.symbol}: ${ms.length} months, ${ms[0]}..${ms.at(-1)}`)
  }
  if (Object.keys(idx).length !== 3) throw new Error('give the three answers (SP:SPX, NASDAQ:NDX, NASDAQ:IXIC): nothing written')
  const cpi = monthly(execFileSync('curl', ['-s', '--fail', '--max-time', '60', 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCSL&cosd=1947-01-01'], { maxBuffer: 1 << 26 }).toString())
  if (Object.keys(cpi)[0] !== '1947-01' || Object.keys(cpi).length < 900) throw new Error('FRED CPIAUCSL returned too little: nothing written')
  writeFileSync(FILE, JSON.stringify({ fetched, cpiSrc: `FRED CPIAUCSL (US Bureau of Labor Statistics), monthly, seasonally adjusted, fetched ${fetched}`, cpi, idx }))
  console.log(`CPI ${Object.keys(cpi)[0]}..${Object.keys(cpi).at(-1)}; written ${fileURLToPath(FILE)}`)
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!existsSync(FILE)) { console.log('scripts/site/data/indexes.json is not saved yet (run ingest first)'); process.exit(1) }
  const data = JSON.parse(readFileSync(FILE, 'utf8')), studies = Object.fromEntries(INDEXES.filter(([k]) => data.idx[k]).map(([k]) => [k, study(data.idx[k].c, data.cpi)]))
  for (const [k, s] of Object.entries(studies)) {
    console.log(`\n${data.idx[k].name}: ${s.none ?? `boxes ${s.from}..${s.to}`}`)
    if (s.none) continue
    console.log('zone               entries months now |  12m n  median     low    high  random      p read       |  36m n  median     low    high  random      p read')
    for (const t of s.table) console.log(`${t.name.padEnd(18)} ${String(t.entries.length).padStart(7)} ${String(t.months).padStart(6)} ${t.now ? 'yes' : ' no'} | ${HORIZONS.map((h) => { const v = t[`h${h}`]; return `${String(v.n).padStart(6)} ${pc(v.med)} ${pc(v.lo)} ${pc(v.hi)} ${pc(v.base)} ${v.p == null ? '     -' : v.p.toFixed(4).padStart(6)} ${v.read.padEnd(10)}` }).join(' | ')}`)
    for (const t of s.table) console.log(`  ${t.name} entries: ${t.entries.map((e) => `${e.m} close ${e.c} edge ${e.edge.toFixed(2)} 12m ${pc(e.r12).trim()} 36m ${pc(e.r36).trim()}`).join('; ') || 'none'}`)
  }
  console.log('\nverdicts:', JSON.stringify(verdicts(studies)))
}
