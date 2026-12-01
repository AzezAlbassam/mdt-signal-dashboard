// Eight valuation models added on top of the stocks page's nine (2026-11-29; the owner: «نضيف موديلات زيادة», and
// for loss-makers «متأكد إن بس P/S فيه؟»). Chosen from the research in progress/AZIZVALUE-SITE.md for carrying
// information the nine do not: analysts' forecasts, free cash flow and gross profit against the stock's own history,
// the stock's industry, the value of today's profit with no growth, dividends, and a revenue DCF for loss-makers.
// NOT backtested: the nine come from the page's tested engine; these are standard formulas with fixed assumptions.
// Each returns { v } or { v: null, why }.
// POST-HOC 2026-12-01 (the independent code review of that day, findings 1, 2, 6, 7 and 9):
//   - shares (sharesOf): every share class, the market value over the close (after the stocks page's freshQuote this is
//     the engine's allShares), else the engine's net income / EPS. TradingView's total_shares_outstanding is one listed
//     class only (GOOGL: 5.868B Class A against 12.16B in all), which doubled GOOGL's per-share models.
//   - forward P/S = the usual P/S x forecast sales / 12-month sales: one share count, not the engine's and the quote's.
//   - ownMedian reads a fiscal year from 3 months after its end, its end placed by the stock's fiscal year end (fyEnd), as
//     the engine's liveContext does; it read TradingView's year label as a calendar year (ORCL's "2025" ends May 2026).
//   - earnings power: no value when net debt is not reported and debt or cash is missing (a missing cash was read as 0).
//   - peerMedians: one listing per company (SEC CIK, else the name without its share class): GOOG and GOOGL were two.
const pos = (x) => Number.isFinite(x) && x > 0
const median = (v) => { const s = [...v].sort((a, b) => a - b); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 }
export const R = 0.09 // the engine's discount rate (PARAMS.discount)
const TAX = 0.21, MULT_MAX = 100, WINDOW = 60, MIN = 12, PEERS_MIN = 5

/** Every share class: the market value over the close (the engine's allShares, after freshQuote), else net income / EPS. */
export const sharesOf = (s) => { const q = s.q ?? {}; return pos(q.market_cap_basic) && pos(q.close) ? q.market_cap_basic / q.close : pos(s.in?.shares) ? s.in.shares : null }

const mi = (sec) => { const d = new Date(sec * 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth() }
/** The month (index) from which each saved fiscal year can be read: 3 months after its end (engine liveContext). Its end is
 *  the row's own `end` when saved (the backtest's rows), else a whole number of years before the stock's fyEnd, else 31 Dec. */
function usableFrom(s) {
  const last = s.hist.at(-1).y, endM = Number.isFinite(s.fyEnd) ? mi(s.fyEnd) : (last + 1) * 12 - 1
  return (r) => (r.end ? mi(Date.parse(r.end) / 1000) : endM - 12 * (last - r.y)) + 3
}

/** The saved fiscal year a month (epoch seconds) reads when valuing at `now`: the latest usable then (usableFrom); today's
 *  month reads every year, as liveContext. Also the backtest harness's ownEV (scripts/backtest/valuation-bt.js). */
export function yearAt(s, now) {
  const at = usableFrom(s), today = mi(now / 1000), rows = [...s.hist].reverse()
  return (t) => { const m = mi(t); return m === today ? rows[0] : rows.find((r) => at(r) <= m) }
}

/** Median of price ÷ a per-share figure over the last 60 monthly closes, each month on the latest fiscal year known then. */
export function ownMedian(s, per, now = Date.now()) {
  if (!s.px?.t?.length || !s.hist?.length) return null
  const yearOf = yearAt(s, now)
  return medianMultiple(s.px, (t) => { const row = yearOf(t); return row && pos(row.shares) ? per(row) / row.shares : null }, now)
}

/** ownMedian's rule on any per-share figure: the monthly multiples close ÷ figure(t) of the last 60 closes (px: { t, c },
 *  t in epoch seconds), each at most 100, their median when 12 or more; also the multiples themselves (`all`). Shared by
 *  ownMedian and the dividend yield (scripts/site/dividend.js), so both read the same window and limits. */
export function medianMultiple(px, figure, now = Date.now(), all = false) {
  const from = now / 1000 - WINDOW * 30.44 * 86400, out = []
  px.t.forEach((t, i) => {
    const c = px.c[i]
    if (t < from || !pos(c)) return
    const x = figure(t, i)
    if (pos(x) && c / x <= MULT_MAX) out.push(c / x)
  })
  const m = out.length >= MIN ? median(out) : null
  return all ? { m, all: out, min: MIN, window: WINDOW, max: MULT_MAX } : m
}

/** Industry medians of P/E and P/S over the computed US stocks (an industry with fewer than 5 companies has none). */
export function peerMedians(stocks) {
  const by = {}, seen = new Set()
  for (const s of stocks) {
    if (s.market !== 'us' || !s.q?.industry) continue
    const co = s.vf?.cik ? `cik ${+s.vf.cik}` : (s.q.description ?? '').replace(/\s+Class [A-Z]$/, '').trim()
    if (co && seen.has(co)) continue // one listing per company (GOOG and GOOGL)
    if (co) seen.add(co)
    const g = (by[s.q.industry] ??= { pe: [], ps: [] })
    if (pos(s.peNow) && s.peNow <= MULT_MAX) g.pe.push(s.peNow)
    if (pos(s.q.price_sales_current) && s.q.price_sales_current <= MULT_MAX) g.ps.push(s.q.price_sales_current)
  }
  return Object.fromEntries(Object.entries(by).map(([k, g]) => [k, { pe: g.pe.length >= PEERS_MIN ? median(g.pe) : null, nPe: g.pe.length, ps: g.ps.length >= PEERS_MIN ? median(g.ps) : null, nPs: g.ps.length }]))
}

export function extraModels(s, peers = {}, now = Date.now()) {
  const q = s.q ?? {}, i = s.in ?? {}, f = s.fair ?? {}, fin = f.profile === 'Financial'
  const shares = sharesOf(s)
  const eps = q.earnings_per_share_diluted_ttm, lost = Number.isFinite(eps) && eps <= 0
  const no = (why) => ({ v: null, why }), ok = (v) => (pos(v) ? { v } : null)
  const BANK = 'Not used for a bank or insurer: its cash flow and gross profit do not mean what they mean for other companies'
  const NOSH = 'The number of shares is not reported'
  const out = {}

  // forward P/E and forward P/S: next year's consensus on the stock's own usual multiple (the engine's 5-year median)
  const medPE = pos(f.values?.pe) && pos(i.eps) ? f.values.pe / i.eps : null
  const fe = q.earnings_per_share_forecast_next_fy
  out.fpe = !Number.isFinite(fe) ? no("No analyst forecast of this fiscal year's earnings") : fe <= 0 ? no('Analysts expect a loss this fiscal year') : medPE == null ? no('It has no usual P/E to apply: see "P/E against its own history"') : ok(fe * medPE) ?? no('No value')
  const fr = q.revenue_forecast_next_fy
  out.fps = !pos(fr) ? no("No analyst forecast of this fiscal year's sales") : !(pos(f.values?.ps) && pos(i.rev)) ? no('It has no usual P/S to apply: see "P/S against its own history"') : ok((f.values.ps * fr) / i.rev) ?? no('No value')

  // free cash flow and gross profit against the stock's own history
  const fcf = Number.isFinite(q.free_cash_flow_ttm) ? q.free_cash_flow_ttm : i.fcf
  const mF = ownMedian(s, (r) => r.fcf, now)
  out.pfcf = fin ? no(BANK) : !Number.isFinite(fcf) ? no('No free cash flow is reported for it') : fcf <= 0 ? no('Free cash flow is negative') : !shares ? no(NOSH) : mF == null ? no('Too few months with positive free cash flow in the last 5 years to know its usual multiple') : ok((fcf / shares) * mF) ?? no('No value')
  const gp = pos(q.gross_margin) && pos(q.total_revenue_ttm) ? (q.gross_margin / 100) * q.total_revenue_ttm : s.hist?.[s.hist.length - 1]?.gp
  const mG = ownMedian(s, (r) => r.gp, now)
  out.pgp = fin ? no(BANK) : !Number.isFinite(gp) ? no('No gross profit is reported for it') : gp <= 0 ? no('Gross profit is negative: it sells below cost') : !shares ? no(NOSH) : mG == null ? no('Too few months with a gross profit in the last 5 years to know its usual multiple') : ok((gp / shares) * mG) ?? no('No value')

  // against its industry
  const p = peers[q.industry]
  out.peerPE = s.market !== 'us' ? no('Industry medians are built from the US list only') : lost ? no('It lost money over the last 12 months, so there are no earnings to compare') : !pos(eps) ? no('Earnings per share are not reported') : !p?.pe ? no(`Fewer than 5 profitable companies of its industry (${q.industry || 'not given'}) are in the list`) : ok(eps * p.pe)
  const sps = pos(q.price_sales_current) && pos(q.close) ? q.close / q.price_sales_current : null
  out.peerPS = s.market !== 'us' ? no('Industry medians are built from the US list only') : !sps ? no('It has no sales yet') : !p?.ps ? no(`Fewer than 5 companies of its industry (${q.industry || 'not given'}) are in the list`) : ok(sps * p.ps)

  // earnings power value (Greenwald): today's operating profit after tax, kept for ever with no growth, less net debt
  const oi = q.oper_income_ttm, D = q.total_debt_fq, C = q.cash_n_short_term_invest_fq
  const nd = Number.isFinite(q.net_debt_fq) ? q.net_debt_fq : Number.isFinite(D) && Number.isFinite(C) ? D - C : null
  const ndWhy = Number.isFinite(D) ? 'Net debt is not reported, and its cash is not reported to work it out' : Number.isFinite(C) ? 'Net debt is not reported, and its debt is not reported to work it out' : 'Net debt is not reported'
  out.epv = fin ? no('Not used for a bank or insurer: debt is its raw material, not its financing') : !Number.isFinite(oi) ? no('Operating profit is not reported') : oi <= 0 ? no('Operating profit is negative') : nd == null ? no(ndWhy) : !shares ? no(NOSH) : ok(((oi * (1 - TAX)) / R - nd) / shares) ?? no("Its net debt is larger than what today's profit is worth with no growth")

  // dividend discount (Gordon), only where dividends are a real share of profit
  const dy = q.dividends_yield, pay = q.dividend_payout_ratio_ttm
  if (!pos(dy)) out.ddm = no('It pays no dividend')
  else if (!Number.isFinite(pay)) out.ddm = no('Its payout ratio is not reported')
  else if (pay < 30) out.ddm = no(`It pays out ${pay.toFixed(0)}% of its profit, under 30%: a dividend model would miss most of its value`)
  else if (pay > 100) out.ddm = no('It pays out more than it earns, which cannot last')
  else { const g = Math.min(0.05, Math.max(0, ((Number.isFinite(q.return_on_equity) ? q.return_on_equity : 0) / 100) * (1 - pay / 100))); out.ddm = ok(((dy / 100) * q.close * (1 + g)) / (R - g)) ?? no('No value') }

  // revenue DCF at a target margin (Damodaran), from the page's engine; run there only for companies not yet profitable
  const d = s.rdcf, w = d?.why ?? ''
  out.rdcf = !d ? no(lost ? 'Not run for it: no sales to start from, or it is outside the US list' : 'Used only for a company that is not yet profitable') : pos(d.v) ? { v: d.v }
    : no(/مالية/.test(w) ? 'Not used for a bank or insurer' : /حيوية/.test(w) ? "Not used for biotech: its value is in drugs under development, not in today's sales" : /أقل من 1%/.test(w) ? 'Its sales are under 1% of its market value: nothing to start from' : w ? 'An input is missing: the sales forecast, operating profit, balance sheet or share count' : 'At its target margin the cash it must raise outweighs what it would earn')
  return out
}
