// The two lines of Cory Cramer's "two most important metrics" (https://youtu.be/fSaowyD21_U), which the owner called
// the most important thing to add (2026-11-29) and sent as screenshots of the video's own sheet:
//   growth  "8% CAGR plus inflation": has the price grown at least 8% a year on top of consumer prices?
//   risk    "-40% real": the line 40% under its highest point so far, that point carried up with consumer prices since.
//           His rule: not to stay under that line for more than 12 quarters.
// He reads both on his whole portfolio; here they are read on one stock or one index, from its own first month.
// Two differences from his sheet, on purpose and said to the owner:
//   - his sheet ADDS the two parts of the growth line ((1.08^years - 1) + inflation; checked on his chart: 37% at 3
//     years, 69% at 5). Here they are COMPOUNDED (1.08^years x inflation), which is what "8% a year plus inflation"
//     means; over 5 years the difference is a few points, over 25 years it is large.
//   - his risk line is 60% of the cumulative gain since the sheet's first day, so it moves with the day one starts.
//     Here it is 60% of the VALUE at the peak, which does not depend on the first day.
// Prices are split-adjusted month-end closes without dividends, so a dividend payer's growth is understated.
// The latest months have no CPI yet (it is published a month late): the last known level is carried forward.
const r3 = (x) => +x.toFixed(3)

/** months: ['YYYY-MM', ...] in order, closes: the price of each; cpi: { 'YYYY-MM': level }. */
export function pace(months, closes, cpi) {
  const n = months.length
  if (n < 2) return { none: 'Fewer than two monthly prices are saved' }
  // a month with no published level (the newest ones, and October 2025, which was never published) takes the last one before it
  const known = Object.keys(cpi).sort(), level = (m) => { if (cpi[m] != null) return cpi[m]; let last = null; for (const k of known) { if (k > m) break; last = cpi[k] } return last }
  if (level(months[0]) == null) return { none: `No consumer-price level is saved for ${months[0]}, its first month` }
  // C2 P1 (POST-HOC 2026-12-06): time is counted in calendar months (off: each row's months since the first), so a
  // missing month no longer shortens the years, the 8% line or a stay under the risk line
  const idx = (m) => +m.slice(0, 4) * 12 + +m.slice(5, 7), off = months.map((m) => idx(m) - idx(months[0]))
  const ret = [], base = [], floor = [], dd = []
  let peak = closes[0], under = 0, longest = 0
  for (let i = 0; i < n; i += 1) {
    const infl = level(months[i]) / level(months[0])
    if (i) peak *= level(months[i]) / level(months[i - 1]) // yesterday's peak in today's money
    peak = Math.max(peak, closes[i])
    ret.push(r3(closes[i] / closes[0] - 1)); base.push(r3(1.08 ** (off[i] / 12) * infl - 1)); floor.push(r3(0.6 * peak / closes[0] - 1)); dd.push(closes[i] / peak - 1)
    under = dd[i] <= -0.4 ? (under ? under + off[i] - off[i - 1] : 1) : 0; longest = Math.max(longest, under)
  }
  const years = off[n - 1] / 12, infl = level(months[n - 1]) / level(months[0])
  return { from: months[0], to: months[n - 1], years: +years.toFixed(2), ret, base, floor,
    cagr: +((closes[n - 1] / closes[0]) ** (1 / years) - 1).toFixed(4), real: +((closes[n - 1] / closes[0] / infl) ** (1 / years) - 1).toFixed(4), beat: ret[n - 1] >= base[n - 1],
    dd: +dd[n - 1].toFixed(4), worst: +Math.min(...dd).toFixed(4), under, longest, broke: longest > 36, ...(off[n - 1] !== n - 1 ? { off } : {}) }
}

/** This year so far, every series set to 100 at last year's final close: { key: { name, src, from, last, p: [['MM-DD', level], ...] } } */
export const race = (ytd) => Object.fromEntries(Object.entries(ytd ?? {}).map(([k, x]) => [k, { name: x.name, src: x.src, from: x.d[0][0], to: x.d.at(-1)[0], last: +(x.d.at(-1)[1] / x.d[0][1] - 1).toFixed(4), p: x.d.map(([day, v]) => [day, +(100 * v / x.d[0][1]).toFixed(2)]) }]))

/** The stock's own monthly closes with today's price as the last one (see "momentum" in signals.js), or null. */
export function ownSeries(s, start = 0) {
  const c = s.px?.c ?? [], t = s.px?.t ?? [], mi = (ms) => { const d = new Date(ms); return d.getUTCFullYear() * 12 + d.getUTCMonth() }
  const ym = (ms) => new Date(ms).toISOString().slice(0, 7)
  const gap = c.length && s.quoteAt && s.q?.close > 0 ? mi(s.quoteAt) - mi(t.at(-1) * 1000) : null
  if (gap !== 0 && gap !== 1) return null
  const months = t.map((x) => ym(x * 1000)), closes = [...c]
  if (gap === 0) closes[closes.length - 1] = s.q.close; else { months.push(ym(s.quoteAt)); closes.push(s.q.close) }
  return { months: months.slice(start), closes: closes.slice(start) }
}
