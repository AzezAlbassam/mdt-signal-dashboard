// Builds the AzizValue snapshot from an export of the stocks page's database (ArtifactData out_dir): the owner's
// favourites, each with its last saved quote (qsnap) and its last logged fair value (fvlog).
//   node scripts/site/snapshot.js <export dir> [fresh-quotes.json] > snapshot.json
// fresh-quotes.json (optional): { "<EXCHANGE:TICKER>": <TradingView row>, ... } fetched today; it replaces the saved quote.
import fs from 'node:fs'
import path from 'node:path'

const WEAK_GAP = 0.6 // the stocks page's own rule (weakFair): a fair value more than 60% from the price is not relied on

const body = (f) => { const d = JSON.parse(fs.readFileSync(f, 'utf8')); return d.data ?? d }
const docs = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => body(path.join(dir, f))) : [])
const day = (ms) => new Date(ms).toISOString().slice(0, 10)

export function buildSnapshot({ favourites, fvlog, qsnap, fresh = {}, now = Date.now() }) {
  const fair = {}
  for (const doc of fvlog) for (const month of Object.values(doc)) for (const v of Object.values(month ?? {})) if (v?.sym && v.fair > 0 && !(fair[v.sym]?.day >= v.day)) fair[v.sym] = v
  const quote = {}
  for (const doc of qsnap) for (const v of Object.values(doc.rows ?? {})) if (v?.sym && v.row && !(quote[v.sym]?.at > v.at)) quote[v.sym] = v
  for (const [sym, row] of Object.entries(fresh)) if (row?.close > 0) quote[sym] = { sym, at: now, row }
  const stocks = [], skipped = []
  for (const sym of favourites) {
    const q = quote[sym], f = fair[sym]
    if (!(q?.row?.close > 0) || !f) { skipped.push(sym); continue }
    const r = q.row, gap = f.fair / r.close - 1
    stocks.push({ s: sym.split(':')[1], x: sym.split(':')[0], n: r.description ?? '', sec: r.sector ?? '', c: r.close, ch: +(r.change ?? 0).toFixed(2), f: f.fair, fd: f.day,
      w: !!f.weak || Math.abs(gap) > WEAK_GAP, p: r.net_income_ttm > 0, at: day(q.at) })
  }
  return { v: 1, builtAt: new Date(now).toISOString(), stocks, skipped }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [dir, freshFile] = process.argv.slice(2)
  if (!dir) { console.error('usage: node scripts/site/snapshot.js <export dir> [fresh-quotes.json]'); process.exit(1) }
  const snap = buildSnapshot({ favourites: body(path.join(dir, 'meta/favorites.json')).symbols ?? [], fvlog: docs(path.join(dir, 'fvlog')), qsnap: docs(path.join(dir, 'qsnap')), fresh: freshFile ? JSON.parse(fs.readFileSync(freshFile, 'utf8')) : {} })
  if (snap.stocks.length < 5) { console.error(`only ${snap.stocks.length} stocks: the export looks incomplete`); process.exit(1) }
  console.error(`${snap.stocks.length} stocks, skipped ${snap.skipped.length}: ${snap.skipped.join(' ')}`)
  process.stdout.write(JSON.stringify(snap))
}
