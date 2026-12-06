// Browser check of options.html against its data, as served (GitHub Pages or AzizValue): every type and duration
// for each ticker given, the tips section, saved states, the list, and the phone width. Exit 1 on any failure.
//   ROOT=<folder with options.html, options/engine.js, data/options/> PASS=<passphrase> node options/check-page.mjs TICKERS...
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright') // the global install: a bare ESM import only looks in node_modules
import { readFileSync, existsSync } from 'node:fs'
const ROOT = process.env.ROOT, PASS = process.env.PASS ?? ''
const { BUCKETS, daysToExpiry, nyDate } = await import(`${ROOT}/options/engine.js`)
const tickers = process.argv.slice(2)
let fails = 0
const ok = (c, m) => { if (!c) { fails += 1; console.log('FAIL ' + m) } }
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const open = async (hash, vp = { width: 1280, height: 900 }, storage) => {
  const ctx = await b.newContext({ viewport: vp, timezoneId: 'Asia/Riyadh' })
  const p = await ctx.newPage()
  p.errs = []
  p.on('pageerror', (e) => p.errs.push(e.message))
  p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) p.errs.push(m.text()) })
  await p.route('http://localhost:8990/**', (r) => {
    const f = ROOT + decodeURIComponent(new URL(r.request().url()).pathname)
    if (!existsSync(f)) return r.fulfill({ status: 404, body: '' })
    const type = f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'text/javascript' : 'application/json'
    r.fulfill({ status: 200, contentType: type, body: readFileSync(f) })
  })
  if (storage) await p.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)) }, storage)
  await p.goto(`http://localhost:8990/options.html${hash}`, { waitUntil: 'networkidle' })
  if (PASS && await p.locator('#tool .panel').isHidden()) {
    const box = p.locator('#passIn')
    await box.fill(PASS); await p.click('#passGo')
  }
  await p.waitForFunction(() => !document.querySelector('#tool .panel')?.hidden && document.querySelectorAll('#list tbody tr').length > 0, null, { timeout: 60000 })
  return p
}
const state = (p) => p.evaluate(() => ({
  dur: [...document.querySelectorAll('#durChips button')].map((e) => ({ k: e.dataset.bucket, on: e.getAttribute('aria-pressed') === 'true', txt: e.innerText.replace(/\s+/g, ' ') })),
  dates: [...document.querySelectorAll('#dateChips button')].map((e) => ({ e: e.dataset.expiry, on: e.getAttribute('aria-pressed') === 'true' })),
  out: document.getElementById('out').innerText,
  legs: document.querySelectorAll('#out .leg').length,
  advice: document.querySelectorAll('#out .advice').length, shapes: document.querySelectorAll('#out .advice .shape').length, tips: document.querySelectorAll('#out .advice li').length,
  text: document.body.innerText,
  overflow: document.documentElement.scrollWidth - window.innerWidth,
}))
const bad = (s) => /undefined|NaN|Invalid Date|\bnull\b|Infinity|\$-|-\$|≈ \$0\.00 باليوم/.test(s)
const setTicker = async (p, t) => { await p.fill('#ticker', t); await p.fill('#amount', '100k'); await p.locator('#amount').press('Enter'); await p.waitForFunction((t) => document.getElementById('out').innerText.includes(t), t, { timeout: 30000 }).catch(() => {}); await p.waitForTimeout(300) }

const p = await open('')
const today = nyDate()
let combos = 0, adviceSeen = 0
for (const t of tickers) {
  await setTicker(p, t)
  for (const type of ['C', 'P']) {
    await p.click(`#typeChips button[data-type="${type}"]`); await p.waitForTimeout(150)
    for (const [i, bk] of BUCKETS.entries()) {
      await p.click(`#durChips button[data-bucket="${bk.key}"]`); await p.waitForTimeout(150)
      const s = await state(p); combos += 1
      const tag = `${t} ${type} ${bk.key}`
      ok(s.dur.length === BUCKETS.length, `${tag}: ${s.dur.length} duration chips`)
      ok(s.dur.filter((d) => d.on).length === 1 && s.dur[i].on, `${tag}: its chip is the one lit`)
      ok(!s.dates.some((d) => d.on), `${tag}: no date lit under a duration`)
      // every date shown belongs to the duration (the first also takes 7-19 days); counted from today or the data's day
      for (const d of s.dates) { const n = daysToExpiry(d.e, today); ok(n >= (i === 0 ? 7 : bk.lo - 6) && n < bk.hi, `${tag}: date ${d.e} (${n} days) outside the duration`) }
      ok(s.legs <= 6, `${tag}: ${s.legs} legs`)
      ok(!bad(s.out) && !bad(s.dur.map((d) => d.txt).join(' ')), `${tag}: a broken value in the answer: ${(s.out.match(/.{0,30}(undefined|NaN|Invalid Date|null|Infinity).{0,30}/) ?? [''])[0]}`)
      ok(s.out.trim().length > 20, `${tag}: empty answer`)
      if (s.dates.length) { ok(s.advice === 1 && s.shapes === 6 && s.tips >= 1, `${tag}: advice ${s.advice} blocks, ${s.shapes} shapes, ${s.tips} tips`); adviceSeen += 1 }
      else ok(s.advice === 0, `${tag}: advice without dates`)
      if (['SPX', 'NDX', 'RUT'].includes(t) && s.legs) { // two symbols for one date and strike: each leg names its own
        const names = await p.evaluate(() => [...document.querySelectorAll('#out .leg .name')].map((e) => e.innerText))
        ok(names.every((n) => /SPXW? \((AM|PM)\)|NDXP? \((AM|PM)\)|RUTW? \((AM|PM)\)/.test(n)), `${tag}: a leg without its symbol: ${names.join(' | ')}`)
      }
      if (['SPY', 'AAPL', 'XSP'].includes(t) && s.legs) ok(!/\((AM|PM)\)/.test(s.out), `${tag}: a single-symbol ticker shows a settlement tag`)
      // a date: the duration stays lit, the date lights, the answer names it
      if (s.dates.length) {
        const pick = s.dates[s.dates.length - 1].e
        await p.click(`#dateChips button[data-expiry="${pick}"]`); await p.waitForTimeout(150)
        const s2 = await state(p)
        ok(s2.dur[i].on && s2.dur.filter((d) => d.on).length === 1, `${tag}: duration not lit with date ${pick}`)
        ok(s2.dates.filter((d) => d.on).map((d) => d.e).join() === pick, `${tag}: date ${pick} not the one lit`)
        ok(!bad(s2.out) && s2.legs <= 6, `${tag} ${pick}: broken answer`)
        ok(s2.advice === 1 && s2.shapes === 6, `${tag} ${pick}: advice ${s2.advice} blocks, ${s2.shapes} shapes`)
        if (type === 'C' && i === 3) { // switching type with a date selected must not break
          await p.click('#typeChips button[data-type="P"]'); await p.waitForTimeout(150)
          const s3 = await state(p); ok(!bad(s3.out) && s3.dur.filter((d) => d.on).length === 1, `${tag}: switching to Put with a date selected`)
          await p.click('#typeChips button[data-type="C"]'); await p.waitForTimeout(150)
        }
        await p.click(`#durChips button[data-bucket="${bk.key}"]`); await p.waitForTimeout(100)
        const s4 = await state(p); ok(!s4.dates.some((d) => d.on) && s4.dur[i].on, `${tag}: clicking the lit duration returns to the whole duration`)
      }
    }
  }
}
// the list: one row per ticker, each duration's column, no broken cells
const index = JSON.parse(await p.evaluate(() => JSON.stringify(window.__idx ?? null))) // not exposed: count rows instead
for (const bk of BUCKETS) {
  await p.click(`#durChips button[data-bucket="${bk.key}"]`); await p.waitForTimeout(200)
  const rows = await p.evaluate(() => [...document.querySelectorAll('#list tbody tr')].map((r) => r.innerText.replace(/\s+/g, ' ')))
  ok(rows.length > 600, `list ${bk.key}: ${rows.length} rows`)
  ok(!rows.some(bad), `list ${bk.key}: broken cell: ${rows.find(bad)}`)
  if (bk.key === 'y3') console.log('list y3 top:', rows.slice(0, 3).join(' | '))
}
ok(p.errs.length === 0, `page errors: ${p.errs.join(' ; ')}`)

// a ticker switch with a date selected that the next ticker does not list
await setTicker(p, tickers[0]); await p.click('#durChips button[data-bucket="m1"]'); await p.waitForTimeout(150)
const first = (await state(p)).dates[0]?.e
if (first) { await p.click(`#dateChips button[data-expiry="${first}"]`); await setTicker(p, 'EOSE'); const s = await state(p); ok(!bad(s.out) && s.dur.filter((d) => d.on).length === 1, 'ticker switch with a date selected') }

// saved state from the old page: 'y2' still means something; a bogus bucket falls back; a far date
for (const [sel, want] of [[{ bucket: 'y2' }, 'y2'], [{ bucket: 'zz' }, 'm6'], [{ expiry: '2031-12-19' }, null], [{ expiry: '2020-01-17' }, null]]) {
  const q = await open('', undefined, { 'optliq:form2': { ticker: 'SPX', amount: '250k', type: 'C', sel } })
  await q.waitForTimeout(800)
  const s = await state(q)
  ok(s.dur.filter((d) => d.on).length === 1 && (!want || s.dur.find((d) => d.on).k === want), `saved ${JSON.stringify(sel)}: lit ${s.dur.filter((d) => d.on).map((d) => d.k)}`)
  ok(!bad(s.out) && q.errs.length === 0, `saved ${JSON.stringify(sel)}: ${q.errs.join(';')}`)
  await q.context().close()
}
// phone: nothing wider than the screen, six chips and the dates fit
const m = await open('#SPX', { width: 390, height: 844 })
await setTicker(m, 'SPX')
for (const bk of BUCKETS) { await m.click(`#durChips button[data-bucket="${bk.key}"]`); await m.waitForTimeout(150); const s = await state(m); ok(s.overflow <= 0, `phone ${bk.key}: page ${s.overflow}px wider than the screen`) }
ok(m.errs.length === 0, `phone errors: ${m.errs.join(';')}`)
await m.screenshot({ path: process.env.SHOT ?? '/dev/null', fullPage: false }).catch(() => {})
console.log(`${combos} ticker/type/duration combinations, ${adviceSeen} with advice, ${fails} failures`)
await b.close()
process.exit(fails ? 1 : 0)
