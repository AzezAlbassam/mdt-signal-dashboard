// Each stock's logo on TradingView's logo server (the owner, 2026-11-30: «تضيف شعارات الأسهم في كل مكان»).
// Rule, fixed before the first run: the logo's file name must be the company's own name exactly, as TradingView
// spells its file names (lower case, words joined by "-"), tried twice: without legal suffixes (Inc, Corporation,
// Holdings, Class A, ...) and then whole. No shortening beyond that, so a stock never gets another company's logo;
// a stock with no match shows no logo. TradingView's own logo id per symbol would match every stock: when its
// connection's allowance allows, that replaces this guess.
// Usage: NODE_USE_ENV_PROXY=1 node scripts/site/logos.js <computed.json> > <scratchpad>/azlogo-map.json
// The output ({ m: { 'NYSE:ORCL': 'oracle', ... } }) names the owner's stocks: it goes into the stocks database as
// document azlogo/map, never into the repository.
import { readFileSync } from 'node:fs'

const SUFFIX = /\b(the|incorporated|inc|corporation|corp|company|co|ltd|limited|plc|holdings?|group|n\.?v|s\.?a|ag|se|lp|llc|class [a-c]|cl [a-c]|ordinary shares|common stock|adr|ads|sponsored|reit)\b\.?/gi
export const slug = (s) => s.toLowerCase().replace(/&/g, ' and ').replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
export const candidates = (name) => {
  const base = name.replace(/\(.*?\)/g, ' ').replace(/,/g, ' ')
  return [...new Set([slug(base.replace(SUFFIX, ' ')), slug(base)].filter(Boolean))]
}

if (process.argv[1]?.endsWith('logos.js')) {
  const c = JSON.parse(readFileSync(process.argv[2], 'utf8'))
  const stocks = c.stocks.filter((s) => s.q?.description), m = {}
  for (let i = 0; i < stocks.length; i += 12) {
    await Promise.all(stocks.slice(i, i + 12).map(async (s) => {
      for (const k of candidates(s.q.description)) {
        const r = await fetch(`https://s3-symbol-logo.tradingview.com/${k}.svg`).catch(() => null)
        if (r?.ok && (await r.text()).includes('<svg')) { m[s.sym] = k; return }
      }
    }))
  }
  process.stderr.write(`${Object.keys(m).length} of ${stocks.length} stocks have a logo\n`)
  console.log(JSON.stringify({ built: new Date().toISOString(), m }))
}
