// Dividend yield against the stock's own history (plan B4; the owner's #9 from the Cory Cramer list, «nice»): today's
// yield, the line of its monthly yields, a signal and the price at its usual yield. The rules, written and committed
// BEFORE the first run on the real list; a change after that run is marked POST-HOC here with what the run showed.
//   Y1 Source. Dividends a share are the SEC statements' `dps` (scripts/sec/statements.js: CommonStockDividendsPerShare-
//      Declared, else ...CashPaid, split-adjusted by the loader), by quarter (`fq`) and by fiscal year (`fin`), carried as
//      `s.vf` (views.js viewFacts: `dq`, `years`). Prices are the saved month-end closes (split-adjusted, no dividends),
//      today's quote standing for the current month (pace.js ownSeries), from the company's own first month (zones.js
//      listing). Nothing else: a US stock whose statements are not the SEC's (a foreign filer) and every Saudi stock get
//      "not available" with the reason (no saved data holds their dividends a share over time; Y7).
//   Y2 Point in time. A month reads only dividends of periods that ENDED by that month's last day: the four latest
//      quarters ended by then, when all four are on record (a value each, 0 counts) and follow one another (70 to 110
//      days apart); else the latest fiscal year ended by then; whichever ends later. A window that ended more than 12
//      months before the month gives no reading for it. The month's yield = those dividends ÷ that month's close only. A
//      dividend is public once declared or paid, both inside its period, so no filing lag is added; values filed for
//      later periods are never read.
//   Y3 Steady record (who gets a reading at all): the latest 5 or more fiscal years in the SEC statements, consecutive,
//      each with a positive dividend a share; the latest of them ended within the 15 months before the valuation date;
//      and a positive 12-month dividend today (Y2). Otherwise no panel, and the signal says why.
//   Y4 The price at its usual yield: the backtest's dividend level, unchanged (PROTOCOL-VALUATION-BACKTEST-ADDENDUM-1.md
//      §3, talkIn's `dyv` in scripts/backtest/valuation-bt.js): today's 12-month dividends × the median of close ÷
//      dividends a share over the last 60 monthly closes, each month's multiple at most 100 (a yield of 1% or more), 12
//      months at least: models.js medianMultiple, the same code ownMedian runs. One difference, on purpose (the owner's
//      point-in-time rule for this item): each month's dividends are Y2's, not ownMedian's latest fiscal year read from
//      3 months after its end. Its usual yield = 1 ÷ that median.
//   Y5 The signal `dy`, "Dividend yield high for it": applies when today's yield is higher than the yield of at least 80%
//      of the other months in Y4's window (the top fifth, as the valuation zones' fifths); does not apply otherwise;
//      cannot be read without Y3, or with fewer than Y4's 12 months, with the reason. Not a warning.
//   Y6 NOT BACKTESTED. The dividend level was scored only inside the talk's sector view for utilities (addendum 1, TALK),
//      which passed the test's rule in no sector; this signal and this price were never tested on their own. The page
//      says so.
//   Y7 Saudi stocks: TradingView's saved statements for them carry no dividend series, the stocks database's quote saves
//      hold no Saudi row, and the daily Saudi quotes (azq/<session>-sa) are price columns only (checked 2026-12-01), so:
//      not available, with that reason. No TradingView call is made for it.
import { medianMultiple } from './models.js'
import { ownSeries } from './pace.js'
import { listing } from './zones.js'

const pos = (x) => Number.isFinite(x) && x > 0
const STEADY = 5, FRESH = 15, STALE = 12, TOP = 0.8
const mIdx = (iso) => +iso.slice(0, 4) * 12 + +iso.slice(5, 7) - 1
const dayN = (iso) => Date.parse(iso.slice(0, 10)) / 864e5
const r6 = (x) => +x.toPrecision(6)
export const SAUDI = "Not available: no saved data holds the dividends of Saudi companies over time (TradingView's saved statements for them carry no dividend series, and the daily Saudi quotes are prices only)"
export const NOT_SEC = 'Not available: its statements are not read from SEC 10-K or 10-Q filings, and no other saved data holds its dividends a share over time'

/** Y2: the last 12 months' dividends a share known at the end of month `m` ('YYYY-MM'): { v, end, how: 'q' | 'fy' } or null. */
export function dividendsAt(vf, m) {
  const k = mIdx(m), q = (vf?.dq ?? []).filter(([e]) => mIdx(e) <= k)
  let best = null
  if (q.length >= 4) {
    const w = q.slice(-4)
    if (w.every(([, v]) => Number.isFinite(v) && v >= 0) && w.every(([e], i) => !i || (dayN(e) - dayN(w[i - 1][0]) >= 70 && dayN(e) - dayN(w[i - 1][0]) <= 110))) best = { v: w.reduce((a, [, v]) => a + v, 0), end: w[3][0], how: 'q' }
  }
  const y = Object.values(vf?.years ?? {}).filter((r) => r.end && mIdx(r.end) <= k && Number.isFinite(r.dps?.v) && r.dps.v >= 0).sort((a, b) => a.end.localeCompare(b.end)).at(-1)
  if (y && (!best || y.end > best.end)) best = { v: y.dps.v, end: y.end, how: 'fy' }
  return best && k - mIdx(best.end) <= STALE ? best : null
}

/** Y3's first two parts: { run, from } (fiscal years in a row with a dividend, the first of them) or { none }. */
export function steadyRecord(vf, nowIso) {
  const ys = Object.entries(vf?.years ?? {}).filter(([, r]) => r.end).sort((a, b) => a[1].end.localeCompare(b[1].end))
  if (!ys.length) return { none: 'No fiscal year is in its SEC statements' }
  const [lastY, last] = ys.at(-1)
  if (mIdx(nowIso) - mIdx(last.end) > FRESH) return { none: `Its latest fiscal year in its SEC statements (${lastY}) ended more than ${FRESH} months ago` }
  let run = 0
  for (let i = ys.length - 1; i >= 0; i -= 1) {
    if (!pos(ys[i][1].dps?.v) || (i < ys.length - 1 && +ys[i + 1][0] !== +ys[i][0] + 1)) break
    run += 1
  }
  if (run < STEADY) return { none: run ? `Only its last ${run} fiscal ${run === 1 ? 'year has' : 'years in a row have'} a dividend in its SEC statements (from ${ys[ys.length - run][0]}): ${STEADY} in a row are needed` : `Its latest fiscal year (${lastY}) has no dividend a share in its SEC statements` }
  return { run, from: ys[ys.length - run][0] }
}

/** The panel (Y1-Y5): { none, steady: false } or { steady: true, m0, y: [monthly yield | null], ... }. `now` in ms. */
export function dividendPanel(s, now = Date.now()) {
  const no = (none) => ({ none, steady: false })
  if (s.market === 'sa') return no(SAUDI)
  if (s.statements !== 'sec' || !s.vf) return no(NOT_SEC)
  const nowIso = new Date(now).toISOString(), st = steadyRecord(s.vf, nowIso)
  if (st.none) return no(st.none)
  const own = s.px?.t?.length ? ownSeries(s, listing(s).i) : null
  if (!own) return no(s.px?.t?.length ? 'Its saved monthly prices are more than a month older than its quote' : 'No monthly prices are saved for this stock')
  const at = own.months.map((m) => dividendsAt(s.vf, m)), n = own.months.length, d0 = at[n - 1]
  if (!pos(d0?.v)) return no('It paid no dividend in its last 12 months on record')
  const y = own.months.map((m, i) => (at[i] && pos(own.closes[i]) ? r6(at[i].v / own.closes[i]) : null))
  const first = y.findIndex((x) => x != null)
  const px = { t: own.months.map((m) => Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1, 1) / 1000), c: own.closes }
  const r = medianMultiple(px, (t, i) => at[i]?.v, now, true)
  const mt = own.closes[n - 1] / d0.v, others = [...r.all], j = others.indexOf(mt)
  if (j >= 0) others.splice(j, 1)
  const rank = others.length ? others.filter((x) => x > mt).length / others.length : null // a higher multiple is a lower yield
  const out = { steady: true, run: st.run, from: st.from, m0: own.months[first], y: y.slice(first), fy: at.slice(first).filter((x) => x?.how === 'fy').length,
    now: { y: r6(d0.v / own.closes[n - 1]), d: r6(d0.v), end: d0.end, how: d0.how }, n: r.all.length, win: r.window, src: s.vf.dps ? { how: s.vf.dps.how ?? null, form: s.vf.dps.form ?? null, filed: s.vf.dps.filed ?? null, tag: s.vf.dps.tag ?? null } : null }
  if (!r.m) return { ...out, why: `Only ${r.all.length} of its months in the last ${r.window / 12} years have a 12-month dividend and a yield of at least 1%: ${r.min} are needed` }
  return { ...out, med: r6(1 / r.m), value: r6(d0.v * r.m), rank: +rank.toFixed(4), on: rank >= TOP }
}

/** Y5 for signals.js: { on, v } or { on: null, why }. */
export const dividendSignal = (p) => (!p || p.none ? { on: null, why: p?.none ?? 'No dividend record is read for this stock' } : p.why ? { on: null, why: p.why } : { on: p.on, v: { y: p.now.y, m: p.med, r: p.rank, n: p.n, p: p.value } })
