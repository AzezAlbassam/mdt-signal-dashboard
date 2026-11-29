// Fresh quotes for the site without spending TradingView's daily allowance (the owner, 2026-11-29: favourites first,
// the rest in stages, the whole site refreshed every 3 to 5 days). A run asks for the favourites and one quarter of
// the other stocks, those with the oldest saved quotes first: 6 calls of 50 stocks. What a run fetched is kept in the stocks page's database as new
// documents azq/<date>-<nn> (the page ignores them), so the next run's computation still has it.
//   node scripts/site/quotes.js plan <export dir> <columns.json> <work dir>                -> batch-NN.json to call
//   node scripts/site/quotes.js ingest <work dir> [YYYY-MM-DD]                             -> azq/<date>-NN.json to save
import fs from 'node:fs'
import path from 'node:path'

const STAGES = 4, BATCH = 50
const body = (f) => { const d = JSON.parse(fs.readFileSync(f, 'utf8')); return d.data ?? d }

/**
 * The symbols to ask for in one run: every favourite, then the other stocks whose saved quote is oldest (never
 * quoted first), a quarter of them. So a run that TradingView cuts short is made up by the next one, with no calendar.
 * `ages`: symbol -> time (ms) of its newest saved quote.
 */
export function planFor({ us = [], sa = [], fav = [] }, ages = {}) {
  const favs = [...new Set(fav)], rest = [...new Set([...us, ...sa])].filter((s) => !favs.includes(s)).sort()
  const staged = [...rest].sort((x, y) => (ages[x] ?? 0) - (ages[y] ?? 0) || (x < y ? -1 : 1)).slice(0, Math.ceil(rest.length / STAGES))
  const all = [...favs, ...staged], batches = []
  for (let i = 0; i < all.length; i += BATCH) batches.push(all.slice(i, i + BATCH))
  return { favourites: favs.length, staged: staged.length, batches }
}

/** symbol -> time of its newest saved quote, from an export's qsnap and azq documents. */
export function agesOf(dir) {
  const ages = {}, see = (sym, at) => { if (at > (ages[sym] ?? 0)) ages[sym] = at }
  for (const f of fs.existsSync(path.join(dir, 'qsnap')) ? fs.readdirSync(path.join(dir, 'qsnap')) : []) for (const v of Object.values(body(path.join(dir, 'qsnap', f)).rows ?? {})) if (v?.sym) see(v.sym, v.at)
  for (const f of fs.existsSync(path.join(dir, 'azq')) ? fs.readdirSync(path.join(dir, 'azq')) : []) { const d = body(path.join(dir, 'azq', f)); for (const sym of Object.keys(d.rows ?? {})) see(sym, d.at) }
  return ages
}

/** The rows of one TradingView batch answer, whatever wrapper it came in; throws on a refusal. */
export function rowsOf(resp, asked) {
  const p = resp?.payload ?? resp?.structuredContent ?? resp
  if (!p || p.success === false || typeof p.data !== 'object' || p.data == null) throw new Error(`not a batch answer: ${JSON.stringify(p?.error ?? p?.message ?? Object.keys(p ?? {})).slice(0, 200)}`)
  const rows = {}
  for (const [sym, row] of Object.entries(p.data)) if (asked.includes(sym) && row && row.close > 0) rows[sym] = row
  return rows
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, a, b, c, d] = process.argv.slice(2)
  const today = new Date().toISOString().slice(0, 10)
  if (cmd === 'plan') {
    const plan = planFor({ us: body(path.join(a, 'lists/us.json')).symbols, sa: body(path.join(a, 'lists/sa.json')).symbols, fav: body(path.join(a, 'meta/favorites.json')).symbols }, agesOf(a))
    const columns = JSON.parse(fs.readFileSync(b, 'utf8'))
    fs.mkdirSync(c, { recursive: true })
    plan.batches.forEach((symbols, i) => fs.writeFileSync(path.join(c, `batch-${String(i + 1).padStart(2, '0')}.json`), JSON.stringify({ symbols, columns })))
    console.log(`${plan.favourites} favourites + the ${plan.staged} other stocks with the oldest quotes = ${plan.batches.length} calls`)
  } else if (cmd === 'ingest') {
    const date = b ?? today, out = path.join(a, 'azq')
    fs.mkdirSync(out, { recursive: true })
    let got = 0, lost = 0
    for (const f of fs.readdirSync(a).filter((x) => /^batch-\d\d\.json$/.test(x)).sort()) {
      const nn = f.slice(6, 8), respFile = path.join(a, `resp-${nn}.json`), asked = JSON.parse(fs.readFileSync(path.join(a, f), 'utf8')).symbols
      if (!fs.existsSync(respFile)) { lost += asked.length; console.log(`batch ${nn}: no answer saved`); continue }
      let rows
      try { rows = rowsOf(JSON.parse(fs.readFileSync(respFile, 'utf8')), asked) } catch (e) { lost += asked.length; console.log(`batch ${nn}: ${e.message}`); continue }
      got += Object.keys(rows).length; lost += asked.length - Object.keys(rows).length
      fs.writeFileSync(path.join(out, `${date}-${nn}.json`), JSON.stringify({ at: Date.now(), date, rows }))
    }
    console.log(`${got} quotes saved under ${out}, ${lost} not answered`)
    if (!got) process.exit(1)
  } else { console.error('usage: quotes.js plan <export dir> <columns.json> <work dir> | ingest <work dir> [date]'); process.exit(1) }
}
