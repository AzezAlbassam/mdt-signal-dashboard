// Public market series for the growth-and-risk lines (scripts/site/pace.js): US consumer prices and the index levels.
//   node scripts/site/market.js     fetches from FRED (fred.stlouisfed.org) and writes scripts/site/data/market.json
// CPIAUCSL: consumer price index, all urban consumers, monthly. NASDAQ100 and NASDAQCOM: month-end levels from 1995.
// POST-HOC 2026-11-29: the first version asked FRED for `fas=eop`, which FRED ignores, and got each month's AVERAGE
// under the name "month-end" (November 2026: 24,566 against a last close of 24,129.5). The right word is `fam=eop`;
// the run now also checks the newest month against the newest daily close and stops if they differ.
// It also saves this year's daily closes (and Bitcoin's, Coinbase) for the year-to-date chart. FRED has no gold price.
// SP500: month-end levels; FRED may only show its last 10 years (S&P's licence), so the S&P 500 starts later here.
// `node scripts/site/market.js --coins` only refreshes `coins`: bitcoin's and ether's daily closes (FRED CBBTCUSD and
// CBETHUSD, Coinbase) from the start of last year, the prices of the crypto-treasury NAV (scripts/site/change.js, rule T).
// `node scripts/site/market.js --gold <ohlcv.json> [at=<ISO time>]` only refreshes `ytd.gold` (plan A4, 2026-12-01): FRED
// has no gold price, so ONE mcp-tv-get-ohlcv call a day (TVC:GOLD, interval 1D, from last year's 20 December, format
// columns; the raw tool answer or a saved { input, answer }). A TVC:GOLD bar opens at 22:00 or 23:00 UTC the evening before
// its session day; the day is finished at 22:00 UTC (17:00 New York), and a day not finished at `at` (default: now, so
// run it right after the call) is left out: the bar still forming is never saved. The FRED run keeps `ytd.gold` as it is.
// These are public figures with no stock of the private list in them, so the file is committed.
import { execFileSync } from 'node:child_process'
import { writeFileSync, readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FRED = 'https://fred.stlouisfed.org/graph/fredgraph.csv'
/** FRED's CSV (date,value per line; "." for a missing value) -> { 'YYYY-MM': number } */
export const monthly = (csv) => Object.fromEntries(csv.trim().split('\n').slice(1).map((l) => l.split(',')).filter(([d, v]) => /^\d{4}-\d\d/.test(d) && Number.isFinite(+v) && v !== '').map(([d, v]) => [d.slice(0, 7), +v]))

/** Months older than FRED's first one, taken from another saved series (FRED only shows the S&P 500's last ten years).
 *  The months both hold must agree within 0.1%, the other series' newest month aside (it may still be forming);
 *  if one does not, the two are not the same series and this throws. Returns the merged { 'YYYY-MM': close }. */
export function withOlder(fred, older) {
  const first = Object.keys(fred).sort()[0], newest = Object.keys(older).sort().at(-1)
  const bad = Object.keys(older).filter((m) => m !== newest && fred[m] != null && Math.abs(older[m] / fred[m] - 1) > 0.001)
  if (bad.length) throw new Error(`the older series disagrees with FRED in ${bad.slice(0, 5).join(', ')}`)
  if (!Object.keys(older).some((m) => m !== newest && fred[m] != null)) throw new Error('the older series shares no month with FRED, so it cannot be checked')
  return Object.fromEntries(Object.entries({ ...Object.fromEntries(Object.entries(older).filter(([m]) => m < first)), ...fred }).sort(([a], [b]) => (a < b ? -1 : 1)))
}

/** FRED's daily CSV -> [['YYYY-MM-DD', number], ...], days without a value left out */
export const daily = (csv) => csv.trim().split('\n').slice(1).map((l) => l.split(',')).filter(([d, v]) => /^\d{4}-\d\d-\d\d$/.test(d) && v !== '' && Number.isFinite(+v)).map(([d, v]) => [d, +v])

/** Plan A4: a TVC:GOLD daily ohlcv answer -> the `ytd` entry (last year's final close, then this year's finished days) */
export function goldYtd(res, now = Date.now()) {
  const a = res?.answer ?? res
  if (a?.symbol !== 'TVC:GOLD' || a?.interval !== '1D' || !a?.bars?.t?.length) throw new Error(`expected a daily TVC:GOLD result, got ${a?.symbol} ${a?.interval}`)
  const year = new Date(now).getUTCFullYear(), d = a.bars.t.map((t, i) => [new Date((t + 6 * 3600) * 1000).toISOString().slice(0, 10), a.bars.c[i]]).filter(([day, c]) => Number.isFinite(c) && Date.parse(`${day}T22:00:00Z`) <= now)
  const start = d.filter(([day]) => day < `${year}-01-01`).at(-1)
  if (!start) throw new Error(`TVC:GOLD: no close before ${year}-01-01 (ask from ${year - 1}-12-20)`)
  return { name: 'Gold', src: `TradingView TVC:GOLD (${a.description ?? 'Gold'}, USD per troy ounce), daily close`, d: [start, ...d.filter(([day]) => day >= `${year}-01-01`)] }
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === '--gold') {
  const file = new URL('./data/market.json', import.meta.url), m = JSON.parse(readFileSync(file, 'utf8')), at = process.argv.find((x) => x.startsWith('at='))
  const now = at ? Date.parse(at.slice(3)) : Date.now(), gold = goldYtd(JSON.parse(readFileSync(process.argv[3], 'utf8')), now), fetched = new Date(now).toISOString().slice(0, 10)
  gold.src += `, fetched ${fetched}`
  writeFileSync(file, JSON.stringify({ ...m, ytd: { ...m.ytd, gold }, goldFetched: fetched }))
  console.log(`gold ${gold.d[0][0]}..${gold.d.at(-1)[0]} ${gold.d.at(-1)[1]} (${gold.d.length} closes)`)
} else if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === '--coins') {
  const get = (q) => execFileSync('curl', ['-s', '--fail', '--max-time', '60', `${FRED}?${q}`], { maxBuffer: 1 << 26 }).toString()
  const file = new URL('./data/market.json', import.meta.url), m = JSON.parse(readFileSync(file, 'utf8')), coins = {}
  for (const [k, id, name] of [['btc', 'CBBTCUSD', 'Bitcoin'], ['eth', 'CBETHUSD', 'Ether']]) {
    const d = daily(get(`id=${id}&cosd=${new Date().getUTCFullYear() - 1}-01-01`))
    if (d.length < 200) throw new Error(`FRED ${id}: only ${d.length} days: nothing written`)
    coins[k] = { name, id, src: `FRED ${id} (Coinbase), daily close`, d }
  }
  writeFileSync(file, JSON.stringify({ ...m, coins, coinsFetched: new Date().toISOString().slice(0, 10) }))
  console.log(Object.entries(coins).map(([k, x]) => `${k} ${x.d[0][0]}..${x.d.at(-1)[0]} ${x.d.at(-1)[1]}`).join(' | '))
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const get = (q) => execFileSync('curl', ['-s', '--fail', '--max-time', '60', `${FRED}?${q}`], { maxBuffer: 1 << 26 }).toString()
  const cpi = monthly(get('id=CPIAUCSL&cosd=1995-01-01'))
  const idx = {}
  for (const [k, id, name] of [['spx', 'SP500', 'S&P 500'], ['ndx', 'NASDAQ100', 'Nasdaq-100'], ['comp', 'NASDAQCOM', 'Nasdaq Composite']]) idx[k] = { name, id, src: `FRED ${id}, month-end close`, c: monthly(get(`id=${id}&cosd=1995-01-01&fq=Monthly&fam=eop`)) }
  // the S&P 500 before FRED's ten-year window: TradingView's month-end closes, saved once (data/spx-tradingview.json)
  const tvFile = new URL('./data/spx-tradingview.json', import.meta.url)
  if (existsSync(tvFile)) { const tv = JSON.parse(readFileSync(tvFile, 'utf8')), first = Object.keys(idx.spx.c).sort()[0]; idx.spx.c = withOlder(idx.spx.c, tv.c); idx.spx.src = `${tv.src} for the months before ${first}; FRED SP500 month-end close from ${first}` }
  if (Object.keys(cpi).length < 300 || Object.values(idx).some((x) => Object.keys(x.c).length < 100)) throw new Error('FRED returned too little: nothing written')
  // this year's daily closes, from the last close of last year
  const year = new Date().getUTCFullYear(), ytd = {}
  for (const [k, id, name] of [['spx', 'SP500', 'S&P 500'], ['ndx', 'NASDAQ100', 'Nasdaq-100'], ['comp', 'NASDAQCOM', 'Nasdaq Composite'], ['btc', 'CBBTCUSD', 'Bitcoin']]) {
    const d = daily(get(`id=${id}&cosd=${year - 1}-12-20`)), start = d.filter(([day]) => day < `${year}-01-01`).at(-1)
    if (!start || d.length < 5) throw new Error(`FRED ${id}: no close before ${year}-01-01`)
    ytd[k] = { name, src: `FRED ${id}, daily close`, d: [start, ...d.filter(([day]) => day >= `${year}-01-01`)] }
    if (idx[k]) { const m = Object.keys(idx[k].c).at(-1), last = d.filter(([day]) => day.startsWith(m)).at(-1); if (!last || Math.abs(idx[k].c[m] / last[1] - 1) > 1e-6) throw new Error(`FRED ${id}: the month-end of ${m} (${idx[k].c[m]}) is not its last daily close (${last?.[1]}): nothing written`) }
  }
  const prev = existsSync(new URL('./data/market.json', import.meta.url)) ? JSON.parse(readFileSync(new URL('./data/market.json', import.meta.url), 'utf8')) : {} // the coins (--coins) are kept
  writeFileSync(new URL('./data/market.json', import.meta.url), JSON.stringify({ fetched: new Date().toISOString().slice(0, 10), cpiSrc: 'FRED CPIAUCSL (US Bureau of Labor Statistics), monthly, seasonally adjusted', cpi, idx, ytd: { ...ytd, ...(prev.ytd?.gold ? { gold: prev.ytd.gold } : {}) }, ...(prev.coins ? { coins: prev.coins, coinsFetched: prev.coinsFetched } : {}), ...(prev.goldFetched ? { goldFetched: prev.goldFetched } : {}) }))
  console.log('CPI', Object.keys(cpi).length, 'months to', Object.keys(cpi).at(-1), '|', Object.entries(idx).map(([k, x]) => `${k} ${Object.keys(x.c)[0]}..${Object.keys(x.c).at(-1)}`).join(', '))
}
