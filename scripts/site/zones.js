// "Where is it priced against its own history?" for a stock's page (the owner, 2026-11-29: a chart of the multiple
// that fits each stock, with its cheap and expensive zones; «لازم تكون مفتح»: never history from before the company
// itself was listed, as with a SPAC such as RKLB).
// Rules (first written before any result; revised the same day after the first run on the real list, marked POST-HOC):
//   metric    no sales yet: no chart. A loss over the last 12 months: P/S. Otherwise P/E. A metric with under 36
//             usable months falls back P/E -> P/FCF -> P/S. POST-HOC 2026-12-06 (the review of the first quarterly
//             list): today's multiple over 200 falls back the same way, as a month over 200 is a gap; with none left,
//             no chart, and the sentence says why (a P/E of 660 was placed "very expensive" on a history cut at 200).
//             POST-HOC: the first rule also read some stocks on this fiscal year's forecast P/E against their trailing
//             history. That compares two different things (a forecast P/E is lower for any growing company), so it
//             was dropped: the zone is always on the same trailing basis as the history, and the forecast multiple is
//             shown beside it as a plain number. Past forecasts are not saved anywhere we can reach.
//   history   one point a month: the month's close over the 12-month figure AT THAT TIME. Only annual figures are
//             saved, so the 12-month figure is read on the straight line between two fiscal-year ends (and between the
//             last one and today's 12-month figure). POST-HOC: the first rule held the last full year's figure flat
//             until the next January, which made every growing company's past look dearer than today's reading (39%
//             of the stocks came out "very cheap"). A multiple over 200 or not positive is a gap. From 2000.
//             REPLACED 2026-12-06 by the rule "history, quarterly" below.
//   history, quarterly   owner decision 2026-12-06 («نعتمد الربعية مدامها الاصح»); POST-HOC to the zones protocol. Each
//             month's close over the 12-month figure AS INVESTORS HAD IT at the month's end: the twelve months of the latest
//             quarterly or annual report filed on or before the month's last day.
//             quarterly  (the SEC filers: compute.cjs `ttmq`, from shadow.js ttmSteps) the sum of the last four quarters,
//                        Q4 being the fiscal year less Q1-Q3 where only the annual report gives it: the same secTtm that
//                        makes today's twelve months. A quarter is public from the earliest 10-Q, 10-K, 20-F, 40-F or 6-K
//                        holding a figure for it (statements.js firstFiled); with none, from its end + 45 days, + 75 for a
//                        fiscal year's last quarter (the 10-K / 20-F).
//             annual     (the older Pine years in `deep`, half-year reporters, TradingView's saved statements) the fiscal
//                        year's figure is a STEP from its end + 75 days, never a line between years.
//             both       at a month's end the public step with the later period end is used; on the same end, the quarters'.
//                        Quarterly steps are used from the first fiscal year the site keeps (fullHist) on, so the SEC's
//                        longer quarters do not lengthen the history by themselves (shadow.js "window").
//             today      a bar whose month has not ended yet is on today's 12-month figure (the quote's), as before.
//             stale      POST-HOC 2026-12-06, after the first run on the list: a figure (or share count) whose period ended
//                        over 15 months (456 days) before the month's end is no figure: that month is a gap. A fiscal
//                        year's figure is current until the next one is due (12 months + 75 days). The first run read
//                        one payments company's fiscal 2008 EPS for every month to 2020, its EPS of 2009-2019 being
//                        refused in its statements; the straight line before had run across those 12 years.
//             basis      POST-HOC 2026-12-06, after the review of the first list: a step whose share count is under a
//                        fifth of the nearest counts on both sides (on one side at either end) is on another per-share
//                        basis (an ADS ratio or a split not restated, a misread EPS that makes net income / EPS tiny):
//                        its figure and count are a gap until the next step, never an older figure. Found on a foreign
//                        filer's 2010 year (4.4 million "shares" against 355 million) and on a 6-K quarter read as EPS
//                        375,940. A month whose multiple rounds to 0.00 is a gap too.
//             Why: the straight line between fiscal-year ends used, mid-year, the part of a fiscal year not yet published
//             (look-ahead) and smoothed quarterly jumps (C1, 2026-12-06: up to 16-23% from TradingView's quarterly P/E on
//             some months of a large platform company; the hand check gave the site's line to 0.08%, so it was the method).
//   shares    P/S and P/FCF need the share count: read like the figure (history, quarterly), from its own steps: the
//             twelve months' net income / EPS, as a fiscal year's average count is (POST-HOC 2026-12-06, after the first
//             run: the last quarter's diluted count first let in counts tagged in thousands; it is now used only where
//             the twelve months' EPS is under 0.05 or missing, and that quarter has an EPS); today's count for the
//             month not ended. A count whose period
//             began before the listing is diluted by the months before it, so from the listing on the first count of a
//             period wholly after the listing is used instead when it is over 1.25 times larger (the shares that exist
//             at a listing are in its prospectus, not a later report). POST-HOC 2026-12-06 with "history, quarterly":
//             before, each fiscal year's average sat at the middle of its year and the line ran between them.
//             POST-HOC 2026-12-01 (the independent code review of that day, finding 1): today's count is every share
//             class, the market value over the close (models.js sharesOf), as the yearly counts (net income / EPS) are;
//             TradingView's total_shares_outstanding, read first before, is one listed class only (GOOGL, BRK.B).
//   listing   the month the company began trading as itself comes from its SEC record (scripts/site/listing.js);
//             every month before it is cut. Without an SEC record: a series that starts near $10 and then does not
//             move more than 4% a month for 6 months or more is a shell, cut the same way and said to be unverified.
//   change    (rule H, scripts/site/change.js, 2026-12-01) a stock whose present business started later than its listing
//             (a reverse merger, the sale of most of the business, a pivot into AI infrastructure or into a crypto
//             treasury) starts its history at that change month instead, when it is the later of the two; with under
//             36 months since it, no verdict, and the sentence says what the listing was before.
//   zones     the 20th, 40th, 60th and 80th percentiles of the points; each as a price = the multiple x today's
//             per-share figure.
//   targets   (the owner, 2026-11-30: «لو بيرجع للرينج اللي فوق كم يصير سعر السهم وكم يعطيني عائد لو يرجع لنصها»)
//             the four zone edges and the middle value, each as a price on today's per-share figure and as the
//             change from today's price. Arithmetic only: it assumes the 12-month figure stays as it is today, and
//             says nothing about when, or whether, the multiple gets there.
//   high/low  POST-HOC 2026-12-06 (the owner's note C3.7b: "its high 145x = $10,748 today" on $MU is not sensible). A test
//             written before it ran (scratchpad notes/hilo/PLAN.md: 184 cyclical stocks, 10,239 stock-months) compared the
//             extremes with the 10th/90th percentiles and with dropping trough months: only the extremes kept the price a
//             year later inside their range 80% of the time (81%; 56% and 70%), so the chart keeps its highest and lowest
//             month. What changed is the label: an extreme month whose 12-month figure was under half the median figure of
//             the months shown is a trough month, named with its month and not priced on today's figure (`hl`).
import { changeSentence, changeNote } from './change.js'
import { sharesOf } from './models.js'
const pos = (x) => Number.isFinite(x) && x > 0
const CAP = 200, MIN = 36, FROM = Date.UTC(2000, 0, 1) / 1000, YEAR = 365.25 * 86400
// the lengths of history the stock page asks for: a series exactly this long starts where the saved window starts,
// not where the stock did
const WINDOWS = new Set([72, 120, 252])
const ym = (t) => new Date(t * 1000).toISOString().slice(0, 7)
const quantile = (sorted, p) => { const i = (sorted.length - 1) * p, lo = Math.floor(i); return sorted[lo] + (sorted[Math.min(sorted.length - 1, lo + 1)] - sorted[lo]) * (i - lo) }

/** How many months, from the first saved one, the price never moved more than `max` (4%): a shell sitting on its
 *  trust money (0 when fewer than 6). */
export const flatRun = (c, max = 0.04) => { let n = 1; while (n < c.length && Math.abs(c[n] / c[n - 1] - 1) <= max) n += 1; return n >= 6 ? n : 0 }

/** Where the company's own price history starts: { i, from, kind, was, src }.
 *  kind  sec: its SEC record dates the month it took over a listed shell;  flat: no SEC record, the price says shell;
 *        first: the series starts at its first trade;  window: the series only starts where the saved prices do. */
export function listing(s) {
  const px = s.px, months = px.t.map(ym)
  // C2 F5 (POST-HOC 2026-12-06): a month after every saved one leaves no month (findIndex -1 used to become 0: all the shell's)
  const at = (from) => { const i = months.findIndex((m) => m >= from); return i < 0 ? months.length : i }
  if (s.change?.from && !(s.listed?.from > s.change.from)) { const i = at(s.change.from); return { i, from: s.change.from, kind: 'change', was: s.change.was ?? null, src: s.change.src ?? null, note: changeNote(s.change) } }
  if (s.listed?.from) { const i = at(s.listed.from); return { i, from: months[i] ?? s.listed.from, kind: 'sec', was: s.listed.was ?? null, src: s.listed.src ?? null } }
  // C2 F2 (POST-HOC 2026-12-06): the daily run adds a month to every saved series (quotes.js fillMonths), so a 72- or
  // 120-month window is one for 12 months after (until plan A8 fetches it whole); 252 or more is always the window
  // ponytail: a stock listed 73-84 or 121-132 months ago with no SEC listing record reads as a window too (no shell cut)
  const len = px.t.length, whole = [...WINDOWS].some((w) => len >= w && len <= (w === 252 ? Infinity : w + 12)), n = !whole && px.c[0] >= 9.5 && px.c[0] <= 10.7 ? flatRun(px.c) : 0
  if (n && n < px.t.length) return { i: n, from: months[n], kind: 'flat', was: null, src: null }
  return { i: 0, from: months[0], kind: whole ? 'window' : 'first', was: null, src: null }
}

const DAY = 86400
const unix = (d) => Date.parse(d + 'T00:00:00Z') / 1000
// the last day of the month of bar t (00:00 UTC): a filing dated that day is public at that month's close
const monthEnd = (t) => { const d = new Date(t * 1000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0) / 1000 }

/** The saved fiscal years, with older ones in front when a deeper fetch holds them (the stock page keeps 16 years;
 *  TradingView has 20). s.deep is { year: [sales, net income, EPS, free cash flow] }. The older years are used only when
 *  a year both hold agrees within 2%: after a split the two would be on different bases, and then nothing is added. */
export function fullHist(s) {
  const hist = s.hist ?? [], deep = s.deep
  if (!deep || !hist.length) return hist
  const near = (a, b) => a == null || b == null || Math.abs(a - b) <= 0.02 * Math.max(Math.abs(a), Math.abs(b), 1e-9)
  const both = hist.filter((r) => deep[r.y])
  // C2 F4 (POST-HOC 2026-12-06): a missing figure passes no check, so at least one shared year must hold EPS in both
  if (!both.some((r) => r.eps != null && deep[r.y][2] != null)) return hist
  if (!both.every((r) => near(r.rev, deep[r.y][0]) && near(r.eps, deep[r.y][2]))) return hist
  const older = Object.keys(deep).map(Number).filter((y) => y < hist[0].y).sort((a, b) => a - b)
    .map((y) => { const [rev, ni, eps, fcf] = deep[y]; return { y, rev: rev ?? null, ni: ni ?? null, eps: eps ?? null, fcf: fcf ?? null, shares: pos(ni / eps) ? ni / eps : null } })
  return [...older, ...hist]
}

export const NAMES = { pe: 'P/E', ps: 'P/S', pfcf: 'P/FCF' }
const FIELD = { pe: 'eps', ps: 'rev', pfcf: 'fcf' }, TTM = { pe: 'earnings_per_share_diluted_ttm', ps: 'total_revenue_ttm', pfcf: 'free_cash_flow_ttm' }

/** The steps of metric k ("history, quarterly"): [{ t: public from, end: period end, key: the end that orders them, v: the
 *  12-month figure, n: the share count, p: the count's period in days }]: the fiscal years, and the quarters' twelve months. */
export function steps(s, k) {
  const hist = fullHist(s)
  if (!hist.length) return []
  const last = hist.at(-1).y, end = (y) => (s.fyEnd ?? Date.UTC(last, 11, 31) / 1000) - (last - y) * YEAR, near = (a, b) => Math.abs(a - b) < 20 * DAY
  const q = (s.ttmq ?? []).map((x) => ({ t: unix(x.d), end: unix(x.end), key: unix(x.end), v: x[k], n: pos(x.n) ? x.n : null, p: x.p ?? 365 })).filter((x) => x.end >= end(hist[0].y) - 20 * DAY)
  // a fiscal year is public from end + 75 days, or from its annual report's day where the quarters know it (their last
  // quarter's first filing); it orders 10 days before its end, so the quarters' twelve months to the same day win
  const a = hist.map((r) => ({ t: q.find((x) => near(x.end, end(r.y)))?.t ?? end(r.y) + 75 * DAY, end: end(r.y), key: end(r.y) - 10 * DAY, v: r[FIELD[k]], n: pos(r.shares) ? r.shares : null, p: 365 }))
  // basis (POST-HOC 2026-12-06): a count under a fifth of the nearest counts on both sides (one side at an end) is
  // another per-share basis; the step is kept as a gap (v and n null) so that no older figure stands in for it
  const all = [...a, ...q].sort((x, y) => x.key - y.key), ns = all.filter((x) => x.n)
  // C2 F3 (POST-HOC 2026-12-06): judged on the counts as saved, then marked (marking inside the loop hid a neighbour)
  const bad = ns.filter((x, i) => { const near = [ns[i - 1]?.n, ns[i + 1]?.n].filter(Boolean); return near.length && x.n < Math.min(...near) / 5 })
  for (const x of bad) Object.assign(x, { v: null, n: null, bad: true })
  return all
}
// the step public at T with the latest period, not older than STALE (null when none: see "stale" in the header)
const STALE = 456 * DAY
const latest = (st, T) => st.reduce((b, x) => (x.t <= T && x.end >= T - STALE && (!b || x.key > b.key) ? x : b), null)

/** { points: [[YYYY-MM, multiple], ...], list } for metric k: the stock's own months only. */
export function multipleHistory(s, k) {
  const px = s.px, out = [], closes = []
  if (!px?.t?.length || !s.hist?.length) return { points: out, closes, list: null }
  const list = listing(s), q = s.q ?? {}, now = s.quoteAt ? s.quoteAt / 1000 : Infinity, st = steps(s, k) // (no quote date: no month is today's)
  const figs = st.filter((x) => x.bad || Number.isFinite(x.v)), counts = st.filter((x) => x.bad || x.n)
  const listT = list.kind === 'window' ? null : px.t[list.i]
  const clean = listT == null ? null : counts.filter((x) => x.end - x.p * DAY >= listT - 10 * DAY).sort((a, b) => a.end - b.end)[0] ?? null
  const countAt = (T) => {
    const c = latest(counts, T)
    if (c && clean && T >= listT && c.end - c.p * DAY < listT - 10 * DAY && clean.n / c.n > 1.25) return clean.n
    return c?.n ?? null
  }
  const today = Number.isFinite(q[TTM[k]]) ? q[TTM[k]] : null, todayN = sharesOf(s) ?? null
  for (let i = list.i; i < px.t.length; i += 1) {
    const t = px.t[i], c = px.c[i], T = monthEnd(t)
    if (t < FROM || !pos(c)) continue
    const open = T >= now && today != null // the month not ended yet: today's figure
    const x = open ? today : latest(figs, T)?.v, n = k === 'pe' ? 1 : open && todayN ? todayN : countAt(T), m = pos(x) && pos(n) ? (c * n) / x : null
    if (pos(m) && m <= CAP && m >= 0.005) { out.push([ym(t), +m.toFixed(2)]); closes.push(+c.toPrecision(6)) }
  }
  return { points: out, closes, list }
}

/** The highest and lowest month { m, at, trough }: trough when that month's 12-month figure (close ÷ multiple) was under
 *  half the median figure of the months shown. */
export function hiLo(points, closes) {
  const f = points.map((p, i) => (closes?.[i] > 0 ? closes[i] / p[1] : null)), ok = f.filter((x) => x > 0).sort((a, b) => a - b)
  const mid = ok.length ? quantile(ok, 0.5) : null
  const at = (i) => ({ m: points[i][1], at: points[i][0], trough: mid != null && f[i] != null && f[i] < mid / 2 })
  let hi = 0, lo = 0
  points.forEach((p, i) => { if (p[1] > points[hi][1]) hi = i; if (p[1] < points[lo][1]) lo = i })
  return { hi: at(hi), lo: at(lo) }
}

/** The price at each zone edge and at the middle value, on today's per-share figure, and its change from today's price. */
export const whatIf = (bands, median, per, close) => [['b0', bands[0]], ['b1', bands[1]], ['mid', median], ['b2', bands[2]], ['b3', bands[3]]]
  .map(([k, m]) => { const p = +(m * per).toPrecision(5); return { k, m, p, c: +(p / close - 1).toFixed(4) } })

export function valuationChart(s) {
  const q = s.q ?? {}, f = s.fair ?? {}
  if (!pos(q.close)) return { none: 'No saved price for this stock yet' }
  if (s.hasFin && !s.hist?.length && s.change && changeSentence(s.change, q.description, s.quoteAt ?? Date.now())) return { none: changeSentence(s.change, q.description, s.quoteAt ?? Date.now()), change: true }
  if (!s.hasFin || !s.hist?.length) return { none: 'No annual financial statements are saved for this stock, so its multiples have no history' }
  const eps = q.earnings_per_share_diluted_ttm, lost = Number.isFinite(eps) && eps <= 0
  const fwdEps = q.earnings_per_share_forecast_next_fy, fwdRev = q.revenue_forecast_next_fy
  const cap = pos(q.market_cap_basic) ? q.market_cap_basic : null, over = (x) => (cap && pos(x) ? cap / x : null) // when the ready-made ratio is missing
  const now = { pe: pos(s.peNow) ? s.peNow : null, ps: pos(q.price_sales_current) ? q.price_sales_current : over(q.total_revenue_ttm), pfcf: pos(q.price_free_cash_flow_ttm) ? q.price_free_cash_flow_ttm : over(q.free_cash_flow_ttm) }
  const fwd = { pe: pos(fwdEps) ? q.close / fwdEps : null, ps: pos(fwdRev) && pos(q.market_cap_basic) ? q.market_cap_basic / fwdRev : null, pfcf: null }
  const r2 = (x) => (x == null ? null : +x.toFixed(2))
  const table = [
    { k: 'ps', trail: now.ps, fwd: fwd.ps, whyTrail: pos(q.total_revenue_ttm) ? 'Its market value is not saved' : 'It has no sales yet', whyFwd: "No analyst forecast of this fiscal year's sales" },
    { k: 'pe', trail: now.pe, fwd: fwd.pe, whyTrail: lost ? 'It lost money over the last 12 months' : 'Earnings are not reported', whyFwd: Number.isFinite(fwdEps) && fwdEps <= 0 ? 'Analysts expect a loss this fiscal year' : "No analyst forecast of this fiscal year's earnings" },
    { k: 'pfcf', trail: now.pfcf, fwd: null, whyTrail: q.free_cash_flow_ttm < 0 ? 'Free cash flow is negative' : 'Free cash flow is not reported', whyFwd: 'No forecast of free cash flow is saved' },
  ].map((r) => ({ k: r.k, name: NAMES[r.k], trail: r2(r.trail), fwd: r2(r.fwd), whyTrail: r.trail == null ? r.whyTrail : null, whyFwd: r.fwd == null ? r.whyFwd : null }))
  const cut = changeSentence(s.change, q.description, s.quoteAt ?? Date.now())
  if (cut) return { none: cut, table, list: s.change.from && s.px?.t?.length ? { from: s.change.from, kind: 'change', was: s.change.was ?? null, src: s.change.src ?? null, note: changeNote(s.change), cut: 0 } : null, change: true }
  if (f.profile === 'Pre-revenue') return { none: 'It has no sales yet, so no price multiple means anything for it', table }

  let k = lost ? 'ps' : 'pe'
  let why = lost ? 'It is not profitable yet, so it is read on its sales.' : f.profile === 'Financial' ? 'A bank or insurer is read on its earnings.' : 'It is profitable, so it is read on its earnings.'
  let h = multipleHistory(s, k)
  const tooHigh = (x) => x > CAP // today's multiple over 200 is no reading, as a month over 200 is a gap (POST-HOC 2026-12-06)
  for (const alt of k === 'pe' ? ['pfcf', 'ps'] : []) {
    if (h.points.length >= MIN && now[k] && !tooHigh(now[k])) break
    const ha = multipleHistory(s, alt)
    if (ha.points.length >= MIN && now[alt] && !tooHigh(now[alt])) {
      why = tooHigh(now[k]) ? `Its ${NAMES[k]} today (${+now[k].toFixed(1)}×) is over 200, where a multiple says nothing about its range, so it is read on its ${NAMES[alt]} instead.` : `It has only ${h.points.length} months with a usable ${NAMES[k]}, so it is read on its ${NAMES[alt]} instead.`
      k = alt; h = ha
    }
  }
  const list = h.list && { from: h.list.from, kind: h.list.kind, was: h.list.was, src: h.list.src, cut: h.list.i, ...(h.list.note ? { note: h.list.note } : {}) }
  if (h.points.length < MIN) return { none: `Only ${h.points.length} months with a usable ${NAMES[k]}${list && list.kind !== 'window' ? ` since it began trading as itself (${list.from})` : ''}: too few to know its usual range (36 are needed)`, table, list }
  if (!now[k]) return { none: `It has no ${NAMES[k]} today to place on its history`, table, list }
  if (tooHigh(now[k])) return { none: `Its ${NAMES[k]} today (${+now[k].toFixed(1)}×) is over 200, where a multiple says nothing about its range (its months over 200 are gaps too)`, table, list }
  const sorted = h.points.map((p) => p[1]).sort((a, b) => a - b), bands = [0.2, 0.4, 0.6, 0.8].map((p) => +quantile(sorted, p).toFixed(2))
  const per = q.close / now[k] // today's per-share figure behind the multiple
  return { k, name: NAMES[k], why, table, list, points: h.points, closes: h.closes, bands, levels: bands.map((b) => +(b * per).toPrecision(5)), median: +quantile(sorted, 0.5).toFixed(2),
    now: +now[k].toFixed(2), fwd: r2(fwd[k]), fwdEnd: s.fyEnd ? ym(s.fyEnd + YEAR) : null, // TradingView's "next FY" forecast is for the fiscal year in progress (checked against FMP's fiscal years, 2026-11-29)
    zone: bands.filter((b) => now[k] > b).length, // zone 0: very cheap for it … 4: very expensive for it
    targets: whatIf(bands, +quantile(sorted, 0.5).toFixed(2), per, q.close), hl: hiLo(h.points, h.closes) }
}
