// Public market series for the growth-and-risk lines (scripts/site/pace.js): US consumer prices and the index levels.
//   node scripts/site/market.js     fetches from FRED (fred.stlouisfed.org) and writes scripts/site/data/market.json
// CPIAUCSL: consumer price index, all urban consumers, monthly. NASDAQ100 and NASDAQCOM: month-end levels from 1995.
// SP500: month-end levels; FRED may only show its last 10 years (S&P's licence), so the S&P 500 starts later here.
// These are public figures with no stock of the private list in them, so the file is committed.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FRED = 'https://fred.stlouisfed.org/graph/fredgraph.csv'
/** FRED's CSV (date,value per line; "." for a missing value) -> { 'YYYY-MM': number } */
export const monthly = (csv) => Object.fromEntries(csv.trim().split('\n').slice(1).map((l) => l.split(',')).filter(([d, v]) => /^\d{4}-\d\d/.test(d) && Number.isFinite(+v) && v !== '').map(([d, v]) => [d.slice(0, 7), +v]))

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const get = (q) => execFileSync('curl', ['-s', '--fail', '--max-time', '60', `${FRED}?${q}`], { maxBuffer: 1 << 26 }).toString()
  const cpi = monthly(get('id=CPIAUCSL&cosd=1995-01-01'))
  const idx = {}
  for (const [k, id, name] of [['spx', 'SP500', 'S&P 500'], ['ndx', 'NASDAQ100', 'Nasdaq-100'], ['comp', 'NASDAQCOM', 'Nasdaq Composite']]) idx[k] = { name, src: `FRED ${id}, month-end level`, c: monthly(get(`id=${id}&cosd=1995-01-01&fq=Monthly&fas=eop`)) }
  if (Object.keys(cpi).length < 300 || Object.values(idx).some((x) => Object.keys(x.c).length < 100)) throw new Error('FRED returned too little: nothing written')
  writeFileSync(new URL('./data/market.json', import.meta.url), JSON.stringify({ fetched: new Date().toISOString().slice(0, 10), cpiSrc: 'FRED CPIAUCSL (US Bureau of Labor Statistics), monthly, seasonally adjusted', cpi, idx }))
  console.log('CPI', Object.keys(cpi).length, 'months to', Object.keys(cpi).at(-1), '|', Object.entries(idx).map(([k, x]) => `${k} ${Object.keys(x.c)[0]}..${Object.keys(x.c).at(-1)}`).join(', '))
}
