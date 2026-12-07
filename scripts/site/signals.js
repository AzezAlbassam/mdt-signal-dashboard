// The signals of a stock: each one a written rule, read from its saved numbers, that either applies, does not apply,
// or cannot be read (with the reason). The owner, 2026-11-29: a checkbox per signal in the list, and on a stock's page
// every signal with the stock's own numbers; «لازم نكون دقيقين جدا». The rules, all fixed before the first run:
//   ret    expected yearly return over 10 years, built the way Cory Cramer's public "10-year, full-cycle" articles
//          describe it (Claude could not watch his videos, so this is OUR build of that idea, not a copy of his sheet):
//          sentiment = (its usual P/E / today's P/E)^(1/10) - 1, the usual P/E being the middle value of its own P/E
//          history (scripts/site/zones.js); business = what 1 of price earns in 10 years at today's earnings yield,
//          growing at its past net-income growth (the longest span of 5 to 10 saved fiscal years, held between -10%
//          and +20% a year), plus the 1 back, as a yearly rate. Expected = sentiment + business.
//          It applies at 12% a year or more (his "buy" line); under 4% is his "sell" line.
//          POST-HOC (first run on the real list): not read when the usual P/E is over 40. Stocks came out as "buy" only
//          because a middle P/E of 54 or 84, left by years of thin earnings, was assumed to come back.
//   mom    positive momentum: the price is above where it was 12 months ago AND above the average of its last 10
//          month-end closes.
//   debt   heavy debt: net debt over 3 times its yearly EBITDA; or, with no positive EBITDA, net debt over 30% of its
//          market value. Not read for a bank or insurer.
//   steady steady earnings: at least 5 saved fiscal years (the last 10 at most), no loss year, profit per share never
//          down more than 20% in a year, and higher at the end than at the start.
//   cyc    cyclical earnings: in those years, a loss year, or profit per share down by half or more in one year.
//   acc    in its accumulation zones: the two lowest fifths of its own valuation history.   sell: the two highest.
//   g8     beat 8% a year plus inflation: over its own saved months (36 at least) the price grew at least 8% a year on
//          top of US consumer prices (scripts/site/pace.js: Cory Cramer's growth metric, read on one stock).
//   dd40   deep real drawdown: today it is 40% or more under its highest point, that point carried up with consumer
//          prices (his risk metric). The numbers also say how long it has been there, against his 12-quarter limit.
//   bb     buying back its shares: the share count down 1% a year or more (scripts/site/buybacks.js).
//   dy     dividend yield high for it (plan B4, 2026-12-01): rule Y5 of scripts/site/dividend.js, which holds its rules
//          (written before its first run); this file only carries the answer. Not backtested (Y6).
//   sh     Shariah-compliant (the owner, 2026-11-30). NOT a rule of this file: it is the verdict the stocks page itself
//          shows (Al Rajhi Capital's method, engine/shariah.js), carried word for word by scripts/site/compute.cjs. It
//          applies on a compliant verdict («مختلط جائز», «حلال (نقي)», or for a Saudi stock «متوافق (قائمة الراجحي)»: Al
//          Rajhi Capital's own list, plan N2), does not apply on «غير جائز», and cannot be
//          read, with the page's own sentence, on «ما ينحكم» or when the page shows no verdict. Nothing is screened here.
import { fullHist } from './zones.js'
import { dividendSignal } from './dividend.js'
const pos = (x) => Number.isFinite(x) && x > 0
const r4 = (x) => +x.toFixed(4)

/** The list's code of a verdict word of the stocks page; any word not known here reads as "cannot be judged". */
export const SH_CODE = { 'حلال (نقي)': 'p', 'مختلط جائز': 'm', 'متوافق (قائمة الراجحي)': 'r', 'غير جائز': 'x', 'ما ينحكم': 'u' }
export const shCode = (sh) => (sh ? SH_CODE[sh.state] ?? 'u' : null)

// "Interesting": earnings up, price down (the owner, 2026-11-30: «للأسهم اللي أرباحهم قاعده تزيد ربع ورا ربع بس السهم ينزل
// … لازم نسويها بطريقه جداً دقيقه»). Rules, fixed before the first run on the real list:
//   earnings  at least 8 saved quarters of diluted EPS; each of the last 4 positive and above the same quarter a year
//             earlier (so the 12-month EPS rose every quarter, with no seasonal flattery); and the latest quarter's
//             revenue above the same quarter a year earlier (growth not made by buybacks or one-offs alone).
//   price     today at least 20% under its 52-week high, and under its close of 6 months ago.
//   fresh     the saved latest quarter must be the latest reported: when the saved next-report date is on or before the
//             price date, a newer quarter exists that is not saved, and the signal is not read (no stale verdict).
//             Without a next-report date, the latest quarter must have ended within 100 days of the price date.
//             And a report dated after the quarters were saved means the newest quarter is missing: not read either.
//   POST-HOC 2026-12-01 (the independent code review of that day, finding 3): "6 months ago" is the close of the month 6
//   before the quote's month, found by the bars' dates. The 7th bar from the end took the saved bars as ending in the
//   quote's month, so bars that end a month or more before the quote read a close 7 or more months back (VG: bars to
//   October, quote of 1 December). No close saved for that month, or that month being the last saved bar (its close not
//   final when saved): not read, with that reason.
export function interesting(s) {
  const Q = s.quarters, q = s.q ?? {}, close = q.close, at = s.quoteAt ?? null
  if (!(close > 0)) return { on: null, why: 'No saved price for this stock yet' }
  if (!Q?.eps?.length) return { on: null, why: 'No quarterly results are saved for this stock' }
  const n = Q.eps.length, eps = Q.eps, rev = Q.rev ?? []
  if (n < 8 || eps.slice(-8).some((x) => !Number.isFinite(x))) return { on: null, why: `Only ${eps.filter(Number.isFinite).length} saved quarters with earnings per share: 8 in a row are needed` }
  const next = q.earnings_release_next_date, endMs = Q.end ? Q.end * 1000 : null
  if (at && next && next * 1000 <= at) return { on: null, why: `It reported again on ${new Date(next * 1000).toISOString().slice(0, 10)}, after its last saved quarter (${Q.labels.at(-1)}): the newer results are not saved yet` }
  const lastRep = q.earnings_release_date
  if (lastRep && Q.fetched && lastRep * 1000 > Q.fetched) return { on: null, why: `It reported on ${new Date(lastRep * 1000).toISOString().slice(0, 10)}, after its quarterly results were saved (${new Date(Q.fetched).toISOString().slice(0, 10)}): the newer quarter is not saved yet` }
  // C2 F6 (POST-HOC 2026-12-06): with no next date the quarter's end must be known; an unknown end is not taken as fresh
  if (at && !next && !endMs) return { on: null, why: `No next report date and no end date of its last saved quarter (${Q.labels.at(-1)}) are saved, so it cannot be told whether newer results exist` }
  if (at && !next && endMs && at - endMs > 100 * 864e5) return { on: null, why: `Its last saved quarter (${Q.labels.at(-1)}) ended more than 100 days before the price date, and no next report date is saved` }
  const hi = q.price_52_week_high
  if (!(hi > 0)) return { on: null, why: 'Its 52-week high is not saved' }
  // the close of the month 6 before the quote's month, found by its date (POST-HOC 2026-12-01, review finding 3)
  const c = s.px?.c ?? [], t = s.px?.t ?? [], mi = (ms) => { const d = new Date(ms); return d.getUTCFullYear() * 12 + d.getUTCMonth() }
  if (!at || !t.length) return { on: null, why: !at ? 'Its price date is not saved, so the price 6 months before it is not known' : 'No monthly prices are saved for this stock' }
  const want = mi(at) - 6, k = t.findIndex((x) => mi(x * 1000) === want), mon = new Date(Date.UTC(Math.floor(want / 12), want % 12, 1)).toISOString().slice(0, 7)
  if (k === t.length - 1) return { on: null, why: `Its saved monthly prices end in ${mon}, 6 months before its quote, and that month's close was not final when they were saved` }
  const ago = k >= 0 ? c[k] : null
  if (!(ago > 0)) return { on: null, why: `No monthly close is saved for ${mon}, 6 months before its quote, so the price 6 months ago is not known` }
  const g = [4, 3, 2, 1].map((k) => { const now = eps[n - k], before = eps[n - k - 4]; return before > 0 && now > 0 ? now / before - 1 : null })
  const r = Number.isFinite(rev[n - 1]) && rev[n - 5] > 0 ? rev[n - 1] / rev[n - 5] - 1 : null
  const off = close / hi - 1, m6 = close / ago - 1
  const earn = g.every((x) => x != null && x > 0) && r != null && r > 0, fall = off <= -0.2 && m6 < 0
  return { on: earn && fall, v: { g: g.map((x) => (x == null ? null : +x.toFixed(4))), r: r == null ? null : +r.toFixed(4), off: +off.toFixed(4), m6: +m6.toFixed(4), q: Q.labels.at(-1), lo: eps[n - 4] <= 0 } }
}

export function signals(s, val, bb, pc = null, dy = null) {
  const q = s.q ?? {}, out = {}
  const set = (k, on, v, why) => { out[k] = on == null ? { on: null, why } : { on, v } }

  // ---- interesting: earnings up, price down
  { const x = interesting(s); out.int = x.on == null ? { on: null, why: x.why } : { on: x.on, v: x.v } }

  // ---- Shariah-compliant: the stocks page's verdict, with the two ratios as the page prints them
  const sh = s.shariah, code = shCode(sh), shown = (id) => sh.rows?.find((r) => r.id === id)?.v ?? null
  if (code === 'p' || code === 'm' || code === 'r' || code === 'x') set('sh', code !== 'x', { st: sh.state, d: shown('debt'), i: shown('int') })
  else set('sh', null, null, sh ? sh.why ?? sh.state : 'The stocks page shows no Shariah verdict for this stock: it is not among the companies whose SEC filings the screen has read')

  // ---- the earnings record (steady, cyc), shared with the expected return
  const hist = fullHist(s).filter((r) => Number.isFinite(r.eps)).slice(-10)
  if (hist.length < 5) { for (const k of ['steady', 'cyc']) set(k, null, null, `Only ${hist.length} fiscal years of profit per share are saved: 5 are needed`) } else {
    const losses = hist.filter((r) => r.eps <= 0).length
    const moves = hist.slice(1).map((r, i) => (hist[i].eps > 0 ? r.eps / hist[i].eps - 1 : null)).filter((x) => x != null), worst = moves.length ? Math.min(...moves) : null
    const v = { n: hist.length, l: losses, w: worst == null ? null : r4(Math.max(-1, worst)), from: hist[0].y } // a fall into a loss counts as -100%
    set('steady', losses === 0 && worst > -0.2 && hist.at(-1).eps > hist[0].eps, v)
    set('cyc', losses > 0 || (worst != null && worst <= -0.5), v)
  }

  // ---- momentum
  // The saved bars are month-end closes; the last one is the month in progress at the time they were fetched. Today's
  // price replaces it when the quote is of that same month, and follows it when the quote is of the next month. Prices
  // older than that are too stale to call a trend.
  const c = s.px?.c ?? [], mi = (ms) => { const d = new Date(ms); return d.getUTCFullYear() * 12 + d.getUTCMonth() }
  const gap = c.length && s.quoteAt ? mi(s.quoteAt) - mi(s.px.t.at(-1) * 1000) : null
  const series = gap === 0 ? [...c.slice(0, -1), q.close] : gap === 1 ? [...c, q.close] : null
  if (!pos(q.close)) set('mom', null, null, 'No saved price for this stock yet')
  else if (!series) set('mom', null, null, c.length ? 'Its saved monthly prices are more than a month older than its quote, too stale to read a trend' : 'No monthly prices are saved for this stock')
  else if (series.length < 13) set('mom', null, null, `Only ${series.length} monthly closes are saved: 13 are needed to look back 12 months`)
  else {
    // C2 F8 (POST-HOC 2026-12-06): 12 months ago found by its date, as review finding 3 did in interesting()
    const last = mi(s.px.t.at(-1) * 1000) + gap, k = s.px.t.findIndex((x) => mi(x * 1000) === last - 12)
    const now = q.close, ago = k >= 0 ? c[k] : null, avg = series.slice(-10).reduce((a, b) => a + b, 0) / 10
    if (!pos(ago)) set('mom', null, null, 'The close of the month 12 months before is not saved')
    else set('mom', now > ago && now > avg, { r: r4(now / ago - 1), a: r4(now / avg - 1) })
  }

  // ---- heavy debt
  const nd = q.net_debt_fq, cap = q.market_cap_basic, ebitda = s.in?.ebitda
  if (s.fair?.profile === 'Financial') set('debt', null, null, 'A bank or insurer borrows as its business, so its debt is not read this way')
  else if (!Number.isFinite(nd)) set('debt', null, null, 'Its net debt is not reported')
  else if (nd <= 0) set('debt', false, { e: null, c: null, cash: true })
  else if (pos(ebitda)) set('debt', nd / ebitda > 3, { e: +(nd / ebitda).toFixed(2), c: pos(cap) ? r4(nd / cap) : null })
  else if (pos(cap)) set('debt', nd / cap > 0.3, { e: null, c: r4(nd / cap) })
  else set('debt', null, null, 'It has no positive EBITDA and no saved market value to set its debt against')

  // ---- its valuation zones
  if (!val || val.none) { for (const k of ['acc', 'sell']) set(k, null, null, val?.none ?? 'No valuation history is saved for this stock') } else {
    const v = { z: val.zone, k: val.k, now: val.now, m: val.median }
    set('acc', val.zone <= 1, v); set('sell', val.zone >= 3, v)
  }

  // ---- the growth line and the risk line
  if (!pc || pc.none) { for (const k of ['g8', 'dd40']) set(k, null, null, pc?.none ?? 'No monthly prices are saved for this stock') }
  else if (pc.years < 3) { for (const k of ['g8', 'dd40']) set(k, null, null, `Only ${Math.round(pc.years * 12)} months of its own prices are saved: 36 are needed`) }
  else { set('g8', pc.beat, { c: pc.real, n: pc.cagr, y: pc.years, from: pc.from }); set('dd40', pc.dd <= -0.4, { d: pc.dd, u: pc.under, l: pc.longest, w: pc.worst, from: pc.from }) }

  // ---- dividend yield high for it (dividend.js Y5)
  out.dy = dividendSignal(dy)

  // ---- buybacks
  if (!bb || bb.none) set('bb', null, null, bb?.none ?? 'No share counts are saved for this stock'); else set('bb', bb.kind === 'buying', { y: bb.year, n: bb.span })

  // ---- expected 10-year return
  // C2 F7 (POST-HOC 2026-12-06): the last 10 years by date, not the last 11 saved entries (missing years made it longer)
  const ni0 = fullHist(s).filter((r) => Number.isFinite(r.ni)), ni = ni0.filter((r) => r.y >= (ni0.at(-1)?.y ?? 0) - 10)
  if (!val || val.none || val.k !== 'pe') set('ret', null, null, val?.k && val.k !== 'pe' ? `It is read on its ${val.name}, not its P/E, so its earnings cannot carry this estimate` : 'It needs a P/E today and at least 36 months of P/E history')
  else if (val.median > 40) set('ret', null, null, `The middle P/E of its history is ${val.median}: a level that comes from years of thin earnings, not one to count on returning to, so no estimate is made`)
  else if (ni.length < 6 || !pos(ni[0].ni) || !pos(ni.at(-1).ni)) set('ret', null, null, ni.length < 6 ? `Only ${ni.length} fiscal years of net income are saved: 6 are needed for a 5-year growth rate` : 'Its net income was not positive at both ends of the saved years, so no growth rate can be read')
  else {
    const span = ni.at(-1).y - ni[0].y, raw = (ni.at(-1).ni / ni[0].ni) ** (1 / span) - 1, g = Math.max(-0.1, Math.min(0.2, raw))
    const sent = (val.median / val.now) ** 0.1 - 1
    let earned = 0
    for (let t = 1; t <= 10; t += 1) earned += (1 / val.now) * (1 + g) ** t
    const biz = (1 + earned) ** 0.1 - 1, total = sent + biz
    set('ret', total >= 0.12, { t: r4(total), s: r4(sent), b: r4(biz), g: r4(g), raw: r4(raw), span, pe: val.now, m: val.median, band: total >= 0.12 ? 'buy' : total < 0.04 ? 'sell' : 'hold' })
  }
  return out
}

/** For the list: { key: the signal's numbers } for the signals that apply to the stock. */
export const applying = (sig) => Object.fromEntries(Object.entries(sig).filter(([, x]) => x.on === true).map(([k, x]) => [k, x.v]))
