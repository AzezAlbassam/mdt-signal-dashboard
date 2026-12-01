// The valuation backtest of PROTOCOL-VALUATION-BACKTEST.md: which valuation (one model, a family, today's Aziz Value
// method, a blend, a learned mix) has been the most accurate and the most useful, sector by sector, point in time.
//   node scripts/backtest/valuation-bt.js coverage --stmt <dir> [--bars d1,d2] [--px <dir>] [--change <rows.json>]
//     counts only: stocks and stock-dates usable per sector group (no valuation is scored).
//   node scripts/backtest/valuation-bt.js run --stmt <dir> [...] --out <dir>
//     the study (phase 2, after the protocol is committed): <out>/valuation-bt.json and report.txt.
//     Also PROTOCOL-VALUATION-BACKTEST-ADDENDUM-1.md (the talk's sector consensus, scored beside the original) and
//     PROTOCOL-VALUATION-BACKTEST-ADDENDUM-2.md (analyse2: ten new candidates, ALL and SECT, development / gap / held-out).
// Pure functions first (tested in test/valuation-bt.test.js), the file reading at the end. Every rule here is the
// protocol's; the section numbers (§) point to it.
// POST-HOC 2026-12-01 (the independent code review of that day, finding 6; fixed in models.js ownMedian in adb1795): the
// own-history medians read a fiscal year only from 3 months after its own `end`. Before, ownMedian and this file's ownEV
// read the year labelled `calendar year - 1`, so some months used a year that had not ended or been filed yet (a year
// ending in May read from the January before; a December year in January and February). ownEV now uses ownMedian's rule
// (models.js yearAt). The three studies were rerun on the same inputs: each RESULTS file's "POST-HOC correction,
// 2026-12-01" section. The protocols are unchanged.
// Second POST-HOC fix, same day, same finding: `nm` and `pen10` (sector.js throughCycle, imported here) read each month's
// fiscal year by its label (`ufy`); they now use yearAt too (sector.js r6). Rerun again on the same inputs: each RESULTS
// file's second POST-HOC section of 2026-12-01.
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync, statSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { gunzipSync } from 'node:zlib'
import { join } from 'node:path'
import { parseFundamentals, ttmFromQuarters, liveContext, fairValuesAt, multiplesAt, quoteShares, financialSic, spearman, holm, PARAMS, MULT_MAX } from '../../engine/fairvalue.js'
import { azizValue } from '../site/aziz.js'
import { peerMedians, ownMedian, yearAt } from '../site/models.js'
import { ruleOf, throughCycle, PIPELINE, semiOf } from '../site/sector.js'
import { changeSentence } from '../site/change.js'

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

export const FIELDS = ['revenue', 'net_income', 'net_income_common', 'eps', 'diluted_shares', 'fcf', 'ebitda', 'total_debt', 'gross_profit', 'operating_income', 'cfo', 'dps', 'total_equity', 'cash_sti', 'shares_outstanding', 'da', 'total_assets'] // da: addendum 1 (FFO); total_assets: addendum 2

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
  const hist = funds.map((k) => ({ y: k.year, fcf: k.fcf, gp: k.gp, shares: k.shares, eps: k.eps, rev: k.rev, ni: k.ni, dps: at('dps', k.year), da: at('da', k.year), end: fin.ends[byY.get(k.year)],
    ebit: at('operating_income', k.year), cfo: at('cfo', k.year), ta: at('total_assets', k.year), debt: k.debt, eq: at('total_equity', k.year) })) // ebit..eq: addendum 2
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
  // addendum 2 §4: the 12-month figures (last four quarters, else the latest year), the latest balances, last year's equity
  const t12 = (f) => ttm(f) ?? fy(f), hy = hist.filter((r) => pos(r.rev)), h0 = hy.at(-1), h3 = h0 && hy.find((r) => r.y === h0.y - 3)
  s.a2 = { sic: +rec.sic, fin: fv.profile === 'Financial', close, sh: qShares, debt, ta: bal('total_assets'), eq, eqPrev: fin.series.total_equity.at(-2)?.value ?? null,
    ebit: t12('operating_income'), gp: t12('gross_profit'), cfo: cfo12, rev, ni, nic: ttm('net_income_common') ?? fy('net_income_common') ?? ni,
    g3: h3 ? Math.min(1, Math.max(-0.5, (h0.rev / h3.rev) ** (1 / 3) - 1)) : null }
  return s
}

/** The base values of one stock-date (§5): today's method, its generic form, every model, every family. */
export function valuesOf(s, peers) {
  const now = s.quoteAt, az = azizValue(s, peers, now), azg = azizValue({ ...s, sector: undefined }, peers, now), tc = throughCycle(s, now)
  const v = { AZ: pos(az.az) ? az.az : null, AZG: pos(azg.az) ? azg.az : null }
  for (const m of azg.models) if (SINGLES.includes(m.k)) v[m.k] = pos(m.v) ? m.v : null
  v.pen10 = pos(tc.pen10?.v) ? tc.pen10.v : null
  v.nm = pos(tc.nm?.v) ? tc.nm.v : null
  for (const f of FAMS) v[`fam_${f}`] = azg.families.find((x) => x.k === f)?.v ?? null
  v.talk = talkValue(s.talk && { ...s.talk, pipe: PIPELINE.includes(s.sector?.rule) }, v) // addendum 1
  Object.assign(v, a2Values(s)) // addendum 2: the single-stock candidates (the cross-sectional ones are set in panel())
  // addendum 2 §3: REF = today's method as live, i.e. AZ plus rule S (pgp where ruleOf gives no rule and the stock is not
  // Financial, as aziz.js's semiValue; AZ where pgp has no value). v.pgp is the same model value semiValue reads.
  const semiS = !!s.a2 && !s.sector && !!semiOf(s.a2.sic) && s.fair.profile !== 'Financial'
  v.REF = semiS && pos(v.pgp) ? v.pgp : v.AZ
  return { v, pipe: !v.AZ && PIPELINE.includes(s.sector?.rule), semiS }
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
  return { v: v.val, end, tag: t, form: v.form, filed: v.filed, accn: v.accn } // tag..accn: for the site's view (scripts/site/views.js)
}
/** A year's flow (350-380 days) of the first tag that has it, by period end, as public strictly before `day`. */
export function cfAnnual(cf, tags, day) {
  const out = new Map()
  for (const t of [...tags].reverse()) for (const x of UNITS(cf, t).filter((y) => y.start && y.filed < day && days(y.start, y.end) >= 350 && days(y.start, y.end) <= 380).sort((a, b) => (a.filed < b.filed ? -1 : 1))) out.set(x.end, x.val)
  return out
}
export const TAGS = {
  goodwill: ['Goodwill'], intangibles: ['IntangibleAssetsNetExcludingGoodwill', 'FiniteLivedIntangibleAssetsNet'], preferred: ['PreferredStockValue', 'PreferredStockLiquidationPreferenceValue'],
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
function select(st, T, o, pool = [...Object.keys(FIXED), ...LEARNED]) {
  const ok = T.filter((d) => st[d])
  if (ok.length < o.minTrain) return null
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

// ---------------------------------------------------------------------------------------------------- addendum 2
// PROTOCOL-VALUATION-BACKTEST-ADDENDUM-2.md: ten new candidates, two selectors over the larger pool, the all-stocks group
// and SECT, scored on a development period (dates 0-52), a gap (53-55) and a held-out period (56-62) whose every choice
// is frozen with the development dates. The original analyse() above is untouched: its numbers cannot move.
export const A2 = { r: 0.09, omega: 0.62 } // §5.1: the cost of equity and the Fama-French persistence (1 - 0.38), fixed
const qtile = (a, p) => { const s = [...a].sort((x, y) => x - y), h = (s.length - 1) * p, i = Math.floor(h); return s[i] + (h - i) * ((s[i + 1] ?? s[i]) - s[i]) }
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))

/** ownMedian's rule (scripts/site/models.js) on EV ÷ a yearly figure, EV = close × shares + debt of the same fiscal row. */
export function ownEV(s, f, now) {
  const px = s.px, out = []
  if (!px?.t?.length || !s.hist?.length) return null
  const from = now / 1000 - 60 * 30.44 * 86400, yearOf = yearAt(s, now)
  px.t.forEach((t, i) => {
    const c = px.c[i]
    if (t < from || !pos(c)) return
    const row = yearOf(t) // POST-HOC 2026-12-01: a year from its end + 3 months, as ownMedian (was: its label <= calendar year - 1)
    if (!row || !pos(row.shares) || !pos(f(row))) return
    const x = (c * row.shares + (Number.isFinite(row.debt) ? row.debt : 0)) / f(row)
    if (pos(x) && x <= MULT_MAX) out.push(x)
  })
  return out.length >= 12 ? median(out) : null
}

/** Residual income (§5.1 `ri`): (B + ω·(NI - r·B₋₁) ÷ (1 + r - ω)) ÷ shares; B > 0 and a positive result. */
export function riValue({ B, B1, nic, sh }) {
  if (!pos(B) || !Number.isFinite(nic) || !pos(sh)) return null
  const ae = nic - A2.r * (Number.isFinite(B1) ? B1 : B), x = (B + (A2.omega * ae) / (1 + A2.r - A2.omega)) / sh
  return pos(x) ? x : null
}
/** Margin reversion (§5.1 `mrm`): sales a share × (m̄ + ω·(m₁₂ - m̄)) × the own-history P/E; m̄ the median of ≥ 3 of the last 5 years. */
export function mrmValue({ rev, ni, sh, margins, medPE }) {
  if (!pos(rev) || !Number.isFinite(ni) || !pos(sh) || !pos(medPE) || margins.length < 3) return null
  const mb = median(margins), mh = mb + A2.omega * (ni / rev - mb), x = (rev / sh) * mh * medPE
  return pos(x) ? x : null
}

/** The single-stock candidates of §5.1 for one rebuilt stock-date. EV, cash-flow and gross-profit ones: none for a
 *  Financial profile (rule F). Own-history ones: none under rule H3's cut, as aziz.js does for its own-history models. */
export function a2Values(s) {
  const out = { evebit: null, evgp: null, pcfo: null, mrm: null, ri: null }, a = s.a2, now = s.quoteAt
  if (!a || !pos(a.sh)) return out
  const cut = changeSentence(s.change, '', now), debt = Number.isFinite(a.debt) ? a.debt : 0, per = (x) => (pos(x) ? x : null)
  if (!cut && !a.fin) {
    const mE = ownEV(s, (r) => r.ebit, now), mG = ownEV(s, (r) => r.gp, now), mC = ownMedian(s, (r) => r.cfo, now)
    if (pos(a.ebit) && mE) out.evebit = per((mE * a.ebit - debt) / a.sh)
    if (pos(a.gp) && mG) out.evgp = per((mG * a.gp - debt) / a.sh)
    if (pos(a.cfo) && mC) out.pcfo = per((mC * a.cfo) / a.sh)
  }
  if (!cut) out.mrm = mrmValue({ rev: a.rev, ni: a.ni, sh: a.sh, medPE: ownMedian(s, (r) => r.ni, now), margins: s.hist.slice(-5).filter((r) => pos(r.rev) && Number.isFinite(r.ni)).map((r) => r.ni / r.rev) })
  out.ri = riValue({ B: a.eq, B1: a.eqPrev, nic: a.nic, sh: a.sh })
  return out
}

/** Least squares by the normal equations (Gaussian elimination, partial pivoting); null when singular. */
export function ols(X, y) {
  const k = X[0]?.length ?? 0, A = Array.from({ length: k }, () => new Array(k + 1).fill(0))
  if (!k || X.length < k) return null
  X.forEach((r, n) => { for (let i = 0; i < k; i += 1) { for (let j = 0; j < k; j += 1) A[i][j] += r[i] * r[j]; A[i][k] += r[i] * y[n] } })
  const scale = Math.max(...A.map((r, i) => Math.abs(r[i])), 1e-300)
  for (let c = 0; c < k; c += 1) {
    let p = c
    for (let r = c + 1; r < k; r += 1) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r
    if (Math.abs(A[p][c]) < 1e-10 * scale) return null
    ;[A[c], A[p]] = [A[p], A[c]]
    for (let r = 0; r < k; r += 1) if (r !== c) { const f = A[r][c] / A[c][c]; for (let j = c; j <= k; j += 1) A[r][j] -= f * A[c][j] }
  }
  return A.map((r, i) => r[k] / r[i])
}

/**
 * §5.1's cross-sectional candidates at one date, from that date's figures and closes only.
 * items: [{ g, fin, close, sh, debt, ta, eq, ebit, gp, rev, nic, g3 }]; returns [{ wEVS, wPB, peerEVEBIT }].
 */
export function crossFits(items, { minWEVS = 60, minWPB = 10, minPeer = 5 } = {}) {
  const out = items.map(() => ({ wEVS: null, wPB: null, peerEVEBIT: null }))
  const d0 = (it) => (Number.isFinite(it.debt) ? it.debt : 0), ev = (it) => it.close * it.sh + d0(it), per = (x) => (pos(x) ? x : null)
  // wEVS: one OLS across the universe of ln(EV/S) on group dummies, GP/TA, EBIT margin, 3-year sales CAGR, debt/TA
  const R = items.map((it) => (!it.fin && pos(it.rev) && pos(it.sh) && pos(it.close) && pos(it.ta) && Number.isFinite(it.gp) && Number.isFinite(it.ebit) && Number.isFinite(it.g3) && Number.isFinite(it.debt)
    ? [it.gp / it.ta, it.ebit / it.rev, clamp(it.g3, -0.5, 1), it.debt / it.ta] : null))
  const fit = items.map((it, i) => (R[i] && pos(ev(it)) && ev(it) / it.rev <= MULT_MAX ? i : -1)).filter((i) => i >= 0)
  if (fit.length >= minWEVS) {
    const lo = [0, 1, 2, 3].map((j) => qtile(fit.map((i) => R[i][j]), 0.01)), hi = [0, 1, 2, 3].map((j) => qtile(fit.map((i) => R[i][j]), 0.99))
    const gs = [...new Set(fit.map((i) => items[i].g))].sort()
    const row = (i) => [1, ...gs.slice(1).map((g) => (items[i].g === g ? 1 : 0)), ...R[i].map((x, j) => clamp(x, lo[j], hi[j]))]
    const b = ols(fit.map(row), fit.map((i) => Math.log(ev(items[i]) / items[i].rev)))
    if (b) items.forEach((it, i) => { if (R[i] && gs.includes(it.g)) out[i].wEVS = per((Math.exp(row(i).reduce((a, x, j) => a + x * b[j], 0)) * it.rev - d0(it)) / it.sh) })
  }
  for (const g of new Set(items.map((it) => it.g))) {
    const I = items.map((it, i) => (it.g === g ? i : -1)).filter((i) => i >= 0)
    // wPB: within the group, ln(P/B) on ROE (winsorised to [-0.5, 0.6])
    const pb = I.filter((i) => pos(items[i].eq) && pos(items[i].sh) && pos(items[i].close) && Number.isFinite(items[i].nic))
    if (pb.length >= minWPB) {
      const x = pb.map((i) => clamp(items[i].nic / items[i].eq, -0.5, 0.6)), b = ols(x.map((v) => [1, v]), pb.map((i) => Math.log((items[i].close * items[i].sh) / items[i].eq)))
      if (b) pb.forEach((i, k) => { out[i].wPB = per((Math.exp(b[0] + b[1] * x[k]) * items[i].eq) / items[i].sh) })
    }
    // peerEVEBIT: the harmonic mean of the group's EV/EBIT (EBIT > 0, at most 100, at least 5)
    const pe = I.filter((i) => !items[i].fin && pos(items[i].ebit) && pos(items[i].sh) && pos(items[i].close))
    const m = pe.map((i) => ev(items[i]) / items[i].ebit).filter((x) => pos(x) && x <= MULT_MAX)
    if (m.length >= minPeer) { const H = m.length / m.reduce((a, x) => a + 1 / x, 0); for (const i of pe) out[i].peerEVEBIT = per((H * items[i].ebit - d0(items[i])) / items[i].sh) }
  }
  return out
}

/**
 * The shrinkage fit (§5.1): dates = [[ [ln(base/P), ln(P12/P)], ... ] per training date]. For w on {0, 0.05, ..., 1},
 * a(w) = the median of ln(P12/P) - w·ln(base/P); kept: the lowest mean per-date median |a + w·lb - lr| (ties: larger w).
 */
export function shrinkFit(dates) {
  const all = dates.flat(), lb = Float64Array.from(all, (p) => p[0]), lr = Float64Array.from(all, (p) => p[1])
  const med = (a) => { a.sort(); const n = a.length; return (a[(n - 1) >> 1] + a[n >> 1]) / 2 }
  let best = null
  for (let k = 0; k <= 20; k += 1) {
    const w = k / 20, a = med(lr.map((y, i) => y - w * lb[i]))
    let s = 0
    for (const dd of dates) s += med(Float64Array.from(dd, (p) => Math.abs(a + w * p[0] - p[1])))
    const sc = s / dates.length
    if (!best || sc <= best.score + 1e-12) best = { a, w, score: sc }
  }
  return best
}

export const NEW8 = ['evebit', 'evgp', 'pcfo', 'mrm', 'ri', 'wEVS', 'wPB', 'peerEVEBIT']
export const SHR = ['SHR_AZ', 'SHR_IC']
export const SEL2 = ['WF2_ERR', 'WF2_IC']
export const POOL2 = [...Object.keys(FIXED), ...LEARNED, ...NEW8] // the 46 + the first 8 new (§5.1): 54
export const NAMES2 = [...CANDIDATES, ...NEW8, ...SHR, ...SEL2, 'REF'] // + SECT in ALL: the 62 scored names (§9)
export const F_ERR = [...NEW8, ...SHR, 'WF2_ERR'], F_IC = [...NEW8, 'WF2_IC'] // §7 the tested family, per decided group
export const A2DEF = { devEnd: 52, heldFrom: 56, BF: 100000, BS: 10000, heldDrop: 0.015, heldIC: 0.05, secondIC: 0.025, near: 0.03 }

/** Ranks with ties averaged, of rows weighted by integer counts c (a resample of stocks), from a precomputed order. */
function wranks(v, ord, c, out) {
  let p = 0
  for (let i = 0; i < ord.length;) {
    let j = i, cg = c[ord[i]]
    while (j + 1 < ord.length && v[ord[j + 1]] === v[ord[i]]) { j += 1; cg += c[ord[j]] }
    const r = p + (cg + 1) / 2
    for (let k = i; k <= j; k += 1) out[ord[k]] = r
    p += cg; i = j + 1
  }
  return out
}
function wmedian(v, ord, c, n) {
  const p1 = (n - 1) >> 1, p2 = n >> 1
  let acc = 0, a = null
  for (const i of ord) { if (!c[i]) continue; const nx = acc + c[i]; if (a == null && p1 < nx) a = v[i]; if (p2 < nx) return (a + v[i]) / 2; acc = nx }
  return null
}
const orderOf = (v) => Int32Array.from(v.keys()).sort((i, j) => v[i] - v[j])

/**
 * §7 the held-out (and gap) intervals: a bootstrap over stocks, each stock with all its dates in `dates`. They measure
 * cross-sectional noise only, not the luck of those years. Returns { name: { dErr: {lo, hi}, ic: {lo, hi} } }.
 */
export function stockBoot(st, dates, names, refOf, { B = 10000, seed = 20261201, minN = 8 } = {}) {
  if (!dates.length) return {}
  const syms = [...new Set(dates.flatMap((d) => st[d].R.map((x) => x.sym)))], sid = new Map(syms.map((s, i) => [s, i]))
  const pre = dates.map((d) => {
    const { R, vals } = st[d], y = Float64Array.from(R, (x) => Math.log(x.TR))
    const per = names.map((k) => { const val = R.map((x) => vals.get(x)[k] ?? refOf(x)), e = Float64Array.from(R, (x, i) => Math.abs(Math.log(val[i] / x.P12))), lx = Float64Array.from(R, (x, i) => Math.log(val[i] / x.P)); return { e, eo: orderOf(e), x: lx, xo: orderOf(lx), noIC: BENCH.includes(k) } })
    return { n: R.length, id: Int32Array.from(R, (x) => sid.get(x.sym)), y, yo: orderOf(y), per, c: new Int32Array(R.length), ry: new Float64Array(R.length), rx: new Float64Array(R.length) }
  })
  const ri = names.indexOf('REF'), dr = names.map(() => new Float64Array(B)), ir = names.map(() => new Float64Array(B)), icN = names.map(() => 0)
  const cnt = new Int32Array(syms.length), Rn = rng(seed), err = new Float64Array(names.length)
  for (let b = 0; b < B; b += 1) {
    cnt.fill(0)
    for (let i = 0; i < syms.length; i += 1) cnt[Math.floor(Rn() * syms.length)] += 1
    const sD = new Float64Array(names.length), sI = new Float64Array(names.length), nI = new Int32Array(names.length)
    let nd = 0
    for (const P of pre) {
      let n = 0
      for (let i = 0; i < P.n; i += 1) { P.c[i] = cnt[P.id[i]]; n += P.c[i] }
      if (!n) continue
      nd += 1
      wranks(P.y, P.yo, P.c, P.ry)
      const m = (n + 1) / 2
      P.per.forEach((q, k) => {
        err[k] = wmedian(q.e, q.eo, P.c, n)
        if (q.noIC || n < minN) return
        wranks(q.x, q.xo, P.c, P.rx)
        let sxy = 0, sxx = 0, syy = 0
        for (let i = 0; i < P.n; i += 1) { const w = P.c[i]; if (!w) continue; const a = P.rx[i] - m, z = P.ry[i] - m; sxy += w * a * z; sxx += w * a * a; syy += w * z * z }
        if (sxx > 0 && syy > 0) { sI[k] += sxy / Math.sqrt(sxx * syy); nI[k] += 1 }
      })
      for (let k = 0; k < names.length; k += 1) sD[k] += err[k] - err[ri]
    }
    for (let k = 0; k < names.length; k += 1) { dr[k][b] = sD[k] / nd; if (nI[k]) ir[k][icN[k]++] = sI[k] / nI[k] }
  }
  const ci = (a, n = a.length) => { if (!n) return null; const s = a.subarray(0, n).sort(); return { lo: s[Math.floor(0.025 * n)], hi: s[Math.ceil(0.975 * n) - 1] } }
  return Object.fromEntries(names.map((k, i) => [k, { dErr: ci(dr[i]), ic: ci(ir[i], icN[i]) }]))
}

/** Point scores over a period: pooled error, mean per-date error, its difference from the reference, IC, hit, coverage. */
function periodSum(st, dates, names, refOf) {
  const out = {}
  for (const k of names) {
    const ds = dates.filter((d) => st[d])
    const errs = ds.flatMap((d) => st[d].R.map((x) => Math.abs(Math.log((st[d].vals.get(x)[k] ?? refOf(x)) / x.P12))))
    const ic = ds.map((d) => st[d].eff[k].ic).filter(Number.isFinite), hit = ds.map((d) => st[d].eff[k].hit).filter(Number.isFinite)
    out[k] = { err: median(errs), errDate: mean(ds.map((d) => st[d].eff[k].err)), dErr: mean(ds.map((d) => st[d].eff[k].err - st[d].eff.REF.err)), ic: ic.length ? mean(ic) : null, hit: hit.length ? mean(hit) : null, cov: mean(ds.map((d) => st[d].eff[k].cov)) }
  }
  return out
}

/** The shrinkage fit on the training dates T of a group, base = candidate k's effective values. */
function shrinkOn(st, T, k, refOf, o) {
  const ok = T.filter((d) => st[d])
  if (ok.length < o.minTrain) return null
  const f = shrinkFit(ok.map((d) => st[d].R.map((x) => [Math.log((st[d].vals.get(x)[k] ?? refOf(x)) / x.P), Math.log(x.P12 / x.P)])))
  return { a: f.a, w: f.w, base: k }
}

/** One group's addendum-2 scores (or ALL's: `sectOf(x, d)` gives SECT's value). Learned objects: walk-forward in the
 *  development and gap dates (training dates <= d - H), frozen with every development date for the held-out ones. */
function group2(rows, g, o, sectOf = null) {
  const refK = g === 'PIPE' ? 'AZG' : 'REF', baseK = g === 'PIPE' ? 'AZG' : 'AZ', refOf = (x) => x.v[refK]
  const byD = new Map()
  for (const x of rows) if (pos(x.v[baseK]) && pos(x.v[refK]) && pos(x.P) && pos(x.P12) && pos(x.TR)) (byD.get(x.d) ?? byD.set(x.d, []).get(x.d)).push(x)
  const D = [...byD.keys()].filter((d) => byD.get(d).length >= o.minN).sort((a, b) => a - b)
  const devAll = D.filter((d) => d <= o.devEnd)
  const names = [...NAMES2, ...(sectOf ? ['SECT'] : []), ...BENCH, ...ADD]
  const st = {}, picks = {}, picks2 = {}, shr = {}, comp = {}
  for (const d of D) {
    const R = byD.get(d), T = d >= o.heldFrom ? devAll : D.filter((j) => j <= d - o.H)
    const vals = new Map(R.map((x) => [x, { ...Object.fromEntries(Object.entries(FIXED).map(([k, f]) => [k, f(x.v)])), ...Object.fromEntries(NEW8.map((k) => [k, pos(x.v[k]) ? x.v[k] : null])), REF: refOf(x) }]))
    const raw = Object.fromEntries(SINGLES.map((k) => [k, { ic: icOf(R, (x) => x.v[k], o.minN), err: errOf(R, (x) => x.v[k]) }]))
    const L = learn(st, T, o)
    comp[d] = L.top
    for (const x of R) {
      const v = vals.get(x)
      for (const k of [2, 3, 5]) { const a = avail(x.v, L.top[k] ?? []); v[`TOP${k}`] = a.length ? mean(a) : null }
      if (L.w) { let s = 0, w = 0; for (const [k, wk] of Object.entries(L.w)) if (pos(x.v[k])) { s += wk * x.v[k]; w += wk } v.IEW = w ? s / w : null } else v.IEW = null
      v.N = x.P
      v.ND = L.drift != null ? x.P * Math.exp(L.drift) : null
      v.TALK = pos(x.v.talk) ? x.v.talk : null
      v.TALK50 = pos(x.v.talk) && pos(x.v[baseK]) ? 0.5 * x.v.talk + 0.5 * x.v[baseK] : null
    }
    const sel = select(st, T, o), sel2 = select(st, T, o, POOL2)
    picks[d] = sel; picks2[d] = sel2
    for (const x of R) {
      const v = vals.get(x)
      v.WF_IC = sel ? v[sel.ic] : null; v.WF_ERR = sel ? v[sel.err] : null
      v.WF2_IC = sel2 ? v[sel2.ic] : null; v.WF2_ERR = sel2 ? v[sel2.err] : null
      if (sectOf) v.SECT = sectOf(x, d)
    }
    const eff = (k) => (x) => vals.get(x)[k] ?? refOf(x)
    shr[d] = { AZ: shrinkOn(st, T, 'REF', refOf, o), IC: sel2 ? shrinkOn(st, T, sel2.ic, refOf, o) : null }
    for (const [k, f] of [['SHR_AZ', shr[d].AZ], ['SHR_IC', shr[d].IC]]) for (const x of R) vals.get(x)[k] = f ? x.P * Math.exp(f.a + f.w * Math.log(eff(f.base)(x) / x.P)) : null
    const e = {}
    for (const k of names) e[k] = { ic: BENCH.includes(k) ? null : icOf(R, eff(k), o.minN), err: errOf(R, eff(k)), hit: BENCH.includes(k) ? null : hitOf(R, eff(k)), cov: R.filter((x) => pos(vals.get(x)[k])).length / R.length }
    st[d] = { raw, eff: e, n: R.length, lret: median(R.map((x) => Math.log(x.P12 / x.P))), vals, R }
  }
  const dev = D.filter((d) => d <= o.devEnd && picks2[d]), gap = D.filter((d) => d > o.devEnd && d < o.heldFrom), held = D.filter((d) => d >= o.heldFrom)
  const syms = (ds) => new Set(ds.flatMap((d) => byD.get(d).map((x) => x.sym))), nsd = (ds) => ds.reduce((a, d) => a + st[d].n, 0)
  const semi = D.flatMap((d) => byD.get(d)).filter((x) => x.semiS)
  const res = { group: g, ref: refK, dates: D.length, devDates: dev.length, gapDates: gap.length, heldDates: held.length, stocks: syms(dev).size, stockDates: nsd(dev),
    gapStockDates: nsd(gap), heldStocks: syms(held).size, heldStockDates: nsd(held),
    refFallback: semi.length ? { n: semi.length, onAZ: semi.filter((x) => !pos(x.v.pgp)).length } : null }
  const tail = { picks2: Object.fromEntries(D.filter((d) => picks2[d]).map((d) => [d, picks2[d]])), picks: Object.fromEntries(D.filter((d) => picks[d]).map((d) => [d, picks[d]])), shr: Object.fromEntries(D.filter((d) => shr[d].AZ).map((d) => [d, shr[d]])) }
  if (syms(dev).size < o.minStocks || dev.filter((d) => st[d].eff[refK].ic != null).length < o.minTest) return { res: { ...res, status: 'insufficient', ...tail }, st }
  // development: the block bootstrap over dates (§7); F's series at BF draws, the rest at BS
  const inF = new Set([...F_ERR, ...F_IC, ...(sectOf ? ['SECT'] : [])])
  const ser = (ks) => {
    const s = {}
    for (const k of ks) {
      s[`${k}|ic`] = dev.map((d) => st[d].eff[k].ic); s[`${k}|hit`] = dev.map((d) => st[d].eff[k].hit)
      s[`${k}|dErr`] = dev.map((d) => st[d].eff[k].err - st[d].eff[refK].err)
      s[`${k}|dIC`] = dev.map((d) => (st[d].eff[k].ic == null || st[d].eff[refK].ic == null ? null : st[d].eff[k].ic - st[d].eff[refK].ic))
    }
    return s
  }
  const sF = ser(names.filter((k) => inF.has(k)))
  if (sectOf) { sF['SECTvWF2|dErr'] = dev.map((d) => st[d].eff.SECT.err - st[d].eff.WF2_ERR.err); sF['SECTvWF2|dIC'] = dev.map((d) => (st[d].eff.SECT.ic == null || st[d].eff.WF2_ERR.ic == null ? null : st[d].eff.SECT.ic - st[d].eff.WF2_ERR.ic)) }
  const bs = { ...bootstrap(ser(names.filter((k) => !inF.has(k))), dev, { ...o, B: o.BS }), ...bootstrap(sF, dev, { ...o, B: o.BF }) }
  const sumDev = {}
  for (const k of names) {
    const errs = dev.flatMap((d) => st[d].R.map((x) => Math.abs(Math.log((st[d].vals.get(x)[k] ?? refOf(x)) / x.P12))))
    sumDev[k] = { err: median(errs), errDate: mean(dev.map((d) => st[d].eff[k].err)), cov: mean(dev.map((d) => st[d].eff[k].cov)), ic: bs[`${k}|ic`], hit: bs[`${k}|hit`], dErr: bs[`${k}|dErr`], dIC: bs[`${k}|dIC`] }
  }
  if (sectOf) sumDev.SECTvWF2 = { dErr: bs['SECTvWF2|dErr'], dIC: bs['SECTvWF2|dIC'] }
  // gap and held-out: point scores and the bootstrap over stocks
  const per = (ds) => { const p = periodSum(st, ds, names, refOf), b = stockBoot(st, ds, names, refOf, { B: o.BS, seed: o.seed, minN: o.minN }); for (const k of names) Object.assign(p[k], { dErrCI: b[k]?.dErr ?? null, icCI: b[k]?.ic ?? null }); return p }
  // the frozen choices: the ranking WF2_ERR uses on every development date, REF counted as one of the entries (§8.2)
  const okD = devAll.filter((d) => st[d]), m = {}
  for (const k of [...POOL2, 'REF']) m[k] = { ic: mean(okD.map((d) => st[d].eff[k].ic).filter(Number.isFinite)), err: mean(okD.map((d) => st[d].eff[k].err).filter(Number.isFinite)) }
  const byErr = [...POOL2, 'REF'].filter((k) => m[k].err != null).sort((a, b) => m[a].err - m[b].err || (m[b].ic ?? -1) - (m[a].ic ?? -1))
  const final2 = select(st, devAll, o, POOL2)
  return { res: { ...res, status: 'ok', dev: sumDev, gap: per(gap), held: per(held), final2: final2 && { ...final2, top: learn(st, devAll, o).top, rank: byErr.map((k) => [k, m[k].err, m[k].ic]) },
    shrFrozen: { AZ: shrinkOn(st, devAll, 'REF', refOf, o), IC: final2 ? shrinkOn(st, devAll, final2.ic, refOf, o) : null }, holmF: {}, ...tail }, st }
}

/** §7 Holm over F, then the §8 rule, for every decided group and ALL. */
export function analyse2(obs, opt = {}) {
  const o = { ...DEFAULTS, ...A2DEF, ...opt }, groups = {}, sts = {}
  for (const g of [...new Set(obs.map((x) => x.g))].sort()) { const r = group2(obs.filter((x) => x.g === g), g, o); groups[g] = r.res; sts[g] = r.st }
  // SECT: each stock-date valued by its own group's WF2_ERR pick at that date (frozen in the held-out); REF otherwise
  const sectOf = (x, d) => { const G = groups[x.g], k = G?.status === 'ok' ? G.picks2[d]?.err : null; return k ? sts[x.g][d]?.vals.get(x)?.[k] ?? null : null }
  groups.ALL = group2(obs.filter((x) => x.g !== 'PIPE'), 'ALL', o, sectOf).res
  const tests = []
  for (const [g, r] of Object.entries(groups)) if (r.status === 'ok') {
    for (const k of [...F_ERR, ...(g === 'ALL' ? ['SECT'] : [])]) tests.push([g, `${k}|err`, r.dev[k].dErr?.pGE0 ?? 1])
    for (const k of F_IC) tests.push([g, `${k}|ic`, r.dev[k].ic?.pLE0 ?? 1])
  }
  holm(tests.map((t) => t[2])).forEach((p, i) => { groups[tests[i][0]].holmF[tests[i][1]] = p })
  for (const [g, r] of Object.entries(groups)) if (r.status === 'ok') r.decision = decide2(r, o)
  return { opt: o, nTests: tests.length, groups }
}

/** The forms of a method (§8.2.2): itself, its 50/50, a TOP mix holding it; REF's are AZ (pgp in semiconductors). */
function formsOf(k, r) {
  const base = k === 'REF' ? ['REF', r.group === 'SEMI' ? 'pgp' : 'AZ'] : [k]
  const top = r.final2?.top ?? {}
  return new Set([...base, ...base.map((b) => `B50_${b}`), ...[2, 3, 5].filter((n) => base.some((b) => (top[n] ?? []).includes(b))).map((n) => `TOP${n}`)])
}

/** §8 the default (accuracy first, confirmed on the held-out dates), the second option, and §8.3's list. */
export function decide2(r, o = { ...DEFAULTS, ...A2DEF }) {
  const s = r.dev, h = r.held, f = r.final2, H = r.holmF, ge = (a, b) => (a ?? -Infinity) >= (b ?? -Infinity)
  const step1 = (H['WF2_ERR|err'] ?? 1) < o.alpha && s.WF2_ERR.dErr?.mean <= -o.minErrGain && ge(s.WF2_ERR.ic?.mean, s.REF.ic?.mean)
  const step2 = step1 && h.WF2_ERR.errDate <= h.REF.errDate - o.heldDrop && ge(h.WF2_ERR.ic, (h.REF.ic ?? -Infinity) - o.heldIC)
  const def = step1 && step2 ? f.err : 'REF'
  const status = step1 && step2 ? 'adopted' : step1 ? 'passed in development, not confirmed' : 'REF stays'
  const defHeld = def === 'REF' ? h.REF : h.WF2_ERR
  let second = null
  const icPass = (H['WF2_IC|ic'] ?? 1) < o.alpha && s.WF2_IC.ic?.mean >= o.minIC && ge(s.WF2_IC.ic?.mean, s.REF.ic?.mean) && s.WF2_IC.dErr?.mean <= 0
  const same = def === 'REF' ? ['REF', r.group === 'SEMI' ? 'pgp' : 'AZ'] : [def] // REF is AZ outside semiconductors, mostly pgp in them
  if (icPass && h.WF2_IC.ic >= o.secondIC && ge(h.WF2_IC.ic, defHeld.ic) && !same.includes(f.ic)) second = { use: f.ic, kind: 'best at ranking stocks against each other' }
  const forms = formsOf(def, r), rank = f.rank, ru = rank.find(([k]) => !forms.has(k))
  const defDev = rank.find(([k]) => k === (def === 'REF' ? 'REF' : f.err))?.[1]
  const runner = ru && { use: ru[0], devErr: ru[1], defDevErr: defDev, heldErr: h[ru[0]]?.errDate ?? null, defHeldErr: defHeld.errDate }
  if (runner) runner.ok = Math.abs(runner.devErr - runner.defDevErr) < o.near && Number.isFinite(runner.heldErr) && Math.abs(runner.heldErr - runner.defHeldErr) < o.near
  if (!second && runner?.ok) second = { use: runner.use, kind: 'about as accurate' }
  // §8.3: new candidates passing an arm on their own
  const own = []
  for (const k of [...F_ERR, ...(r.group === 'ALL' ? ['SECT'] : [])]) if ((H[`${k}|err`] ?? 1) < o.alpha && s[k].dErr?.mean <= -o.minErrGain) own.push({ k, arm: 'accuracy', dErr: s[k].dErr.mean, holm: H[`${k}|err`], icAtLeastRef: ge(s[k].ic?.mean, s.REF.ic?.mean) })
  for (const k of F_IC) if ((H[`${k}|ic`] ?? 1) < o.alpha && s[k].ic?.mean >= o.minIC) own.push({ k, arm: 'ranking', ic: s[k].ic.mean, holm: H[`${k}|ic`] })
  const shrNote = Object.fromEntries(['AZ', 'IC'].map((k) => [`SHR_${k}`, r.shrFrozen[k] && { ...r.shrFrozen[k], priceDoesTheWork: r.shrFrozen[k].w < 0.25 }]))
  return { default: def, status, step1, step2, second, runner, icPass, own, shr: shrNote }
}

export function report2(r2, meta = {}) {
  const f = (x, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : '-'), ci = (c) => (c ? `[${f(c.lo)}, ${f(c.hi)}]` : '[-]')
  const L = [`Valuation backtest, addendum 2 (PROTOCOL-VALUATION-BACKTEST-ADDENDUM-2.md), run ${new Date().toISOString().slice(0, 16)}Z`, ...Object.entries(meta).map(([k, v]) => `${k}: ${v}`), `tests in F: ${r2.nTests}`, '']
  for (const [g, x] of Object.entries(r2.groups)) {
    L.push(`== ${g}: development ${x.stocks} stocks, ${x.stockDates} stock-dates, ${x.devDates} test dates; gap ${x.gapDates} dates (${x.gapStockDates}); held-out ${x.heldDates} dates, ${x.heldStocks} stocks (${x.heldStockDates}); reference ${x.ref} — ${x.status}`)
    if (x.refFallback) L.push(`   rule S applies to ${x.refFallback.n} stock-dates; REF falls back to AZ on ${x.refFallback.onAZ} (${f((100 * x.refFallback.onAZ) / x.refFallback.n, 1)}%)`)
    if (x.status !== 'ok') { L.push(`   WF2 picks by date: ${Object.entries(x.picks2).map(([d, p]) => `${d}:${p.err}/${p.ic}`).join(' ')}`, ''); continue }
    const c = x.decision
    L.push(`   default: ${c.default} (${c.status}; step 1 ${c.step1}, step 2 ${c.step2}); frozen WF2_ERR -> ${x.final2.err}, WF2_IC -> ${x.final2.ic}${/^TOP/.test(x.final2.err + x.final2.ic) ? ` [TOP: ${JSON.stringify(x.final2.top)}]` : ''}`)
    L.push(`   second option: ${c.second ? `${c.second.use} (${c.second.kind})` : 'none'}; ranking arm passes in development: ${c.icPass}; runner-up ${c.runner ? `${c.runner.use}: dev err ${f(c.runner.devErr)} vs ${f(c.runner.defDevErr)}, held-out ${f(c.runner.heldErr)} vs ${f(c.runner.defHeldErr)} -> ${c.runner.ok ? 'within 0.03' : 'not within 0.03'}` : '-'}`)
    L.push(`   SHR frozen: ${Object.entries(c.shr).map(([k, v]) => (v ? `${k} base ${v.base} a ${f(v.a)} w ${f(v.w, 2)}` : `${k} -`)).join('; ')}`)
    L.push(`   pass on their own (§8.3): ${c.own.length ? c.own.map((y) => `${y.k} ${y.arm} ${f(y.dErr ?? y.ic)} Holm ${f(y.holm, 4)}`).join('; ') : 'none'}`)
    if (x.dev.SECTvWF2) L.push(`   SECT - WF2_ERR (development): error ${f(x.dev.SECTvWF2.dErr?.mean)} ${ci(x.dev.SECTvWF2.dErr)}, IC ${f(x.dev.SECTvWF2.dIC?.mean)} ${ci(x.dev.SECTvWF2.dIC)}; held-out error ${f(x.held.SECT.errDate - x.held.WF2_ERR.errDate)}`)
    L.push('   name           | DEVELOPMENT err  err/date dErr [95%]               IC [95%]                 p raw    Holm     hit  cov  | GAP err/date dErr  IC     | HELD-OUT err/date dErr [stocks 95%]        IC [stocks 95%]')
    for (const k of Object.keys(x.dev).filter((k) => k !== 'SECTvWF2')) {
      const s = x.dev[k], gp = x.gap[k], hd = x.held[k], te = F_ERR.includes(k) || k === 'SECT' ? `${k}|err` : null, ti = F_IC.includes(k) ? `${k}|ic` : null
      const p = [te && `e ${f(s.dErr?.pGE0, 5)}`, ti && `i ${f(s.ic?.pLE0, 5)}`].filter(Boolean).join(' ') || '-', hp = [te && `e ${f(x.holmF[te], 4)}`, ti && `i ${f(x.holmF[ti], 4)}`].filter(Boolean).join(' ') || '-'
      L.push(`   ${k.padEnd(14)} | ${f(s.err)} ${f(s.errDate)} ${f(s.dErr?.mean)} ${ci(s.dErr)}  ${f(s.ic?.mean)} ${ci(s.ic)}  ${p.padEnd(8)} ${hp.padEnd(8)} ${f(s.hit?.mean, 2)} ${f(s.cov, 2)} | ${f(gp?.errDate)} ${f(gp?.dErr)} ${f(gp?.ic)} | ${f(hd?.errDate)} ${f(hd?.dErr)} ${ci(hd?.dErrCI)}  ${f(hd?.ic)} ${ci(hd?.icCI)} hit ${f(hd?.hit, 2)} cov ${f(hd?.cov, 2)}`)
    }
    L.push(`   WF2 picks by date (err/ic): ${Object.entries(x.picks2).map(([d, p]) => `${d}:${p.err}/${p.ic}`).join(' ')}`)
    L.push(`   SHR (a, w) by date: ${Object.entries(x.shr).map(([d, p]) => `${d}:${f(p.AZ?.w, 2)}/${f(p.IC?.w, 2)}`).join(' ')}`, '')
  }
  return L.join('\n')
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
export function factsFor(stmt, dir) {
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
    const fits = crossFits(ss.map(([r, s]) => ({ g: r.group, ...s.a2 }))) // addendum 2: same-date fits, no later price
    ss.forEach(([r, s], i) => {
      const { v, pipe, semiS } = valuesOf(s, peers)
      Object.assign(v, fits[i])
      const P12 = r.closes.get(addM(m, 12))
      const x = { sym: r.sym, g: pipe ? 'PIPE' : r.group, d, m, P: s.q.close, v, semiS }
      if (!onlyCount) Object.assign(x, { P12: P12 ?? null, TR: pos(P12) ? (P12 + dividends(r.stmt, m)) / s.q.close : null })
      else x.has12 = pos(P12)
      obs.push(x)
    })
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
      const g = (c[x.g] ??= { stocks: new Set(), valued: 0, withOutcome: 0, perDate: {}, talk: 0, a2: {} })
      if (!(x.g === 'PIPE' ? x.v.AZG : x.v.AZ)) continue
      g.valued += 1
      if (x.v.talk > 0) g.talk += 1
      for (const k of NEW8) if (x.v[k] > 0) g.a2[k] = (g.a2[k] ?? 0) + 1 // addendum 2: own-value counts only
      if (x.has12) { g.withOutcome += 1; g.stocks.add(x.sym); g.perDate[x.m] = (g.perDate[x.m] ?? 0) + 1 }
    }
    console.log('group   stocks  stock-dates valued  with 12-month outcome  (= stock-years)  dates with >=8 stocks  first..last such date')
    for (const [g, x] of Object.entries(c).sort()) { const ok = Object.entries(x.perDate).filter(([, n]) => n >= 8).map(([m]) => m).sort(); console.log(`${g.padEnd(7)} ${String(x.stocks.size).padStart(6)}  ${String(x.valued).padStart(18)}  ${String(x.withOutcome).padStart(21)}  ${(x.withOutcome / 4).toFixed(0).padStart(15)}  ${String(ok.length).padStart(21)}  ${ok[0] ?? '-'}..${ok.at(-1) ?? '-'}  talk's own value ${((100 * x.talk) / Math.max(1, x.valued)).toFixed(0)}%; ${NEW8.map((k) => `${k} ${((100 * (x.a2[k] ?? 0)) / Math.max(1, x.valued)).toFixed(0)}%`).join(' ')}`) }
    console.log(`universe: ${recs.length} stocks with filed annual statements and a SIC code; outside the study (rules P/T): ${recs.filter((r) => r.out != null).length}`)
    return
  }
  if (!a.out) throw new Error('--out <dir> is required')
  mkdirSync(a.out, { recursive: true })
  const t0 = Date.now(), obs = panel(recs).filter((x) => pos(x.P12) && pos(x.TR)), t1 = Date.now()
  const r = analyse(obs), r2 = analyse2(obs), t2 = Date.now()
  const span = (dir) => { if (!dir || !existsSync(dir)) return '-'; const t = readdirSync(dir).map((f) => statSync(join(dir, f)).mtime.toISOString()).sort(); return `${t[0]} .. ${t.at(-1)}` }
  const meta = { commit: (() => { try { return execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim() + (execSync('git status --porcelain scripts engine', { encoding: 'utf8' }).trim() ? ' (with local changes)' : '') } catch { return '?' } })(),
    statements: `${a.stmt} written ${span(a.stmt)}`, closes: `${a.px ?? '-'} written ${span(a.px)}`, change: a.change ? `${a.change} written ${statSync(a.change).mtime.toISOString()}` : '-',
    seconds: `panel ${((t1 - t0) / 1000).toFixed(0)}, analyses ${((t2 - t1) / 1000).toFixed(0)}` }
  writeFileSync(join(a.out, 'valuation-bt.json'), JSON.stringify({ ...r, a2: r2, meta }, null, 1))
  writeFileSync(join(a.out, 'report.txt'), `${report(r)}\n\n${report2(r2, meta)}`)
  console.log(report2(r2, meta))
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1) })
