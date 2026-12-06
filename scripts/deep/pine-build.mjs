// Plan A1/A7: the document azdeep/<date> ({ rows: { SYM: { "<fiscal year>": [sales, net income, EPS, free cash flow] } } },
// read by compute.cjs as s.deep and by zones.js fullHist) from Pine request.financial("FY") runs (gen.mjs output saved as
// callN.json) and the SEC statements.
// Rules (written 2026-12-06 before the document was built; R3's absolute EPS margin is POST-HOC, added after seeing
// NVDA's 2008-2009, where a split-adjusted EPS of -0.0012 against -0.0011 is a cents rounding, not a basis change):
//   R1 SEC wins: a fiscal year the SEC statements hold is taken from them (shadow.js cell(), the page's own basis);
//      Pine fills only the years before the SEC's first fiscal year, from 2006 on.
//   R2 a Pine year is matched to an SEC year by its period end (within 45 days); years before the SEC's first take the
//      same label offset (a January year end is labelled as the SEC labels it).
//   R3 a stock is kept only if, in every year both hold up to and including the page's first saved year (hist[0]),
//      Pine and SEC agree on revenue within 2% and on diluted EPS within 2% or 0.0005 (split-adjusted). Otherwise it is
//      left out with the reason; nothing is stored for it.
//   R4 the page's first saved year is stored as saved (computed.json hist[0]) so fullHist's own 2% check runs on it.
//   R5 (plan A7, written 2026-12-06 before the A7 build; the site's standing rule, no history before a company's own
//      listing) a Pine year whose period ends before the listing is not stored. The listing is the latest of: the period
//      of the first 10-K (the SEC file's `listed`) when it is 2009 or later (load-statements.js firstTenK stops paging
//      back at the first 10-K it finds before 2009, so an earlier date is a bound, not the first one), the month a blank-cheque company began trading as itself
//      (meta/azlisted, computed.json `listed.from`), and the first monthly price bar when it is not the start of the saved
//      window (2005-12 or 2006-01: full history; 2020-11: the 72-month window). The A7 list (A1's 26 favourites aside)
//      also leaves out, before any call, a stock whose first SEC fiscal year ends within 45 days of its listing.
//   R6 (POST-HOC 2026-12-06, A7, after seeing one stock's Pine years 2006-2008 belong to an older company of the same
//      ticker, then nothing until 2018) only the unbroken run of fiscal years back from the first saved year is stored;
//      years beyond a gap are dropped (the same rule as scripts/lib/sec-years.js Y3).
//   R7 (POST-HOC 2026-12-06, after the C1 outside check: the SEC loader had read 10-Q trailing-twelve-month figures as
//      fiscal years, and one stock's "2008" here was a trailing twelve months with no EPS) an SEC year is taken
//      only from the column whose period end matches a Pine fiscal year's (R2, within 45 days), never by its label alone.
//      A 12-month column ending on any other day (a quarter's trailing twelve months, or a fact filed with a stray date)
//      never reaches the document; it can only take years away (Pine still fills only before the SEC's first column, as
//      before, so a stray early column leaves a gap, R6), never add any. A year Pine has no bar for is not taken from the
//      SEC either (a gap).
// node scripts/deep/pine-build.mjs <computed.json> <SEC out>/stocks <out>/azdeep/<date>.json callN.json...
// callN.json: { years: [2006, 2025], fields: [r, n, e, f, m], syms: [...], plots: the run's values.plots } (format columns,
// return_bars 21: the last 20 bars carry fiscal years 2006-2025, one bar each)
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { cell, debtFree } from '../site/shadow.js'
const WINDOW = ['2005-12', '2006-01', '2020-11']
// R5: the listing date (YYYY-MM-DD) or null
export function listing(s, sec) {
  const px0 = s?.px?.t?.[0] ? new Date(s.px.t[0] * 1000).toISOString().slice(0, 7) : null
  return [sec?.listed >= '2009-01-01' && sec.listed, s?.listed?.from && `${s.listed.from}-01`, px0 && !WINDOW.includes(px0) && `${px0}-01`].filter(Boolean).sort().at(-1) ?? null
}
const off = (a, b, abs = 0) => a != null && b != null && Math.abs(a - b) > Math.max(0.02 * Math.max(Math.abs(a), Math.abs(b)), abs)

/** One stock: `s` its computed.json record, `sec` its SEC statements file, `p` its Pine years { year: { m, v: [r, n, e, f] } }.
 *  Returns { row } (the document's { year: [sales, net income, EPS, FCF] }) or { why }, and `line` for the report. */
export function derive(sym, s, sec, p) {
  const h0 = s?.hist?.[0]
  if (!h0 || !sec?.fin) return { why: `${sym}: left out, no saved years or no SEC file` }
  const fin = sec.fin, free = debtFree(sec), lst = listing(s, sec)
  const near = (y) => fin.ends.findIndex((e, k) => /^\d{4}$/.test(fin.labels[k]) && Math.abs(Date.parse(e) - Date.UTC(y, p[y].m, 0)) < 45 * 864e5)
  const ys = Object.keys(p).map(Number), first = ys.find((y) => near(y) >= 0)
  if (first == null) return { why: `${sym}: left out, no Pine year matches an SEC year` }
  const L0 = +fin.labels[near(first)], label = (y) => L0 - (first - y)
  const secRow = (k) => ['revenue', 'net_income', 'eps', 'fcf'].map((x) => cell(x, fin.series, k, free).value)
  const bad = [], seen = []
  for (const y of ys) {
    const k = near(y), L = label(y)
    if (k < 0 || L > h0.y) continue
    const sv = secRow(k)
    seen.push(L)
    if (off(p[y].v[0], sv[0])) bad.push(`${L} revenue ${p[y].v[0]} vs SEC ${sv[0]}`)
    if (off(p[y].v[2], sv[2], 0.0005)) bad.push(`${L} EPS ${p[y].v[2]} vs SEC ${sv[2]}`)
  }
  if (bad.length) return { why: `${sym}: left out (R3), ${bad.join('; ')}` }
  const out = {}, secFirst = Math.min(L0, ...fin.labels.filter((l) => /^\d{4}$/.test(l)).map(Number))
  for (const y of ys) {
    const L = label(y), k = near(y)
    if (k >= 0 && L >= secFirst && L < h0.y) out[L] = secRow(k) // R1 + R7
    else if (L >= 2006 && L < secFirst && L < h0.y && !(lst && Date.UTC(y, p[y].m, 0) < Date.parse(lst))) out[L] = p[y].v
  }
  out[h0.y] = [h0.rev, h0.ni, h0.eps, h0.fcf]
  for (let y = h0.y - 1, gap = false; y >= 2000; y -= 1) { if (!(y in out)) gap = true; else if (gap) delete out[y] }
  if (!Object.keys(out).some((y) => +y < h0.y)) return { why: `${sym}: nothing older to store (R5: listed ${lst})` }
  const ks = Object.keys(out).map(Number)
  return { row: out, line: `${sym}: kept ${Math.min(...ks)}-${h0.y - 1} (Pine ${ks.filter((y) => y < secFirst).join(',') || 'none'}; SEC ${ks.filter((y) => y >= secFirst && y < h0.y).join(',') || 'none'}) + ${h0.y} as saved; R3 checked ${seen.sort().join(',') || 'NO shared year'}` }
}

// the Pine years of symbol i of a call file
export function pineYears(call, i) {
  const F = call.fields, col = (k) => call.plots[`plot_${i * F.length + F.indexOf(k)}`], p = {}
  col('r').forEach((_, j) => { const y = call.years[0] + j; if (col('m')[j] != null) p[y] = { m: col('m')[j], v: ['r', 'n', 'e', 'f'].map((k) => col(k)[j] ?? null) } })
  return p
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [computed, secDir, outFile, ...calls] = process.argv.slice(2)
  const stocks = Object.fromEntries(JSON.parse(fs.readFileSync(computed, 'utf8')).stocks.map((s) => [s.sym, s]))
  const rows = {}, report = []
  for (const f of calls) {
    const call = JSON.parse(fs.readFileSync(f, 'utf8'))
    call.syms.forEach((sym, i) => {
      const secF = `${secDir}/${sym.replace(':', '_')}.json`
      const r = derive(sym, stocks[sym], fs.existsSync(secF) ? JSON.parse(fs.readFileSync(secF, 'utf8')) : null, pineYears(call, i))
      if (r.row) rows[sym] = r.row
      report.push(r.line ?? r.why)
    })
  }
  fs.writeFileSync(outFile, JSON.stringify({ rows, source: 'TradingView Pine request.financial FY (years before the SEC data) and SEC statements; built by scripts/deep/pine-build.mjs, plan A1', at: new Date().toISOString().slice(0, 10) }))
  console.log(report.join('\n'))
  console.log(`${Object.keys(rows).length} stocks kept`)
}
