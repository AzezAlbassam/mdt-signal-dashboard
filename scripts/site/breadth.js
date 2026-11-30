// The Nasdaq's new highs against its new lows, every trading day (the owner, 2026-11-30, on his post of 2026-11-22
// https://x.com/AzizzUnited/status/2124493752731361330: «لو نخليها تتحدث بشكل يومي عندنا لانها مهمه جدا بوقت التصحيحات
// العنيفه»). His post read StockCharts' Nasdaq Record High Percent ($RHCOMPQ) from a screenshot; StockCharts cannot be
// read from here, so the same measure is built from TradingView's own daily counts:
//   INDEX:MAHQ  "52-Week Highs Nasdaq"   INDEX:MALQ  "52-Week Lows Nasdaq"
//   share = highs / (highs + lows) x 100; a day with neither has no share.
// The two vendors count differently: on 2026-11-20 StockCharts read 2.88 (his screenshot, tweets/2026-11-22-bottoms)
// and these counts give 1.29 (9 highs, 690 lows). The page says so. The line at 20 is his: «تحت 20 = بيع قوي».
// An episode is a run of days under 5, a new one starting after 20 trading days or more at 5 or above.
//   node scripts/site/breadth.js <highs ohlcv json> <lows ohlcv json>   merges two mcp-tv-get-ohlcv results (format
//   columns, interval 1D) into scripts/site/data/breadth.json; a day already saved is replaced by the newer reading.
// Public market figures: the file is committed.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const LINE = 20, DEEP = 5, GAP = 20
const day = (t) => new Date(t * 1000).toISOString().slice(0, 10)

/** Merges one highs and one lows ohlcv result into { days: { 'YYYY-MM-DD': [highs, lows] } }. Both must be the expected
 *  symbols at daily bars, or it throws; only days both hold are kept. */
export function merge(old, highs, lows) {
  for (const [r, want] of [[highs, 'INDEX:MAHQ'], [lows, 'INDEX:MALQ']]) {
    if (r?.symbol !== want || r?.interval !== '1D' || !r?.bars?.t?.length) throw new Error(`expected a daily ${want} result`)
  }
  const H = Object.fromEntries(highs.bars.t.map((t, i) => [day(t), highs.bars.c[i]])), days = { ...(old?.days ?? {}) }
  lows.bars.t.forEach((t, i) => { const d = day(t); if (H[d] != null && Number.isFinite(lows.bars.c[i])) days[d] = [H[d], lows.bars.c[i]] })
  return { days: Object.fromEntries(Object.entries(days).sort(([a], [b]) => (a < b ? -1 : 1))) }
}

/** What the page draws: the daily share, the latest day, and the facts its tiles state. */
export function breadthPanel(data) {
  const all = Object.entries(data?.days ?? {})
  if (all.length < 30) return { none: 'Fewer than 30 trading days of Nasdaq highs and lows are saved' }
  const p = all.map(([d, [h, l]]) => [d, h + l ? +(100 * h / (h + l)).toFixed(2) : null])
  const [lastDay, [h, l]] = all.at(-1), last = p.at(-1)[1], recent = p.slice(-10).filter((x) => x[1] != null)
  const month = p.slice(-21).filter((x) => x[1] != null), low = month.reduce((a, b) => (b[1] < a[1] ? b : a), month[0])
  const episodes = []
  let quiet = GAP
  for (const [d, v] of p) {
    if (v != null && v < DEEP) { if (quiet >= GAP) episodes.push(d); quiet = 0 } else quiet += 1
  }
  return { from: all[0][0], to: lastDay, p, last, h, l, line: LINE, deep: DEEP, under: recent.filter((x) => x[1] < LINE).length, of: recent.length, low, episodes }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [hf, lf] = process.argv.slice(2), out = new URL('./data/breadth.json', import.meta.url)
  const old = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null
  const merged = merge(old, JSON.parse(readFileSync(hf, 'utf8')), JSON.parse(readFileSync(lf, 'utf8')))
  writeFileSync(out, JSON.stringify({ src: 'TradingView INDEX:MAHQ (52-Week Highs Nasdaq) and INDEX:MALQ (52-Week Lows Nasdaq), daily', fetched: new Date().toISOString().slice(0, 10), ...merged }))
  const b = breadthPanel(merged)
  console.log(`${Object.keys(merged.days).length} days, ${b.from} to ${b.to}; latest ${b.last}% (${b.h} highs, ${b.l} lows); episodes under ${DEEP}: ${b.episodes.join(', ')}`)
}
