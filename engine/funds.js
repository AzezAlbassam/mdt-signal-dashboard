// Fund look-through (progress/SHARIAH-PLAN.md part E): holdings from the fund's N-PORT report, each matched to its SEC
// company and screened with Al Rajhi's stock rules; the fund verdict is the OWNER's proportional rule (fundVerdict).
import { screenStock, fundVerdict, purificationIllicit, purificationOnFloor } from './shariah.js'

// GROUP stays: "Compass Group PLC" (the UK caterer) is not "Compass, Inc." (review 2026-11-22).
// Foreign legal forms too (Nokia Oyj, Merck KGaA, Equinor ASA, Eni SpA; audit 2026-11-22), and "public limited company".
const SUFFIX = /\b(INC|INCORPORATED|CORP|CORPORATION|CO|COS|COMPANY|COMPANIES|LTD|LIMITED|PLC|PL|NV|SA|AG|SE|LLC|LP|OYJ|KGAA|ASA|SPA|HOLDINGS?|THE|CLASS [A-Z]|CL [A-Z]|COM|NEW|ADR|SPONSORED|ORD|SHS|REG)\b/g
// a place or a state after the legal form: "ENERGY FUELS INC/CANADA", "TJX COS INC/THE", "US BANCORP /DE/"
const QUALIFIER = /\b(INC|INCORPORATED|CORP|CORPORATION|CO|COS|COMPANY|COMPANIES|LTD|LIMITED|PLC|LLC|LP|NV|SA|AG|SE|BANCORP)\.?\/.*$/
export function normName(s) {
  return String(s ?? '').toUpperCase().replace(/&/g, ' AND ').replace(/'/g, '')
    .replace(/\\/g, '/').replace(/\s*\/\s*/g, '/')                 // SEC also writes "US BANCORP \DE\" and "CORP. / DE"
    .replace(/\b(?:N\.V|S\.A|A\.G|S\.E|L\.P|P\.L\.C|L\.L\.C|S\.P\.A)\.?(?![A-Z0-9])/g, (m) => m.replace(/\./g, '')) // N.V. = NV
    .replace(QUALIFIER, '$1')
    .replace(/\/[A-Z]{2,3}(?=\/|$)\/?/g, ' ')    // a state suffix at the end: CORNING INC /NY (not "/Los Angeles CA")
    .replace(/[^A-Z0-9 ]/g, ' ').replace(/\bPUBLIC (LTD|LIMITED)( CO| COMPANY)?\b/g, ' ').replace(SUFFIX, ' ').replace(/\s+/g, ' ').trim()
}
// the US state after the legal form, when there is one: "INDEPENDENT BANK CORP /MI/" (IBCP) is not "INDEPENDENT BANK CORP" (INDB)
const stateOf = (s) => String(s ?? '').toUpperCase().replace(/\\/g, '/').match(/\/\s*([A-Z]{2})\s*\/?\s*$/)?.[1] ?? null
// The second key drops spaces: "Exxon Mobil Corp" and "ExxonMobil Holdings Corp" are the same company.
// The third key sorts the words: SEC writes "SCHWAB CHARLES CORP", funds write "Charles Schwab Corp". A key that two
// companies share is never used (mapHolding needs a unique match).
export const nameKeys = (s) => { const k = normName(s), st = stateOf(s); return k ? [k, k.replace(/ /g, ''), k.split(' ').sort().join(' '), ...(st ? [`${k} /${st}`] : [])] : [] }

// A reported ticker or an ISIN seed counts for a US holding, or when the SEC title and the holding's name agree (a name
// key in common): funds abroad report home-market tickers, and Zurich's "ROP" (Roche) is Roper Technologies at SEC
// (review 2026-11-22). One shared word was not enough: Xetra's MRK (Merck KGaA) is Merck & Co. (audit 2026-11-22).
function agrees(h, title) {
  if (h.country === 'US') return true
  const b = new Set(nameKeys(title))
  return nameKeys(h.name).some((k) => b.has(k))
}

// companies: [{cik, ticker, title}] (SEC company_tickers.json); seed: [{isin, ticker, name, country}] from funds that
// report tickers.
export function buildMaps(companies, seed = []) {
  const byTicker = new Map(), byName = new Map(), byIsin = new Map(), titleOf = new Map(), tickerOfIsin = new Map()
  for (const c of companies) {
    byTicker.set(c.ticker, c.cik); titleOf.set(c.cik, c.title)
    for (const k of nameKeys(c.title)) { if (!byName.has(k)) byName.set(k, new Set()); byName.get(k).add(c.cik) }
  }
  for (const s of seed) {
    const cik = byTicker.get(s.ticker)
    if (s.isin && cik && (s.name == null || agrees(s, titleOf.get(cik)))) { byIsin.set(s.isin, cik); tickerOfIsin.set(s.isin, s.ticker) }
  }
  return { byTicker, byName, byIsin, titleOf, tickerOfIsin }
}

// POST-HOC 2026-12-06 ($SPMO holdings check): a fund row's ticker is its company's first SEC ticker, so Alphabet's class C
// (GOOG) showed as a second GOOGL row. The share's own ticker, when the report or an ISIN seed names it for the same
// company; null otherwise (Fox's class B has neither, so it still shows as FOXA). Screening stays per company.
export function shareTicker(h, { byTicker, byIsin, tickerOfIsin }, cik) {
  if (!cik) return null
  if (h.ticker && byTicker.get(h.ticker) === cik) return h.ticker
  return h.isin && byIsin.get(h.isin) === cik ? tickerOfIsin?.get(h.isin) ?? null : null
}

// Plan N2 (POST-HOC 2026-12-06): a Saudi share is judged by Al Rajhi Capital's own list (data/shariah/alrajhi-saudi.json,
// its ISINs read from TradingView), not by SEC filings it has none of. The list publishes no purification ratio. A Saudi
// share not on the list is matched as before (and so stays unjudged).
export function saudiHolding(h, list) {
  if (h?.country !== 'SA' || !h.isin || !list?.rows) return null
  const r = list.rows.find((x) => x.isin === h.isin)
  return r ? { t: r.code, s: r.ok ? 'متوافق (قائمة الراجحي)' : 'غير جائز', why: r.ok ? [] : ['alrajhi'], by: 'alrajhi', pur: null, list: list.period } : null
}

export function mapHolding(h, { byTicker, byName, byIsin, titleOf }) {
  const ok = (cik) => cik && agrees(h, titleOf?.get(cik) ?? '')
  if (h.ticker && ok(byTicker.get(h.ticker))) return { cik: byTicker.get(h.ticker), by: 'ticker' }
  if (h.isin && ok(byIsin.get(h.isin))) return { cik: byIsin.get(h.isin), by: 'isin' }
  for (const k of nameKeys(h.name)) { const s = byName.get(k); if (s?.size === 1) return { cik: [...s][0], by: 'name' } }
  return { cik: null, by: null }
}

// A holding's weight: its value over the fund's net assets when both are known (SPRE lists two $0.03 lines at -1.41%),
// else the report's percentage.
export const holdingWeight = (h, netAssets) => (netAssets > 0 && Number.isFinite(h.usd) ? h.usd / netAssets : h.pct / 100)

const DEBT = new Set(['DBT', 'LON', 'ABS-MBS', 'ABS-O', 'ABS-CBDO', 'ABS-APCP', 'SN'])
const DERIV = new Set(['DE', 'DIR', 'DFE', 'DCR', 'DCO', 'DO'])
export function holdingKind(h) {
  if (h.collateral) return 'collateral'                     // cash collateral from lending the fund's shares
  if (h.asset === 'EC') return 'equity'
  // money-market fund: interest-bearing; a spot currency trade filed under the same code is not (audit 2026-11-22)
  // (the bank's name is in the name, "Spot FX Contract: ..." in the title: fix review 2026-11-22)
  if (h.asset === 'STIV') return h.units === 'NC' && /\bFX\b|currenc/i.test(`${h.name ?? ''} ${h.title ?? ''}`) ? 'derivative' : 'cash-fund'
  if (DEBT.has(h.asset)) return 'debt'                       // bonds, bills, loans: interest-bearing
  if (DERIV.has(h.asset)) return 'derivative'
  return 'other'                                             // preferred shares, real estate, unclassified
}

// The report's price (value / shares held) is a point, not the quarter average Al Rajhi uses, so the debt test must
// agree from 20% below the lowest report price of the company to 25% above the highest (fund-load.js gives that range:
// the prices dated in the company's own quarter, or all of them when none is); otherwise the holding is not judged.
const LOW = 0.8, HIGH = 1.25
const both = (a, b) => (a.failed ?? []).filter((x) => (b.failed ?? []).includes(x))
const union = (a, b, ...more) => [...new Set([...(a.missing ?? []), ...(b.missing ?? []), ...more.filter(Boolean)])]

// A split (engine/sec-facts.js: splitRatio k, splitWindow [after, until]) puts a report price on the share count's basis
// or not. The saved daily bars (split-adjusted) settle it when they cover the report's date; else the dates: on or before
// the filing the split restated came later, after the restating filing it was done; between, unknown (null).
// A bar at the price confirms "post" only when the bars are known to include the split (barsAdjusted: the split falls
// before their last date, or another report price of the company sits at k times its bar); a split after the last bar
// leaves them on the old basis (fix review 2026-11-22). A bar at 1/k of the price proves "pre" either way.
export function splitBasis({ price, asOf, bar = null, splitRatio = null, splitWindow = null, barsAdjusted = true }) {
  if (!(splitRatio > 0) || !(price > 0)) return 'post'
  if (bar > 0) { const q = price / bar; if (Math.abs(q / splitRatio - 1) < 0.15) return 'pre'; if (Math.abs(q - 1) < 0.15 && barsAdjusted) return 'post' }
  if (splitWindow && asOf <= splitWindow[0]) return 'pre'
  if (splitWindow && asOf > splitWindow[1]) return 'post'
  return null
}
// A quarter average from data dated before a split may be on the other basis: divided by the ratio when the split came
// after the data, open both ways when it may have (the source names the last bar's date; else the entry's asOf, kept
// across weekly merges; else qpDate, the file's date). Saved bars that include the split (adjusted: fund-load's
// barsAdjusted) need neither (final check 2026-11-22: Amphenol and Monster were judged at half their average too).
export function quarterOn(q, c, { adjusted = false, qpDate = null } = {}) {
  if (!q || !c?.splitRatio || !c.splitWindow) return q
  if (adjusted && /saved in data\/us\/bars/.test(q.source ?? '')) return q
  const asOf = q.source?.match(/last bar (\d{4}-\d{2}-\d{2})/)?.[1] ?? q.asOf ?? qpDate
  if (asOf && c.splitWindow[0] >= asOf) return { ...q, avg: q.avg / c.splitRatio }
  if (asOf && c.splitWindow[1] <= asOf) return q
  return { ...q, alt: q.avg / c.splitRatio }
}
// Plan N4 (POST-HOC 2026-12-07): a past quarter's average close from saved daily bars ({date[], close[]}, split-adjusted
// to their last date), put on the basis of the report price (price at asOf): the bar on the report date (or the last one
// within 5 days before it) must match the price within 3%, or sit at a split ratio of it (a split after the report).
// null when the bars do not cover the whole quarter, have no bar near the report date, or match no ratio.
const SPLITS = [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 35, 40, 50, 100]
export function pastQuarter(bars, start, end, asOf, price) {
  const { date, close } = bars ?? {}
  const off = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10)
  if (!(price > 0) || !date?.length || date[0] > off(start, 4) || date.at(-1) < off(end, -4)) return null // holidays and weekends at the edges
  let i = date.length - 1
  while (i >= 0 && date[i] > asOf) i--
  if (i < 0 || (Date.parse(asOf) - Date.parse(date[i])) / 864e5 > 5 || !(close[i] > 0)) return null
  const q = price / close[i], k = [...SPLITS, ...SPLITS.map((x) => 1 / x)].find((x) => Math.abs(q / x - 1) < 0.03)
  if (!k) return null
  const c = close.filter((x, j) => date[j] >= start && date[j] <= end && x > 0)
  return c.length ? { avg: k * c.reduce((a, x) => a + x, 0) / c.length, n: c.length, k } : null
}
// ... and on the share basis of a filing that reports a split (splitRatio): the bars (adjusted to their last date, after
// that split) are on its post-split basis when the report price sits at the bar (k 1) or at the split ratio from it (the
// report before the split); any other ratio is another split, and both bases stay open (alt)
export function pastOnShares(q, splitRatio) {
  if (!q || !(splitRatio > 0)) return q
  const near = (a, b) => Math.abs(a / b - 1) < 0.03
  if (near(q.k, 1) || near(q.k, splitRatio)) return { ...q, avg: q.avg / q.k }
  return { ...q, alt: q.avg / splitRatio }
}
// the price on the share count's basis; both candidates when the basis is unknown
export const onShares = (price, basis, k) => (basis === 'pre' ? [price / k] : basis === 'post' || !(k > 0) ? [price] : [Math.min(price, price / k), Math.max(price, price / k)])

// quarter: {avg, n, alt?} = the average daily close over the company's own quarter (as the stock page computes); with 40+
// trading days it replaces the band and the test is exactly Al Rajhi's. alt: the same average on the other side of a
// split, when the bars it came from may predate it. price: the report price on the share basis (purification uses it,
// the price behind the weight); range: [lowest, highest] on that basis for the band.
export function screenHolding(r, price, sicTable, quarter = null, range = null) {
  // no quarter to judge: say why (audit 2026-11-22: one «no statements at SEC» was false for renamed and stale US filers)
  const none = !r ? 'unmatched' : r.error ? 'unreadable' : r.stale ? 'stale' : 'statements'
  if (!r?.period) return screenStock(r, null, sicTable) ? { ...screenStock(r, null, sicTable), purification: null } : { state: 'ما ينحكم', missing: [none], purification: null }
  // the smaller share count for the purification too, unlike the stock page's per-share figure on the cover count: the
  // report price can sit on another share basis than the cover count, and the smaller count only raises the amount (the
  // cautious side; final check 2026-11-22, said on the funds tab)
  const shares = r.sharesMV ?? r.shares
  const pmv = shares > 0 ? (price > 0 ? price : quarter?.avg > 0 ? quarter.avg : NaN) * shares : NaN
  // (review 2026-12-07, POST-HOC: none on a confirmed minimum of the interest; the fund's figure then says "at least")
  const ill = purificationOnFloor(r) ? null : purificationIllicit(r), purification = ill != null && pmv > 0 ? ill / pmv : null
  const judge = (lo, hi, extra) => (lo.state !== hi.state
    ? { ...lo, state: 'ما ينحكم', failed: both(lo, hi), missing: union(lo, hi, extra) }
    : { ...lo, failed: both(lo, hi), missing: union(lo, hi) })
  if (quarter?.avg > 0 && quarter.n >= 40 && shares > 0) {
    const [a, b] = quarter.alt > 0 ? [Math.min(quarter.avg, quarter.alt), Math.max(quarter.avg, quarter.alt)] : [quarter.avg, quarter.avg]
    return { ...judge(screenStock(r, a * shares, sicTable), screenStock(r, b * shares, sicTable), quarter.alt > 0 && 'split'), exact: true, band: false, purification }
  }
  if (!(price > 0 && shares > 0)) { const v = screenStock(r, null, sicTable); return { ...v, purification: null } }
  const [pLo, pHi] = range ?? [price, price]
  const point = screenStock(r, price * shares, sicTable)
  const v = judge(screenStock(r, pLo * shares * LOW, sicTable), screenStock(r, pHi * shares * HIGH, sicTable), 'priceBand')
  return { ...point, state: v.state, failed: v.failed, missing: v.missing, band: v.state === 'ما ينحكم' && v.missing.includes('priceBand'), purification }
}

// A quarter's interest on a bill bought at the 3-month discount rate d (percent, FRED DTB3): its investment yield, the
// return on the price paid, not d x 91/365 (fix review 2026-11-22: 2.3% more)
export const billQuarter = (d) => (d == null ? null : (d / 100 * 91 / 360) / (1 - d / 100 * 91 / 360))

// A row the quarter-average close should settle: the band could not decide it, or it passed on report prices within
// reach of the debt line (point ratio 20% or more: 25% at the band floor). The band is no bound on the quarter average
// (fix review 2026-11-22: Snowflake's average fell 2.9% under its floor; SPUS rests on ten such passes).
export const needsQuarterAverage = (x) => !!x.t && x.k !== 'collateral' && ((x.why ?? []).includes('priceBand') || (x.s === 'مختلط جائز' && !x.exact && x.dr >= 0.2))

// rows: [{w (fraction of net assets; negative for some derivatives), kind, state, purification, illicitShare}]
export function fundSummary(rows) {
  let collateralWeight = 0, net = 0, purificationCoveredWeight = 0, illicitLookThrough = 0, illicitCoveredWeight = 0, collateralPur = 0
  const judged = []
  for (const r of rows) {
    const w = Math.abs(r.w ?? NaN)
    // cash collateral from lending the fund's shares is reinvested at interest, part of it the fund's own income:
    // purified at the bill yield, an upper bound (audit round 2: TAN lends 34% of itself); no weight, no coverage
    if (r.kind === 'collateral') { collateralWeight += Number.isFinite(w) ? w : 0; if (Number.isFinite(w) && Number.isFinite(r.purification)) collateralPur += w * r.purification; continue }
    net += r.w ?? NaN                                  // with its sign: a swap can be worth less than nothing (MAGS)
    // a short equity position is not compliant weight, whatever the company (audit 2026-11-22: plan M2 #4)
    const state = r.kind === 'equity' ? (r.w < 0 ? 'ما ينحكم' : r.state) : r.kind === 'cash-fund' || r.kind === 'debt' ? 'غير جائز' : 'ما ينحكم'
    // bills, bonds and money funds carry their own interest as purification (audit 2026-11-22: MAGS)
    const pur = r.kind === 'equity' || r.kind === 'debt' || r.kind === 'cash-fund' ? r.purification : null
    judged.push({ weight: w, state, illicit: pur, marketValue: 1 })
    if (!(r.w > 0)) continue
    if (Number.isFinite(pur)) purificationCoveredWeight += r.w
    if (r.kind === 'equity' && Number.isFinite(r.illicitShare)) { illicitLookThrough += r.w * r.illicitShare; illicitCoveredWeight += r.w }
  }
  const v = fundVerdict(judged, net)
  return { ...v, purificationPct: v.purificationPct + collateralPur, collateralWeight, purificationCoveredWeight, illicitLookThrough, illicitCoveredWeight }
}
