// Runs the stocks page's own engine over an export of its database and dumps what it computed for every stock:
//   NODE_PATH=$(npm root -g) node scripts/site/compute.cjs <export dir> <out.json>
// The real page (pages/stocks.html) is loaded in headless Chromium with a read-only copy of the export as its
// database and with TradingView answering "quota spent", so it works from its saved quotes exactly as it does on a
// day the quota is gone. Nothing is re-implemented here: every number is the page's.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const root = path.join(__dirname, '../../')
const [dir, outFile] = process.argv.slice(2)
const COLUMNS = dir === '--columns' // print the quote columns the page asks TradingView for, and stop
if (!COLUMNS && (!dir || !outFile)) { console.error('usage: node scripts/site/compute.cjs <export dir> <out.json>'); process.exit(1) }

const store = {}
for (const coll of COLUMNS ? [] : fs.readdirSync(dir)) {
  const cdir = path.join(dir, coll)
  if (!fs.statSync(cdir).isDirectory()) continue
  for (const f of fs.readdirSync(cdir)) if (f.endsWith('.json')) { const d = JSON.parse(fs.readFileSync(path.join(cdir, f), 'utf8')); store[`${coll}/${f.slice(0, -5)}`] = d.data ?? d }
}
// Quotes fetched by earlier runs (scripts/site/quotes.js; documents azq/<date>-<nn>) go in as saved quotes, the newest
// one of a stock winning, exactly as if the page itself had saved them on that day.
{
  const best = {}
  for (const [k, d] of Object.entries(store)) if (k.startsWith('azq/')) for (const [sym, row] of Object.entries(d.rows ?? {})) if (row?.close > 0 && !(best[sym]?.at >= d.at)) best[sym] = { sym, at: d.at, row }
  for (const [k, d] of Object.entries(store)) if (k.startsWith('qsnap/')) for (const v of Object.values(d.rows ?? {})) if (v?.sym && best[v.sym] && !(best[v.sym].at > v.at)) delete best[v.sym]
  for (const k of Object.keys(store)) if (k.startsWith('azq/')) delete store[k]
  if (Object.keys(best).length) store['qsnap/azq'] = { rows: Object.fromEntries(Object.values(best).map((v) => [v.sym.replace(/[^A-Za-z0-9_-]/g, '_'), v])) }
}
let html = fs.readFileSync(root + 'pages/stocks.html', 'utf8')
const HOOK = '  async function boot() {'
if (html.split(HOOK).length !== 2) throw new Error('the page changed: boot() not found exactly once')
html = html.replace(HOOK, () => '  window.__az = { state, compute, weakFair, preProfit, peNow, closesN, COLS }\n' + HOOK)

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage()
  const logs = []
  page.on('pageerror', (e) => logs.push(`PAGEERROR: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text().slice(0, 300)) })
  await page.addInitScript({ content: `window.__STORE = ${JSON.stringify(store)}` })
  await page.addInitScript(() => {
    const store = window.__STORE
    const snapOf = (p) => ({ id: p.split('/').pop(), exists: !!store[p], data: () => store[p] })
    const query = (coll, after = null, lim = 1000) => ({
      onSnapshot: (next) => { setTimeout(async () => next(await query(coll, after, lim).get()), 10); return () => {} },
      orderBy: () => query(coll, after, lim), limit: (n) => query(coll, after, n), where: (f, op, v) => query(coll, v, lim),
      get: async () => { const docs = Object.keys(store).filter((k) => k.startsWith(coll + '/')).map(snapOf).filter((d) => !after || (d.data().sym ?? d.id) > after).sort((a, b) => ((a.data().sym ?? a.id) < (b.data().sym ?? b.id) ? -1 : 1)).slice(0, lim); return { docs, size: docs.length } },
    })
    const doc = (p) => ({ get: async () => snapOf(p), set: async () => {}, update: async () => {}, onSnapshot: (next) => { setTimeout(() => next(snapOf(p)), 10); return () => {} } }) // read-only
    const db = { doc, collection: (c) => query(c) }
    const mcp = { callTool: async () => { throw { code: 'tool_error', message: 'TOOL_QUOTA_EXCEEDED' } } }
    window.claude = { use: async (n) => (n === 'db' ? db : n === 'mcp' ? mcp : null) }
  })
  const file = path.join(require('os').tmpdir(), `azizvalue-compute-${process.pid}.html`)
  fs.writeFileSync(file, `<!doctype html><html><head><meta charset="utf8"></head><body>${html}</body></html>`)
  await page.goto('file://' + file)
  fs.rmSync(file)
  if (COLUMNS) { await page.waitForFunction(() => window.__az); const cols = await page.evaluate(() => window.__az.COLS); await browser.close(); if (!(cols.length > 40 && cols.includes('close'))) throw new Error('the page gave no column list'); process.stdout.write(JSON.stringify(cols)); return }
  await page.waitForFunction(() => window.__az && Object.keys(window.__az.state.cache).length > 0 && window.__az.state.lists.us.length > 0, null, { timeout: 60000 }).catch(async () => {
    console.error('the page did not load its saved data:', JSON.stringify(await page.evaluate(() => ({ az: !!window.__az, cache: window.__az ? Object.keys(window.__az.state.cache).length : null, us: window.__az?.state.lists.us.length, notice: document.getElementById('notice')?.textContent }))), logs.slice(0, 5))
    process.exit(1)
  })
  await page.waitForTimeout(4000) // the saved lists, quotes and histories settle
  const out = await page.evaluate(() => {
    const { state, compute, weakFair, preProfit, peNow, closesN } = window.__az
    const syms = [...new Set([...state.lists.us, ...state.lists.sa, ...state.lists.fav])]
    const fav = new Set(state.lists.fav)
    const fin = (x) => (Number.isFinite(x) ? x : null)
    const stocks = []
    for (const sym of syms) {
      const sn = state.snap[sym]
      if (!state.quotes[sym] && sn?.row) state.quotes[sym] = { ...sn.row, __at: sn.at }
      let err = null
      try { compute(sym) } catch (e) { err = String(e?.message ?? e) }
      const q = state.quotes[sym], f = state.fair[sym], s = state.scores[sym]
      const known = s?.known ?? [], f0 = s?.f0 ?? known[known.length - 1] ?? null
      const eps5 = known.map((k) => k.eps).filter((x) => x != null).slice(-5)
      stocks.push({ sym, fav: fav.has(sym), market: sym.startsWith('TADAWUL:') ? 'sa' : 'us', quoteAt: q?.__at ?? null, error: err ?? state.errors[sym] ?? null, hasFin: !!state.cache[sym]?.fin, fyEnd: fin(state.cache[sym]?.fyEnd), noFin: !!state.cache[sym]?.missing,
        q: q ? Object.fromEntries(['description', 'close', 'change', 'currency', 'sector', 'industry', 'market_cap_basic', 'price_earnings_ttm', 'non_gaap_price_to_earnings_per_share_forecast_next_fy', 'price_sales_current', 'price_book_fq', 'enterprise_value_ebitda_ttm', 'price_free_cash_flow_ttm', 'return_on_equity', 'return_on_invested_capital_fy', 'gross_margin', 'debt_to_equity', 'net_debt_fq', 'total_revenue_ttm', 'net_income_ttm', 'free_cash_flow_ttm', 'earnings_per_share_diluted_ttm', 'price_52_week_high', 'price_52_week_low', 'dividends_yield', 'beta_5_year', 'price_target_1y', 'earnings_release_next_date', 'total_shares_outstanding', 'earnings_per_share_forecast_next_fy', 'revenue_forecast_next_fy', 'oper_income_ttm', 'dividend_payout_ratio_ttm', 'cash_n_short_term_invest_fq', 'total_debt_fq', 'cash_f_operating_activities_ttm'].map((k) => [k, q[k] ?? null])) : null,
        peNow: q ? fin(peNow(sym)) : null, months: closesN(sym), preProfit: q ? preProfit(sym) : null,
        fair: f ? { values: f.values, weights: f.weights, profile: f.profile, blend: fin(f.fair), dropped: f.dropped ?? [], capped: f.capped ?? [], coverage: fin(f.coverage), reit: !!f.reit, weak: weakFair(sym) } : null,
        in: f0 ? { eps: fin(f0.eps), rev: fin(f0.rev), ebitda: fin(f0.ebitda), fcf: fin(f0.fcf), epsNorm: eps5.length ? eps5.reduce((a, b) => a + b, 0) / eps5.length : null, g: fin(s?.detail?.epsG ?? s?.detail?.revG), shares: fin(f0.shares) } : null,
        // for the models built outside the page (scripts/site/models.js): every saved fiscal year, the monthly closes, the revenue DCF
        hist: known.map((k) => ({ y: k.year, fcf: fin(k.fcf), gp: fin(k.gp), shares: fin(k.shares), eps: fin(k.eps), rev: fin(k.rev), ni: fin(k.ni) })), px: state.cache[sym]?.px?.t ? { t: state.cache[sym].px.t, c: state.cache[sym].px.c } : null,
        rdcf: state.rdcf[sym] ? { v: fin(state.rdcf[sym].value), why: state.rdcf[sym].why ?? null, m: fin(state.rdcf[sym].m), G: fin(state.rdcf[sym].G) } : null,
        score: fin(s?.total), years: known.slice(-6).map((k) => ({ y: k.year, rev: fin(k.rev), ni: fin(k.ni), eps: fin(k.eps), fcf: fin(k.fcf) })) })
    }
    return { stocks, lists: { us: state.lists.us.length, sa: state.lists.sa.length, fav: state.lists.fav.length } }
  })
  await browser.close()
  // the month each former blank-cheque company began trading as itself (scripts/site/listing.js; document meta/azlisted)
  for (const s of out.stocks) s.listed = store['meta/azlisted']?.map?.[s.sym] ?? null
  // fiscal years older than the 16 the page keeps (documents azdeep/<date>; scripts/site/zones.js fullHist), newest document last
  const deep = {}
  for (const k of Object.keys(store).filter((x) => x.startsWith('azdeep/')).sort()) Object.assign(deep, store[k].rows ?? {})
  for (const s of out.stocks) s.deep = deep[s.sym] ?? null
  // what each heavy-debt company filed with the SEC (documents azdebt/b00 … b31; scripts/site/debt.js)
  const debt = {}
  for (const k of Object.keys(store).filter((x) => x.startsWith('azdebt/'))) Object.assign(debt, store[k].rows ?? {})
  for (const s of out.stocks) s.debtFacts = debt[s.sym] ?? null
  if (logs.length) { console.error(logs.slice(0, 5).join('\n')); process.exit(1) }
  fs.writeFileSync(outFile, JSON.stringify({ computedAt: new Date().toISOString(), ...out }))
  const withFair = out.stocks.filter((s) => s.fair?.values && Object.values(s.fair.values).some((v) => v > 0)).length
  console.log(`${out.stocks.length} stocks (us ${out.lists.us}, sa ${out.lists.sa}, favourites ${out.lists.fav}); with at least one model value: ${withFair}; without a quote: ${out.stocks.filter((s) => !s.q).length}`)
})()
