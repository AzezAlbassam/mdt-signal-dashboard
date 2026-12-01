// The sector rotation graph (plan B2): the 11 SPDR sector funds against SPY, week by week, in four quadrants.
//   node scripts/site/rrg.js ingest <ohlcv.json> ...   merges mcp-tv-get-ohlcv results (AMEX:<fund>, interval 1W, format
//       columns; the raw tool answer or a saved { input, answer }) into scripts/site/data/sectors.json. A week still in
//       progress is left out. A fund not given keeps its saved weeks, so a partial set is completed the next day.
//   node scripts/site/rrg.js                          prints this week's reading (what the Market page will say).
// Public market figures (the funds' weekly closes): the file is committed.
//
// RULES, written before the first run on the saved funds (2026-12-01; nothing below was tuned on them):
// NOT StockCharts' RRG. Relative Rotation Graphs and the JdK RS-Ratio and JdK RS-Momentum are Julius de Kempenaer's (RRG
// Research), drawn by StockCharts; their formulas are not published. This is our own, documented computation in the same
// spirit, and its numbers will not equal theirs. The page says so.
// G1 Data: weekly closes (TradingView 1W bars, split-adjusted, not adjusted for dividends) of XLB XLC XLE XLF XLI XLK XLP
//    XLRE XLU XLV XLY and SPY. Only weeks every one of the 12 holds are used; the newest such week is "this week".
// G2 Relative strength  RS(t)  = 100 x fund close(t) / SPY close(t)
//    RS-Ratio           RR(t)  = 100 x RS(t) / (mean of RS over the N weeks to t, t included)          N = 26 weeks
//    RS-Momentum        RM(t)  = 100 x RR(t) / RR(t - M)                                               M = 8 weeks
//    Tail: the last TAIL weekly points (RR, RM), the newest one the head.                              TAIL = 6 weeks
//    A fund needs N + M weeks before its first point; earlier weeks have none.
// G3 Why these windows (published descriptions of relative rotation, read 2026-12-01):
//    - N = 26, M = 8, TAIL = 6: the open-source "rotation_observatory" (github.com/semidebahar/rotation_observatory,
//      observatory.py): "rs = 100 * wide[sym] / wide[BENCHMARK]", "rs_ratio = 100 * rs / rs.rolling(WINDOW).mean()",
//      WINDOW = 26, MOM_WINDOW = 8, TRAIL = 6 (bars, weekly). Its momentum is 100 + (RR(t) - RR(t-8)); ours is the ratio
//      the owner asked for, 100 x RR(t) / RR(t-8), which is the same reading to within a few hundredths near 100.
//    - Weekly bars against the S&P 500 fund as the usual setting: RRG-Lite (github.com/BennyThadikaran/RRG-Lite, README:
//      "The timeframe is weekly and 14 week average is used for calculations"); StockCharts' own RRG pages could not be
//      reached from here (their hosts are outside this session's network), so nothing on the page is quoted from them.
// G4 Quadrants, from the head point: RR >= 100 and RM >= 100 leading; RR >= 100 and RM < 100 weakening; RR < 100 and
//    RM < 100 lagging; RR < 100 and RM >= 100 improving. "Weeks in it": how many weeks in a row, up to this week, the fund
//    has been in its present quadrant (counted over its whole history, not only the tail).
// G5 The title says which sectors are leading this week (all of them by name when four or fewer, else the count); when
//    none is, the sector with the highest RS-Ratio and its quadrant. The leading funds take the accent; the rest are grey.
// G6 A week is finished once its Friday's US close has passed (21:30 UTC on the Friday of the bar's week); a bar not
//    yet finished when the file is written is left out. Run weekly, on Saturdays (AZIZVALUE-SITE.md).
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const N = 26, M = 8, TAIL = 6
export const FUNDS = ['XLB', 'XLC', 'XLE', 'XLF', 'XLI', 'XLK', 'XLP', 'XLRE', 'XLU', 'XLV', 'XLY']
export const SECTOR = { XLB: 'Materials', XLC: 'Communication Services', XLE: 'Energy', XLF: 'Financials', XLI: 'Industrials', XLK: 'Technology', XLP: 'Consumer Staples', XLRE: 'Real Estate', XLU: 'Utilities', XLV: 'Health Care', XLY: 'Consumer Discretionary' }
const day = (t) => new Date(t * 1000).toISOString().slice(0, 10)

/** G4: the quadrant of one point */
export const quadrant = (rr, rm) => (rr >= 100 ? (rm >= 100 ? 'leading' : 'weakening') : rm >= 100 ? 'improving' : 'lagging')

/** G2 on two aligned close series: [{ rs, rr, rm }] per week (null before a value exists) */
export function rotation(fund, bench) {
  const rs = fund.map((c, i) => (100 * c) / bench[i])
  const rr = rs.map((_, i) => (i + 1 < N ? null : (100 * rs[i]) / (rs.slice(i + 1 - N, i + 1).reduce((a, b) => a + b, 0) / N)))
  return rs.map((x, i) => ({ rs: x, rr: rr[i], rm: rr[i] != null && rr[i - M] != null ? (100 * rr[i]) / rr[i - M] : null }))
}

/** What the Market page draws, from sectors.json: { week, from, n, m, tail, funds: [{ k, name, pts, q, weeks }], ... } */
export function rrgPanel(data) {
  const f = data?.funds ?? {}
  if (![...FUNDS, 'SPY'].every((k) => f[k]?.c)) return { none: `Weekly closes are missing for ${[...FUNDS, 'SPY'].filter((k) => !f[k]?.c).join(', ')}` }
  const weeks = Object.keys(f.SPY.c).filter((w) => FUNDS.every((k) => Number.isFinite(f[k].c[w]))).sort() // G1
  if (weeks.length < N + M + TAIL - 1) return { none: `Only ${weeks.length} weeks are saved for all 12 funds; the graph needs ${N + M + TAIL - 1}` }
  const spy = weeks.map((w) => f.SPY.c[w])
  const funds = FUNDS.map((k) => {
    const r = rotation(weeks.map((w) => f[k].c[w]), spy), q = r.map((x) => (x.rm == null ? null : quadrant(x.rr, x.rm))), now = q.at(-1)
    let weeksIn = 0
    for (let i = q.length - 1; i >= 0 && q[i] === now; i -= 1) weeksIn += 1
    return { k, name: SECTOR[k], pts: r.slice(-TAIL).map((x) => [+x.rr.toFixed(2), +x.rm.toFixed(2)]), q: now, weeks: weeksIn }
  })
  return { week: weeks.at(-1), tailFrom: weeks.at(-TAIL), from: weeks[0], n: N, m: M, tail: TAIL, funds, src: data.src, fetched: data.fetched }
}

/** G6: one ohlcv answer -> { symbol, name, c: { week: close } } with unfinished weeks left out */
export function weeksOf(res, now = Date.now()) {
  const a = res?.answer ?? res
  if (!/^AMEX:/.test(a?.symbol ?? '') || a?.interval !== '1W' || !a?.bars?.t?.length) throw new Error(`expected a weekly AMEX:<fund> result, got ${a?.symbol} ${a?.interval}`)
  const c = {}
  const friday = (t) => { const d = new Date(t * 1000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 5 - d.getUTCDay(), 21, 30) } // a Tuesday start (Monday holiday) still ends that Friday
  a.bars.t.forEach((t, i) => { if (friday(t) <= now && Number.isFinite(a.bars.c[i])) c[day(t)] = a.bars.c[i] })
  return { symbol: a.symbol, name: a.description, c }
}

const FILE = new URL('./data/sectors.json', import.meta.url)
if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === 'ingest') {
  const old = JSON.parse(readFileSync(FILE, 'utf8')), today = new Date().toISOString().slice(0, 10), funds = { ...old.funds }
  for (const file of process.argv.slice(3)) {
    const w = weeksOf(JSON.parse(readFileSync(file, 'utf8'))), k = w.symbol.slice(5)
    if (![...FUNDS, 'SPY'].includes(k)) throw new Error(`${k} is not one of the 12 funds`)
    funds[k] = { ...w, c: { ...(funds[k]?.c ?? {}), ...w.c } } // a week saved again takes the newer close
    console.log(`${k}: ${Object.keys(w.c).length} finished weeks read, the newest ${Object.keys(w.c).sort().at(-1)}`)
  }
  writeFileSync(FILE, JSON.stringify({ ...old, src: `TradingView mcp-tv-get-ohlcv AMEX:<fund> 1W (split-adjusted only, not for dividends), fetched ${today}`, fetched: today, funds }))
  const ends = new Set(Object.values(funds).map((x) => Object.keys(x.c).sort().at(-1)))
  console.log(ends.size === 1 ? `all 12 end in the week of ${[...ends][0]}` : `NOT all in the same week yet: ${[...ends].join(', ')} (finish the missing funds tomorrow)`)
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const p = rrgPanel(JSON.parse(readFileSync(FILE, 'utf8')))
  if (p.none) { console.log(p.none); process.exit(1) }
  console.log(`week of ${p.week} (N=${p.n}, M=${p.m}, tail ${p.tail})`)
  for (const x of p.funds) console.log(`  ${x.k.padEnd(4)} ${x.name.padEnd(23)} ${x.q.padEnd(9)} ${String(x.weeks).padStart(3)} wk  RS-Ratio ${x.pts.at(-1)[0]}  RS-Momentum ${x.pts.at(-1)[1]}`)
}
