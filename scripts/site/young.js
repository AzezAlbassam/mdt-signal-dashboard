// Rule L, "listed recently": how a company is valued that has fewer than two fiscal years on record (the owner,
// 2026-12-01, plan item D3: $SPCX and $ANT, «a valuation that does not need its own history … researched from reliable
// sources first, written down before it is run»). The research (sources, the filings, the peer lists, a worked example)
// is in the scratchpad (d3/RESULT.md, peers.json, illus.py); this file is the rule as decided.
// The rows are built by scripts/site/sector.js (its main loop, before B ... S) and saved with its rows in the artifact
// document azsector/rows; aziz.js values them; snapshot.js carries the page's panel (`ly`). The hand file (figures the
// filings carry only in the document, not in XBRL, each with its filing and page, and the frozen peer lists) is the
// artifact document azsec/listed, with a copy at <export>/azsec/listed.json. It names stocks: never in this repository.
//
// PRE-REGISTRATION. This header was committed before the first run on real data. Anything changed after that run is
// marked POST-HOC with the reason. Decisions taken for the owner on 2026-12-01 are marked [decided].
//
// L0 Entry. A US stock whose saved SEC statements hold fewer than 2 fiscal years, counting the comparative prior year
//    of its first 10-K [decided: it is audited and filed]: own fiscal years (the statements' `fin.labels`) plus one when
//    the loader left out a year before the first 10-K (its note "N fiscal year(s) ending before its first 10-K ... left
//    out"). A stock with no SEC statements at all (no us-gaap facts yet, e.g. a prospectus with no 10-Q) enters only
//    when the hand file holds its figures. Foreign filers and Saudi stocks: not read by this rule.
//    Precedence: P and T (change.js) first, they work from one filing; then L, before B, D, N, E, M, F and S, which all
//    need fiscal years. The history cut (H) does not apply: there is no history. A delisted company keeps its line.
//    Inside L:
//    - a company whose SIC is on B, D, N or M's lists and that loses money on its quarters (the loss test read on
//      quarters: the sum of net income AND the sum of cash from operations over its last four filed quarters, fewer when
//      fewer are filed, are both below zero, each over the quarters that carry the figure) is treated as that rule
//      (valued on its pipeline, technology or deposits: no value, the cash-and-runway panel), as today;
//    - a company the engine reads as Financial (financialSic) would be valued on its peers' median P/B on its latest
//      book value; until a financial company has a hand-read peer list it has no value and says so.
// L1 Figures (US-GAAP, as reported; a pro forma and a company's own metric such as a run-rate are not counted):
//    - quarters: the SEC statements' quarters; a quarter they lack (a prospectus quarter, or Q4 = the prospectus's
//      audited year less the nine months in the next Q3 10-Q's comparative column) comes from the hand file with its
//      filing and page. The SEC figure wins where both exist.
//    - the trailing figure is the last four consecutive quarters' sales (each 80-100 days after the one before); the
//      latest quarter is the last one with sales.
// L2 Two legs, both enterprise value over sales [decided]:
//    - trailing: the last four quarters' sales x the peers' median EV / sales of their last 12 months;
//    - forward: the latest quarter x 4 x the peers' median EV / forecast sales (the data source's consensus for the fiscal
//      year in progress, saved with their quote). No consensus is saved for a newly listed company, so the latest quarter
//      x 4 stands in for its forward sales; the page says so.
//    A company that reports two or more segments in its latest 10-Q gets one peer group per segment, and each leg's
//    multiple is the segments' medians weighted by their share of its sales: last-four-quarters weights for the trailing
//    leg, latest-quarter weights for the forward leg (segment sales from the hand file, with the note they come from).
// L3 Peers [decided]: a hand list per company (per segment), at least 5 peers, each with its one-line reason, frozen
//    before the first run in the hand file. A peer's multiple is computed as the stock's is: EV = its saved market value
//    (market_cap_basic of its saved quote) + borrowings and finance-lease liabilities - cash and short-term investments,
//    from its latest SEC balance sheet (debt.js balanceAt, carrying amounts; the saved quote's total debt and cash when
//    its SEC facts are not read, labelled); sales = its last 12 months on the site's statements (the quote's
//    total_revenue_ttm after the SEC overlay). A multiple over 100 or not positive is left out (as models.js
//    peerMedians). The median of the rest; fewer than 5 with a value in any group -> that leg has no value, "too few
//    listed peers". No hand list -> no value, and the page says so.
// L4 Enterprise value to a value per share: + cash and short-term investments - borrowings and finance-lease liabilities
//    (balanceAt at its latest SEC balance sheet with cash). Until its first 10-Q after listing: the prospectus's "pro forma
//    as adjusted" cash and borrowings, with the over-allotment as the closing 8-K reports it (hand file). Shares: the
//    cover page of its latest 10-Q (every class added; tangible.js's cover read), else the prospectus's count after the
//    offering, adjusted by the closing 8-K (hand file). Every share class with economic rights is counted [decided]; a
//    class with none (a trust's or founders' single control share, an employees' voting class) is not.
// L5 The value is the plain mean of the two legs [decided]; with one leg, that leg, and the page says which is missing.
//    No outlier rule. Every other model is shown, not counted: "listed recently, no two fiscal years to value yet".
// L6 Exit: when the saved statements hold 2 fiscal years as counted in L0, the stock moves to the normal method.
// L7 Label [decided]: the value is shown as "an early valuation", and the stock is NOT ranked (no gap in the lists, the
//    histogram, the wheel's order or any zone) until a backtest supports the rule. The page says plainly that the rule
//    is not backtested, and why: prices for past newly listed companies are not available here. Shown, not counted:
//    "the sales the price needs at the peers' multiple" = (market value - cash + borrowings) / the peers' median EV /
//    sales, and that as a multiple of its last four quarters' sales. Every figure is shown with its filing.
// L8 Disclosure [decided]: where the hand file gives one (Anthropic, which makes the assistant that runs this project),
//    one neutral line on the stock's page. The rule and arithmetic are the same for every stock.
//
// POST-HOC, after the first run on real data (2026-12-01; the only change):
//   p1 (L3, L4) borrowings and cash are those of the site's SEC statements at their latest quarter (the loader's
//      `total_debt`, which is balanceAt read with the latest 10-K's balance-sheet lines, plus finance-lease liabilities
//      not inside it; `cash_sti`), for the stock and every peer; balanceAt alone on company facts only when a company
//      has no SEC statements file. The first run read balanceAt without those lines and found no borrowings for three
//      peers that have them: a GPU cloud ($46.9B in the statements; EV/sales 2.6 instead of 7.3), Oracle ($125.3B; 4.0
//      instead of 5.7) and a satellite operator ($2.1B; 4.9 instead of 7.3). A peer whose statements tag no borrowings
//      at all counts none, and the page names it.
import { financialSic } from '../../engine/fairvalue.js'

export const L_NOTE = 'An early valuation: listed recently, valued against listed peers on its sales; not ranked until a backtest supports the rule'
export const L_WHY = 'Not counted: listed recently, it has no two fiscal years to value yet (rule L)'
export const MIN_PEERS = 5
const CAP = 100
const pos = (x) => Number.isFinite(x) && x > 0
const median = (v) => { const s = [...v].sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null }
const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5

/** Fiscal years as L0 counts them, from an SEC statements file: { own, before, n }. */
export function fiscalYears(sec) {
  const own = sec?.fin?.labels?.length ?? 0, m = (sec?.notes ?? []).map((x) => /^(\d+) fiscal year\(s\) ending before its first 10-K/.exec(x)).find(Boolean)
  const before = m ? +m[1] : 0
  return { own, before, n: own + (own && before ? 1 : 0) }
}

/** What rule L needs from an SEC statements file, or null when it holds 2 fiscal years (L0, L6). */
export function youngFacts(sec) {
  const fy = fiscalYears(sec)
  if (fy.n >= 2) return null
  const q = sec?.fq ?? { labels: [], series: {} }, v = (k, i) => q.series?.[k]?.[i]?.value ?? null
  return { fy: fy.own, before: fy.before, q: q.labels.map((l, i) => { const r = q.series?.revenue?.[i] ?? {}; return { q: l, end: q.ends?.[i] ?? r.end ?? null, rev: v('revenue', i), ni: v('net_income', i), cfo: v('cfo', i), src: r.accn ? `${r.form ?? 'filing'} ${r.accn}${r.filed ? ` (filed ${r.filed})` : ''}` : r.derived ? `derived from its SEC filings: ${r.derived}` : null } }).filter((x) => x.end) }
}

/** L1: the SEC quarters with the hand file's filling the gaps, by end date, oldest first. */
export function quartersOf(young, hand) {
  const by = new Map()
  for (const x of hand?.quarters ?? []) by.set(x.end, { ...x, from: 'hand' })
  for (const x of young?.q ?? []) if (x.rev != null || !by.has(x.end)) by.set(x.end, { ...x, from: 'sec' })
  return [...by.values()].sort((a, b) => a.end.localeCompare(b.end))
}

/** The last four consecutive quarters' sales: { v, q: [the four] } or { why }. */
export function ttmOf(qs) {
  const r = qs.filter((x) => Number.isFinite(x.rev)), w = r.slice(-4)
  if (w.length < 4) return { why: `only ${w.length} ${w.length === 1 ? 'quarter' : 'quarters'} with sales filed, and four are needed for the last 12 months` }
  for (let i = 1; i < 4; i += 1) { const d = days(w[i - 1].end, w[i].end); if (d < 80 || d > 100) return { why: `its quarters ending ${w[i - 1].end} and ${w[i].end} are not consecutive` } }
  return { v: w.reduce((a, x) => a + x.rev, 0), q: w }
}

/** L0's loss test on quarters: { in, ni, cfo, n } over the last four filed quarters (fewer when fewer are filed). */
export function lossOnQuarters(qs) {
  const w = qs.slice(-4), sum = (k) => { const v = w.map((x) => x[k]).filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) : null }
  const ni = sum('ni'), cfo = sum('cfo')
  return { in: ni != null && cfo != null && ni < 0 && cfo < 0, ni, cfo, n: w.length }
}

/** One peer's multiples (L3). s: its computed stock; bal: { cash, debt, how } from its SEC balance sheet, or null. */
export function peerRow(p, s, bal) {
  const q = s?.q ?? {}, cap = q.market_cap_basic, sales = q.total_revenue_ttm, fwd = q.revenue_forecast_next_fy
  const b = bal ?? (Number.isFinite(q.cash_n_short_term_invest_fq) || Number.isFinite(q.total_debt_fq) ? { cash: q.cash_n_short_term_invest_fq ?? 0, debt: q.total_debt_fq ?? 0, how: "the data source's latest quarter" } : null)
  const row = { sym: p.sym, why: p.why, at: s?.quoteAt ?? null }
  if (!s?.q) return { ...row, none: 'no saved quote' }
  if (!pos(cap)) return { ...row, none: 'no saved market value' }
  if (!b) return { ...row, none: 'its cash and debt are not read' }
  const ev = cap + b.debt - b.cash, m = (x) => (pos(x) && ev / x > 0 && ev / x <= CAP ? ev / x : null)
  return { ...row, ev, bal: b.how ?? 'SEC', ...(b.noDebt ? { noDebt: true } : {}), evs: m(sales), fevs: m(fwd), ...(pos(sales) && !m(sales) ? { evsOut: ev / sales } : {}), ...(pos(fwd) && !m(fwd) ? { fevsOut: ev / fwd } : {}) }
}

/** L2/L3: each group's medians and the two legs' multiples, weighted by segment sales when there are segments.
 *  groups: [{ k, name, rows, wT, wF }] (weights sum to 1) -> { groups (with medians), mT, mF, whyT, whyF }. */
export function multiples(groups) {
  const out = groups.map((g) => { const T = g.rows.map((r) => r.evs).filter(pos), F = g.rows.map((r) => r.fevs).filter(pos); return { ...g, nT: T.length, nF: F.length, medT: T.length >= MIN_PEERS ? median(T) : null, medF: F.length >= MIN_PEERS ? median(F) : null } })
  const leg = (m, n, w, word) => { const short = out.filter((g) => g[m] == null); return short.length ? { why: `too few listed peers with ${word}: ${short.map((g) => `${g.name} ${g[n]}`).join(', ')} (${MIN_PEERS} are needed)` } : { v: out.reduce((a, g) => a + g[w] * g[m], 0) } }
  const t = leg('medT', 'nT', 'wT', 'a sales multiple of the last 12 months'), f = leg('medF', 'nF', 'wF', 'a forecast sales multiple')
  return { groups: out, mT: t.v ?? null, mF: f.v ?? null, whyT: t.why ?? null, whyF: f.why ?? null }
}

/** L4/L5/L7 for a row and a price: { legs, v, cap, ev, needs, ratio, why }. */
export function youngValue(r, close) {
  if (r.why) return { legs: [], v: null, why: r.why }
  const eq = r.cash.v - r.debt.v, sh = r.shares.v, last = r.last?.rev
  const leg = (k, m, sales, why) => (m == null ? { k, v: null, why } : !pos(sales) ? { k, v: null, why: k === 't' ? r.ttm.why : 'no quarter with sales is filed' } : (m * sales + eq) > 0 ? { k, v: (m * sales + eq) / sh, m, sales } : { k, v: null, m, sales, why: 'its borrowings are larger than its peers-based enterprise value plus its cash' })
  const legs = [leg('t', r.mT, r.ttm.v, r.whyT), leg('f', r.mF, pos(last) ? 4 * last : null, r.whyF)], ok = legs.filter((x) => pos(x.v))
  const cap = pos(close) ? close * sh : null, ev = cap != null ? cap - eq : null
  const needs = ev != null && pos(r.mT) ? ev / r.mT : null
  return { legs, v: ok.length ? ok.reduce((a, x) => a + x.v, 0) / ok.length : null, cap, ev, needs, ratio: needs != null && pos(r.ttm.v) ? needs / r.ttm.v : null,
    why: ok.length ? null : `No leg of rule L has a value: ${legs.map((x) => x.why).filter(Boolean).join('; ')}` }
}

/** The row sector.js saves for an L stock. A: { s, young, hand, sic, sicd, peersOf: (list) -> rows, bal, shares }. */
export function youngRow({ s, young, hand, sic, sicd, peersOf, bal, shares }) {
  const qs = quartersOf(young, hand), ttm = ttmOf(qs), last = qs.filter((x) => Number.isFinite(x.rev)).at(-1) ?? null
  const base = { rule: 'L', young: true, sic: sic ?? null, sicd: sicd ?? null, fy: young?.fy ?? 0, before: young?.before ?? 0, listed: hand?.listed ?? null, ipoPrice: hand?.ipoPrice ?? null, prospectus: hand?.prospectus ?? null, disclosure: hand?.disclosure ?? null,
    how: `${young?.fy ? `one fiscal year (${young.fy}) in its SEC statements and no comparative year` : 'no fiscal year in its SEC statements yet'}: fewer than the 2 its own history needs`, quarters: qs.map(({ q, end, rev, src, from }) => ({ q, end, rev, src, from })), ttm: ttm.v != null ? { v: ttm.v, q: ttm.q.map((x) => x.q) } : { v: null, why: ttm.why }, last: last ? { q: last.q, end: last.end, rev: last.rev, src: last.src } : null }
  if (financialSic(sic)) return { ...base, why: "Rule L values a newly listed bank, insurer or lender on its listed peers' median P/B, and no hand-read peer list exists for it yet" } // ponytail: the P/B leg is built when a financial company first gets a peer list
  if (!hand?.peers) return { ...base, why: 'No hand-read list of listed peers exists for it yet: rule L needs one, with a reason for each peer, frozen before it is valued' }
  if (!bal) return { ...base, why: 'Its cash and borrowings are not read from its filings' }
  if (!pos(shares?.v)) return { ...base, why: 'Its share count is not read from its filings' }
  const seg = hand.segments?.length >= 2 ? hand.segments : null, tT = seg ? seg.reduce((a, x) => a + x.ttm, 0) : 1, tF = seg ? seg.reduce((a, x) => a + x.q, 0) : 1
  const groups = (seg ?? [{ k: 'all', name: 'Peers', ttm: 1, q: 1 }]).map((g) => ({ k: g.k, name: g.name, wT: g.ttm / tT, wF: g.q / tF, rows: peersOf(hand.peers[g.k] ?? []) }))
  return { ...base, ...multiples(groups), ...(seg ? { segSrc: hand.segmentsSrc ?? null } : {}), cash: bal.cash, debt: bal.debt, shares }
}
