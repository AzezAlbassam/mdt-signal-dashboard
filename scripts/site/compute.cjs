// Runs the stocks page's own engine over an export of its database and dumps what it computed for every stock:
//   NODE_PATH=$(npm root -g) node scripts/site/compute.cjs --statements <SEC out dir | none> <export dir> <out.json>
// The real page (pages/stocks.html) is loaded in headless Chromium with a read-only copy of the export as its
// database and with TradingView answering "quota spent", so it works from its saved quotes exactly as it does on a
// day the quota is gone. Nothing is re-implemented here: every number is the page's.
//   NODE_PATH=$(npm root -g) node scripts/site/compute.cjs --shariah-check <export dir> <snapshot.json>
// The acceptance test of the Shariah screen on the site: the stocks page is used by hand (every stock's row clicked open,
// its verdict read off the screen, a number of shares typed into its calculator; every fund's card the same way), then
// the site's page is opened on the snapshot and used the same way, and the two must agree for every stock and fund.
// Statements (2026-12-01, the switch; it was a shadow mode for the comparison before it): `--statements <SEC out dir>` is
// the site's DEFAULT: the 10-K/10-Q filers' statements and the quote's twelve-month figures come from the SEC files of
// scripts/sec/load-statements.js instead of TradingView's saves (scripts/site/shadow.js has the rules); foreign filers
// (20-F/40-F/6-K) and Saudi stocks keep TradingView's saved statements; everything else is the same. Each stock says
// which source it was computed on (`statements`) and, on the SEC, what the site says about it (`sec`: shadow.js secInfo).
// `--statements none` is the way back to TradingView's saved statements for every stock. A build without the flag
// stops: the source is always said, never assumed.
// POST-HOC 2026-12-01 (month bars): before the quotes are laid, each stock's saved monthly closes get the months that
// ended since they were saved, from the daily quotes' last session of each month (quotes.js fillMonths, rules in its
// header): the saved series ended in October for 620 of 704 US stocks, so the growth and risk lines, the dividend panel
// and momentum refused them as more than a month behind their 1 December quote. The database is not written here
// (quotes.js `months` writes the same bars back). POST-HOC 2026-12-01b: a bar saved while its month was forming is
// replaced by the month's last close (77 stocks' November bars, saved 3-14 Nov; quotes.js header).
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const root = path.join(__dirname, '../../')
const argv = process.argv.slice(2), si = argv.indexOf('--statements')
const STATEMENTS = si >= 0 ? argv.splice(si, 2)[1] : null
const CHECK = argv[0] === '--shariah-check'
const [dir, outFile] = argv.slice(CHECK ? 1 : 0) // in the check, the second path is the snapshot to compare
const COLUMNS = dir === '--columns' // print the quote columns the page asks TradingView for, and stop
if (!COLUMNS && (!dir || !outFile || (!CHECK && !STATEMENTS))) { console.error('usage: node scripts/site/compute.cjs --statements <SEC out dir | none> <export dir> <out.json>\n       node scripts/site/compute.cjs [--statements <SEC out dir | none>] --shariah-check <export dir> <snapshot.json>'); process.exit(1) }

const store = {}
for (const coll of COLUMNS ? [] : fs.readdirSync(dir)) {
  const cdir = path.join(dir, coll)
  if (!fs.statSync(cdir).isDirectory()) continue
  for (const f of fs.readdirSync(cdir)) if (f.endsWith('.json')) { const d = JSON.parse(fs.readFileSync(path.join(cdir, f), 'utf8')); store[`${coll}/${f.slice(0, -5)}`] = d.data ?? d }
}
// R10 (scripts/site/delisted.js carryMoves): a stock that moved exchanges is read from its old symbol's saves until it has its own
{ const carried = require('./delisted.js').carryMoves(store, require('./snapshot.js').dbBucketOf); if (carried.length) console.error(`moved, read from the old symbol's saves: ${carried.join(', ')}`) }
// Quotes fetched by scripts/site/quotes.js (documents azq/...) go in as saved quotes, laid over the stock's newest saved
// quote when newer, exactly as if the page itself had saved them on that day (quotes.js layQuotes; A6, 2026-12-01).
// the newest US session's closes, before layQuotes folds them in: the Market page's share of the S&P 500's gain (contrib.js C4)
const US_CLOSE = (() => { const k = Object.keys(store).filter((x) => /^azq\/\d{4}-\d\d-\d\d-us$/.test(x)).sort().at(-1); return k ? { date: store[k].date, rows: Object.fromEntries(Object.entries(store[k].rows ?? {}).filter(([, r]) => r?.close > 0).map(([sym, r]) => [sym, r.close])) } : null })()
{ const m = require('./quotes.js').fillMonths(store), n = Object.keys(m.added).length // POST-HOC 2026-12-01, header
  console.error(`monthly closes: ${n} stocks got their finished months from the daily quotes; ${m.replaced.length} bars saved while their month was forming replaced by its last close; ${m.differ.length} bars saved after that close differ from it by over 0.5% (kept); ${m.gap.length} series end too early to extend; ${m.basis.length} left for a split since`) }
require('./quotes.js').layQuotes(store)
// the SEC statements in place of TradingView's (scripts/site/shadow.js); `none`: TradingView's saved statements throughout
const SHADOW = STATEMENTS && STATEMENTS !== 'none' ? require('./shadow.js').applyStatements(store, STATEMENTS) : null
if (SHADOW) console.error(`statements: SEC for ${SHADOW.syms.length} stocks (${STATEMENTS}), TradingView's saves for the rest`)
// POST-HOC 2026-12-06 (quotes.js header "split basis"): a saved quote still on the basis before a split of the SEC ledger
if (SHADOW) { const r = require('./quotes.js').splitBasis(store, SHADOW.basis); console.error(`split basis: ${r.length} saved quotes put on today's basis${r.length ? ` (${r.map((x) => `${x.sym} x${+x.f.toFixed(4)}${x.prices !== 1 ? ', its close too' : ''}`).join('; ')})` : ''}`) }
else if (STATEMENTS === 'none') console.error("statements: TradingView's saves for every stock (--statements none)")
// POST-HOC 2026-12-06 (quotes.js newerCount, the C1 outside check): a foreign filer's count printed in its latest 6-K, when newer than the quote's
if (SHADOW) { const r = require('./quotes.js').newerCount(store, SHADOW.counts); console.error(`newer share counts: ${r.length} saved quotes take the count their filings print, ${r.filter((x) => Math.abs(x.now / x.was - 1) > 0.01).length} of them over 1% from TradingView's`) }
const OVERLAY = SHADOW ? require('./shadow.js').overlayQuote.toString() : null
let html = fs.readFileSync(root + 'pages/stocks.html', 'utf8')
const HOOK = '  async function boot() {'
if (html.split(HOOK).length !== 2) throw new Error('the page changed: boot() not found exactly once')
// (the Shariah block's own functions too: nothing of the screen is computed outside the page)
html = html.replace(HOOK, () => '  window.__az = { state, compute, putQuote, weakFair, preProfit, peNow, closesN, COLS, SHARIAH, FUNDS, activityRuling, shIn, shJudge, shBlock, shChip, fundCard, fundOld, wd, renderFunds }\n' + HOOK)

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
  if (CHECK) { const bad = await shariahCheck(browser, page); await browser.close(); process.exit(bad ? 1 : 0) }
  // rule H's change months (document azchange/rows, scripts/site/change.js): { sym: 'YYYY-MM' or null (all cut) }
  const CHANGE = store['azchange/rows']?.rows ?? {}
  const CUT = Object.fromEntries(Object.entries(CHANGE).filter(([, r]) => r.change).map(([k, r]) => [k, [r.change.from ?? null, !!r.change.years]]))
  const out = await page.evaluate(([CUT, TTM, OVERLAY]) => {
    const overlay = OVERLAY ? new Function(`return ${OVERLAY}`)() : null // shadow mode only
    const { state, compute, putQuote, weakFair, preProfit, peNow, closesN, SHARIAH, FUNDS, activityRuling, shIn, shJudge, shBlock, shChip, fundCard, fundOld, wd, renderFunds } = window.__az
    // ---- the Shariah screen, exactly as the page shows it. Each stock's block is the page's own shBlock(sym), drawn here
    // and read back: the verdict word, the sentence of reasons, the four readings (name, limit, the page's own mark, the
    // value, the line of figures), what the calculator multiplies by (the input's data-pps and data-floor), the line of
    // dates and flags, and the notes. shJudge(sym) gives the same result as numbers. Nothing is decided here.
    const txt = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : null)
    const draw = (html) => { const el = document.createElement('div'); el.innerHTML = html; return el }
    const jsonable = (x) => JSON.parse(JSON.stringify(x ?? null)) // Infinity and NaN become null, as JSON has it
    const ROWS = ['act', 'debt', 'int', 'pur']
    function shOf(sym) {
      const html = shBlock(sym)
      if (!html) return null // the page shows no Shariah block for this stock
      const el = draw(html), r = shIn(sym), j = r?.period ? shJudge(sym) : null, inp = el.querySelector('input[data-shq]'), items = [...el.querySelectorAll('.shi')]
      if (items.length !== 0 && items.length !== ROWS.length) throw new Error(`the Shariah block of ${sym} has ${items.length} readings: the page changed`)
      const state = txt(el.querySelector('.shs'))
      if (j && j.state !== state) throw new Error(`${sym}: the block shows ${state}, shJudge says ${j.state}`)
      const chip = txt(draw(shChip(sym)).querySelector('.shc'))
      return { state, why: txt(el.querySelector('.shv > span') ?? el.querySelector('.part > p')), chip,
        rows: items.map((it, i) => { const k = it.querySelector('.shk'), lim = k.querySelector('small'), x = it.querySelector('.shx'), m = x.querySelector('span.hi, span.lo, span.dim'), name = k.cloneNode(true); name.querySelector('small')?.remove()
          return { id: ROWS[i], k: txt(name), lim: txt(lim), mark: txt(m), cls: m ? m.className : null, v: txt(x.querySelector('b.n')), x: txt(x), det: txt(it.querySelector('.shd')) } }),
        calc: inp ? { pps: Number(inp.dataset.pps), floor: inp.dataset.floor === '1' } : null,
        sell: txt(el.querySelector('.shv + p.dim')), dates: txt(el.querySelector('.shq + p.dim, .shl + p.dim')), notes: [...el.querySelectorAll('.shmore p')].map(txt),
        period: r?.period ?? null, list: sym.startsWith('TADAWUL:') ? SHARIAH?.saudi?.period ?? null : null, newerFiling: r?.newerFiling ?? null, activityName: r?.sicDescription ?? null, activityRuling: r && SHARIAH?.sic ? activityRuling(r, SHARIAH.sic) : null, // plan N1
        judge: j ? jsonable({ failed: j.failed, missing: j.missing, activity: j.activity, numbers: j.numbers, debtRange: j.debtRange ?? null, bound: j.bound ?? null, band: j.band ?? null, avgClose: j.avgClose ?? null, days: j.days ?? null, avgSrc: j.avgSrc ?? null, debtUpper: !!j.debtUpper }) : null }
    }
    // ---- the funds, the same way: each fund's card is the page's own fundCard(f), opened; the funds the method does not
    // apply to are read from the page's own funds view.
    function fundsOf() {
      if (!FUNDS) return null
      const rowsOf = (t) => (t ? [...t.querySelectorAll('tbody tr')].map((tr) => ({ t: txt(tr.querySelector('th b.n')), n: txt(tr.querySelector('th small.dim')), why: txt(tr.querySelector('.fwhy')), w: txt(tr.children[1]), s: txt(tr.children[2]) })) : [])
      const list = []
      for (const f of FUNDS.funds.filter((x) => x.rows)) {
        state.fundOpen = f.sym; state.fundAll[f.sym] = false
        const el = draw(fundCard(f)), head = [...el.querySelectorAll('.fhead > span')].map(txt), inp = el.querySelector('input[data-fq]'), h4 = [...el.querySelectorAll('h4')], tables = [...el.querySelectorAll('table.ftbl')]
        const unk = el.querySelector('details'), top = tables.at(-1), bad = h4.length === 2 ? tables[0] : null // "غير جائز (n)" comes first when there is one; "أكبر المكونات" is always last
        if (h4.length < 1 || h4.length > 2 || head.length !== 3) throw new Error(`the card of the fund ${f.sym} is not laid out as expected: the page changed`)
        list.push({ sym: f.sym, state: head[0], old: fundOld(f), as_of: f.as_of, filed: f.filed, n: f.rows.filter((x) => x.k !== 'collateral').length,
          badWeight: f.badWeight, unknownWeight: f.unknownWeight, wd: wd(f), collateralWeight: f.collateralWeight, purificationPct: f.purificationPct, purificationCoveredWeight: f.purificationCoveredWeight,
          head: { weights: head[1], pur: head[2], date: txt(el.querySelector('.fhead > small')) }, why: txt(el.querySelector('.fcard > p')),
          calc: inp ? { p: Number(inp.dataset.p), floor: inp.dataset.floor === '1' } : null, notes: [...el.querySelectorAll('.fcard > p.dim')].map(txt),
          bad: rowsOf(bad), unknown: unk ? { n: rowsOf(unk.querySelector('table')).length, title: txt(unk.querySelector('summary')) } : null, top: rowsOf(top) })
      }
      state.fundOpen = null
      renderFunds()
      const none = [...document.querySelectorAll('#fundsView .fnone li')].map((li) => { const b = li.querySelector('b'); return { sym: txt(b), why: txt(li).slice(txt(b).length).replace(/^\s*·\s*/, '') } })
      const said = [...document.querySelectorAll('#fundsView > p, #fundsView > .shmore p')].map(txt)
      if (list.length + none.length !== FUNDS.funds.length) throw new Error('the funds view does not list every fund: the page changed')
      return { built: FUNDS.built, maxAgeDays: FUNDS.maxAgeDays, intro: said[0] ?? null, notes: said.slice(1), list, none }
    }
    const syms = [...new Set([...state.lists.us, ...state.lists.sa, ...state.lists.fav])]
    const fav = new Set(state.lists.fav)
    const fin = (x) => (Number.isFinite(x) ? x : null)
    const stocks = []
    function core(sym, err) {
      const q = state.quotes[sym], f = state.fair[sym], s = state.scores[sym]
      const known = s?.known ?? [], f0 = s?.f0 ?? known[known.length - 1] ?? null
      const eps5 = known.map((k) => k.eps).filter((x) => x != null).slice(-5)
      return { sym, fav: fav.has(sym), market: sym.startsWith('TADAWUL:') ? 'sa' : 'us', quoteAt: q?.__at ?? null, error: err ?? state.errors[sym] ?? null, hasFin: !!state.cache[sym]?.fin, fyEnd: fin(state.cache[sym]?.fyEnd), noFin: !!state.cache[sym]?.missing,
        q: q ? Object.fromEntries(['description', 'close', 'change', 'currency', 'sector', 'industry', 'market_cap_basic', 'price_earnings_ttm', 'non_gaap_price_to_earnings_per_share_forecast_next_fy', 'price_sales_current', 'price_book_fq', 'enterprise_value_ebitda_ttm', 'price_free_cash_flow_ttm', 'return_on_equity', 'return_on_invested_capital_fy', 'gross_margin', 'debt_to_equity', 'net_debt_fq', 'total_revenue_ttm', 'net_income_ttm', 'free_cash_flow_ttm', 'earnings_per_share_diluted_ttm', 'price_52_week_high', 'price_52_week_low', 'dividends_yield', 'beta_5_year', 'price_target_1y', 'earnings_release_next_date', 'earnings_release_date', 'total_shares_outstanding', 'earnings_per_share_forecast_next_fy', 'revenue_forecast_next_fy', 'oper_income_ttm', 'dividend_payout_ratio_ttm', 'cash_n_short_term_invest_fq', 'total_debt_fq', 'cash_f_operating_activities_ttm'].map((k) => [k, q[k] ?? null])) : null,
        peNow: q ? fin(peNow(sym)) : null, months: closesN(sym), preProfit: q ? preProfit(sym) : null,
        fair: f ? { values: f.values, weights: f.weights, profile: f.profile, blend: fin(f.fair), dropped: f.dropped ?? [], capped: f.capped ?? [], coverage: fin(f.coverage), reit: !!f.reit, weak: weakFair(sym) } : null,
        in: f0 ? { eps: fin(f0.eps), rev: fin(f0.rev), ebitda: fin(f0.ebitda), fcf: fin(f0.fcf), epsNorm: eps5.length ? eps5.reduce((a, b) => a + b, 0) / eps5.length : null, g: fin(s?.detail?.epsG ?? s?.detail?.revG), shares: fin(f0.shares) } : null,
        // for the models built outside the page (scripts/site/models.js): every saved fiscal year, the monthly closes, the revenue DCF
        hist: known.map((k) => ({ y: k.year, fcf: fin(k.fcf), gp: fin(k.gp), shares: fin(k.shares), eps: fin(k.eps), rev: fin(k.rev), ni: fin(k.ni) })), px: state.cache[sym]?.px?.t ? { t: state.cache[sym].px.t, c: state.cache[sym].px.c } : null,
        rdcf: state.rdcf[sym] ? { v: fin(state.rdcf[sym].value), why: state.rdcf[sym].why ?? null, m: fin(state.rdcf[sym].m), G: fin(state.rdcf[sym].G) } : null,
        score: fin(s?.total), years: known.slice(-6).map((k) => ({ y: k.year, rev: fin(k.rev), ni: fin(k.ni), eps: fin(k.eps), fcf: fin(k.fcf) })) }
    }
    // POST-HOC 2026-12-01 (the independent code review of that day, finding 4): the page's engine reads the clock (the
    // month today's close is placed in, the fiscal years usable now, the sales DCF), so the same data built on another day
    // gave other values. It is run here at the newest saved quote's time (`asOf`, written to the output and used by
    // snapshot.js for the site's own models). The Shariah screen keeps the real clock, as the page shows it.
    const asOf = Math.max(0, ...syms.map((s) => state.quotes[s]?.__at ?? state.snap[s]?.at ?? 0)) || null
    const atQuote = (fn) => { if (!asOf) return fn(); const real = Date.now; Date.now = () => asOf; try { return fn() } finally { Date.now = real } }
    for (const sym of syms) {
      const sn = state.snap[sym]
      if (!state.quotes[sym] && sn?.row) putQuote(sym, sn.row, sn.at) // the page's own entry point (freshQuote)
      if (overlay && TTM[sym] && state.quotes[sym]) state.quotes[sym] = overlay(state.quotes[sym], TTM[sym]) // shadow mode: the SEC's twelve months
      let err = null
      try { atQuote(() => compute(sym)) } catch (e) { err = String(e?.message ?? e) }
      stocks.push({ ...atQuote(() => core(sym, err)), shariah: shOf(sym) })
    }
    // Rule H (scripts/site/change.js): a stock whose present business began after its first saved month is computed
    // again by the page's own engine on its saved data from that month on (prices, fiscal years and quarters ending
    // before it taken out); its Shariah result stays the one above (the screen reads the quarter, not the history).
    const at = (t) => new Date(t * 1000).toISOString().slice(0, 7)
    for (const [sym, [from, years]] of Object.entries(CUT)) { // years: a listing (rule a): its fiscal years are its own, only months are cut
      const d = state.cache[sym], rec = stocks.find((x) => x.sym === sym)
      if (!d || !rec || !state.quotes[sym]) continue
      const t0 = from ? Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, 1) / 1000 : Infinity, qs = state.quarters[sym]
      const fyEnd = d.fyEnd ?? state.quotes[sym].fiscal_period_end_fy, ys = (d.fin?.labels ?? []).map(Number).filter(Number.isInteger), lastY = Math.max(...ys)
      const keepF = (d.fin?.labels ?? []).map((l, i) => (Number.isInteger(+l) && Number.isFinite(fyEnd) && fyEnd - (lastY - +l) * 365.25 * 86400 >= t0 ? i : -1)).filter((i) => i >= 0)
      const sel = (h, keep) => ({ ...h, labels: keep.map((i) => h.labels[i]), series: Object.fromEntries(Object.entries(h.series).map(([k, a]) => [k, keep.map((i) => a[i])])) })
      const keepQ = (qs?.fq?.labels ?? []).map((l, i) => { const [qq, yy] = l.split(' '); return Date.UTC(+yy, 3 * +qq.slice(1), 0) / 1000 >= t0 ? i : -1 }).filter((i) => i >= 0)
      const pxI = (d.px?.t ?? []).map((t, i) => (at(t) >= (from ?? '9999') ? i : -1)).filter((i) => i >= 0)
      state.cache[sym] = { ...d, fin: years ? d.fin : keepF.length ? sel(d.fin, keepF) : null, px: d.px ? { ...d.px, t: pxI.map((i) => d.px.t[i]), c: pxI.map((i) => d.px.c[i]) } : d.px }
      if (qs?.fq && !years) state.quarters[sym] = { ...qs, fq: keepQ.length ? sel(qs.fq, keepQ) : null }
      for (const k of ['fair', 'scores', 'rdcf', 'errors', 'exp', 'proj']) delete state[k][sym]
      let err = null
      try { atQuote(() => compute(sym)) } catch (e) { err = String(e?.message ?? e) }
      const { hasFin, noFin, fyEnd: fe, ...cut } = atQuote(() => core(sym, err))
      Object.assign(rec, cut, { cutFrom: from })
      state.cache[sym] = d; state.quarters[sym] = qs
      try { atQuote(() => compute(sym)) } catch {}
    }
    return { asOf, stocks, funds: fundsOf(), shariahBuilt: SHARIAH?.built ?? null, lists: { us: state.lists.us.length, sa: state.lists.sa.length, fav: state.lists.fav.length } }
  }, [CUT, SHADOW?.ttm ?? {}, OVERLAY])
  await browser.close()
  // plan N4: each fund's past verdicts (scripts/shariah/fund-history.js), quarter by quarter
  { const p = path.join(__dirname, '../../data/shariah/fund-history.json'), H = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')).funds : {}; for (const f of out.funds?.list ?? []) if (H[f.sym]) f.hist = H[f.sym] }
  // rule H's change of business, rule P's AI-infrastructure figures and rule T's treasury figures (azchange/rows)
  for (const s of out.stocks) { const r = CHANGE[s.sym]; s.change = r?.change ?? null; s.ai = r?.ai ?? null; s.treasury = r?.treasury ?? null; s.checked = r?.checked ?? null }
  // delisted, acquired and renamed companies (document azdelist/rows; scripts/site/delisted.js): a stock still on the
  // lists carries its event; one already swapped out of them is kept in `gone`, so its page can still explain it
  { const D = store['azdelist/rows']?.rows ?? {}, on = new Set(out.stocks.map((s) => s.sym)); for (const s of out.stocks) s.delist = D[s.sym] ?? null; out.gone = Object.entries(D).filter(([k]) => !on.has(k)).map(([sym, r]) => ({ sym, ...r })) }
  // R10: a move between exchanges is kept under the OLD symbol; the stock now on the list under the NEW one carries it
  { const byTo = Object.fromEntries(Object.values(store['azdelist/rows']?.moves ?? {}).map((m) => [m.to, m])); for (const s of out.stocks) s.moved = byTo[s.sym] ?? null }
  // the month each former blank-cheque company began trading as itself (scripts/site/listing.js; document meta/azlisted)
  for (const s of out.stocks) s.listed = store['meta/azlisted']?.map?.[s.sym] ?? null
  { const sec = new Set(SHADOW?.syms ?? []); for (const s of out.stocks) { s.statements = sec.has(s.sym) ? 'sec' : 'tradingview'; s.sec = SHADOW?.info?.[s.sym] ?? null } }
  // plan D4 (scripts/site/views.js): the inputs of the sector analysts' view and the second options, from the same SEC
  // statements and, for banks and property trusts, the SEC company facts the loader saved beside them (<statements>/../cache)
  if (SHADOW) {
    const { viewFacts } = require('./views.js'), cf = path.join(STATEMENTS, '..', 'cache'), cfDir = fs.existsSync(cf) ? cf : null, vf = {}
    for (const f of fs.readdirSync(path.join(STATEMENTS, 'stocks')).filter((x) => x.endsWith('.json'))) { const sec = JSON.parse(fs.readFileSync(path.join(STATEMENTS, 'stocks', f), 'utf8')); if (sec.sym) vf[sec.sym] = viewFacts(sec, cfDir) }
    for (const s of out.stocks) s.vf = s.statements === 'sec' ? vf[s.sym] ?? null : null
    console.error(`views: SEC inputs for ${out.stocks.filter((s) => s.vf).length} stocks; company facts ${cfDir ? `from ${cfDir}` : 'not found beside the statements: banks get no price to tangible book'}`)
  }
  // plan B5: announced buyback programmes, read from each US filer's filings by scripts/sec/programmes.js into
  // <statements>/buybacks.json (it names the owner's stocks: scratchpad only); without that file, each says it was not read
  if (SHADOW) { const f = path.join(STATEMENTS, 'buybacks.json'), B = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; for (const s of out.stocks) s.bp = B ? B[s.sym] ?? null : s.statements === 'sec' ? { none: 'Its filings have not been read for buyback programmes yet' } : null }
  // fiscal years older than the 16 the page keeps (documents azdeep/<date>; scripts/site/zones.js fullHist), newest document last
  const deep = {}
  for (const k of Object.keys(store).filter((x) => x.startsWith('azdeep/')).sort()) Object.assign(deep, store[k].rows ?? {})
  for (const s of out.stocks) s.deep = deep[s.sym] ?? null
  // what each heavy-debt company filed with the SEC (documents azdebt/b00 … b31; scripts/site/debt.js)
  const debt = {}
  for (const k of Object.keys(store).filter((x) => x.startsWith('azdebt/'))) Object.assign(debt, store[k].rows ?? {})
  for (const s of out.stocks) s.debtFacts = debt[s.sym] ?? null
  // each US company's latest balance sheet at the SEC (documents aztang/b00 … b31; scripts/site/tangible.js)
  const tang = {}
  for (const k of Object.keys(store).filter((x) => x.startsWith('aztang/'))) Object.assign(tang, store[k].rows ?? {})
  for (const s of out.stocks) s.tangFacts = require('./tangible.js').sharesOnToday(tang[s.sym] ?? null, SHADOW?.basis?.[s.sym]?.splits) // POST-HOC 2026-12-06: on the split ledger's basis
  // each stock's logo on TradingView's logo server (document azlogo/map, written by scripts/site/logos.js)
  { const m = store['azlogo/map']?.m ?? {}; for (const s of out.stocks) s.logo = m[s.sym] ?? null }
  // StockCharts' Pring Bottom Fisher, day by day (documents azpring/y<year> and azpring/meta; scripts/site/pring.js): the Market page
  { const ks = Object.keys(store).filter((k) => /^azpring\/y\d{4}$/.test(k)).sort(); if (ks.length) out.pring = { rows: Object.assign({}, ...ks.map((k) => store[k].rows ?? {})), meta: store['azpring/meta'] ?? null } }
  { const ks = Object.keys(store).filter((k) => /^azrhcompq\/y\d{4}$/.test(k)).sort(); if (ks.length) out.rhcompq = { rows: Object.assign({}, ...ks.map((k) => store[k].rows ?? {})) } } // StockCharts' $RHCOMPQ, the same way (series=rhcompq)
  // the Indicators tab (scripts/site/indicators.js): StockCharts' $BPINFO day by day (azbpinfo/y<year>, pring.js series=bpinfo)
  // and the runs of $BPINFO and Pring read once on the owner's Mac (azbackfill/<bpinfo|prbfish>-<year>); private, like azpring
  { const ks = Object.keys(store).filter((k) => /^azbpinfo\/y\d{4}$/.test(k)).sort(); if (ks.length) out.bpinfo = { rows: Object.assign({}, ...ks.map((k) => store[k].rows ?? {})) } }
  { const ks = Object.keys(store).filter((k) => /^azbackfill\/(bpinfo|prbfish)-\d{4}$/.test(k)); if (ks.length) out.backfill = Object.fromEntries(ks.map((k) => [k.slice(11), store[k]])) }
  if (US_CLOSE) out.usClose = US_CLOSE
  // the saved quarterly results (documents q/<sym>, written by the stocks page from TradingView) for the "Interesting" signal
  // POST-HOC 2026-12-06: and every SEC quarter, for the stock card's quarterly chart (card.js K3)
  if (SHADOW) for (const s of out.stocks) if (SHADOW.qall[s.sym] && s.statements === 'sec') s.qall = SHADOW.qall[s.sym]
  // POST-HOC 2026-12-06 (the owner's decision): the twelve months as investors had them, for the valuation history (zones.js "history")
  if (SHADOW) for (const s of out.stocks) if (SHADOW.steps[s.sym]?.length && s.statements === 'sec') s.ttmq = SHADOW.steps[s.sym]
  for (const s of out.stocks) { const d = store[`q/${s.sym}`]; s.quarters = d?.fq?.labels?.length ? { labels: d.fq.labels, eps: (d.fq.series?.eps ?? []).map((x) => x?.value ?? null), rev: (d.fq.series?.revenue ?? []).map((x) => x?.value ?? null), end: d.fqEnd ?? null, fetched: d.fetchedAt ?? null } : null }
  if (logs.length) { console.error(logs.slice(0, 5).join('\n')); process.exit(1) }
  fs.writeFileSync(outFile, JSON.stringify({ computedAt: new Date().toISOString(), ...out }))
  const withFair = out.stocks.filter((s) => s.fair?.values && Object.values(s.fair.values).some((v) => v > 0)).length
  console.log(`${out.stocks.length} stocks (us ${out.lists.us}, sa ${out.lists.sa}, favourites ${out.lists.fav}); with at least one model value: ${withFair}; without a quote: ${out.stocks.filter((s) => !s.q).length}`)
})()

// ---- the Shariah acceptance test (--shariah-check). Shares typed into a stock's calculator, by its place in the list:
const SHARES = [1, 37, 250, 1000.5, 12345], AMOUNT = [100, 2500.5, 10000]
async function shariahCheck(browser, page) {
  // A. the stocks page, by hand
  const seen = await page.evaluate(async ([SHARES, AMOUNT]) => {
    const { state } = window.__az, stocks = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)), type = (inp, n) => { inp.value = String(n); inp.dispatchEvent(new Event('input', { bubbles: true })) }
    let i = 0
    for (const m of ['us', 'sa', 'fav']) {
      document.getElementById(`tab-${m}`).click(); await wait(800)
      document.querySelector('#rows button[data-all]')?.click(); await wait(800)
      for (const sym of state.lists[m]) {
        if (sym in stocks) continue
        const n = SHARES[i++ % SHARES.length], row = () => document.querySelector(`#rows tr.row[data-sym="${CSS.escape(sym)}"]`)
        if (!row()) { stocks[sym] = { row: false }; continue }
        row().click() // its panel opens; the block is read at once, before anything redraws it
        const part = document.querySelector('#rows .part.sh'), inp = part?.querySelector('input[data-shq]')
        if (inp) type(inp, n)
        stocks[sym] = { row: true, state: part ? part.querySelector('.shs').textContent : null, n, amount: inp ? document.querySelector(`[data-sho="${CSS.escape(sym)}"]`).textContent : null }
        row().click()
      }
    }
    document.getElementById('tab-funds').click(); await wait(500)
    const funds = {}, syms = [...document.querySelectorAll('#fundsView .fhead')].map((h) => h.dataset.fund)
    syms.forEach((sym, k) => {
      document.querySelector(`#fundsView .fhead[data-fund="${CSS.escape(sym)}"]`).click() // the card opens
      const card = document.querySelector('#fundsView .fcard.open'), inp = card.querySelector('input[data-fq]'), n = AMOUNT[k % AMOUNT.length]
      if (inp) type(inp, n)
      funds[sym] = { state: card.querySelector('.fhead .shs').textContent, n, amount: inp ? card.querySelector('[data-fo]').textContent : null }
    })
    return { stocks, funds, none: [...document.querySelectorAll('#fundsView .fnone li b')].map((b) => b.textContent) }
  }, [SHARES, AMOUNT])
  // B. the site's page on the snapshot, the same way
  const snap = JSON.parse(fs.readFileSync(outFile, 'utf8')), { details, ...list } = snap
  const site = await browser.newPage({ viewport: { width: 1280, height: 900 } }), errs = []
  site.on('pageerror', (e) => errs.push(e.message))
  await site.route('**/roughjs@4.6.6/**', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(root + 'scripts/cards/sketch/rough.js', 'utf8') }))
  await site.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ contentType: 'text/css', body: '' }))
  const file = path.join(require('os').tmpdir(), `azizvalue-site-${process.pid}.html`)
  fs.writeFileSync(file, '<!doctype html><html><head><meta charset="utf-8"><style>[hidden]{display:none!important}</style></head><body>' + fs.readFileSync(root + 'site/azizvalue.template.html', 'utf8').replace('/*DATA*/null', () => JSON.stringify(list)).replace('/*DETAILS*/null', () => JSON.stringify(details)) + '</body></html>')
  await site.goto('file://' + file); fs.rmSync(file)
  await site.waitForTimeout(1500)
  const got = await site.evaluate(async ([asked, fundsAsked]) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), $ = (id) => document.getElementById(id), type = (inp, n) => { inp.value = String(n); inp.dispatchEvent(new Event('input', { bubbles: true })) }
    const stocks = {}
    for (const [sym, s, n] of asked) {
      $('shTitle').textContent = ''; location.hash = `s-${sym.replace(/[^A-Za-z0-9]/g, '-')}`
      for (let k = 0; k < 200 && !$('shTitle').textContent.includes(`$${s}`); k += 1) await wait(5)
      const title = $('shTitle').textContent, inp = $('shN')
      if (inp) type(inp, n)
      stocks[sym] = { title, state: /^No Shariah verdict is saved/.test(title) ? null : $('shTitle').querySelector('bdi')?.textContent ?? '(no word)', amount: inp ? $('shOut').textContent : null }
    }
    location.hash = 'funds'; await wait(300)
    const funds = {}
    for (const d of document.querySelectorAll('#fundsBox details.fund')) { const sym = d.dataset.fund, inp = d.querySelector('input[data-fq]'); if (inp) type(inp, fundsAsked[sym]); funds[sym] = { state: d.querySelector('summary .arw').textContent, amount: inp ? d.querySelector('[data-fo]').textContent : null } }
    return { stocks, funds, none: [...document.querySelectorAll('#fundsBox .hrow.two b')].map((b) => b.textContent) }
  }, [snap.stocks.map((o) => [o.sym, o.s, seen.stocks[o.sym]?.n ?? 1]), Object.fromEntries(Object.entries(seen.funds).map(([k, v]) => [k, v.n]))])
  // C. the comparison. An amount is its number and whether it is a minimum: "عليك على الأقل $7.95 عن هالربع" against "At least $7.95 to purify for this quarter"
  const amount = (t) => (t == null ? null : t === '' ? '' : `${/على الأقل|^At least/.test(t) ? '>=' : ''}${(t.match(/\$?[\d.]+/) ?? ['?'])[0]}`)
  const bad = [], count = {}, rows = []
  const flat = Object.assign({}, ...Object.values(details))
  for (const o of snap.stocks) {
    const a = seen.stocks[o.sym], b = got.stocks[o.sym], saved = flat[o.sym]?.shariah?.state ?? null
    if (!a?.row) { bad.push(`${o.sym}: no row to click on the stocks page`); continue }
    count[a.state ?? '(no verdict shown)'] = (count[a.state ?? '(no verdict shown)'] ?? 0) + 1
    if (a.state !== saved || a.state !== b.state) bad.push(`${o.sym}: the stocks page shows ${a.state}, the snapshot holds ${saved}, the site shows ${b.state}`)
    if (amount(a.amount) !== amount(b.amount) || (a.amount != null && !/\d/.test(a.amount))) bad.push(`${o.sym}: ${a.n} shares give "${a.amount}" on the stocks page and "${b.amount}" on the site`)
    if (a.amount != null) rows.push([o.s, a.state, a.n, a.amount, b.amount])
  }
  if (Object.keys(seen.stocks).length !== snap.stocks.length) bad.push(`the stocks page lists ${Object.keys(seen.stocks).length} stocks, the snapshot ${snap.stocks.length}`)
  const fcount = {}, frows = []
  for (const [sym, a] of Object.entries(seen.funds)) {
    const b = got.funds[sym], saved = snap.funds?.list.find((f) => f.sym === sym)?.state ?? null
    fcount[a.state] = (fcount[a.state] ?? 0) + 1
    if (!b || a.state !== saved || a.state !== b.state) bad.push(`fund ${sym}: the stocks page shows ${a.state}, the snapshot holds ${saved}, the site shows ${b?.state}`)
    else if (amount(a.amount) !== amount(b.amount)) bad.push(`fund ${sym}: ${a.n} gives "${a.amount}" on the stocks page and "${b.amount}" on the site`)
    if (a.amount != null) frows.push([sym, a.state, a.n, a.amount, b?.amount])
  }
  if (Object.keys(got.funds).length !== Object.keys(seen.funds).length || seen.none.join() !== got.none.join()) bad.push(`the funds listed differ: ${Object.keys(seen.funds).length} and ${seen.none.length} without holdings on the stocks page, ${Object.keys(got.funds).length} and ${got.none.length} on the site`)
  for (const e of errs) bad.push(`the site's page threw: ${e}`)
  console.log(`Stocks: ${snap.stocks.length} compared, by the verdict the stocks page shows: ${JSON.stringify(count)}`)
  console.log(`Calculators: ${rows.length} stocks compared, each with its own number of shares.`)
  const shownStates = [...new Set(rows.map((r) => r[1]))]
  for (const st of shownStates) for (const r of rows.filter((x) => x[1] === st).filter((x, i, all) => i < 3 || /على الأقل/.test(x[3]) && all.findIndex((y) => /على الأقل/.test(y[3])) === i)) console.log(`  ${r[0].padEnd(6)} ${r[1]} | ${r[2]} shares | stocks page: ${r[3]} | site: ${r[4]}`)
  console.log(`Funds: ${Object.keys(seen.funds).length} compared: ${JSON.stringify(fcount)}; ${seen.none.length} the method does not apply to. Calculators: ${frows.length} compared.`)
  for (const r of frows.slice(0, 4)) console.log(`  ${r[0].padEnd(6)} ${r[1]} | ${r[2]} | stocks page: ${r[3]} | site: ${r[4]}`)
  console.log(bad.length ? `DIFFERENCES (${bad.length}):\n${bad.slice(0, 40).join('\n')}` : 'No difference: every verdict and every calculator amount is the same on both pages.')
  return bad.length
}
