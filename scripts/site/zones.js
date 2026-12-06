// "Where is it priced against its own history?" for a stock's page (the owner, 2026-11-29: a chart of the multiple
// that fits each stock, with its cheap and expensive zones; «لازم تكون مفتح»: never history from before the company
// itself was listed, as with a SPAC such as RKLB).
// Rules (first written before any result; revised the same day after the first run on the real list, marked POST-HOC):
//   metric    no sales yet: no chart. A loss over the last 12 months: P/S. Otherwise P/E. A metric with under 36
//             usable months falls back P/E -> P/FCF -> P/S.
//             POST-HOC: the first rule also read some stocks on this fiscal year's forecast P/E against their trailing
//             history. That compares two different things (a forecast P/E is lower for any growing company), so it
//             was dropped: the zone is always on the same trailing basis as the history, and the forecast multiple is
//             shown beside it as a plain number. Past forecasts are not saved anywhere we can reach.
//   history   one point a month: the month's close over the 12-month figure AT THAT TIME. Only annual figures are
//             saved, so the 12-month figure is read on the straight line between two fiscal-year ends (and between the
//             last one and today's 12-month figure). POST-HOC: the first rule held the last full year's figure flat
//             until the next January, which made every growing company's past look dearer than today's reading (39%
//             of the stocks came out "very cheap"). A multiple over 200 or not positive is a gap. From 2000.
//   shares    P/S and P/FCF need the share count: each fiscal year's average count, placed at the middle of its year,
//             and today's count. In the year a company lists, the average is diluted by the months before the listing,
//             so the first full year's count is used from the listing on.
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
  if (s.change?.from && !(s.listed?.from > s.change.from)) { const i = Math.max(0, months.findIndex((m) => m >= s.change.from)); return { i, from: s.change.from, kind: 'change', was: s.change.was ?? null, src: s.change.src ?? null, note: changeNote(s.change) } }
  if (s.listed?.from) { const i = Math.max(0, months.findIndex((m) => m >= s.listed.from)); return { i, from: months[i], kind: 'sec', was: s.listed.was ?? null, src: s.listed.src ?? null } }
  const whole = WINDOWS.has(px.t.length), n = !whole && px.c[0] >= 9.5 && px.c[0] <= 10.7 ? flatRun(px.c) : 0
  if (n && n < px.t.length) return { i: n, from: months[n], kind: 'flat', was: null, src: null }
  return { i: 0, from: months[0], kind: whole ? 'window' : 'first', was: null, src: null }
}

// the straight line through [[t, v], ...]; null outside it
function lineAt(nodes, t) {
  const j = nodes.findIndex((n) => n[0] >= t)
  if (j < 0 || (j === 0 && nodes[0][0] > t)) return null
  if (j === 0) return nodes[0][1]
  const [a, b] = [nodes[j - 1], nodes[j]]
  return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0])
}

// the share count at t: see "shares" above
function sharesAt(nodes, t, listT) {
  if (!nodes.length) return null
  let j = nodes.findIndex((n) => n[0] > t)
  if (j < 0) return nodes.at(-1)[1]
  const stepped = (k) => k > 0 && k < nodes.length && nodes[k][1] / nodes[k - 1][1] > 1.25 && nodes[k - 1][0] < listT + YEAR
  if (listT != null && t >= listT && (stepped(j) || (j === 0 && stepped(1)))) { while (stepped(j + 1)) j += 1; return nodes[j][1] }
  return j === 0 ? nodes[0][1] : nodes[j - 1][1] + (nodes[j][1] - nodes[j - 1][1]) * (t - nodes[j - 1][0]) / (nodes[j][0] - nodes[j - 1][0])
}

/** The saved fiscal years, with older ones in front when a deeper fetch holds them (the stock page keeps 16 years;
 *  TradingView has 20). s.deep is { year: [sales, net income, EPS, free cash flow] }. The older years are used only when
 *  a year both hold agrees within 2%: after a split the two would be on different bases, and then nothing is added. */
export function fullHist(s) {
  const hist = s.hist ?? [], deep = s.deep
  if (!deep || !hist.length) return hist
  const near = (a, b) => a == null || b == null || Math.abs(a - b) <= 0.02 * Math.max(Math.abs(a), Math.abs(b), 1e-9)
  const both = hist.filter((r) => deep[r.y])
  if (!both.length || !both.every((r) => near(r.rev, deep[r.y][0]) && near(r.eps, deep[r.y][2]))) return hist
  const older = Object.keys(deep).map(Number).filter((y) => y < hist[0].y).sort((a, b) => a - b)
    .map((y) => { const [rev, ni, eps, fcf] = deep[y]; return { y, rev: rev ?? null, ni: ni ?? null, eps: eps ?? null, fcf: fcf ?? null, shares: pos(ni / eps) ? ni / eps : null } })
  return [...older, ...hist]
}

export const NAMES = { pe: 'P/E', ps: 'P/S', pfcf: 'P/FCF' }
const FIELD = { pe: 'eps', ps: 'rev', pfcf: 'fcf' }, TTM = { pe: 'earnings_per_share_diluted_ttm', ps: 'total_revenue_ttm', pfcf: 'free_cash_flow_ttm' }

/** { points: [[YYYY-MM, multiple], ...], list } for metric k: the stock's own months only. */
export function multipleHistory(s, k) {
  const px = s.px, out = [], closes = []
  if (!px?.t?.length || !s.hist?.length) return { points: out, closes, list: null }
  const list = listing(s), q = s.q ?? {}, now = (s.quoteAt ?? 0) / 1000, hist = fullHist(s)
  const last = hist.at(-1).y, end = (y) => (s.fyEnd ?? Date.UTC(last, 11, 31) / 1000) - (last - y) * YEAR
  const nodes = (get, today, shift = 0) => {
    const v = hist.filter((r) => Number.isFinite(get(r))).map((r) => [end(r.y) - shift, get(r)])
    if (Number.isFinite(today) && v.length && now > v.at(-1)[0] + 45 * 86400) v.push([now, today])
    return v
  }
  const fig = nodes((r) => r[FIELD[k]], q[TTM[k]])
  const count = k === 'pe' ? null : nodes((r) => (pos(r.shares) ? r.shares : NaN), sharesOf(s) ?? NaN, YEAR / 2)
  const listT = list.kind === 'window' ? null : px.t[list.i]
  for (let i = list.i; i < px.t.length; i += 1) {
    const t = px.t[i], c = px.c[i]
    if (t < FROM || !pos(c)) continue
    const x = lineAt(fig, t), n = count ? sharesAt(count, t, listT) : 1, m = pos(x) && pos(n) ? (c * n) / x : null
    if (pos(m) && m <= CAP) { out.push([ym(t), +m.toFixed(2)]); closes.push(+c.toPrecision(6)) }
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
  for (const alt of k === 'pe' ? ['pfcf', 'ps'] : []) {
    if (h.points.length >= MIN && now[k]) break
    const ha = multipleHistory(s, alt)
    if (ha.points.length >= MIN && now[alt]) { why = `It has only ${h.points.length} months with a usable ${NAMES[k]}, so it is read on its ${NAMES[alt]} instead.`; k = alt; h = ha }
  }
  const list = h.list && { from: h.list.from, kind: h.list.kind, was: h.list.was, src: h.list.src, cut: h.list.i, ...(h.list.note ? { note: h.list.note } : {}) }
  if (h.points.length < MIN) return { none: `Only ${h.points.length} months with a usable ${NAMES[k]}${list && list.kind !== 'window' ? ` since it began trading as itself (${list.from})` : ''}: too few to know its usual range (36 are needed)`, table, list }
  if (!now[k]) return { none: `It has no ${NAMES[k]} today to place on its history`, table, list }
  const sorted = h.points.map((p) => p[1]).sort((a, b) => a - b), bands = [0.2, 0.4, 0.6, 0.8].map((p) => +quantile(sorted, p).toFixed(2))
  const per = q.close / now[k] // today's per-share figure behind the multiple
  return { k, name: NAMES[k], why, table, list, points: h.points, closes: h.closes, bands, levels: bands.map((b) => +(b * per).toPrecision(5)), median: +quantile(sorted, 0.5).toFixed(2),
    now: +now[k].toFixed(2), fwd: r2(fwd[k]), fwdEnd: s.fyEnd ? ym(s.fyEnd + YEAR) : null, // TradingView's "next FY" forecast is for the fiscal year in progress (checked against FMP's fiscal years, 2026-11-29)
    zone: bands.filter((b) => now[k] > b).length, // zone 0: very cheap for it … 4: very expensive for it
    targets: whatIf(bands, +quantile(sorted, 0.5).toFixed(2), per, q.close), hl: hiLo(h.points, h.closes) }
}
