// Fresh quotes for the site without spending TradingView's daily allowance (the owner, 2026-11-29: favourites first,
// the rest in stages, the whole site refreshed every 3 to 5 days). A run asks for the favourites and one quarter of
// the other stocks: about 7 calls of 50 stocks. What a run fetched is kept in the stocks page's database as new
// documents azq/<date>-<nn> (the page ignores them), so the next run's computation still has it.
//   node scripts/site/quotes.js plan <export dir> <columns.json> <work dir> [YYYY-MM-DD]   -> batch-NN.json to call
//   node scripts/site/quotes.js ingest <work dir> [YYYY-MM-DD]                             -> azq/<date>-NN.json to save
import fs from 'node:fs'
import path from 'node:path'

const STAGES = 4, BATCH = 50
const body = (f) => { const d = JSON.parse(fs.readFileSync(f, 'utf8')); return d.data ?? d }
const dayNo = (date) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 864e5)

/** The symbols to ask for on `date`: every favourite, then stage (day mod 4) of the rest, in batches of 50. */
export function planFor({ us = [], sa = [], fav = [] }, date) {
  const favs = [...new Set(fav)], rest = [...new Set([...us, ...sa])].filter((s) => !favs.includes(s)).sort()
  const stage = dayNo(date) % STAGES, today = rest.filter((_, i) => i % STAGES === stage)
  const all = [...favs, ...today], batches = []
  for (let i = 0; i < all.length; i += BATCH) batches.push(all.slice(i, i + BATCH))
  return { stage, favourites: favs.length, staged: today.length, batches }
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
    const date = d ?? today, plan = planFor({ us: body(path.join(a, 'lists/us.json')).symbols, sa: body(path.join(a, 'lists/sa.json')).symbols, fav: body(path.join(a, 'meta/favorites.json')).symbols }, date)
    const columns = JSON.parse(fs.readFileSync(b, 'utf8'))
    fs.mkdirSync(c, { recursive: true })
    plan.batches.forEach((symbols, i) => fs.writeFileSync(path.join(c, `batch-${String(i + 1).padStart(2, '0')}.json`), JSON.stringify({ symbols, columns })))
    console.log(`${date}: stage ${plan.stage + 1} of ${STAGES}; ${plan.favourites} favourites + ${plan.staged} others = ${plan.batches.length} calls`)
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
  } else { console.error('usage: quotes.js plan <export dir> <columns.json> <work dir> [date] | ingest <work dir> [date]'); process.exit(1) }
}
