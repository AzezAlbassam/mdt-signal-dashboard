// Plan B8 (the owner's #2 and #3 from the Cory Cramer list, AZIZVALUE-SITE.md): beside each stock's zones, (a) what the
// stock and its business did in the 2008-2009 recession and a recession buy price drawn from that, and (b) how fast the
// business itself grew, so a stock that is cheap but shrinking reads differently from one that is cheap and growing.
// Rules written 2026-12-06 BEFORE this code was run on any stock of the list; a change after seeing results is marked
// POST-HOC with its date and reason.
//
// The recession (`recession(s)`):
// RC1 Dates. The 2008-2009 US recession as the NBER dates it: peak December 2007, trough June 2009. Read 2026-12-06 from
//     FRED's USREC series (NBER-based recession indicator, monthly): 1 from 2008-01 to 2009-06, 0 in 2007-12 and 2009-07.
//     nber.org itself could not be reached from here.
// RC2 Who is read. US stocks only (the dates are the US recession's). The stock must have traded as itself since January
//     2007 at the latest (zones.js listing(): its SEC listing month, rule H's change month, a blank-cheque shell cut, or
//     its first saved month). Otherwise it has no record of that recession and the block says so with the month.
//     POST-HOC 2026-12-06 (wording only, after the first run): a series that merely starts where the saved prices start
//     (zones.js kind 'first' or 'window'; 105 stocks hold the 72-month window plus one month) is no longer said to have
//     "begun trading" then; the sentence says the saved prices start there and that the listing or plan A8 explains it.
// RC3 Earnings. Diluted EPS of the saved fiscal years (zones.js fullHist: SEC or TradingView's saves, with the older years
//     fetched through Pine, plan A1/A7, only where they passed the 2% cross-check). Each fiscal year's end is the stock's
//     last fiscal-year end less whole years (as zones.js places them). Needed: a fiscal year ending in 2007 (the year
//     before the recession) and EPS for every fiscal year from it to the last one ending by 30 June 2010 (a fiscal year
//     ending within a year of the trough still holds recession months). The PEAK is the highest EPS among the years
//     ending from 1 Jan 2007 to 31 Dec 2008; the LOW the lowest EPS among the years after the peak year ending by
//     30 Jun 2010; the change = low / peak - 1. A peak at or under zero: not read (no fall can be measured from a loss).
//     Sales (revenue) the same way, for RC7's P/S route; a missing sales year leaves only that route unread.
// RC4 Fell. Its earnings fell in the recession when the change is -10% or worse. Otherwise it "held up": the record is
//     shown and no recession buy price is set, because that price is for businesses whose earnings fall in a recession.
// RC5 Price. Month-end closes (the saved monthly bars, split-adjusted, not dividend-adjusted). Needed: a close for every
//     month from January 2007 to June 2009. The HIGH is the highest close in those months; the LOW the lowest close from
//     the high's month to June 2009; the drawdown = low / high - 1.
// RC6 The multiple at the low. The stock's own monthly multiple in the month of its price low (zones.js
//     multipleHistory: the close over the 12-month figure as investors had it at the month's end, its rule "history,
//     quarterly" since 2026-12-06; before, read on the straight line between fiscal-year ends), on the
//     measure of RC7. A month with no usable multiple (a loss, over 200, or no fiscal year saved before it) says so.
// RC7 Recession buy price, only when its earnings fell (RC4). Today's 12-month figure cut by the 2008-2009 fall, times
//     the middle value of its own monthly multiple (the same multipleHistory points, from its listing or 2000, at least
//     36 months; the zones chart's middle value when the chart is read on the same measure):
//       P/E route, when today's 12-month EPS is above zero (the page's P/E) and the low year's EPS was above zero:
//         price = today's EPS x (1 + the EPS change) x its middle P/E.
//       Otherwise the P/S route: price = today's sales a share x (1 + the sales change, or 0 when sales did not fall)
//         x its middle P/S. Not for a bank or insurer (its "sales" are not read on P/S): no price, with that reason.
//     Shown with its change from today's price. It assumes the next recession cuts its earnings (or sales) as much as
//     2008-2009 did and the market then pays its usual multiple on them; it says nothing about when, or whether.
// RC8 Anything not read says why, in one sentence with the stock's own months or years. Never a guessed number.
//
// The growth (`growth(s)`):
// G1  The saved fiscal years (fullHist, as RC3). The last saved fiscal year, and the fiscal years 5 and 10 before it.
// G2  Three measures: sales, diluted EPS, free cash flow a share (that year's free cash flow / that year's diluted share
//     count, net income / EPS).
// G3  Rate a year = (last / then)^(1/n) - 1, only when both values are above zero; otherwise the reason (a loss or
//     negative cash flow at either end, or the year is not saved). Its direction (up or down) is read whenever both
//     values exist: the last above the earlier is up.
// G4  Reading, from the 5-year direction of sales and of EPS: both up "growing", both down "shrinking", one of each
//     "mixed"; only one readable: that one decides; neither: not read, with the reason.
// Neither part is backtested: they describe the record, they do not forecast.
import { fullHist, listing, multipleHistory, NAMES } from './zones.js'
import { sharesOf } from './models.js'

const pos = (x) => Number.isFinite(x) && x > 0
const YEAR = 365.25 * 86400
const ym = (t) => new Date(t * 1000).toISOString().slice(0, 7)
const sec = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 1000
const r4 = (x) => +x.toFixed(4)
const sig = (x) => +x.toPrecision(5)
const median = (v) => { const a = [...v].sort((x, y) => x - y), i = (a.length - 1) / 2; return (a[Math.floor(i)] + a[Math.ceil(i)]) / 2 }
export const REC = { from: '2007-12', to: '2009-06', src: "FRED USREC (NBER-based recession indicator), read 2026-12-06" }
export const FELL = -0.1, MIN = 36
const PX0 = '2007-01', FY0 = sec('2007-01-01'), FYPEAK = sec('2008-12-31') + 86399, FY1 = sec('2010-06-30') + 86399

/** RC3: { peak: {y, end, v}, low: {y, end, v}, c } for field f over `rows` (each with y, end), or { why }. */
export function fallOf(rows, f, label) {
  const win = rows.filter((r) => r.end >= FY0 && r.end <= FY1)
  for (let y = win[0]?.y; y < win.at(-1)?.y; y += 1) if (!win.some((r) => r.y === y)) return { why: `Its fiscal year ${y} is not saved` }
  const miss = win.find((r) => !Number.isFinite(r[f]))
  if (miss) return { why: `Its fiscal year ${miss.y} has no ${label} saved` }
  const before = win.filter((r) => r.end <= FYPEAK)
  const peak = before.reduce((b, r) => (b && b[f] >= r[f] ? b : r), null)
  if (!peak) return { why: 'No fiscal year ending in 2007 or 2008 is saved' }
  if (!(peak[f] > 0)) return { why: `Its ${label} was not above zero before the recession (fiscal ${peak.y}), so no fall can be measured` }
  const after = win.filter((r) => r.y > peak.y)
  if (!after.length) return { why: `No fiscal year after ${peak.y} ending by June 2010 is saved` }
  const low = after.reduce((b, r) => (b && b[f] <= r[f] ? b : r), null)
  const at = (r) => ({ y: r.y, end: ym(r.end), v: sig(r[f]) })
  return { peak: at(peak), low: at(low), c: r4(low[f] / peak[f] - 1) }
}

/** RC5: { hi: {m, c}, lo: {m, c}, c } from monthly closes, or { why }. */
export function drawdownOf(px) {
  const by = new Map((px?.t ?? []).map((t, i) => [ym(t), px.c[i]]))
  const months = Array.from({ length: 30 }, (_, i) => `${2007 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`) // January 2007 to June 2009 (RC5)
  const gap = months.find((m) => !pos(by.get(m)))
  if (gap) return { why: `No month-end close is saved for ${gap}` }
  let hi = 0
  months.forEach((m, i) => { if (by.get(m) > by.get(months[hi])) hi = i })
  let lo = hi
  for (let i = hi; i < months.length; i += 1) if (by.get(months[i]) < by.get(months[lo])) lo = i
  const at = (i) => ({ m: months[i], c: sig(by.get(months[i])) })
  return { hi: at(hi), lo: at(lo), c: r4(by.get(months[lo]) / by.get(months[hi]) - 1) }
}

/** The fiscal years with their end (seconds), as zones.js places them. */
export function yearsOf(s) {
  const hist = s.hist ?? [], full = fullHist(s)
  if (!hist.length) return []
  const last = hist.at(-1).y, end0 = s.fyEnd ?? Date.UTC(last, 11, 31) / 1000
  return full.map((r) => ({ ...r, end: end0 - (last - r.y) * YEAR, fps: pos(r.shares) && Number.isFinite(r.fcf) ? r.fcf / r.shares : null }))
}

export function recession(s) {
  const q = s.q ?? {}
  if (s.market !== 'us') return { none: 'The recession read here is the US one of 2008-2009 (NBER dates); no such record is kept for this market' }
  if (!s.px?.t?.length) return { none: 'No monthly prices are saved for this stock' }
  const l = listing(s)
  if (l.from > PX0) return { none: l.kind === 'change' ? `Its present business started in ${l.from}, after the 2008-2009 recession` : l.kind === 'sec' || l.kind === 'flat' ? `It began trading as itself in ${l.from}, after January 2007, so it has no record of the 2008-2009 recession` : `Its saved monthly prices start in ${l.from}, and its closes from January 2007 are needed: either it was not listed then, or deeper prices have not been fetched for it yet (plan A8)` }
  const ys = yearsOf(s)
  if (!ys.length) return { none: 'No yearly statements are saved for this stock' }
  if (!ys.some((r) => r.end >= FY0 && r.end < sec('2008-01-01'))) return { none: `Its saved fiscal years start with ${ys[0].y} (ended ${ym(ys[0].end)}): a fiscal year ending in 2007 is needed. The SEC's structured data starts in 2009, and the older years fetched through TradingView were not saved for it, or did not agree with the SEC's within 2%` }
  const eps = fallOf(ys, 'eps', 'EPS')
  if (eps.why) return { none: eps.why }
  const px = drawdownOf(s.px)
  if (px.why) return { none: px.why }
  const rev = fallOf(ys, 'rev', 'sales')
  const fell = eps.c <= FELL
  const k = pos(s.peNow) && eps.low.v > 0 ? 'pe' : 'ps'
  const mh = multipleHistory(s, k), pt = mh.points.find((p) => p[0] === px.lo.m)
  const at = pt ? { m: pt[0], x: pt[1] } : { m: px.lo.m, why: `No usable ${NAMES[k]} in ${px.lo.m}: a loss, a multiple over 200, or no fiscal year saved before it` }
  const out = { k, eps, rev: rev.why ? { why: rev.why } : rev, px, at, fell }
  if (!fell) return { ...out, buy: null, why: `Its EPS ${eps.c >= 0 ? 'did not fall' : `fell only ${Math.round(-100 * eps.c)}%`} from fiscal ${eps.peak.y} to its low year: under the 10% that makes a recession price meaningful` }
  if (k === 'ps' && s.fair?.profile === 'Financial') return { ...out, buy: null, why: "A bank or insurer is not read on its sales, and its EPS today or in its low year was not above zero" }
  if (k === 'ps' && rev.why) return { ...out, buy: null, why: rev.why }
  if (mh.points.length < MIN) return { ...out, buy: null, why: `Only ${mh.points.length} months with a usable ${NAMES[k]}: 36 are needed for its middle value` }
  const now = k === 'pe' ? s.peNow : pos(q.price_sales_current) ? q.price_sales_current : pos(q.total_revenue_ttm) && pos(sharesOf(s)) ? (q.close * sharesOf(s)) / q.total_revenue_ttm : null
  if (!pos(q.close) || !pos(now)) return { ...out, buy: null, why: k === 'pe' ? 'It has no P/E today' : 'It has no sales a share today' }
  const per = q.close / now, cut = Math.min(0, k === 'pe' ? eps.c : rev.c), mid = median(mh.points.map((p) => p[1])), p = per * (1 + cut) * mid
  return { ...out, buy: { p: sig(p), chg: r4(p / q.close - 1), per: sig(per), cut: r4(cut), mid: +mid.toFixed(2), n: mh.points.length }, why: null }
}

const MEAS = [['rev', 'Sales'], ['eps', 'EPS'], ['fps', 'Free cash flow a share']]
export function growth(s) {
  const ys = yearsOf(s)
  if (!ys.length) return { none: 'No yearly statements are saved for this stock' }
  const last = ys.at(-1), by = new Map(ys.map((r) => [r.y, r]))
  const one = (f, n) => {
    const a = by.get(last.y - n)?.[f], b = last[f]
    if (!Number.isFinite(a) || !Number.isFinite(b)) return { r: null, d: null, why: `${!Number.isFinite(b) ? `fiscal ${last.y}` : `fiscal ${last.y - n}`} not saved` }
    const d = b > a ? 1 : b < a ? -1 : 0
    if (!(a > 0 && b > 0)) return { r: null, d, why: `${a > 0 ? `fiscal ${last.y}` : `fiscal ${last.y - n}`} at or under zero` }
    return { r: r4((b / a) ** (1 / n) - 1), d, why: null }
  }
  const rows = MEAS.map(([k, name]) => ({ k, name, y5: one(k, 5), y10: one(k, 10) }))
  const dirs = rows.slice(0, 2).map((r) => r.y5.d).filter((d) => d != null)
  const kind = !dirs.length ? null : dirs.every((d) => d > 0) ? 'growing' : dirs.every((d) => d < 0) ? 'shrinking' : 'mixed'
  return { last: last.y, rows, kind, ...(kind ? {} : { why: `Neither its sales nor its EPS of fiscal ${last.y - 5} and ${last.y} are both saved` }) }
}
