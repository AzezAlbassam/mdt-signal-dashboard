// Forward P/E as it stands on the day of each update, kept from now on (the owner, 2026-11-29: a Forward P/E chart, done
// the correct way). A forward P/E is only right for a past date with the forecast AS IT STOOD THEN; nobody we can reach
// gives old forecasts (FMP and TradingView keep one final consensus a fiscal year), and rebuilding a past date from the
// final ones puts later knowledge into it. So each update writes today's reading down; the line grows from 2026-11.
// What is written down: the price and TradingView's "next FY" consensus EPS (analysts' adjusted EPS, not GAAP), which is
// the forecast for the fiscal year IN PROGRESS (checked against FMP's fiscal years, 2026-11-29). That is not the best
// forward measure (progress/AZIZVALUE-SITE.md: the 12-month blend is), but it is the forecast we get for every stock.
//   node scripts/site/fwdlog.js <computed.json> <export dir>   merges into <export dir>/azfwd/m<YYYY>_<MM>.json
// The files name tickers of the private list: they are saved as artifact documents azfwd/<month>, never committed.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** [close, next fiscal year's consensus EPS, forward P/E] for a stock with a price and a positive forecast; else null. */
export function forwardRow(s) {
  const c = s.q?.close, e = s.q?.earnings_per_share_forecast_next_fy
  return c > 0 && e > 0 ? [c, e, +(c / e).toFixed(2)] : null
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, dir] = process.argv.slice(2), months = {}
  for (const s of JSON.parse(readFileSync(file, 'utf8')).stocks) {
    const row = forwardRow(s)
    if (!row || !s.quoteAt) continue
    const day = new Date(s.quoteAt).toISOString().slice(0, 10), m = `m${day.slice(0, 4)}_${day.slice(5, 7)}`
    ;((months[m] ??= {})[s.sym] ??= {})[day] = row
  }
  mkdirSync(`${dir}/azfwd`, { recursive: true })
  for (const [m, rows] of Object.entries(months)) {
    const f = `${dir}/azfwd/${m}.json`, old = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}, all = (old.data ?? old).rows ?? {}
    for (const [sym, days] of Object.entries(rows)) all[sym] = { ...all[sym], ...days }
    writeFileSync(f, JSON.stringify({ rows: all }))
    console.log(m, Object.keys(all).length, 'stocks,', Object.values(all).reduce((n, d) => n + Object.keys(d).length, 0), 'readings')
  }
}
