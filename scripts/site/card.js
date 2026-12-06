// The stock card at the top of each stock's page and the "Market cap" list (the owner, 2026-12-05: like the "Earnings
// Hub" app). POST-HOC 2026-12-06: written after the site's results existed, so marked as such; the rules below were
// written before this code's first run on the owner's list, and nothing in them was tuned on it.
// K1 The letter box. One letter from the site's own reading of a stock: its price against its ranked Aziz Value,
//    d = price / Aziz Value - 1 (the list's own rule for "ranked": a value, a price, not held back). A: d <= -30%;
//    B: -30% < d <= -10%; C: -10% < d < +10%; D: +10% <= d < +30%; F: d >= +30%. A stock with no ranked Aziz Value has
//    no letter and the card says why (its note). The letter is a valuation reading, not a forecast: the site's own test
//    found no model here beat today's price as a guide to the price a year later.
// K2 Market value: TradingView's (market_cap_basic, saved with the quote); else, for a company listed recently (rule L),
//    its price times the shares its own filing states (young.js `cap`, the filing named); else none, with the reason.
// K3 Quarters: the SEC's quarters, all of them (scripts/sec/load-statements.js `fq`: revenue, and diluted EPS on today's
//    split basis, on continuing operations where shadow.js so reads it), when the stock is valued on its SEC statements;
//    else the quarters TradingView saved for it, named as such; else, for a company listed recently (rule L), the
//    quarterly sales its own filings give (young.js `quarters`: prospectus or 10-Q, each named; no EPS). A business that changed is read from its change month
//    (rule H, change.js cutStock), as everywhere on the site.
// K4 Twelve months and their growth: the latest four quarters in a row (calendar quarters with no gap) that each have a
//    value, added up; growth against the four quarters just before them, only when those four are also in a row with a
//    value and add up to more than zero; otherwise the reason.
// K5 Rank: by market value, among the stocks of the same market (US or Saudi) that have one (the page sorts the rows).
// K6 Estimates: only from a source read that day. On 2026-12-06 TradingView's connection refused every quarterly estimate
//    column (EPS and revenue, the last and the next quarter: "cannot be offered"), so the chart shows actual results only
//    and says so (EST_NOTE). No estimate is carried from an older save.
export const EST_NOTE = "No analyst estimates: TradingView's connection, read on 6 Dec 2026, does not offer quarterly EPS or revenue estimates, so only reported quarters are drawn"

export const GRADES = [['A', -Infinity, -0.3], ['B', -0.3, -0.1], ['C', -0.1, 0.1], ['D', 0.1, 0.3], ['F', 0.3, Infinity]]
/** K1: the letter for price / Aziz Value - 1 (`d`, null when not ranked). */
export function grade(d) {
  if (!Number.isFinite(d)) return null
  if (d <= -0.3) return 'A'
  if (d <= -0.1) return 'B'
  if (d < 0.1) return 'C'
  return d < 0.3 ? 'D' : 'F'
}

/** K2: { v, src } (src null for TradingView's) or null. `young` is aziz.js's rule L result (its `cap` and `shares`). */
export function capOf(q, young) {
  if (q?.market_cap_basic > 0) return { v: q.market_cap_basic, src: null }
  const sh = young?.shares
  if (young?.cap > 0 && sh?.v > 0) return { v: young.cap, src: `its price × ${(sh.v / 1e9).toFixed(2)}B shares, as its filing states them for ${sh.end}` }
  return null
}

const qn = (l) => { const m = /^Q([1-4]) (\d{4})$/.exec(l ?? ''); return m ? +m[2] * 4 + +m[1] - 1 : null }
const r5 = (x) => (Number.isFinite(x) ? +x.toPrecision(5) : null) // a bar's height: 5 significant digits keep the details documents under Firestore's 1 MB
/** K3: { l: labels, e: the latest quarter's end (or null), r: revenue, p: EPS, src: 'sec' | 'tradingview' } or null. `all`: the SEC's
 *  quarters (compute.cjs s.qall), `saved`: TradingView's (s.quarters), `young`: rule L's figures (`f`: each quarter's filing). */
export function quarterSeries(all, saved, young = null) {
  const h = all?.labels?.length ? all : saved?.labels?.length ? saved : null
  if (!h) { const y = (young?.quarters ?? []).filter((x) => /^Q[1-4] \d{4}$/.test(x.q)); return y.length ? { l: y.map((x) => x.q), e: y.at(-1).end ?? null, r: y.map((x) => r5(x.rev)), p: y.map(() => null), src: 'filing', f: y.map((x) => x.src ?? null) } : null }
  return { l: h.labels, e: h.ends?.at(-1) ?? null, r: h.labels.map((_, i) => r5(h.rev?.[i])), p: h.labels.map((_, i) => r5(h.eps?.[i])), src: h === all ? 'sec' : 'tradingview' }
}

// four quarters in a row ending at index i, each with a value: their sum, else null
const run4 = (l, v, i) => {
  if (i < 3) return null
  let s = 0
  for (let k = i - 3; k <= i; k += 1) { if (!Number.isFinite(v[k]) || (k > i - 3 && qn(l[k]) !== qn(l[k - 1]) + 1)) return null; s += v[k] }
  return s
}
/** K4: { v, to, g, why } for the values `v` on quarter labels `l`. */
export function ttm(l, v) {
  let i = v.length - 1
  while (i >= 3 && run4(l, v, i) == null) i -= 1
  const now = run4(l, v, i)
  if (now == null) return { v: null, why: 'Its quarters do not hold four in a row with a value, so twelve months cannot be added up' }
  const j = l.findIndex((x) => qn(x) === qn(l[i]) - 4), prev = j >= 0 ? run4(l, v, j) : null
  return { v: now, to: l[i], g: prev > 0 ? now / prev - 1 : null, why: prev == null ? 'The four quarters a year earlier are not all on record, so no growth is read' : prev > 0 ? null : 'The four quarters a year earlier add up to a loss or zero, so a growth rate would mean nothing' }
}
