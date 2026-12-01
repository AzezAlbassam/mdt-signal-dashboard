// The valuation backtest of PROTOCOL-VALUATION-BACKTEST.md: which valuation (one model, a family, today's Aziz Value
// method, a blend, a learned mix) has been the most accurate and the most useful, sector by sector, point in time.
//   node scripts/backtest/valuation-bt.js coverage --stmt <dir> [--bars d1,d2] [--px <dir>] [--change <rows.json>]
//     counts only: stocks and stock-dates usable per sector group (no valuation is scored).
//   node scripts/backtest/valuation-bt.js run --stmt <dir> [...] --out <dir>
//     the study (phase 2, after the protocol is committed): <out>/valuation-bt.json and report.txt.
// Pure functions first (tested in test/valuation-bt.test.js), the file reading at the end. Every rule here is the
// protocol's; the section numbers (§) point to it.
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { join } from 'node:path'
import { parseFundamentals, ttmFromQuarters, liveContext, fairValuesAt, multiplesAt, quoteShares, financialSic, spearman, holm, PARAMS, MULT_MAX } from '../../engine/fairvalue.js'
import { azizValue } from '../site/aziz.js'
import { peerMedians, ownMedian } from '../site/models.js'
import { ruleOf, throughCycle, PIPELINE } from '../site/sector.js'

const pos = (x) => Number.isFinite(x) && x > 0
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null)
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 }
const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5

// ---------------------------------------------------------------------------------------------------- §3 groups
// [name, label, SIC ranges]; first match wins; anything else is OTHER. PIPE is not a SIC group: it holds the stock-dates
// that today's method leaves without a value by rule B, D, N or M (a company before profits).
export const GROUPS = [
  ['SW', 'Software and IT services', [[7370, 7379]]],
  ['SEMI', 'Semiconductors and electronic components', [[3670, 3679]]],
  ['PHARMA', 'Pharma and biotech', [[2833, 2836], [8731, 8731]]],
  ['AERO', 'Aerospace, defense and vehicles', [[3700, 3799], [3812, 3812]]],
  ['HW', 'Machinery, electrical and computer hardware', [[3500, 3599], [3600, 3669], [3680, 3699]]],
  ['MED', 'Instruments, medical devices and health services', [[3800, 3899], [8000, 8099]]],
  ['RES', 'Oil, gas, metals, mining and coal', [[1000, 1499], [2900, 2999]]], // §3: oil and gas (13 stocks) and mining (7) are each under 15
  ['FIN', 'Financials and real estate', [[6000, 6799]]],
  ['UTIL', 'Utilities and telecom', [[4800, 4999]]],
  ['CONS', 'Consumer: food, apparel, retail, restaurants, leisure', [[2000, 2399], [2840, 2844], [3140, 3199], [3940, 3949], [5000, 5999], [7000, 7299], [7800, 7999]]],
]
export const groupOf = (sic) => { const c = +sic; return GROUPS.find(([, , r]) => r.some(([a, b]) => c >= a && c <= b))?.[0] ?? 'OTHER' }

// ---------------------------------------------------------------------------------------------------- §4 point in time
// The saved statements (scripts/sec/statements.js) keep, for a value filed more than once with the same number, only the
// LATEST filing (a 10-K repeats the two years before as comparatives). So the date a value was first public is rebuilt
// from the company's filing ledger: the earliest original 10-K (a year's figure) or 10-Q/10-K (a quarter's figure or a
// balance) filed after the period end whose own latest period reaches it. A restated value carries every version with its
// filing date, and the version public at the date is used. A value derived from others (Q4 = year - nine months) is
// public when its last input is; when that year was restated, its inputs' own (latest) filing dates are used, not
// back-dated, so a restated number is never used before it existed.
const K = /^10-KT?$/, KQ = /^10-[KQ]T?$/

/** The company's 10-K and 10-Q filings: [{ accn, filed, form, maxEnd }] by filing date. */
export function ledger(stmt) {
  const L = new Map()
  const add = (x, end = x?.end) => {
    if (!x?.accn || !x.filed) return
    const e = L.get(x.accn) ?? { accn: x.accn, filed: x.filed, form: x.form ?? '', maxEnd: '' }
    if (x.form) e.form = x.form
    if ((end ?? '') > e.maxEnd) e.maxEnd = end
    L.set(x.accn, e)
  }
  for (const part of ['fin', 'fq']) for (const a of Object.values(stmt?.[part]?.series ?? {})) for (const x of a ?? []) {
    if (!x) continue
    add(x)
    for (const v of x.versions ?? []) add(v, x.end)
    for (const f of x.from ?? []) if (typeof f === 'object') add(f)
  }
  const out = [...L.values()].filter((e) => KQ.test(e.form)).sort((a, b) => (a.filed < b.filed ? -1 : 1))
  out.form = new Map([...L.values()].map((e) => [e.accn, e.form])) // a derived value's inputs carry no form of their own
  return out
}

/** The first day value `p` (as saved) was public: 'YYYY-MM-DD', or null when it cannot be dated. */
const MEMO = [new WeakMap(), new WeakMap()] // a point's date, once per point (a stock is valued at ~60 dates)
export function availOf(p, L, backdate = true) {
  if (!p || typeof p !== 'object') return null
  const M = MEMO[+backdate]
  if (!M.has(p)) M.set(p, avail0(p, L, backdate))
  return M.get(p)
}
function avail0(p, L, backdate) {
  if (Array.isArray(p.from) && p.from.length) {
    if (p.from.some((f) => typeof f !== 'object' || !f?.filed)) return null
    const a = p.from.map((f) => availOf(f, L, backdate))
    return a.some((x) => !x) ? null : a.sort().at(-1)
  }
  if (!p.filed) return null
  const form = p.form ?? L.form?.get(p.accn) ?? ''
  if (!backdate || !KQ.test(form)) return p.filed // an 8-K release or an amendment: as filed
  const annual = p.start && days(p.start, p.end) > 300
  const first = L.find((e) => e.filed > p.end && e.maxEnd >= p.end && (annual ? K : KQ).test(e.form))
  return first && first.filed < p.filed ? first.filed : p.filed
}

/** The value of point `p` public strictly before `day` ('YYYY-MM-DD'), or null. `restatedYear`: no back-dating of inputs. */
export function valueAt(p, day, L, restatedYear = false) {
  if (!p || !Number.isFinite(p.value)) return null
  if (p.versions?.length) {
    const v = [...p.versions].sort((a, b) => (a.filed < b.filed ? -1 : 1)).filter((x) => x.filed < day).at(-1)
    return v && Number.isFinite(v.value) ? v.value : null
  }
  const a = availOf(p, L, !restatedYear)
  return a && a < day ? p.value : null
}

export const FIELDS = ['revenue', 'net_income', 'net_income_common', 'eps', 'diluted_shares', 'fcf', 'ebitda', 'total_debt', 'gross_profit', 'operating_income', 'cfo', 'dps', 'total_equity', 'cash_sti', 'shares_outstanding', 'da'] // da: addendum 1 (FFO)

/** One part of the statements ('fin' or 'fq') as public before `day`, in the { labels, ends, series } shape the engine reads. */
export function pitPart(stmt, part, day, L = ledger(stmt)) {
  const src = stmt?.[part]
  if (!src?.labels) return { labels: [], ends: [], series: Object.fromEntries(FIELDS.map((f) => [f, []])) }
  // the years whose annual figures were restated: their derived quarters are not back-dated
  const restated = new Set(Object.values(stmt.fin?.series ?? {}).flatMap((a) => (a ?? []).filter((x) => x?.versions?.length).map((x) => x.end)))
  const out = { labels: [], ends: [], series: Object.fromEntries(FIELDS.map((f) => [f, []])) }
  src.labels.forEach((label, i) => {
    const end = src.ends?.[i]
    if (!end || end >= day) return
    // a value derived from other fields of the same period (fcf = cfo - capex, ebitda = operating income + D&A) is public
    // when each of them is
    const at = (f, depth = 0) => {
      const p = src.series?.[f]?.[i]
      if (Array.isArray(p?.from) && p.from.length && p.from.every((x) => typeof x === 'string')) return depth < 3 && Number.isFinite(p.value) && p.from.every((g) => at(g, depth + 1) != null) ? p.value : null
      return valueAt(p, day, L, Array.isArray(p?.from) && p.from.some((x) => typeof x === 'object' && restated.has(x.end)))
    }
    const v = Object.fromEntries(FIELDS.map((f) => [f, at(f)]))
    // EPS derived from other fields has no filing of its own: net income to common / diluted shares, as the loader derives it
    if (v.eps == null && Number.isFinite(v.net_income_common) && pos(v.diluted_shares)) v.eps = v.net_income_common / v.diluted_shares
    if (v.revenue == null && v.net_income == null && v.eps == null) return
    out.labels.push(label)
    out.ends.push(end)
    for (const f of FIELDS) out.series[f].push({ value: v[f] })
  })
  return out
}

// ---------------------------------------------------------------------------------------------------- prices
export const mk = (y, m) => `${y}-${String(m).padStart(2, '0')}`
export const addM = (m, k) => { const t = +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1 + k; return mk(Math.floor(t / 12), (t % 12) + 1) }
const lastDay = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10)

/** Month-end closes (Map 'YYYY-MM' -> close) from daily bars { date[], close[] }; the last month only when complete. */
export function monthEnds(bars) {
  const m = new Map()
  bars.date.forEach((d, i) => { if (pos(bars.close[i])) m.set(d.slice(0, 7), bars.close[i]) })
  const last = bars.date.at(-1)
  if (last && +last.slice(8, 10) < 26) m.delete(last.slice(0, 7)) // ponytail: a month seen to the 26th is complete
  return m
}

// ---------------------------------------------------------------------------------------------------- §5 the valuers at one date
export const SINGLES = ['pe', 'pen', 'peg', 'graham', 'epv', 'dcf', 'pfcf', 'ev', 'ddm', 'ps', 'pgp', 'pbj', 'peerPE', 'peerPS', 'pen10', 'nm']
export const FAMS = ['earn', 'cash', 'sales', 'assets', 'peers']
const NOT_REPRODUCIBLE = ['fpe', 'fps', 'rdcf', 'cash'] // §5: forecasts are not saved point in time; net cash is a floor

/**
 * The stock record the site's code reads (scripts/site/compute.cjs's shape), rebuilt from what was public before the
 * end of month `m`. rec: { sym, sic, stmt, closes: Map, change }. Returns null when the stock cannot be valued then.
 */
export function stockAt(rec, m) {
  const day = lastDay(m), close = rec.closes.get(m)
  if (!pos(close)) return null
  const L = rec.L ?? (rec.L = ledger(rec.stmt))
  let fin = pitPart(rec.stmt, 'fin', day, L), fq = pitPart(rec.stmt, 'fq', day, L), months = [...rec.closes.keys()].filter((k) => k <= m).sort()
  const ch = rec.change
  if (ch?.from && m >= ch.from) { // rule H2: the history before the present business is taken out
    months = months.filter((k) => k >= ch.from)
    const keep = (p) => { const i = p.ends.map((e, j) => (e >= `${ch.from}-01` ? j : -1)).filter((j) => j >= 0); return { labels: i.map((j) => p.labels[j]), ends: i.map((j) => p.ends[j]), series: Object.fromEntries(Object.entries(p.series).map(([k, a]) => [k, i.map((j) => a[j])])) } }
    if (!ch.years) fin = keep(fin)
    fq = ch.years ? fq : keep(fq)
  }
  const funds = parseFundamentals(fin)
  if (!funds.length || days(fin.ends.at(-1), day) > 548) return null // §4: no filed year, or the last one is over 18 months old
  const closes = new Map(months.map((k) => [k, rec.closes.get(k)]))
  const last = (p, f) => { const a = p.series[f]; for (let i = a.length - 1; i >= 0; i -= 1) if (Number.isFinite(a[i].value)) return { v: a[i].value, end: p.ends[i] }; return null }
  const fy = (f) => fin.series[f].at(-1)?.value ?? null
  // twelve months: the last four consecutive quarters, the newest ending within 9 months
  const qn = fq.labels.map((l) => { const x = /^Q([1-4]) (\d{4})$/.exec(l); return x ? +x[2] * 4 + +x[1] : null })
  const ttm = (f) => {
    const i = fq.labels.length - 1
    if (i < 3 || days(fq.ends[i], day) > 274) return null
    const w = [i, i - 1, i - 2, i - 3]
    if (qn[i] - qn[i - 3] !== 3 || w.some((j) => !Number.isFinite(fq.series[f][j].value))) return null
    return w.reduce((a, j) => a + fq.series[f][j].value, 0)
  }
  const bal = (f) => { const a = last(fq, f), b = last(fin, f); return a && (!b || a.end >= b.end) ? a.v : b?.v ?? null }
  const sh = bal('shares_outstanding'), eq = bal('total_equity'), debt = bal('total_debt'), cash = bal('cash_sti')
  const ni = ttm('net_income') ?? fy('net_income'), rev = ttm('revenue') ?? fy('revenue'), eps = ttm('eps') ?? fy('eps')
  const dps = ttm('dps') ?? fy('dps'), cap = pos(sh) ? close * sh : null, cfo12 = ttm('cfo') ?? fy('cfo')
  const q = {
    close, description: '', currency: 'USD', industry: rec.group ?? groupOf(rec.sic),
    total_shares_outstanding: sh, market_cap_basic: cap, net_income_ttm: ni, earnings_per_share_diluted_ttm: eps,
    total_revenue_ttm: rev, free_cash_flow_ttm: ttm('fcf') ?? fy('fcf'), oper_income_ttm: ttm('operating_income') ?? fy('operating_income'),
    gross_margin: pos(rev) && Number.isFinite(ttm('gross_profit') ?? fy('gross_profit')) ? (100 * (ttm('gross_profit') ?? fy('gross_profit'))) / rev : null,
    price_sales_current: pos(cap) && pos(rev) ? cap / rev : null, price_book_fq: pos(cap) && Number.isFinite(eq) && eq !== 0 ? cap / eq : null,
    return_on_equity: pos(eq) && Number.isFinite(ni) ? (100 * ni) / eq : null,
    total_debt_fq: debt, cash_n_short_term_invest_fq: cash, net_debt_fq: Number.isFinite(debt) || Number.isFinite(cash) ? (debt ?? 0) - (cash ?? 0) : null,
    dividends_yield: pos(dps) ? (100 * dps) / close : 0, dividend_payout_ratio_ttm: pos(dps) && pos(eps) ? (100 * dps) / eps : null,
  }
  // the stocks page's compute() (pages/stocks.app.js), with no analysts' forecasts and no beta (§5)
  const qShares = quoteShares(q), lastF = funds.at(-1)
  if (qShares && lastF && !(lastF.shares > qShares / 1.5 && lastF.shares < qShares * 1.5)) lastF.shares = qShares
  const quarters = ttmFromQuarters({ labels: fq.labels, series: fq.series })
  const fyEnd = Date.parse(fin.ends.at(-1)) / 1000
  const live = liveContext(funds, quarters, m, qShares, fyEnd)
  const isFin = financialSic(rec.sic) || +rec.sic === 6199, reit = +rec.sic === 6798
  const fv = fairValuesAt(funds, closes, null, m, live, isFin)
  if (!fv) return null
  const st = live.state(m), now = multiplesAt(st, close)
  const capped = ['pe', 'pen', 'ev'].filter((k) => fv.values[k] > 0 && !(now[k] <= MULT_MAX))
  for (const k of capped) fv.values[k] = null
  const v = { ...fv.values }, g = st?.epsG ?? st?.revG
  if (!(g >= 0.1)) v.peg = null
  const bvps = q.price_book_fq > 0 ? close / q.price_book_fq : null, roe = Number.isFinite(q.return_on_equity) ? q.return_on_equity / 100 : null
  if (eps > 0 && bvps > 0) v.graham = Math.sqrt(22.5 * eps * bvps)
  if (bvps > 0 && roe != null && !reit && q.price_book_fq <= 4) { const x = bvps * Math.min(4, (roe - PARAMS.termGrowth) / (PARAMS.discount - PARAMS.termGrowth)); v.pbj = x > 0 ? x : null }
  if (fv.profile !== 'Financial' && Number.isFinite(q.net_debt_fq) && qShares) { const x = -q.net_debt_fq / qShares; v.cash = x > 0 ? x : null }
  const f0 = live.f0 ?? lastF, eps5 = funds.map((k) => k.eps).filter((x) => x != null).slice(-5)
  const byY = new Map(fin.labels.map((l, i) => [+l, i])), at = (f, y) => fin.series[f][byY.get(y)]?.value ?? null
  const hist = funds.map((k) => ({ y: k.year, fcf: k.fcf, gp: k.gp, shares: k.shares, eps: k.eps, rev: k.rev, ni: k.ni, dps: at('dps', k.year), da: at('da', k.year), end: fin.ends[byY.get(k.year)] }))
  const px = { t: months.map((k) => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, 1) / 1000), c: months.map((k) => rec.closes.get(k)) }
  const s = {
    sym: rec.sym, market: 'us', q, hasFin: true, noFin: false, months: months.length, quoteAt: Date.parse(day), hist, px,
    peNow: pos(eps) ? close / eps : null,
    fair: { values: v, profile: fv.profile, capped, reit },
    in: { eps: f0.eps, rev: f0.rev, ebitda: f0.ebitda, fcf: f0.fcf, epsNorm: mean(eps5), g: Number.isFinite(g) ? g : null, shares: f0.shares },
    change: ch?.from && m >= ch.from ? ch : null,
  }
  const sec = ruleOf({ T: rec.sym, sic: rec.sic, hist, cfo12, preRevenue: fv.profile === 'Pre-revenue', hand: {}, smTagged: false })
  if (sec && sec.rule !== 'G') s.sector = { rule: sec.rule, how: sec.how }
  s.talk = talkIn(rec, s, { day, eps, nic: ttm('net_income_common') ?? fy('net_income_common') ?? ni, dps, sh: qShares, eq, nd: q.net_debt_fq })
  return s
}

/** The base values of one stock-date (§5): today's method, its generic form, every model, every family. */
export function valuesOf(s, peers) {
  const now = s.quoteAt, az = azizValue(s, peers, now), azg = azizValue({ ...s, sector: undefined }, peers, now), tc = throughCycle(s)
  const v = { AZ: pos(az.az) ? az.az : null, AZG: pos(azg.az) ? azg.az : null }
  for (const m of azg.models) if (SINGLES.includes(m.k)) v[m.k] = pos(m.v) ? m.v : null
  v.pen10 = pos(tc.pen10?.v) ? tc.pen10.v : null
  v.nm = pos(tc.nm?.v) ? tc.nm.v : null
  for (const f of FAMS) v[`fam_${f}`] = azg.families.find((x) => x.k === f)?.v ?? null
  v.talk = talkValue(s.talk && { ...s.talk, pipe: PIPELINE.includes(s.sector?.rule) }, v) // addendum 1
  return { v, pipe: !v.AZ && PIPELINE.includes(s.sector?.rule) }
}

// ---------------------------------------------------------------------------------------------------- addendum 1: the talk's sector consensus
// PROTOCOL-VALUATION-BACKTEST-ADDENDUM-1.md. Each company is valued the way the talk says its sector's analysts value it,
// with the closest inputs that can be rebuilt point in time (forward P/E cannot: the stock's own-history P/E stands in).
export const TALK = { r: PARAMS.discount, g: PARAMS.termGrowth, cap: 4 } // the justified P/TBV's cost of equity, growth and cap (the site's pbj)
const inR = (c, rs) => rs.some(([a, b]) => c >= a && c <= b)
/** The talk's method for a SIC code: bank, reit, oil, util, pe (P/E alone), tech (P/E and EV/EBITDA; DCF without earnings), pe_ev. */
export function talkKind(sic) {
  const c = +sic
  if (c >= 6021 && c <= 6036) return 'bank'
  if (c === 6798) return 'reit'
  if (c === 1311) return 'oil'
  if (c >= 4900 && c <= 4999) return 'util'
  // consumer discretionary and staples, materials, energy other than producers, financials other than banks and REITs
  if (inR(c, [[1000, 1299], [1381, 1499], [1520, 1531], [2000, 2699], [2800, 2832], [2837, 2999], [3020, 3021], [3100, 3399], [3630, 3639], [3710, 3716], [3940, 3949], [5000, 5999], [6000, 6799], [7000, 7299], [7800, 7999]])) return 'pe'
  if (inR(c, [[3570, 3579], [3660, 3679], [3820, 3829], [7370, 7379]])) return 'tech'
  return 'pe_ev' // communications, industrials, health care
}
const UNITS = (cf, t) => (cf?.facts?.['us-gaap']?.[t]?.units?.USD ?? []).filter((x) => /^10-[KQ]/.test(x.form ?? ''))
/** The latest balance (instant) of the first tags, as public strictly before `day` and dated within 18 months: { v, end } or null. */
export function cfInstant(cf, tags, day) {
  const f = tags.flatMap((t) => UNITS(cf, t).filter((x) => !x.start && x.filed < day).map((x) => ({ ...x, tag: t })))
  if (!f.length) return null
  const end = f.map((x) => x.end).sort().at(-1)
  if (days(end, day) > 548) return null
  const at = f.filter((x) => x.end === end).sort((a, b) => tags.indexOf(a.tag) - tags.indexOf(b.tag) || (a.filed < b.filed ? -1 : 1))
  const t = at[0].tag, v = at.filter((x) => x.tag === t).at(-1) // the latest version of that figure public before the day
  return { v: v.val, end }
}
/** A year's flow (350-380 days) of the first tag that has it, by period end, as public strictly before `day`. */
export function cfAnnual(cf, tags, day) {
  const out = new Map()
  for (const t of [...tags].reverse()) for (const x of UNITS(cf, t).filter((y) => y.start && y.filed < day && days(y.start, y.end) >= 350 && days(y.start, y.end) <= 380).sort((a, b) => (a.filed < b.filed ? -1 : 1))) out.set(x.end, x.val)
  return out
}
export const TAGS = {
  goodwill: ['Goodwill'], intangibles: ['IntangibleAssetsNetExcludingGoodwill', 'FiniteLivedIntangibleAssetsNet'], preferred: ['PreferredStockValue'],
  gains: ['GainsLossesOnSalesOfInvestmentRealEstate', 'GainLossOnSaleOfRealEstateInvestmentProperty', 'GainLossOnSaleOfProperties'],
  sm: ['StandardizedMeasureOfDiscountedFutureNetCashFlowsRelatingToProvedOilAndGasReserves'],
}
/** The talk's extra inputs for the stock rebuilt at the date. */
export function talkIn(rec, s, { day, eps, nic, dps, sh, eq, nd }) {
  const t = { kind: talkKind(rec.sic), loss: !(eps > 0) }, cf = rec.cf, now = s.quoteAt
  if (t.kind === 'util') { // dividend level against its own history: today's dividend x its usual price / dividend
    const med = ownMedian(s, (r) => (pos(r.dps) && pos(r.shares) ? r.dps * r.shares : null), now)
    t.dyv = pos(dps) && med ? dps * med : null
  }
  if (t.kind === 'reit') { // P/FFO against its own history, FFO = net income + depreciation and amortisation - gains on property sales
    const gains = cfAnnual(cf, TAGS.gains, day)
    for (const r of s.hist) r.ffo = Number.isFinite(r.ni) && Number.isFinite(r.da) ? r.ni + r.da - (gains.get(r.end) ?? 0) : null
    const med = ownMedian(s, (r) => r.ffo, now), l = s.hist.at(-1)
    t.pffo = pos(l?.ffo) && pos(l.shares) && med ? (l.ffo / l.shares) * med : null
  }
  if (t.kind === 'bank') { // justified price to tangible book: TBV x (ROTE - g) / (r - g), at most 4x
    const tbv = Number.isFinite(eq) ? eq - (cfInstant(cf, TAGS.preferred, day)?.v ?? 0) - (cfInstant(cf, TAGS.goodwill, day)?.v ?? 0) - (cfInstant(cf, TAGS.intangibles, day)?.v ?? 0) : null
    if (pos(tbv) && pos(sh) && Number.isFinite(nic)) { const x = Math.min(TALK.cap, (nic / tbv - TALK.g) / (TALK.r - TALK.g)); t.ptbv = x > 0 ? (tbv / sh) * x : null; t.rote = nic / tbv }
  }
  if (t.kind === 'oil') { // reserve value: (standardized measure - net debt) / shares, where the 10-K tagged it
    const sm = cfInstant(cf, TAGS.sm, day)
    if (sm && pos(sh)) { const x = (sm.v - (Number.isFinite(nd) ? nd : 0)) / sh; t.res = x > 0 ? x : null }
  }
  return t
}
/** The talk's value from the stock's models and its extra inputs; null for a company before profits (rule B, D, N, M). */
export function talkValue(t, v) {
  if (!t || t.pipe) return null
  const m = (...a) => { const x = a.filter(pos); return x.length ? mean(x) : null }
  switch (t.kind) {
    case 'bank': return m(v.pe, t.ptbv)
    case 'reit': return m(t.pffo)
    case 'oil': return pos(t.res) ? t.res : m(v.pe)
    case 'util': return m(v.pe, t.dyv)
    case 'pe': return m(v.pe)
    case 'tech': return t.loss ? m(v.dcf) : m(v.pe, v.ev)
    default: return m(v.pe, v.ev)
  }
}
export const ADD = ['TALK', 'TALK50']

// ---------------------------------------------------------------------------------------------------- §5 candidates
const avail = (v, ks) => ks.map((k) => v[k]).filter(pos)
/** The fixed candidates: a function of one stock-date's base values. */
export const FIXED = {
  AZ: (v) => v.AZ, AZG: (v) => v.AZG,
  ...Object.fromEntries(SINGLES.map((k) => [k, (v) => v[k]])),
  ...Object.fromEntries(FAMS.map((f) => [`FAM_${f}`, (v) => v[`fam_${f}`]])),
  TC: (v) => { const a = avail(v, ['pen10', 'nm', 'ps']); return a.length >= 2 ? mean(a) : null },
  EW: (v) => { const a = avail(v, SINGLES); return a.length >= 3 ? mean(a) : null },
  MED: (v) => { const a = avail(v, SINGLES); return a.length >= 3 ? median(a) : null },
  ...Object.fromEntries(SINGLES.map((k) => [`B50_${k}`, (v) => { const o = avail(v, SINGLES.filter((x) => x !== k)); return pos(v[k]) && o.length >= 2 ? 0.5 * v[k] + 0.5 * mean(o) : null }])),
}
export const LEARNED = ['TOP2', 'TOP3', 'TOP5', 'IEW']
export const SELECTORS = ['WF_IC', 'WF_ERR']
export const BENCH = ['N', 'ND']
export const CANDIDATES = [...Object.keys(FIXED), ...LEARNED, ...SELECTORS]

// ---------------------------------------------------------------------------------------------------- §6 scores at one date
const lr = (o, x) => Math.log(x / o.P)
/** Spearman IC of ln(value / price) with the next 12-month total return; null under minN or for a constant value. */
export function icOf(rows, val, minN) {
  const r = rows.filter((o) => pos(val(o)))
  if (r.length < minN) return null
  const x = r.map((o) => lr(o, val(o)))
  if (x.every((a) => Math.abs(a - x[0]) < 1e-12)) return null
  return spearman(x, r.map((o) => Math.log(o.TR)))
}
export const errOf = (rows, val) => median(rows.filter((o) => pos(val(o))).map((o) => Math.abs(Math.log(val(o) / o.P12))))
/** 1 when the cheapest fifth (highest value / price) beat the group's median total return, 0 when not, null under 10. */
export function hitOf(rows, val) {
  if (rows.length < 10) return null
  const x = rows.map((o) => lr(o, val(o)))
  if (x.every((a) => Math.abs(a - x[0]) < 1e-12)) return null
  const top = rows.map((o, i) => [x[i], o.TR]).sort((a, b) => b[0] - a[0]).slice(0, Math.floor(rows.length / 5))
  return median(top.map((a) => a[1])) > median(rows.map((o) => o.TR)) ? 1 : 0
}

// ---------------------------------------------------------------------------------------------------- §7 statistics
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

/**
 * Block bootstrap over dates: blocks are runs of `H` consecutive date indices (one horizon), resampled with replacement.
 * series: { name: [value or null per test date] }; idx: the test dates' indices. Returns { name: { mean, lo, hi, pLE0, pGE0 } }.
 */
export function bootstrap(series, idx, { H = 4, B = 10000, seed = 20261201 } = {}) {
  const i0 = Math.min(...idx), nb = Math.floor((Math.max(...idx) - i0) / H) + 1
  const out = {}, names = Object.keys(series), R = rng(seed)
  const sums = {}, cnt = {}
  for (const n of names) { sums[n] = Array(nb).fill(0); cnt[n] = Array(nb).fill(0); series[n].forEach((x, j) => { if (Number.isFinite(x)) { const b = Math.floor((idx[j] - i0) / H); sums[n][b] += x; cnt[n][b] += 1 } }) }
  const draws = Object.fromEntries(names.map((n) => [n, []]))
  for (let b = 0; b < B; b += 1) {
    const pick = Array.from({ length: nb }, () => Math.floor(R() * nb))
    for (const n of names) { let s = 0, c = 0; for (const k of pick) { s += sums[n][k]; c += cnt[n][k] } if (c) draws[n].push(s / c) }
  }
  for (const n of names) {
    const x = series[n].filter(Number.isFinite), d = draws[n].sort((a, b) => a - b)
    if (!x.length || !d.length) { out[n] = null; continue }
    out[n] = { mean: mean(x), n: x.length, lo: d[Math.floor(0.025 * d.length)], hi: d[Math.ceil(0.975 * d.length) - 1],
      pLE0: (1 + d.filter((y) => y <= 0).length) / (d.length + 1), pGE0: (1 + d.filter((y) => y >= 0).length) / (d.length + 1) }
  }
  return out
}

// ---------------------------------------------------------------------------------------------------- §5-§8 the study
export const DEFAULTS = { H: 4, minN: 8, minTrain: 8, minStocks: 15, minTest: 12, minIC: 0.05, minErrGain: 0.03, alpha: 0.05, B: 10000, seed: 20261201 }

/**
 * obs: [{ sym, g, d (quarterly date index), P, P12, TR, v: base values }]. Per group, in date order: the fixed candidates,
 * the learned ones (trained on the dates whose outcome was known: index <= d - H), the walk-forward selectors, the scores
 * per date; then the test-period summaries, the bootstrap and the decision rule (§8).
 */
export function analyse(obs, opt = {}) {
  const o = { ...DEFAULTS, ...opt }
  const groups = {}
  for (const g of [...new Set(obs.map((x) => x.g))].sort()) groups[g] = group(obs.filter((x) => x.g === g), g, o)
  // §8: one Holm family over every group's two decision tests
  const tests = []
  for (const [g, r] of Object.entries(groups)) if (r.status === 'ok') { tests.push([g, 'WF_IC', r.sum.WF_IC.ic?.pLE0 ?? 1]); tests.push([g, 'WF_ERR', r.sum.WF_ERR.dErr?.pGE0 ?? 1]) }
  const adj = holm(tests.map((t) => t[2]))
  tests.forEach(([g, k], i) => { groups[g].holm[k] = adj[i] })
  for (const r of Object.values(groups)) if (r.status === 'ok') r.decision = decide(r, o)
  // addendum 1: its own Holm family, each addendum candidate on both arms in every decided group
  const ta = []
  for (const [g, r] of Object.entries(groups)) if (r.status === 'ok') for (const k of ADD) { ta.push([g, `${k}|ic`, r.sum[k].ic?.pLE0 ?? 1]); ta.push([g, `${k}|err`, r.sum[k].dErr?.pGE0 ?? 1]) }
  holm(ta.map((t) => t[2])).forEach((p, i) => { groups[ta[i][0]].holmAdd[ta[i][1]] = p })
  for (const r of Object.values(groups)) if (r.status === 'ok') r.decisionAdd = decideAdd(r, o)
  return { opt: o, groups }
}

/** Addendum 1's decision for one group: §8's two arms applied to each addendum candidate against today's method. */
export function decideAdd(r, o = DEFAULTS) {
  const s = r.sum, ref = s[r.ref].ic?.mean ?? -Infinity
  const ic = ADD.filter((k) => (r.holmAdd[`${k}|ic`] ?? 1) < o.alpha && s[k].ic?.mean >= o.minIC && s[k].ic.mean >= ref && s[k].dErr?.mean <= 0).sort((a, b) => s[b].ic.mean - s[a].ic.mean)
  if (ic.length) return { adopt: ic[0], arm: 'IC', why: 'its test-period IC is positive (Holm), at least the minimum effect and at least today\'s, and its error is not worse' }
  const er = ADD.filter((k) => (r.holmAdd[`${k}|err`] ?? 1) < o.alpha && s[k].dErr?.mean <= -o.minErrGain && (s[k].ic?.mean ?? -Infinity) >= ref).sort((a, b) => s[a].dErr.mean - s[b].dErr.mean)
  if (er.length) return { adopt: er[0], arm: 'error', why: 'its test-period error is lower by the minimum effect (Holm) and its IC is at least today\'s' }
  return { adopt: null, why: 'neither addendum candidate passed the rule: today\'s method stays' }
}

function group(rows, g, o) {
  const ref = g === 'PIPE' ? 'AZG' : 'AZ'
  const byD = new Map()
  for (const x of rows) if (pos(x.v[ref]) && pos(x.P) && pos(x.P12) && pos(x.TR)) (byD.get(x.d) ?? byD.set(x.d, []).get(x.d)).push(x)
  const D = [...byD.keys()].filter((d) => byD.get(d).length >= o.minN).sort((a, b) => a - b)
  const st = {} // st[d] = { raw: { single: { ic, err } }, eff: { cand: { ic, err, hit } }, val: Map(row -> { cand: value }) }
  const comp = {}, picks = {}
  for (const d of D) {
    const R = byD.get(d), T = D.filter((j) => j <= d - o.H)
    const vals = new Map(R.map((x) => [x, Object.fromEntries(Object.entries(FIXED).map(([k, f]) => [k, f(x.v)]))]))
    const raw = Object.fromEntries(SINGLES.map((k) => [k, { ic: icOf(R, (x) => x.v[k], o.minN), err: errOf(R, (x) => x.v[k]) }]))
    // learned candidates and the drift benchmark, from the training dates only
    const L = learn(st, T, o)
    comp[d] = L.top
    for (const x of R) {
      const v = vals.get(x)
      for (const k of [2, 3, 5]) { const a = avail(x.v, L.top[k] ?? []); v[`TOP${k}`] = a.length ? mean(a) : null }
      if (L.w) { let s = 0, w = 0; for (const [k, wk] of Object.entries(L.w)) if (pos(x.v[k])) { s += wk * x.v[k]; w += wk } v.IEW = w ? s / w : null } else v.IEW = null
      v.N = x.P
      v.ND = L.drift != null ? x.P * Math.exp(L.drift) : null
      v.TALK = pos(x.v.talk) ? x.v.talk : null // addendum 1: scored, never in the selectors' pool
      v.TALK50 = pos(x.v.talk) && pos(x.v[ref]) ? 0.5 * x.v.talk + 0.5 * x.v[ref] : null
    }
    const sel = select(st, T, o)
    picks[d] = sel
    for (const x of R) { const v = vals.get(x); v.WF_IC = sel ? v[sel.ic] : null; v.WF_ERR = sel ? v[sel.err] : null }
    const eff = (k) => (x) => vals.get(x)[k] ?? x.v[ref]
    const e = {}
    for (const k of [...CANDIDATES, ...BENCH, ...ADD]) e[k] = { ic: BENCH.includes(k) ? null : icOf(R, eff(k), o.minN), err: errOf(R, eff(k)), hit: BENCH.includes(k) ? null : hitOf(R, eff(k)),
      cov: R.filter((x) => pos(vals.get(x)[k])).length / R.length }
    st[d] = { raw, eff: e, n: R.length, lret: median(R.map((x) => Math.log(x.P12 / x.P))), vals, R }
  }
  const test = D.filter((d) => picks[d])
  const stocks = new Set(test.flatMap((d) => byD.get(d).map((x) => x.sym)))
  const res = { group: g, ref, dates: D.length, testDates: test.length, stocks: stocks.size, stockDates: test.reduce((a, d) => a + st[d].n, 0), holm: {}, holmAdd: {} }
  if (stocks.size < o.minStocks || test.filter((d) => st[d].eff[ref].ic != null).length < o.minTest) return { ...res, status: 'insufficient' }
  // test-period summaries; one bootstrap for every series so that comparisons are paired
  const series = {}
  for (const k of [...CANDIDATES, ...BENCH, ...ADD]) {
    series[`${k}|ic`] = test.map((d) => st[d].eff[k].ic)
    series[`${k}|hit`] = test.map((d) => st[d].eff[k].hit)
    series[`${k}|dErr`] = test.map((d) => st[d].eff[k].err - st[d].eff[ref].err)
    series[`${k}|dIC`] = test.map((d) => (st[d].eff[k].ic == null || st[d].eff[ref].ic == null ? null : st[d].eff[k].ic - st[d].eff[ref].ic))
  }
  const bs = bootstrap(series, test, o)
  const sum = {}
  for (const k of [...CANDIDATES, ...BENCH, ...ADD]) {
    const errs = test.flatMap((d) => st[d].R.map((x) => { const v = st[d].vals.get(x)[k] ?? x.v[ref]; return Math.abs(Math.log(v / x.P12)) }))
    sum[k] = { err: median(errs), errDate: mean(test.map((d) => st[d].eff[k].err)), cov: mean(test.map((d) => st[d].eff[k].cov)), ic: bs[`${k}|ic`], hit: bs[`${k}|hit`], dErr: bs[`${k}|dErr`], dIC: bs[`${k}|dIC`] }
  }
  const ks = CANDIDATES.filter((k) => sum[k].ic)
  holm(ks.map((k) => sum[k].ic.pLE0)).forEach((p, i) => { sum[ks[i]].icHolm = p }) // descriptive, within the group
  const fin = select(st, D, o) // the choice made with every date: what the site would use if the selector is adopted
  return { ...res, status: 'ok', sum, final: fin && { ...fin, top: learn(st, D, o).top }, picks: Object.fromEntries(test.map((d) => [d, picks[d]])) }
}

/** What the training dates T teach: the best k singles by mean IC, inverse-error weights, the median log return. */
function learn(st, T, o) {
  const ok = T.filter((d) => st[d])
  if (ok.length < o.minTrain) return { top: {}, w: null, drift: null }
  const ic = {}, er = {}
  for (const k of SINGLES) {
    const a = ok.map((d) => st[d].raw[k].ic).filter(Number.isFinite), b = ok.map((d) => st[d].raw[k].err).filter(Number.isFinite)
    if (a.length >= o.minTrain) ic[k] = mean(a)
    if (b.length >= o.minTrain && mean(b) > 0) er[k] = mean(b)
  }
  const order = Object.keys(ic).sort((a, b) => ic[b] - ic[a] || SINGLES.indexOf(a) - SINGLES.indexOf(b))
  return { top: { 2: order.slice(0, 2), 3: order.slice(0, 3), 5: order.slice(0, 5) }, w: Object.keys(er).length ? Object.fromEntries(Object.entries(er).map(([k, e]) => [k, 1 / e ** 2])) : null,
    drift: median(ok.map((d) => st[d].lret)) }
}

/** The walk-forward picks from the training dates T: highest mean IC (ties: lower error) and lowest mean error (ties: higher IC). */
function select(st, T, o) {
  const ok = T.filter((d) => st[d])
  if (ok.length < o.minTrain) return null
  const pool = [...Object.keys(FIXED), ...LEARNED]
  const m = Object.fromEntries(pool.map((k) => [k, { ic: mean(ok.map((d) => st[d].eff[k].ic).filter(Number.isFinite)), err: mean(ok.map((d) => st[d].eff[k].err).filter(Number.isFinite)) }]))
  const byIc = pool.filter((k) => m[k].ic != null).sort((a, b) => m[b].ic - m[a].ic || m[a].err - m[b].err)
  const byErr = pool.filter((k) => m[k].err != null).sort((a, b) => m[a].err - m[b].err || (m[b].ic ?? -1) - (m[a].ic ?? -1))
  return byIc.length && byErr.length ? { ic: byIc[0], err: byErr[0] } : null
}

/** §8 the decision rule for one group. */
export function decide(r, o = DEFAULTS) {
  const s = r.sum, ref = s[r.ref], a = s.WF_IC, b = s.WF_ERR
  const icOk = (r.holm.WF_IC ?? 1) < o.alpha && a.ic?.mean >= o.minIC && a.ic.mean >= (ref.ic?.mean ?? -Infinity) && a.dErr?.mean <= 0
  if (icOk) return { adopt: 'WF_IC', use: r.final.ic, top: r.final.top, why: 'its test-period IC is positive (Holm), at least the minimum effect and at least today\'s, and its error is not worse' }
  const errOk = (r.holm.WF_ERR ?? 1) < o.alpha && b.dErr?.mean <= -o.minErrGain && (b.ic?.mean ?? -Infinity) >= (ref.ic?.mean ?? -Infinity)
  if (errOk) return { adopt: 'WF_ERR', use: r.final.err, top: r.final.top, why: 'its test-period error is lower by the minimum effect (Holm) and its IC is at least today\'s' }
  return { adopt: null, use: r.ref, why: 'no selector passed the rule: today\'s method stays' }
}

// ---------------------------------------------------------------------------------------------------- data (I/O)
const gz = (f) => JSON.parse(f.endsWith('.gz') ? gunzipSync(readFileSync(f)) : readFileSync(f, 'utf8'))
export const DATES = (() => { const a = []; for (let y = 2010; y <= 2025; y += 1) for (const m of [3, 6, 9, 12]) if (y < 2025 || m <= 9) a.push(mk(y, m)); return a })() // §2

/** Month-end closes for `sym` from the first source that has it (daily bars, monthly bars, the saved monthly closes), the
 *  later sources filling only months the earlier ones lack; prices put on the statements' split basis (§4). */
export function closesFor(sym, stmt, { bars = [], px }) {
  const f = sym.replace(':', '_'), m = new Map()
  let lastBar = null
  const put = (mm, d) => { for (const [k, c] of mm) if (!m.has(k)) m.set(k, c); if (d && (!lastBar || d > lastBar)) lastBar = d }
  for (const dir of bars) for (const name of [`${f}.json.gz`, `${f}__1D.json.gz`]) { const p = join(dir, name); if (existsSync(p)) { const b = gz(p); put(monthEnds(b), b.date.at(-1)) } }
  for (const dir of bars) { const p = join(dir, `${f}__1M.json.gz`); if (existsSync(p)) { const b = gz(p); const mm = new Map(b.date.map((d, i) => [d.slice(0, 7), b.close[i]]).filter(([, c]) => pos(c))); mm.delete(b.date.at(-1)?.slice(0, 7)); put(mm, b.date.at(-1)) } }
  if (px) { const p = join(px, `${sym}.json`); if (existsSync(p)) { const c = gz(p).px; if (c?.t) { const mm = new Map(c.t.map((t, i) => [new Date(t * 1000).toISOString().slice(0, 7), c.c[i]]).filter(([, x]) => pos(x))); const d = new Date(c.t.at(-1) * 1000).toISOString().slice(0, 10); put(mm, d) } } }
  // a split the statements put on today's basis after the prices were saved
  const k = (stmt.splits ?? []).filter((s) => s.confirmed !== false && lastBar && s.date > lastBar).reduce((a, s) => a * s.ratio, 1)
  if (k !== 1) for (const [key, c] of m) m.set(key, c / k)
  return m
}

/** Dividends per share paid in (m, m+12 months], from the fiscal years' dividends per share, by months of overlap. */
export function dividends(stmt, m) {
  const a = lastDay(m), b = lastDay(addM(m, 12)), s = stmt.fin?.series?.dps ?? []
  let d = 0
  for (const p of s) { if (!p || !Number.isFinite(p.value) || !p.start) continue; const o = Math.max(0, days(p.start > a ? p.start : a, p.end < b ? p.end : b)); d += (p.value * o) / Math.max(1, days(p.start, p.end)) }
  return d
}

/** Addendum 1: the company facts (only the tags it reads) of a bank, REIT or oil and gas producer, from the SEC cache. */
function factsFor(stmt, dir) {
  if (!dir || !['bank', 'reit', 'oil'].includes(talkKind(stmt.sic)) || !stmt.cik) return null
  const p = join(dir, `data.sec.gov_api_xbrl_companyfacts_CIK${String(stmt.cik).padStart(10, '0')}.json`)
  if (!existsSync(p)) return null
  const u = gz(p).facts?.['us-gaap'] ?? {}
  return { facts: { 'us-gaap': Object.fromEntries(Object.values(TAGS).flat().filter((t) => u[t]).map((t) => [t, u[t]])) } }
}

export function load(args) {
  const change = args.change && existsSync(args.change) ? gz(args.change).rows ?? {} : {}
  const recs = []
  for (const f of readdirSync(args.stmt).filter((x) => x.endsWith('.json'))) {
    const stmt = gz(join(args.stmt, f)), sym = stmt.sym
    if (!stmt.fin?.labels?.length || !stmt.sic) continue
    const c = change[sym] ?? {}
    recs.push({ sym, sic: +stmt.sic, group: groupOf(stmt.sic), stmt, closes: closesFor(sym, stmt, args), change: c.change ?? null, out: c.ai || c.treasury ? c.change?.from ?? '0000-00' : null, cf: factsFor(stmt, args.facts) })
  }
  return recs
}

/** Every stock-date (§3, §4): the base values and the outcome. `onlyCount`: no outcome is read. */
export function panel(recs, dates = DATES, onlyCount = false) {
  const obs = []
  dates.forEach((m, d) => {
    const ss = []
    for (const r of recs) {
      if (r.out != null && m >= r.out) continue // rules P and T: an AI-infrastructure or crypto-treasury company from its change month
      let s = null
      try { s = stockAt(r, m) } catch { s = null }
      if (s) ss.push([r, s])
    }
    const peers = peerMedians(ss.map(([, s]) => s))
    for (const [r, s] of ss) {
      const { v, pipe } = valuesOf(s, peers)
      const P12 = r.closes.get(addM(m, 12))
      const x = { sym: r.sym, g: pipe ? 'PIPE' : r.group, d, m, P: s.q.close, v }
      if (!onlyCount) Object.assign(x, { P12: P12 ?? null, TR: pos(P12) ? (P12 + dividends(r.stmt, m)) / s.q.close : null })
      else x.has12 = pos(P12)
      obs.push(x)
    }
  })
  return obs
}

function argsOf(a) {
  const o = { bars: ['data/us/bars', 'data/harmonic/bars'] }
  for (let i = 1; i < a.length; i += 2) o[a[i].replace(/^--/, '')] = a[i + 1]
  if (typeof o.bars === 'string') o.bars = o.bars.split(',')
  return o
}

export function report(r) {
  const L = [`Valuation backtest (PROTOCOL-VALUATION-BACKTEST.md), run ${new Date().toISOString().slice(0, 10)}`, '']
  const f = (x, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : '-')
  for (const [g, x] of Object.entries(r.groups)) {
    L.push(`== ${g}: ${x.stocks} stocks, ${x.stockDates} stock-dates, ${x.testDates} test dates (reference ${x.ref}) — ${x.status}`)
    if (x.status !== 'ok') { L.push(''); continue }
    L.push(`   decision: ${x.decision.adopt ? `ADOPT ${x.decision.adopt} -> ${x.decision.use}${/^TOP/.test(x.decision.use) ? ` [${x.decision.top[x.decision.use.slice(3)].join(', ')}]` : ''}` : `keep ${x.ref}`} (${x.decision.why}); Holm p: IC ${f(x.holm.WF_IC)}, error ${f(x.holm.WF_ERR)}`)
    L.push('   candidate        err   err/date  dErr [95% CI]          IC [95% CI]            p(Holm)  dIC     hit   cover')
    if (x.decisionAdd) L.push(`   addendum 1: ${x.decisionAdd.adopt ? `ADOPT ${x.decisionAdd.adopt} (${x.decisionAdd.arm} arm)` : 'keep ' + x.ref} (${x.decisionAdd.why}); Holm p: ${ADD.map((k) => `${k} IC ${f(x.holmAdd[`${k}|ic`])}, error ${f(x.holmAdd[`${k}|err`])}`).join('; ')}`)
    for (const k of [...CANDIDATES, ...BENCH, ...ADD]) { const s = x.sum[k]; L.push(`   ${k.padEnd(14)} ${f(s.err)}  ${f(s.errDate)}  ${f(s.dErr?.mean)} [${f(s.dErr?.lo)}, ${f(s.dErr?.hi)}]  ${f(s.ic?.mean)} [${f(s.ic?.lo)}, ${f(s.ic?.hi)}]  ${f(s.icHolm)}  ${f(s.dIC?.mean)}  ${f(s.hit?.mean, 2)}  ${f(s.cov, 2)}`) }
    L.push('')
  }
  return L.join('\n')
}

async function main() {
  const [cmd] = process.argv.slice(2), a = argsOf(process.argv.slice(2))
  if (!['coverage', 'run'].includes(cmd) || !a.stmt) { console.error('usage: valuation-bt.js coverage|run --stmt <dir> [--bars d1,d2] [--px <dir>] [--change <rows.json>] [--facts <SEC cache dir>] [--out <dir>]'); process.exit(2) }
  const recs = load(a)
  if (cmd === 'coverage') { // §3: counts only
    const obs = panel(recs, DATES, true), c = {}
    for (const x of obs) {
      const g = (c[x.g] ??= { stocks: new Set(), valued: 0, withOutcome: 0, perDate: {}, talk: 0 })
      if (!(x.g === 'PIPE' ? x.v.AZG : x.v.AZ)) continue
      g.valued += 1
      if (x.v.talk > 0) g.talk += 1
      if (x.has12) { g.withOutcome += 1; g.stocks.add(x.sym); g.perDate[x.m] = (g.perDate[x.m] ?? 0) + 1 }
    }
    console.log('group   stocks  stock-dates valued  with 12-month outcome  (= stock-years)  dates with >=8 stocks  first..last such date')
    for (const [g, x] of Object.entries(c).sort()) { const ok = Object.entries(x.perDate).filter(([, n]) => n >= 8).map(([m]) => m).sort(); console.log(`${g.padEnd(7)} ${String(x.stocks.size).padStart(6)}  ${String(x.valued).padStart(18)}  ${String(x.withOutcome).padStart(21)}  ${(x.withOutcome / 4).toFixed(0).padStart(15)}  ${String(ok.length).padStart(21)}  ${ok[0] ?? '-'}..${ok.at(-1) ?? '-'}  talk's own value ${((100 * x.talk) / Math.max(1, x.valued)).toFixed(0)}%`) }
    console.log(`universe: ${recs.length} stocks with filed annual statements and a SIC code; outside the study (rules P/T): ${recs.filter((r) => r.out != null).length}`)
    return
  }
  if (!a.out) throw new Error('--out <dir> is required')
  mkdirSync(a.out, { recursive: true })
  const r = analyse(panel(recs).filter((x) => pos(x.P12) && pos(x.TR)))
  writeFileSync(join(a.out, 'valuation-bt.json'), JSON.stringify(r, null, 1))
  writeFileSync(join(a.out, 'report.txt'), report(r))
  console.log(report(r))
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1) })
