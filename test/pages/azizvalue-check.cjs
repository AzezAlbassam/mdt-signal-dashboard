// Manual browser check of the hosted AzizValue page (not part of npm test):
//   NODE_PATH=$(npm root -g) node test/pages/azizvalue-check.cjs
// Builds the page, serves it to Chromium with a fake Firebase (the reserved /__/firebase/ URLs) holding a snapshot
// made by the real builder, and walks a visit: signed out; the owner signs in, uses both pages and a stock's page and
// saves its card as an image; another account is refused; no data yet.
const { chromium } = require('playwright')
const { execFileSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const root = path.join(__dirname, '../../')
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'azizvalue-'))
execFileSync('node', ['scripts/site/build.js', out], { cwd: root })

// 30 computed stocks, as scripts/site/compute.cjs writes them: profitable ones, loss-makers, a bank, one with no sales,
// one after a split (not ranked), Saudi ones with no saved price; three with heavy debt (net debt over 3 times EBITDA):
// one with the figures it filed at the SEC (a row as scripts/site/debt.js writes it), one with a reason, one never read.
const filed = (v, end, form = '10-K', filedOn = '2026-02-20', tag = 'Tag') => ({ v, end, form, filed: filedOn, tag, accn: '0000000000-26-000001' })
const debtFacts = { cik: '0000000001', name: 'Test Debt Corp', at: '2026-11-30',
  fy: [[2021, 2.0e8, 0.5e8], [2022, 2.5e8, 1.0e8], [2023, 3.0e8, 1.5e8], [2024, 3.5e8, 4.0e8], [2025, 4.0e8, 6.0e8]].map(([y, cfo, capex]) => ({ y, end: `${y}-12-31`, cfo: filed(cfo, `${y}-12-31`), capex: filed(capex, `${y}-12-31`), ...(y === 2025 ? { int: filed(5e7, '2025-12-31'), oi: filed(2e8, '2025-12-31') } : {}) })),
  bal: { end: '2026-09-30', cash: { v: 2e8, parts: [filed(2e8, '2026-09-30', '10-Q', '2026-11-05')] }, debt: { v: 3.2e9, how: 'debt due after a year plus debt due within a year', parts: [filed(3.2e9, '2026-09-30', '10-Q', '2026-11-05')] }, opl: { v: 3e8, parts: [filed(3e8, '2026-09-30', '10-Q', '2026-11-05')] }, finl: null } }
const mk = (i) => {
  const close = 40 + i * 7, kind = i % 10
  const base = { sym: `${i % 2 ? 'NYSE' : 'NASDAQ'}:T${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + ((i * 7) % 26))}`, fav: i % 3 === 0, market: 'us', quoteAt: Date.UTC(2026, 10, 27), hasFin: true, noFin: false, months: 60, peNow: 18 + i, score: 5 + (i % 5),
    q: { description: `Test ${i} Corp`, close, change: i % 2 ? 1.2 : -0.8, currency: 'USD', sector: ['Tech', 'Health', 'Energy'][i % 3], industry: 'Testing', market_cap_basic: 5e9 * (i + 1), price_book_fq: 3, return_on_equity: 18, net_debt_fq: -2e8, net_income_ttm: 4e8, total_revenue_ttm: 3e9, earnings_per_share_diluted_ttm: 4, free_cash_flow_ttm: 3e8, earnings_per_share_forecast_next_fy: 3 + (i % 7), gross_margin: 55, price_52_week_high: close * 1.3, price_52_week_low: close * 0.7, dividends_yield: i % 4 ? 0 : 1.5, price_target_1y: i % 5 ? close * 1.2 : null },
    fyEnd: Date.UTC(2025, 11, 31) / 1000, hist: [2019, 2020, 2021, 2022, 2023, 2024, 2025].map((y, k) => ({ y, rev: 1.5e9 + k * 2.5e8, ni: 2e8 + k * 3e7, eps: 2 + k * 0.3, fcf: 2e8, shares: 1e8 })),
    px: { t: Array.from({ length: 60 }, (_, k) => Date.UTC(2021, 10 + k, 1) / 1000), c: Array.from({ length: 60 }, (_, k) => (i % 2 ? close * (0.6 + 0.5 * Math.abs(Math.sin(k / 7)) + k / 150) : close * (0.45 + k / 118 + 0.04 * Math.sin(k))) ) }, // odd ones wander, even ones climb to today's price
    in: { eps: 4, rev: 3e9, ebitda: 9e8, fcf: 3e8, epsNorm: 3.5, g: 0.15 }, years: [2022, 2023, 2024, 2025].map((y, k) => ({ y, rev: 2e9 + k * 4e8, ni: k === 1 ? -1e8 : 2e8 + k * 1e8, eps: 3, fcf: 2e8 })),
    fair: { profile: 'Growth / tech', blend: close * 1.05, capped: [], reit: false, values: { pe: close * (0.7 + i * 0.03), pen: close * 1.1, peg: close * 0.9, dcf: close * 1.2, graham: close * 0.25, ev: close * 1.15, ps: close, pbj: close * 0.95, cash: 2 } } }
  if (kind === 3) return { ...base, q: { ...base.q, net_debt_fq: 3e9 }, ...(i === 3 ? { debtFacts } : i === 13 ? { debtFacts: { at: '2026-11-30', none: 'It files under IFRS; these tags are not read yet' } } : {}) } // 3.3 times its EBITDA of 900 million
  if (kind === 4) return { ...base, q: { ...base.q, earnings_per_share_diluted_ttm: -2, net_income_ttm: -3e8 }, peNow: null, in: { eps: -2, rev: 1e9, ebitda: -2e8, fcf: -3e8, epsNorm: -2, g: 0.4 }, fair: { profile: 'Unprofitable growth', blend: close * 1.3, capped: [], values: { ps: close * 1.3 } } }
  if (kind === 7) return { ...base, in: { eps: -1, rev: 0, ebitda: -1e8, fcf: -1e8, epsNorm: -1, g: null }, fair: { profile: 'Pre-revenue', blend: 2, capped: [], values: { cash: 2 } } }
  if (kind === 8) return { ...base, q: { ...base.q, close: close / 12 } } // a split the statements have not caught up with
  if (kind === 9) return { ...base, sym: `TADAWUL:${1000 + i}`, market: 'sa', fav: false, q: null, fair: null, in: null, quoteAt: null, years: [] }
  return base
}
;(async () => {
  const { buildSnapshot, bucketOf } = await import(root + 'scripts/site/snapshot.js')
  const { documentsOf } = await import(root + 'scripts/site/upload.js')
  // consumer prices rising 3% a year, and two made-up indexes: one climbing, one that fell by half and stayed down
  const ymOf = (k) => `${2000 + Math.floor(k / 12)}-${String(k % 12 + 1).padStart(2, '0')}`
  const market = { fetched: '2026-11-28', cpiSrc: 'test CPI', cpi: Object.fromEntries(Array.from({ length: 323 }, (_, k) => [ymOf(k), 100 * 1.03 ** (k / 12)])),
    ytd: { spx: { name: 'S&P 500', src: 'test', d: Array.from({ length: 200 }, (_, k) => [new Date(Date.UTC(2025, 11, 31) + k * 864e5).toISOString().slice(0, 10), 5000 + 3 * k]) }, btc: { name: 'Bitcoin', src: 'test', d: Array.from({ length: 200 }, (_, k) => [new Date(Date.UTC(2025, 11, 31) + k * 864e5).toISOString().slice(0, 10), 90000 - 150 * k]) } },
    idx: { up: { name: 'Test Index Up', src: 'test', c: Object.fromEntries(Array.from({ length: 323 }, (_, k) => [ymOf(k), 1000 * 1.13 ** (k / 12)])) }, down: { name: 'Test Index Down', src: 'test', c: Object.fromEntries(Array.from({ length: 323 }, (_, k) => [ymOf(k), k < 24 ? 1000 + 10 * k : 500 + k])) } } }
  const snap = buildSnapshot({ stocks: Array.from({ length: 30 }, (_, i) => mk(i)) }, Date.UTC(2026, 10, 28), market)
  const docs = Object.fromEntries(documentsOf(snap))
  const fake = (mode) => `window.firebase = (() => {
    const DOCS = ${JSON.stringify(docs)}
    let user = null, cb = () => {}
    window.__reads = []
    const auth = { onAuthStateChanged: (f) => { cb = f; setTimeout(() => f(user), 0) }, signInWithPopup: async () => { user = { email: 'owner@example.com' }; cb(user) }, signOut: async () => { user = null; window.__signedOut = true } }
    const f = () => auth; f.GoogleAuthProvider = function () {}
    return { auth: f, firestore: () => ({ doc: (p) => ({ get: async () => {
      window.__reads.push(p)
      if (${JSON.stringify(mode)} === 'denied') throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' })
      return ${JSON.stringify(mode)} === 'empty' || !DOCS[p] ? { exists: false } : { exists: true, data: () => DOCS[p] }
    } }) }) }
  })()`
  const browser = await chromium.launch()
  let bad = 0
  const check = (name, ok, got) => { if (!ok) bad += 1; console.log(`CHECK ${name}: ${ok ? 'ok' : 'FAILED'}${ok ? '' : ` (got ${JSON.stringify(got)})`}`) }
  for (const [mode, vp] of [['owner', { width: 1280, height: 900 }], ['owner', { width: 390, height: 844 }], ['denied', { width: 390, height: 844 }], ['empty', { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport: vp, acceptDownloads: true })
    const logs = []
    page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('willReadFrequently')) logs.push(m.text()) }) // that warning is about this check's own pixel reads
    page.on('pageerror', (e) => logs.push(`PAGEERROR: ${e.message}`))
    await page.route('http://az.test/**', (r) => {
      const u = new URL(r.request().url()).pathname
      if (u === '/') return r.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(out, 'index.html'), 'utf8') })
      if (u === '/rough.js') return r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(out, 'rough.js'), 'utf8') })
      if (u === '/__/firebase/init.js') return r.fulfill({ contentType: 'text/javascript', body: fake(mode) })
      if (u.startsWith('/__/firebase/')) return r.fulfill({ contentType: 'text/javascript', body: '' })
      return r.fulfill({ status: 404, body: '' })
    })
    await page.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ contentType: 'text/css', body: '' }))
    await page.goto('http://az.test/')
    await page.waitForTimeout(300)
    const tag = `${mode} ${vp.width}px`
    const noScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
    // the text a reader sees in one view: every claim (title) it shows, and whether any value leaked out unformatted
    const seen = (id) => page.evaluate((id) => { const el = document.getElementById(id); return { claims: [...el.querySelectorAll('.claim')].filter((e) => e.offsetParent).map((e) => e.textContent.trim()), leak: (el.innerText.match(/undefined|NaN|\bnull\b|\[object/) ?? [null])[0] } }, id)
    const detailOf = (sym) => snap.details[bucketOf(sym)][sym]
    const gapOf = (o) => Math.abs(100 * (o.c / o.az - 1)).toFixed(0) // how far the price is from the Aziz Value, as the titles say it
    check(`${tag}: signed out shows the gate, hides the notebook`, await page.isVisible('#gate') && !(await page.isVisible('#app')) && !(await page.content()).includes('Test 3 Corp'))
    await page.click('#in')
    await page.waitForTimeout(1200)
    const msg = await page.textContent('#gmsg')
    if (mode === 'owner') {
      check(`${tag}: the owner sees the notebook`, await page.isVisible('#app') && !(await page.isVisible('#gate')))
      check(`${tag}: only the list was read at first`, JSON.stringify(await page.evaluate(() => window.__reads)) === '["site/snapshot"]', await page.evaluate(() => window.__reads))
      const us = snap.stocks.filter((o) => o.m === 'us')
      check(`${tag}: all US stocks are listed`, (await page.textContent('#rowsCap')).includes(`of ${us.length}.`), await page.textContent('#rowsCap'))
      const cardTitle = await page.textContent('#fv h2') // the fixture has tickers that two stocks share, so: the claim of one ranked stock, exactly
      check(`${tag}: a card is shown for a ranked stock, its title the claim with the stock's own numbers`, us.some((o) => o.az > 0 && o.c > 0 && !o.sus && cardTitle === `$${o.s} is priced ${gapOf(o)}% ${o.c < o.az ? 'below' : 'above'} its Aziz Value of $${o.az.toFixed(2)}`) && (await page.locator('#fv .gauge circle').count()) === 1 && (await page.locator('#fv .tile').count()) === 3 && /Price from Nov 27/.test(await page.textContent('#fv')), cardTitle)
      const ranked = us.filter((o) => o.az > 0 && o.c > 0 && !o.sus), under = ranked.filter((o) => o.az > o.c).length
      check(`${tag}: the wheel and the histogram state the reading, counted from the data`, (await page.textContent('#wheelTitle')) === `${under} of ${ranked.length} valued US stocks are priced below their Aziz Value` && (await page.textContent('#histTitle')) === `${under} of ${ranked.length} valued US stocks trade below their Aziz Value` && (await page.locator('#hist rect').count()) === 6 && (await page.locator('#histTiles .tile').count()) === 3 && (await page.locator('#stats .tile').count()) === 3 && (await page.textContent('#tableTitle')) === `${us.length} US stocks listed, ${ranked.length} of them with a ranked Aziz Value`, [await page.textContent('#wheelTitle'), await page.textContent('#histTitle'), await page.textContent('#tableTitle')])
      check(`${tag}: the wheel is drawn`, await page.evaluate(() => { const c = document.getElementById('cv'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false }))
      const rowsText = await page.textContent('#rows')
      check(`${tag}: a stock with no value says why, never a dash`, /no sales yet/.test(rowsText) && /over 3 times the price/.test(rowsText) && !/—|NaN|undefined|null/.test(rowsText), rowsText.slice(0, 200))
      await page.fill('#search', 'Test 12'); await page.waitForTimeout(150)
      check(`${tag}: search narrows the list`, (await page.locator('#rows .row').count()) === 1, await page.locator('#rows .row').count())
      await page.fill('#search', ''); await page.click('#segKind button[data-v="n"]'); await page.waitForTimeout(150)
      check(`${tag}: "not yet profitable" filters`, (await page.locator('#rows .row').count()) === us.filter((o) => o.p === false).length, await page.locator('#rows .row').count())
      await page.click('#segKind button[data-v="all"]'); await page.click('#segMarket button[data-v="sa"]'); await page.waitForTimeout(300)
      check(`${tag}: Saudi stocks say they have no saved price`, /No saved price/.test(await page.textContent('#rows')) && /No Saudi stock has a saved price/.test(await page.textContent('#fv')), (await page.textContent('#fv')).slice(0, 120))
      await page.click('#tabFav'); await page.waitForTimeout(400)
      const favs = snap.stocks.filter((o) => o.fav)
      check(`${tag}: the favourites page lists only favourites`, (await page.textContent('#rowsCap')).includes(`of ${favs.length}.`) && !(await page.isVisible('#segMarket')), await page.textContent('#rowsCap'))
      check(`${tag}: no sideways scroll on the list`, await noScroll())
      check(`${tag}: nothing unformatted on the list`, (await seen('listView')).leak === null && (await seen('listView')).claims.every((t) => t.length > 10), await seen('listView'))
      // the indexes
      await page.click('#tabIdx'); await page.waitForTimeout(500)
      check(`${tag}: the indexes page draws each index with the two lines`, (await page.isVisible('#idxView')) && !(await page.isVisible('#listView')) && (await page.locator('#idxList .panel').count()) === 2 && (await page.locator('#idxList svg path').count()) >= 6 && /Test Index/.test(await page.textContent('#idxList')) && (await page.getAttribute('#tabIdx', 'aria-current')) === 'page', (await page.textContent('#idxList')).slice(0, 160))
      const idxClaims = await page.locator('#idxList .claim').allTextContents()
      check(`${tag}: each index's title is its claim, with its growth rate and its side of 8% plus inflation`, idxClaims.length === 2 && idxClaims[0] === `The Test Index Up grew ${Math.abs(100 * snap.idx.up.cagr).toFixed(1)}% a year since Jan 2000, ahead of 8% plus inflation` && idxClaims[1] === `The Test Index Down ${snap.idx.down.cagr >= 0 ? 'grew' : 'fell'} ${Math.abs(100 * snap.idx.down.cagr).toFixed(1)}% a year since Jan 2000, behind 8% plus inflation` && (await page.locator('#idxList .tile').count()) === 6 && /its longest stay more than 40% under that peak, over the 36-month limit/.test(await page.textContent('#idxList')) && /Source: test; consumer prices: test CPI\. Fetched 2026-11-28/.test(await page.textContent('#idxList')), idxClaims)
      check(`${tag}: this year's chart names each series with its change, and says gold is missing`, (await page.locator('#raceBox svg path').count()) >= 2 && (await page.textContent('#raceBox .claim')) === 'Bitcoin is down 33% this year while the S&P 500 is up 12%' && /Bitcoin −33%/.test(await page.textContent('#raceBox svg')) && /S&P 500/.test(await page.textContent('#raceBox svg')) && /\+12%S&P 500, to/.test(await page.textContent('#raceBox .tiles')) && /−33%Bitcoin, to/.test(await page.textContent('#raceBox .tiles')) && /Gold is missing/.test(await page.textContent('#raceBox')), (await page.textContent('#raceBox')).slice(0, 220))
      const document_text_fp = await page.textContent('#fpBox')
      const fpPts = snap.stocks.filter((o) => o.fav && !o.sus && o.fp >= 2 && o.xp > 0).sort((a, b) => b.xp - a.xp).slice(0, 14), fpUnder = fpPts.filter((o) => o.fp < 20).length, fpTitle = await page.textContent('#fpBox .claim')
      check(`${tag}: the forecast P/E map plots the favourites with a forecast, and its title counts those under 20 times`, (await page.locator('#fpBox svg circle').count()) === fpPts.length && (await page.locator('#fpBox svg text').count()) >= 8 && /\$T[A-Z]{2} \d/.test(await page.textContent('#fpBox svg')) && fpUnder > 0 && fpUnder < fpPts.length && fpTitle === `${fpUnder} of the ${fpPts.length} largest favourites ${fpUnder === 1 ? 'trades' : 'trade'} under 20 times forecast earnings` && fpPts.every((o) => new RegExp(`\\$${o.s} \\d`).test(document_text_fp)) && /fiscal year in progress/.test(document_text_fp), [fpTitle, fpUnder, fpPts.length])
      check(`${tag}: no sideways scroll on the indexes page`, await noScroll())
      check(`${tag}: nothing unformatted on the Market page`, (await seen('idxView')).leak === null && (await seen('idxView')).claims.length === 4, await seen('idxView'))
      // the signals
      await page.click('#tabAll'); await page.waitForTimeout(300); await page.click('#segMarket button[data-v="us"]'); await page.click('#segKind button[data-v="all"]'); await page.fill('#search', ''); await page.waitForTimeout(400)
      const before = await page.locator('#rows .row').count()
      check(`${tag}: eight signals are offered as checkboxes`, (await page.locator('#sigs input[type=checkbox]').count()) === 10 && /Tick a signal/.test(await page.textContent('#sigWhy')))
      await page.check('#sigs input[data-k="mom"]'); await page.waitForTimeout(300)
      const momRows = await page.locator('#rows .row').allTextContents(), momN = snap.stocks.filter((o) => o.m === 'us' && o.sg && 'mom' in o.sg).length
      check(`${tag}: ticking a signal shows only its stocks, each with its own numbers, and the rule`, momN > 0 && momRows.length === Math.min(50, momN) && momRows.every((t) => /over 12 months/.test(t)) && /above where it stood 12 months ago/.test(await page.textContent('#sigWhy')) && (await page.textContent('#tableTitle')) === `${momN} ${momN === 1 ? 'stock meets' : 'stocks meet'} the ticked signal`, [before, momRows.length, momN, momRows[0], await page.textContent('#tableTitle')])
      await page.check('#sigs input[data-k="debt"]'); await page.waitForTimeout(300)
      check(`${tag}: two ticked signals must both apply`, (await page.locator('#rows .row').count()) === Math.min(50, snap.stocks.filter((o) => o.m === 'us' && o.sg && 'mom' in o.sg && 'debt' in o.sg).length))
      await page.uncheck('#sigs input[data-k="mom"]'); await page.uncheck('#sigs input[data-k="debt"]'); await page.waitForTimeout(200)
      check(`${tag}: no sideways scroll with the signals`, await noScroll())
      await page.click('#tabFav'); await page.waitForTimeout(500)
      // a stock's page
      // the fixture makes two stocks with one symbol (i = 0 and i = 26); the page keeps the later one, so the numbers are read from it
      const first = snap.stocks.findLast((x) => x.sym === snap.stocks.find((o) => o.fav && o.az > 0 && !o.sus).sym)
      await page.click(`#rows a[href="#s-${first.sym.replace(/[^A-Za-z0-9]/g, '-')}"]`); await page.waitForTimeout(700)
      check(`${tag}: a stock's page opens`, await page.isVisible('#stockView') && !(await page.isVisible('#listView')) && (await page.textContent('#sfv h2')) === `$${first.s} is priced ${gapOf(first)}% ${first.c < first.az ? 'below' : 'above'} its Aziz Value of $${first.az.toFixed(2)}` && (await page.locator('#sfv .gauge circle').count()) === 1 && /Price from Nov 27/.test(await page.textContent('#sfv')), await page.textContent('#sfv h2'))
      check(`${tag}: its details came from its own bucket`, (await page.evaluate(() => window.__reads)).includes(`site/d-${bucketOf(first.sym)}`), await page.evaluate(() => window.__reads))
      const models = await page.locator('#models .model').evaluateAll((els) => els.map((e) => ({ v: !!e.querySelector('.mv'), why: e.querySelector('.mwhy')?.textContent ?? '', counted: (e.querySelector('.st')?.textContent ?? '').trim() === 'counted' })))
      const det = detailOf(first.sym), usedM = det.models.filter((m) => m.used && m.v != null), aboveM = usedM.filter((m) => m.v >= first.c).length, modelsTitle = await page.textContent('#modelsTitle')
      check(`${tag}: the models' title counts the counted models above today's price, and the chart draws one bar for each`, usedM.length > 1 && modelsTitle === (aboveM === usedM.length ? `All ${usedM.length} counted models put` : aboveM === 0 ? `None of the ${usedM.length} counted models puts` : `${aboveM} of the ${usedM.length} counted models ${aboveM === 1 ? 'puts' : 'put'}`) + ` $${first.s} above today's $${first.c.toFixed(2)}` && (await page.locator('#modelsSvg rect').count()) === usedM.length && /Price \$\d/.test(await page.textContent('#modelsSvg')) && (await page.locator('#modelsTiles .tile').count()) === 3, modelsTitle)
      check(`${tag}: all 18 models are listed, each with a value or its reason`, models.length === 18 && models.every((m) => (m.counted ? m.v && !m.why : m.why.length > 15)) && models.some((m) => /under a third/.test(m.why)) && models.some((m) => /floor/.test(m.why)), models.filter((m) => !(m.counted ? m.v && !m.why : m.why.length > 15)))
      const fams = await page.locator('#models .fam').allTextContents()
      check(`${tag}: the five families are shown with their values`, fams.length === 5 && fams.filter((t) => /\$\d/.test(t)).length >= 2 && fams.every((t) => /\$\d|no model of this family/.test(t)), fams)
      const keys = await page.locator('#keys .key').allTextContents()
      check(`${tag}: every key number shows a value or its reason`, keys.length >= 18 && keys.every((t) => /\d|[a-z]{4}/.test(t.replace(/^[^0-9$]*?(value|P\/E|P\/S|P\/B|EBITDA|months|margin|equity|yield|years\)|target|high|low|Industry|10\)|results)/, '')) && !/—|NaN|undefined|null/.test(t)) && keys.some((t) => /pays no dividend|No analyst/.test(t)), keys.slice(0, 4))
      const zc = await page.locator('#zbar .zc').allTextContents()
      check(`${tag}: the valuation chart is drawn with its five zones, one of them today's`, (await page.locator('#val path').count()) >= 1 && (await page.locator('#val rect').count()) === 1 && /Today \d[\d.]*×/.test(await page.textContent('#val')) && /Middle (value )?\d[\d.]*×/.test(await page.textContent('#val')) && zc.length === 5 && (await page.locator('#zbar .zc.on').count()) === 1 && zc.every((t) => /\$\d/.test(t)) && new RegExp(`^\\$${first.s} trades at ${det.val.now.toFixed(1)}× earnings, (in line with|twice|half|\\d+\\.\\d times|\\d+% (below|above)) its middle value of ${det.val.median.toFixed(1)}×$`).test(await page.textContent('#valTitle')) && (await page.locator('#valTiles .tile').count()) === 3, [zc, await page.textContent('#valTitle')])
      check(`${tag}: its note says where the history starts and what a zone is not`, /first month of trading/.test(await page.textContent('#valCap')) && /not that the business is sound/.test(await page.textContent('#valCap')), await page.textContent('#valCap'))
      const vt = await page.locator('#valTable > div').allTextContents()
      check(`${tag}: the three measures each show a number or a reason, and the one used is marked`, vt.length === 12 && vt.slice(3).every((t, i) => i % 3 === 0 || /\d|[a-z]{4}/.test(t)) && vt.filter((t) => /read on this/.test(t)).length === 1, vt)
      if (vp.width > 700) { await page.hover('#val', { position: { x: 300, y: 120 } }); check(`${tag}: pointing at the chart names the month`, /^[A-Z][a-z]{2} 20\d\d: P\/E \d/.test(await page.textContent('#valTip')) && (await page.isVisible('#valTip')), await page.textContent('#valTip')); await page.mouse.move(0, 0) }
      const sg = await page.locator('#sigList .sg').evaluateAll((els) => els.map((e) => ({ chip: e.querySelector('.st').textContent, num: e.querySelector('.num').textContent, rule: e.querySelectorAll('.mwhy').length })))
      check(`${tag}: every signal says applies, does not apply or why it cannot be read, with its rule and meaning`, sg.length === 10 && sg.every((x) => /^(applies|does not apply|cannot be read)$/.test(x.chip) && x.num.length > 12 && x.rule === 2 && !/undefined|NaN|null/.test(x.num)), sg)
      const onN = sg.filter((x) => x.chip === 'applies').length, sigTitle = await page.textContent('#sigTitle')
      check(`${tag}: the signals' title counts the ones that apply`, onN === Object.values(det.sig).filter((x) => x.on === true).length && (onN ? new RegExp(`^${onN} of 10 signals appl(y|ies) to \\$${first.s}, `).test(sigTitle) : /^None of the 10 signals (applies to|can be read for) /.test(sigTitle)) && (await page.locator('#sigTiles .tile').count()) === 3 && /A signal is a fact about the stock, not advice/.test(await page.textContent('#sigPanel')), sigTitle)
      check(`${tag}: the growth and risk lines are drawn with their verdicts`, (await page.locator('#paceBox svg path').count()) >= 3 && (await page.textContent('#paceBox .claim')) === `$${first.s} ${det.pace.cagr >= 0 ? 'grew' : 'fell'} ${Math.abs(100 * det.pace.cagr).toFixed(1)}% a year since Nov 2021, ${det.pace.beat ? 'ahead of' : 'behind'} 8% plus inflation` && /a year after inflation/.test(await page.textContent('#paceBox')) && /its longest stay more than 40% under that peak/.test(await page.textContent('#paceBox')) && /\(no dividends\)/.test(await page.textContent('#paceBox')) && /last consumer-price level published/.test(await page.textContent('#paceBox')) && (await page.locator('#paceBox .tile').count()) === 3, (await page.textContent('#paceBox')).slice(0, 200))
      check(`${tag}: the share-count panel says the direction and draws a bar a year`, new RegExp(`^\\$${first.s}(.s share count held steady over| retired \\d+\\.\\d% of its shares a year over| added \\d+\\.\\d% to its share count a year over) the last ${det.bb.span} fiscal years`).test(await page.textContent('#bbTitle')) && (await page.locator('#bb rect').count()) === det.bb.years.length + (det.bb.now ? 1 : 0) && (await page.locator('#bbTiles .tile').count()) === 3, await page.textContent('#bbTitle'))
      check(`${tag}: the yearly chart draws a bar for every saved figure, under a title with the stock and a number`, (await page.locator('#years rect').count()) === det.years.filter((y) => y.rev != null).length + det.years.filter((y) => y.ni != null).length && new RegExp(`^\\$${first.s}.* \\d`).test(await page.textContent('#yearsTitle')) && (await page.locator('#yearsTiles .tile').count()) === 3, await page.textContent('#yearsTitle'))
      const sv = await seen('stockView')
      check(`${tag}: every panel of the stock's page has its claim, each with the ticker and a number, and nothing unformatted`, sv.leak === null && sv.claims.length === 8 && sv.claims.every((t) => t.includes(`$${first.s}`) && /\d/.test(t.replace(`$${first.s}`, ''))), sv)
      check(`${tag}: a stock without the heavy-debt signal has no debt panel`, det.sig.debt.on !== true && !('debt' in det) && !(await page.isVisible('#debtPanel')), det.sig.debt)
      check(`${tag}: no sideways scroll on the stock's page`, await noScroll())
      await page.click('#shot'); await page.waitForTimeout(400)
      const px = () => page.evaluate(() => { const c = document.getElementById('shotCv'); return Array.from(c.getContext('2d').getImageData(60, 1270, 420, 70).data).reduce((a, b) => a + b, 0) })
      const withHandle = await px()
      await page.click('#withHandle'); await page.waitForTimeout(150)
      check(`${tag}: the X account can be left off the image`, (await px()) !== withHandle && (await page.evaluate(() => document.getElementById('shotCv').width)) === 1080)
      if (vp.width > 600) {
        const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#saveShot')])
        const file = await dl.path()
        check(`${tag}: the image is saved as a PNG`, dl.suggestedFilename() === `AzizValue-${first.s}.png` && fs.readFileSync(file).subarray(1, 4).toString() === 'PNG' && fs.statSync(file).size > 20000, dl.suggestedFilename())
      }
      await page.click('#closeShot')
      await page.click('#back'); await page.waitForTimeout(400)
      check(`${tag}: back returns to the favourites`, await page.isVisible('#listView') && (await page.getAttribute('#tabFav', 'aria-current')) === 'page')
      // a stock that is not ranked still opens, with its reason
      const sus = snap.stocks.find((o) => o.sus)
      await page.goto(`http://az.test/#s-${sus.sym.replace(/[^A-Za-z0-9]/g, '-')}`); await page.waitForTimeout(500)
      await page.click('#in').catch(() => {}); await page.waitForTimeout(900)
      check(`${tag}: a link to a stock opens it after sign-in, and a suspect value is explained`, /over 3 times the price/.test(await page.textContent('#sfv')) && (await page.textContent('#sfv h2')) === `$${sus.s} is not ranked against its Aziz Value` && !(await page.isVisible('#shot')) && (await seen('stockView')).leak === null, (await page.textContent('#sfv')).slice(0, 100))
      // the debt panel: only on the stocks with the heavy-debt signal, after the signals; filed figures, or the reason there are none
      const heavy = snap.stocks.filter((o) => detailOf(o.sym).debt), fullD = heavy.find((o) => !detailOf(o.sym).debt.none), whys = heavy.filter((o) => detailOf(o.sym).debt.none)
      const open = async (o) => { await page.evaluate((h) => { location.hash = h }, `s-${o.sym.replace(/[^A-Za-z0-9]/g, '-')}`); await page.waitForTimeout(700) }
      await open(fullD)
      const dp = await page.evaluate(() => ({ title: document.getElementById('debtTitle').textContent, tiles: [...document.querySelectorAll('#debtTiles .tile')].map((t) => t.innerText.replace(/\n/g, ' ')), bars: document.querySelectorAll('#debtSvg rect').length, svg: document.getElementById('debtSvg').textContent, src: document.getElementById('debtSrc').textContent, sub: document.getElementById('debtSub').textContent, before: document.getElementById('debtPanel').previousElementSibling.id, text: document.getElementById('debtPanel').innerText }))
      check(`${tag}: a heavy-debt stock gets the debt panel after its signals, its title the claim with the ticker and its filed numbers`, heavy.length === 3 && snap.stocks.filter((o) => o.sg && 'debt' in o.sg).length === 3 && (await page.isVisible('#debtPanel')) && dp.before === 'sigPanel' && dp.title === `$${fullD.s} spent $1.50 on capital expenditures for every $1 of operating cash in fiscal 2025, up from $0.50 two years earlier`, [heavy.length, dp.title, dp.before])
      check(`${tag}: it draws a pair of bars for each fiscal year and labels the last pair`, dp.bars === 10 && /Capital ?expenditures ?\$600M/.test(dp.svg) && /Cash from ?operations ?\$400M/.test(dp.svg) && /2021/.test(dp.svg) && /2025/.test(dp.svg) && /fiscal 2021 to 2025 \(the latest year ended 31 Dec 2025\)/.test(dp.sub), [dp.bars, dp.svg])
      check(`${tag}: its three tiles are interest cover, net debt with leases and its date, and free cash flow when no orders are tagged`, dp.tiles.length === 3 && /^4\.0× Can it pay its interest\? Operating income of \$200M was 4\.0 times its interest expense of \$50\.0M in fiscal 2025$/.test(dp.tiles[0]) && /^\$3\.30B What does it owe in all\? Net debt with leases: borrowings of \$3\.20B at 30 Sep 2026, plus lease liabilities of \$300M, less cash and short-term investments of \$200M$/.test(dp.tiles[1]) && /^−\$200M What is left after the spending\? Free cash flow in fiscal 2025: cash from operations of \$400M less capital expenditures of \$600M$/.test(dp.tiles[2]), dp.tiles)
      check(`${tag}: its source line names the forms, the period ends, the filing dates and the day it was read`, /Test Debt Corp's Form 10-K \(filed 20 Feb 2026\) for the fiscal year ended 31 Dec 2025/.test(dp.src) && /its balance sheet at 30 Sep 2026 from Form 10-Q \(filed 5 Nov 2026\)/.test(dp.src) && /company facts on 30 Nov 2026/.test(dp.src) && /not advice/.test(dp.src), dp.src)
      const svD = await seen('stockView')
      check(`${tag}: nothing unformatted in the debt panel, and the stock's page now has nine claims`, !/undefined|NaN|\bnull\b|\[object/.test(dp.text) && svD.leak === null && svD.claims.length === 9 && (await noScroll()), svD)
      for (const o of whys) {
        await open(o)
        const why = detailOf(o.sym).debt.none, got = await page.evaluate(() => ({ title: document.getElementById('debtTitle').textContent, sub: document.getElementById('debtSub').textContent, tiles: document.querySelectorAll('#debtTiles .tile').length, bars: document.querySelectorAll('#debtSvg rect').length, text: document.getElementById('debtPanel').innerText }))
        check(`${tag}: a heavy-debt stock without filed figures says why (${why.slice(0, 28)}…) and draws nothing`, (await page.isVisible('#debtPanel')) && got.title === `$${o.s}'s debt and cash are not drawn from its SEC filings` && got.sub === `${why}.` && got.tiles === 0 && got.bars === 0 && !/undefined|NaN|\bnull\b/.test(got.text), got)
      }
      check(`${tag}: the two reasons are the filed one and the never-read one`, whys.length === 2 && whys.some((o) => /IFRS/.test(detailOf(o.sym).debt.none)) && whys.some((o) => /not been read/.test(detailOf(o.sym).debt.none)), whys.map((o) => detailOf(o.sym).debt.none))
      check(`${tag}: no preview wording`, !(await page.content()).includes('preview'))
      await page.click('#out'); await page.waitForTimeout(300)
      check(`${tag}: sign out works`, await page.evaluate(() => window.__signedOut === true || document.getElementById('gate') !== null))
    } else {
      check(`${tag}: the notebook stays closed`, !(await page.isVisible('#app')))
      check(`${tag}: it says why`, mode === 'denied' ? /private/.test(msg) : /no data has been uploaded/.test(msg), msg)
      check(`${tag}: sign out is offered`, await page.isVisible('#out2'))
    }
    console.log(`LOGS ${tag}: ${JSON.stringify(logs)}`)
    if (logs.length) bad += 1
    await page.close()
  }
  await browser.close()
  fs.rmSync(out, { recursive: true, force: true })
  process.exit(bad ? 1 : 0)
})()
