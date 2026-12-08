import { test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import zlib from 'node:zlib'
import { seal, open, publicFromPrivate } from '../scripts/site/crypto.js'
import { azizValue, whyMissing, whyFar, MODELS, FAMILIES } from '../scripts/site/aziz.js'
import { extraModels, ownMedian, peerMedians, R } from '../scripts/site/models.js'
import { buildSnapshot, bucketOf, dbBucketOf, keyNumbers, suspect, statementsSource } from '../scripts/site/snapshot.js'
import { hostedPage } from '../scripts/site/build.js'
import { documentsOf } from '../scripts/site/upload.js'
import { sessionOf, rowsOf, layQuotes } from '../scripts/site/quotes.js'
import { valuationChart, multipleHistory, listing, flatRun, fullHist, whatIf } from '../scripts/site/zones.js'
import { deSpac } from '../scripts/site/listing.js'
import { forwardRow } from '../scripts/site/fwdlog.js'
import { merge as mergeBreadth, breadthPanel } from '../scripts/site/breadth.js'
import { buybacks } from '../scripts/site/buybacks.js'
import { signals, applying, interesting } from '../scripts/site/signals.js'
import { pace, ownSeries } from '../scripts/site/pace.js'
import { monthly, daily, withOlder } from '../scripts/site/market.js'
import { race } from '../scripts/site/pace.js'
import { extract, debtPanel, balanceAt } from '../scripts/site/debt.js'

const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } })

test('a sealed snapshot opens only with the private key, and not after tampering', () => {
  const data = zlib.gzipSync(Buffer.from(JSON.stringify({ stocks: [{ s: 'NVDA', c: 149.3 }], note: 'x'.repeat(5000) })))
  const box = seal(publicFromPrivate(privateKey), data)
  assert.ok(!JSON.stringify(box).includes('NVDA'))
  assert.deepEqual(open(privateKey, box), data)
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey
  assert.throws(() => open(other, box))
  const bad = Buffer.from(box.d, 'base64'); bad[3] ^= 1
  assert.throws(() => open(privateKey, { ...box, d: bad.toString('base64') }))
  assert.throws(() => open(privateKey, { ...box, v: 2 }), /unknown snapshot format/)
})

// A computed stock as scripts/site/compute.cjs writes it.
const stock = (over = {}) => ({ sym: 'NASDAQ:AAA', fav: true, market: 'us', quoteAt: Date.UTC(2026, 10, 27), hasFin: true, noFin: false, months: 60, peNow: 20,
  q: { description: 'Aaa Inc', close: 100, change: -1.234, currency: 'USD', sector: 'Tech', price_book_fq: 5, return_on_equity: 30, net_debt_fq: -1e9, net_income_ttm: 5e9, total_revenue_ttm: 2e10, earnings_per_share_diluted_ttm: 5 },
  in: { eps: 5, rev: 2e10, ebitda: 8e9, fcf: 4e9, epsNorm: 4, g: 0.2 }, score: 7.26, years: [{ y: 2025, rev: 2e10, ni: 5e9 }],
  fair: { profile: 'Growth / tech', blend: 118, capped: [], reit: false, values: { pe: 120, pen: 110, peg: 100, dcf: 130, graham: 30, ev: 125, ps: 115, pb: null, pbj: null, cash: 4 } }, ...over })

test('Aziz Value is the average of the families, each the average of its counted models; the outlier and the cash floor are named', () => {
  const a = azizValue(stock())
  const by = Object.fromEntries(a.models.map((m) => [m.k, m]))
  assert.equal(a.used, 6)
  assert.deepEqual(a.families.map((f) => [f.k, f.v, f.n]), [['earn', 110, 3], ['cash', 127.5, 2], ['sales', 115, 1]]) // pe pen peg | dcf ev | ps
  assert.equal(a.az, (110 + 127.5 + 115) / 3)
  assert.equal(a.note, null)
  assert.match(by.graham.why, /under a third/) // 30 against a middle of 115
  assert.match(by.graham.why, /earnings \$5\.00 x book value \$20\.00 a share/) // close 100 / P/B 5
  assert.match(by.graham.why, /Aziz Value to \$110\.83\./) // earnings family (120+110+100+30)/4 = 90; (90+127.5+115)/3
  assert.equal(by.graham.used, false)
  assert.match(by.cash.why, /floor/)
  assert.match(by.pbj.why, /P\/B is above 4/)
  assert.deepEqual(a.models.map((m) => m.k), MODELS.map(([k]) => k))
  assert.ok(MODELS.every(([, , fam]) => FAMILIES[fam]) && !a.models.some((m) => m.k === 'pb')) // pb has no value for any stock yet
  // every model without a value, or left out, says why; a counted one has no reason
  for (const m of a.models) assert.equal(m.used, m.why == null, m.k)
})

test('the added models: forecasts on the usual multiple, own-history medians, the industry, earnings power, dividends', () => {
  const now = Date.UTC(2026, 10, 29), t0 = Date.UTC(2024, 0, 15) / 1000
  const s = stock({ q: { ...stock().q, earnings_per_share_forecast_next_fy: 6, revenue_forecast_next_fy: 2.4e10, total_shares_outstanding: 1e9, free_cash_flow_ttm: 4e9, gross_margin: 50, oper_income_ttm: 6e9, dividends_yield: 3, dividend_payout_ratio_ttm: 60, price_sales_current: 5, industry: 'Widgets' },
    in: { ...stock().in, shares: 1e9 }, hist: [{ y: 2023, fcf: 2e9, gp: 8e9, shares: 1e9 }, { y: 2024, fcf: 3e9, gp: 9e9, shares: 1e9 }],
    px: { t: Array.from({ length: 24 }, (_, i) => t0 + i * 30.44 * 86400), c: Array.from({ length: 24 }, () => 60) } })
  // review fix 6 (POST-HOC 2026-12-01): a fiscal year is read from 3 months after its end, as the engine's liveContext:
  // 30 times 2023's $2 a share from March 2024 to February 2025 (12 months), 20 times 2024's $3 from March 2025 (10)
  assert.equal(ownMedian(s, (r) => r.fcf, now), 30)
  const e = extraModels(s, { Widgets: { pe: 25, ps: 4 } }, now)
  assert.equal(e.fpe.v, 6 * (120 / 5)) // next year's EPS on the usual P/E the engine found (120 / 5)
  assert.equal(e.fps.v, (115 * 2.4e10) / 2e10) // review fix 2: the usual P/S times forecast sales over 12-month sales
  assert.equal(e.pfcf.v, (4e9 / 1e9) * 30)
  assert.equal(e.peerPE.v, 5 * 25)
  assert.equal(e.peerPS.v, (100 / 5) * 4)
  assert.ok(Math.abs(e.epv.v - ((6e9 * 0.79) / R + 1e9) / 1e9) < 1e-9) // net cash of $1B added back
  assert.ok(Math.abs(e.ddm.v - (3 * 1.05) / (R - 0.05)) < 1e-9) // growth = ROE 30% x 40% kept, capped at 5%
  assert.match(e.rdcf.why, /not yet profitable/)
  const none = extraModels(stock({ market: 'us' }), {}, now)
  assert.match(none.fpe.why, /No analyst forecast/)
  assert.match(none.pfcf.why, /Too few months|not reported|negative/)
  assert.match(none.peerPE.why, /Fewer than 5/)
  assert.match(none.ddm.why, /pays no dividend/)
  assert.match(extraModels(stock({ fair: { ...stock().fair, profile: 'Financial' } }), {}, now).epv.why, /bank or insurer/)
  const peers = peerMedians(Array.from({ length: 6 }, (_, i) => ({ market: 'us', peNow: 10 + i, q: { industry: 'Widgets', price_sales_current: 2 + i } })).concat([{ market: 'us', peNow: 9, q: { industry: 'Rare', price_sales_current: 1 } }]))
  assert.deepEqual([peers.Widgets.pe, peers.Widgets.ps, peers.Rare.pe], [12.5, 4.5, null])
})

test('a bank drops its DCF; a loss-maker and a company with no sales say why', () => {
  const bank = azizValue(stock({ fair: { profile: 'Financial', capped: [], values: { pe: 295, pen: 281, peg: 436, dcf: 1762, graham: 254, ps: 305, pbj: 287 } }, in: { eps: 23, rev: 3e11, ebitda: null, fcf: 1.5e11, epsNorm: 16, g: 0.18 } }))
  const b = Object.fromEntries(bank.models.map((m) => [m.k, m]))
  assert.match(b.dcf.why, /bank or insurer/)
  assert.match(b.ev.why, /No EBITDA/)
  assert.match(b.cash.why, /belongs to its clients/)
  assert.equal(bank.used, 6)
  assert.deepEqual(bank.families.map((f) => f.k), ['earn', 'sales', 'assets'])
  const loss = stock({ q: { ...stock().q, earnings_per_share_diluted_ttm: -2, net_income_ttm: -1e9, return_on_equity: -20, price_book_fq: 2, net_debt_fq: 5e8 }, in: { eps: -2, rev: 6e9, ebitda: -2e9, fcf: -4e9, epsNorm: -5, g: 0.4 }, fair: { profile: 'Unprofitable growth', capped: [], values: { ps: 13.2 } } })
  const l = azizValue(loss)
  assert.equal(l.az, 13.2)
  assert.equal(l.used, 1)
  assert.match(whyMissing('pe', loss), /lost money/)
  assert.match(whyMissing('dcf', loss), /negative/)
  assert.match(whyMissing('ev', loss), /EBITDA is negative/)
  assert.match(whyMissing('pen', loss), /average earnings/)
  assert.match(whyMissing('cash', loss), /more debt than cash/)
  const pre = azizValue(stock({ fair: { profile: 'Pre-revenue', capped: [], values: { cash: 2 } }, in: { eps: -1, rev: 0, ebitda: -1e8, fcf: -1e8, epsNorm: -1, g: null } }))
  assert.equal(pre.az, null)
  assert.match(pre.note, /no sales yet/)
  assert.equal(azizValue(stock({ q: null })).note, 'No saved price for this stock yet')
  assert.match(azizValue(stock({ hasFin: false })).note, /No annual financial statements/)
})

test('the snapshot has a short row per stock, its details in its bucket, and does not rank a suspect value', () => {
  const split = stock({ sym: 'NASDAQ:SPLT', q: { ...stock().q, close: 10 } }) // models near 115 against a $10 price
  const snap = buildSnapshot({ stocks: [stock(), split, stock({ sym: 'TADAWUL:1120', market: 'sa', fav: false, q: null, fair: null, quoteAt: null })] }, Date.UTC(2026, 10, 29))
  const [a, s, sa] = snap.stocks
  assert.deepEqual({ sym: a.sym, s: a.s, x: a.x, m: a.m, fav: a.fav, c: a.c, ch: a.ch, u: a.u, note: a.note, sus: a.sus, p: a.p, at: a.at, cur: a.cur }, { sym: 'NASDAQ:AAA', s: 'AAA', x: 'NASDAQ', m: 'us', fav: true, c: 100, ch: -1.23, u: 6, note: null, sus: false, p: true, at: '2026-11-27', cur: 'USD' })
  assert.ok(Math.abs(a.az - 117.5) < 0.001)
  assert.equal(a.nf, 3)
  assert.equal(s.sus, true)
  assert.match(s.note, /11\.8 times the price, and its share count cannot be checked \(no market value is saved\)/) // rule V1 (every.js)
  assert.equal(sa.az, null)
  assert.equal(sa.cur, 'SAR')
  assert.equal(sa.note, 'No saved price for this stock yet')
  const d = snap.details[bucketOf('NASDAQ:AAA')]['NASDAQ:AAA']
  assert.equal(d.models.length, MODELS.length)
  assert.deepEqual(d.fams.map((f) => f.k), ['earn', 'cash', 'sales'])
  assert.equal(d.blend, 118)
  assert.equal(d.score, 7.3)
  assert.match(bucketOf('NASDAQ:NVDA'), /^b\d\d$/)
  assert.equal(suspect(250, 100), null)
  assert.match(suspect(20, 100), /under a third/)
})

test('the upload splits a snapshot into the list and one document per bucket, and refuses anything else', () => {
  const snap = buildSnapshot({ stocks: [stock(), stock({ sym: 'NYSE:BBB' })] }, Date.UTC(2026, 10, 29))
  const docs = documentsOf(snap)
  assert.equal(docs[0][0], 'site/snapshot')
  assert.equal(JSON.parse(docs[0][1].json).stocks.length, 2)
  assert.ok(!docs[0][1].json.includes('"models"')) // the list carries no details
  const paths = docs.slice(1).map(([p]) => p)
  assert.deepEqual(paths.sort(), [...new Set(['NASDAQ:AAA', 'NYSE:BBB'].map((x) => `site/d-${bucketOf(x)}`))].sort())
  assert.ok(JSON.parse(docs.find(([p]) => p === `site/d-${bucketOf('NYSE:BBB')}`)[1].json)['NYSE:BBB'].models.length)
  assert.throws(() => documentsOf({ v: 1, stocks: [{}] }), /version-2/)
  assert.throws(() => documentsOf({ ...snap, details: { '../x': {} } }), /unexpected details bucket/)
  assert.throws(() => documentsOf({ ...snap, details: { b00: { A: { pad: 'x'.repeat(1e6) } } } }), /over 1000 KB/) // POST-HOC 2026-12-08: 900 KB -> 1e6 bytes
})

// Plan A4d (2026-12-08): the list document neared Firestore's 1 MiB, the largest details document too.
test('A4d: the Pring and index-zone panels leave the list for their own document, read when the Market page opens', () => {
  const snap = { ...buildSnapshot({ stocks: [stock()] }, Date.UTC(2026, 10, 29)), pring: { last: -8.5 }, izones: { idx: { spx: {} } } }
  const docs = Object.fromEntries(documentsOf(snap)), list = JSON.parse(docs['site/snapshot'].json)
  assert.ok(!('pring' in list) && !('izones' in list))
  assert.deepEqual(JSON.parse(docs['site/market'].json), { pring: snap.pring, izones: snap.izones })
  assert.equal(documentsOf(snap)[0][0], 'site/snapshot') // still first: upload.js writes the first document last
  assert.ok(!('site/market' in Object.fromEntries(documentsOf({ ...snap, pring: undefined, izones: undefined }))))
  const page = hostedPage(fs.readFileSync('site/azizvalue.template.html', 'utf8'))
  assert.ok(page.includes("getDetail('@market')") && page.includes("db.doc('site/' + sym.slice(1))") && !/SNAP\.(pring|izones)/.test(page.replace('SNAP.pring || SNAP.izones', '')))
})

test('A4d: the details are spread over 64 documents, the page and the loader find them with the same rule; the stocks database keeps its 32', () => {
  const syms = Array.from({ length: 3000 }, (_, i) => `NASDAQ:T${i.toString(36).toUpperCase()}`), old = (sym) => `b${String([...sym].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 32).padStart(2, '0')}`
  assert.equal(new Set(syms.map((s) => bucketOf(s))).size, 64)
  for (const s of syms) assert.match(bucketOf(s), /^b\d\d$/) // upload.js accepts no other name
  assert.deepEqual(syms.map(dbBucketOf), syms.map(old)) // qsnap, fvlog, azdebt, aztang: the stocks page's own buckets, unchanged
  assert.ok(fs.readFileSync('pages/stocks.app.js', 'utf8').includes('>>> 0, 7) % 32)'))
  const page = hostedPage(fs.readFileSync('site/azizvalue.template.html', 'utf8')), copies = [...fs.readFileSync('site/azizvalue.template.html', 'utf8').matchAll(/const bucketOf = (\(sym\) => .*)/g), ...page.matchAll(/const bucketOf = (\(sym\) => .*)/g)]
  assert.equal(copies.length, 3) // the template's (the preview), and in the hosted page the loader's and the template's again
  for (const [, src] of copies) { const f = new Function(`return ${src}`)(); assert.deepEqual(syms.slice(0, 200).map(f), syms.slice(0, 200).map((s) => bucketOf(s))) }
  for (const f of ['scripts/site/compute.cjs', 'scripts/site/debt.js', 'scripts/site/tangible.js']) assert.ok(fs.readFileSync(f, 'utf8').includes('dbBucketOf'), f)
})

test('daily quotes: the session comes from the reference bars, an open session keeps the previous close', () => {
  const bar = (iso) => Date.parse(iso) / 1000
  // SPY-like bars open 14:30 UTC: Wed 25 Nov, (Thanksgiving), Fri 27, Mon 30 Nov, Tue 1 Dec
  const us = { bars: { t: ['2026-11-25T14:30Z', '2026-11-27T14:30Z', '2026-11-30T14:30Z', '2026-12-01T14:30Z'].map(bar) } }
  assert.deepEqual(sessionOf(us, 'us', Date.parse('2026-12-01T16:40Z')), { date: '2026-11-30', open: true }) // 11:40 New York
  assert.deepEqual(sessionOf(us, 'us', Date.parse('2026-12-01T22:23Z')), { date: '2026-12-01', open: false }) // 01:23 Riyadh
  assert.deepEqual(sessionOf({ bars: { t: us.bars.t.slice(0, 2) } }, 'us', Date.parse('2026-11-28T15:00Z')), { date: '2026-11-27', open: false }) // a Saturday
  const sa = { bars: { t: ['2026-11-30T07:00Z', '2026-12-01T07:00Z'].map(bar) } } // Tadawul opens 10:00 Riyadh
  assert.deepEqual(sessionOf(sa, 'sa', Date.parse('2026-12-01T11:00Z')), { date: '2026-11-30', open: true }) // 14:00 Riyadh
  assert.deepEqual(sessionOf(sa, 'sa', Date.parse('2026-12-01T12:30Z')), { date: '2026-12-01', open: false }) // 15:30 Riyadh
  assert.throws(() => sessionOf({ bars: { t: [1] } }, 'sa'), /fewer than 2/)

  const resp = { success: true, partial: false, data: {
    'X:A': { description: 'A Co', currency: 'USD', close: 10.5, change: 5, change_abs: 0.5, volume: 1200, price_52_week_high: 12 },
    'X:B': { close: 0, change_abs: 0, volume: 0 }, 'X:C': { close: 7, change: 0, change_abs: 0, volume: 0 } },
    missing: [{ symbol: 'X:D', reason: 'Quote data not found' }] }
  const asked = ['X:A', 'X:B', 'X:C', 'X:D', 'X:E']
  const closed = rowsOf(resp, asked)
  assert.deepEqual(closed.rows, { 'X:A': { description: 'A Co', currency: 'USD', close: 10.5, change: 5, volume: 1200, price_52_week_high: 12 } })
  assert.deepEqual(closed.lost, { 'X:B': 'no price', 'X:C': 'no trade that session (volume 0)', 'X:D': 'TradingView: Quote data not found', 'X:E': 'not answered' })
  const open = rowsOf(resp, asked, true)
  assert.deepEqual(open.rows['X:A'], { description: 'A Co', currency: 'USD', close: 10, change: null, volume: null }) // never a zero, never today's price
  assert.deepEqual(open.rows['X:C'], { close: 7, change: null, volume: null })
  assert.equal(rowsOf({ success: true, data: { 'X:A': { close: 3 } } }, ['X:A'], true).lost['X:A'], 'session open and no change to take the previous close from')
  assert.match(rowsOf({ success: true, partial: true, data: {} }, ['X:A']).lost['X:A'], /partial/)
  assert.throws(() => rowsOf({ success: false, error: 'TOOL_QUOTA_EXCEEDED' }, ['A']), /not a batch answer/)
})

test('daily quotes are laid over the newest saved quote, which keeps its fundamentals', () => {
  const saved = { close: 100, change: 1, volume: 5, earnings_per_share_diluted_ttm: 4, market_cap_basic: 1e9, description: 'A Co' }
  const store = {
    'qsnap/b01': { rows: { X_A: { sym: 'X:A', at: 1000, row: saved }, X_B: { sym: 'X:B', at: 5000, row: { close: 20 } } } },
    'azq/old': { at: 2000, rows: { 'X:A': { close: 101, change: 1, volume: 7 } } },
    'azq/new': { at: 3000, rows: { 'X:A': { close: 110, change: null, volume: null }, 'X:B': { close: 21 }, 'X:S': { close: 30, currency: 'SAR', change: 2 }, 'X:Z': { close: 0 } } },
  }
  layQuotes(store)
  assert.ok(!Object.keys(store).some((k) => k.startsWith('azq/')))
  const rows = store['qsnap/azq'].rows
  assert.deepEqual(rows.X_A, { sym: 'X:A', at: 3000, row: { ...saved, close: 110, change: null, volume: null, saved_close: 100 } }) // fundamentals stay, unknowns are null; A4c (POST-HOC 2026-12-08): the saved close is kept beside the new one
  assert.equal(rows.X_B, undefined) // the saved quote is newer
  assert.deepEqual(rows.X_S, { sym: 'X:S', at: 3000, row: { close: 30, currency: 'SAR', change: 2 } }) // no saved quote: the row alone
  assert.equal(rows.X_Z, undefined) // never a zero
  const none = { 'qsnap/b01': store['qsnap/b01'] }
  assert.equal(layQuotes(none)['qsnap/azq'], undefined)
})

test('a key number is a value or a reason, never a blank', () => {
  const k = Object.fromEntries(keyNumbers(stock({ peNow: null, q: { ...stock().q, earnings_per_share_diluted_ttm: -1, dividends_yield: 0, price_target_1y: null } })).map((r) => [r.k, r]))
  assert.match(k.pe.why, /lost money/)
  assert.match(k.div.why, /pays no dividend/)
  assert.match(k.target.why, /No analyst/)
  assert.equal(k.margin.v, 25)
  for (const r of Object.values(k)) assert.ok((r.v == null) !== (r.why == null), r.k)
})

test('the hosted page carries no data, asks for sign-in, and keeps every build mark', () => {
  const template = fs.readFileSync('site/azizvalue.template.html', 'utf8')
  const page = hostedPage(template)
  assert.ok(!page.includes('/*DATA*/') && !page.includes('/*DETAILS*/') && !page.includes('Design preview') && !page.includes('first preview') && !page.includes('jsdelivr'))
  assert.ok(page.includes('[hidden]{display:none!important}')) // .wrap and .gate set display, which would un-hide them
  assert.ok(page.includes('window.azStart = (SNAP, getDetail, STORE = null) => {') && page.includes("db.doc('site/edits').set({ ops, at: Date.now() })"))
  assert.ok(page.includes('id="app" hidden') && page.includes("doc('site/snapshot')") && page.includes("doc('site/d-' + bucketOf(sym))") && page.includes('/__/firebase/init.js'))
  assert.throws(() => hostedPage(template.replace('<!--PILL-->', '')), /build mark/)
  for (const m of page.matchAll(/<script>\n([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(m[1])) // the scripts still parse
})

test('the rules template gives the site documents to the owner only', () => {
  const rules = fs.readFileSync('site/firestore.rules.template', 'utf8')
  assert.match(rules, /function isOwner\(\) \{[\s\S]*email_verified == true[\s\S]*== "__OWNER_EMAIL__"/)
  assert.match(rules, /match \/site\/\{doc\} \{\s*allow read: if isOwner\(\);\s*allow write: if doc == 'edits' && isOwner\(\)\s*&& request\.resource\.data\.keys\(\)\.hasOnly\(\['ops', 'at'\]\)/) // POST-HOC 2026-12-06: his edits only
  assert.equal((rules.match(/allow write/g) ?? []).length, 1) // the edits document only; the catch-all refuses the rest
  assert.match(rules, /match \/\{document=\*\*\}[\s\S]*allow read, write: if false/)
})

// ---- the valuation chart (scripts/site/zones.js, scripts/site/listing.js)
const monthT = (y, m) => Date.UTC(y, m, 1) / 1000
// `n` monthly bars ending 2026-10; a company with a December year end, steady 100 sales and 10 profit on 10 shares
const charted = (closes, over = {}) => {
  const t = closes.map((_, i) => monthT(2026, 9 - (closes.length - 1 - i)))
  const hist = [2019, 2020, 2021, 2022, 2023, 2024, 2025].map((y) => ({ y, rev: 100, ni: 10, eps: 1, fcf: 8, shares: 10 }))
  return { sym: 'NASDAQ:ZZZ', market: 'us', hasFin: true, quoteAt: Date.UTC(2026, 10, 27), fyEnd: Date.UTC(2025, 11, 31) / 1000, peNow: 20, hist, px: { t, c: closes }, fair: { profile: 'Profitable' },
    q: { close: 20, earnings_per_share_diluted_ttm: 1, total_revenue_ttm: 100, free_cash_flow_ttm: 8, market_cap_basic: 200, total_shares_outstanding: 10, price_sales_current: 2, price_free_cash_flow_ttm: 25, earnings_per_share_forecast_next_fy: 1.25, revenue_forecast_next_fy: 125 }, ...over }
}

test('the valuation chart: the multiple that fits, its five zones as prices, and the forecast only as a side number', () => {
  const closes = Array.from({ length: 50 }, (_, i) => 10 + i * 0.4) // P/E from 10 up to 29.6
  const v = valuationChart(charted(closes))
  assert.equal(v.k, 'pe'); assert.equal(v.points.length, 50); assert.deepEqual(v.points[0], ['2022-09', 10]); assert.deepEqual(v.points.at(-1), ['2026-10', 29.6])
  assert.equal(v.closes.length, 50); assert.equal(v.closes[0], 10); assert.equal(v.closes.at(-1), 29.6) // each month's close beside its multiple (earnings per share of 1)
  assert.deepEqual(v.bands, [13.92, 17.84, 21.76, 25.68]) // the 20th, 40th, 60th and 80th percentiles of 10 … 29.6
  assert.deepEqual(v.levels, [13.92, 17.84, 21.76, 25.68]) // times today's earnings per share of 1
  assert.equal(v.now, 20); assert.equal(v.zone, 2); assert.equal(v.fwd, 16) // 20 / 1.25, shown, never placed in a zone
  assert.equal(v.list.kind, 'first'); assert.equal(v.list.from, '2022-09')
  // a loss-maker is read on its sales; price x shares / sales
  const loss = valuationChart(charted(closes, { peNow: null, q: { ...charted(closes).q, earnings_per_share_diluted_ttm: -1 } }))
  assert.equal(loss.k, 'ps'); assert.equal(loss.points[0][1], 1); assert.match(loss.why, /not profitable/)
  assert.equal(loss.table.find((r) => r.k === 'pe').trail, null); assert.match(loss.table.find((r) => r.k === 'pe').whyTrail, /lost money/)
  // too little history says so, with the count; no sales says so
  assert.match(valuationChart(charted(closes.slice(0, 20))).none, /Only 20 months/)
  assert.match(valuationChart(charted(closes, { fair: { profile: 'Pre-revenue' } })).none, /no sales/)
  // profitable, but its earnings history is too short: falls back to free cash flow and says why
  const young = charted(closes); young.hist = young.hist.map((r) => (r.y < 2025 ? { ...r, eps: -1 } : r))
  const fb = valuationChart(young); assert.equal(fb.k, 'pfcf'); assert.match(fb.why, /read on its P\/FCF instead/)
})

test('the 12-month figure steps at each annual report (end + 75 days without quarters), and never looks ahead of the first one', () => {
  // (owner decision 2026-12-06, zones.js "history, quarterly": it moved on a straight line between fiscal-year ends before)
  const s = charted(Array.from({ length: 40 }, () => 30))
  s.hist = [{ y: 2024, eps: 1, rev: 100, shares: 10 }, { y: 2025, eps: 3, rev: 100, shares: 10 }]; s.q.earnings_per_share_diluted_ttm = 3
  const h = Object.fromEntries(multipleHistory(s, 'pe').points)
  assert.equal(h['2024-12'], undefined); assert.equal(h['2025-02'], undefined) // fiscal 2024 is public from 16 March 2025
  assert.equal(h['2025-03'], 30); assert.equal(h['2025-07'], 30); assert.equal(h['2026-02'], 30) // earnings 1 until the next report
  assert.equal(h['2026-03'], 10); assert.equal(h['2026-06'], 10) // then 3
})

test('a company that came through a shell starts at its own listing: by its SEC record, else by a price that sat still', () => {
  const spac = [9.95, 10.1, 10.4, 10.2, 11.8, 10.5, 10, 10.9, 10.2, 10.0, 16, 14, 16, 12, ...Array.from({ length: 59 }, (_, i) => 5 + i)] // 73 months: nine as a shell, with an announcement jump
  const s = charted(spac, { q: { ...charted(spac).q, earnings_per_share_diluted_ttm: -1 }, peNow: null })
  assert.equal(listing(s).i, 0) // the price alone cannot tell (the jump at the announcement breaks the still run); since C2 F2
  // (POST-HOC 2026-12-06) 73 months read as a 72-month window grown by the daily run, so the kind is 'window', still no cut
  const sub = { name: 'Rocket Co', formerNames: [{ name: 'Vector Acquisition Corp', from: '2020-08-07T00:00:00.000Z', to: '2021-07-30T00:00:00.000Z' }],
    filings: { recent: { form: ['10-K', '8-K', '8-K'], items: ['', '1.01,2.01,5.06,9.01', '7.01'], filingDate: ['2026-02-20', '2021-07-31', '2020-10-01'] } } }
  const first = new Date(s.px.t[0] * 1000).toISOString().slice(0, 10)
  const hit = deSpac(sub, first); assert.equal(hit.from, '2021-07'); assert.equal(hit.was, 'Vector Acquisition Corp'); assert.match(hit.src, /5\.06.*2021-07-31/)
  const v = valuationChart({ ...s, listed: hit })
  assert.equal(v.list.kind, 'sec'); assert.equal(v.list.cut, 9); assert.equal(v.points[0][0], '2021-07'); assert.ok(v.points.every((p) => p[0] >= '2021-07'))
  // a plain rename, or a shell 8-K from before the saved prices, is not a listing
  assert.equal(deSpac({ ...sub, formerNames: [{ name: 'Rocket Company Inc', to: '2023-01-01T00:00:00.000Z' }], filings: { recent: { form: ['8-K'], items: ['5.06'], filingDate: ['2015-01-01'] } } }, first), null)
  // no SEC record: a series from its first trade, starting near $10 and still for 8 months
  const still = charted([10, 10.02, 10.05, 10.01, 10.1, 10.12, 10.15, 10.2, 6, 7, ...Array.from({ length: 40 }, (_, i) => 8 + i)])
  assert.equal(flatRun(still.px.c), 8); assert.deepEqual([listing(still).kind, listing(still).i], ['flat', 8])
  // a series as long as the saved window is not a first trade, and a still start there is not read as a shell
  const windowed = charted([10, 10.02, 10.05, 10.01, 10.1, 10.12, 10.15, 10.2, ...Array.from({ length: 64 }, (_, i) => 12 + i)])
  assert.equal(windowed.px.c.length, 72); assert.equal(listing(windowed).kind, 'window')
})

test('in its listing year the share count is the first full year\'s, not the average diluted by the months before', () => {
  const closes = Array.from({ length: 40 }, () => 10), s = charted(closes, { listed: { from: '2023-07' } })
  s.hist = [{ y: 2022, rev: 100, shares: 2 }, { y: 2023, rev: 100, shares: 5 }, { y: 2024, rev: 100, shares: 10 }, { y: 2025, rev: 100, shares: 10 }]
  const h = Object.fromEntries(multipleHistory(s, 'ps').points)
  assert.equal(h['2023-07'], 1); assert.equal(h['2024-03'], 1) // 10 x 10 shares / 100, from the listing on
})

test('older fiscal years from a deeper fetch are added only when a shared year agrees', () => {
  const s = charted(Array.from({ length: 100 }, () => 20)) // prices from 2018-07, statements from 2019
  s.deep = { 2017: [80, 8, 0.8, 6], 2018: [90, 9, 0.9, 7], 2019: [100, 10, 1, 8] }
  assert.deepEqual(fullHist(s).slice(0, 2).map((r) => [r.y, r.rev, r.eps, r.shares]), [[2017, 80, 0.8, 10], [2018, 90, 0.9, 10]])
  assert.equal(multipleHistory(s, 'pe').points[0][0], '2018-07') // was 2020-01: the first fiscal year end used to be 2019-12
  assert.equal(multipleHistory({ ...s, deep: null }, 'pe').points[0][0], '2020-03') // fiscal 2019 public from its end + 75 days
  s.deep[2019] = [100, 10, 0.5, 8] // the shared year is on another share basis (a split since): nothing is added
  assert.equal(fullHist(s).length, 7); assert.equal(fullHist({ ...s, deep: { 2017: [80, 8, 0.8, 6] } }).length, 7) // and no shared year, no check, nothing added
})

test('a forward P/E reading is the price over next year\'s consensus EPS, and nothing when that is a loss or missing', () => {
  assert.deepEqual(forwardRow({ q: { close: 50, earnings_per_share_forecast_next_fy: 4 } }), [50, 4, 12.5])
  assert.equal(forwardRow({ q: { close: 50, earnings_per_share_forecast_next_fy: -1 } }), null); assert.equal(forwardRow({ q: { close: 50 } }), null); assert.equal(forwardRow({}), null)
})

test('buybacks: the yearly change in the share count over five years, what it did to EPS, and a reason when it cannot be read', () => {
  const hist = [2019, 2020, 2021, 2022, 2023, 2024, 2025].map((y, k) => ({ y, shares: 100 * 0.97 ** k, ni: 1000, eps: 1000 / (100 * 0.97 ** k) }))
  const b = buybacks({ hist, q: { market_cap_basic: 820, close: 10 } })
  assert.equal(b.kind, 'buying'); assert.equal(b.year, -0.03); assert.equal(b.span, 5); assert.equal(b.since, 2019); assert.equal(b.total, +(0.97 ** 6 - 1).toFixed(4)); assert.equal(b.now, 82)
  assert.ok(Math.abs(b.ni) < 1e-9 && Math.abs(b.eps - (1 / 0.97 - 1)) < 1e-9) // profit flat, EPS up 3.1% a year: all of it from fewer shares
  assert.equal(buybacks({ hist: hist.map((r, k) => ({ ...r, shares: 100 * 1.08 ** k })) }).kind, 'issuing'); assert.equal(buybacks({ hist: hist.map((r) => ({ ...r, shares: 100 })) }).kind, 'steady')
  // a year whose count is nonsense (EPS near zero) is dropped, not read as a buyback
  const odd = hist.map((r, k) => (k === 3 ? { ...r, shares: 1e6 } : r)); assert.equal(buybacks({ hist: odd }).years.length, 6); assert.equal(buybacks({ hist: odd }).kind, 'buying')
  // a loss year that stands far from two agreeing neighbours is dropped; a 40% fall in one year is not called a buyback
  assert.equal(buybacks({ hist: hist.map((r, k) => (k === 2 ? { ...r, shares: 170 } : r)) }).year, -0.03)
  assert.match(buybacks({ hist: hist.map((r, k) => (k >= 5 ? { ...r, shares: r.shares * 0.5 } : r)) }).none, /more than 30% in a single year/)
  assert.equal(buybacks({ hist, q: { market_cap_basic: 400, close: 10 } }).now, null) // today's count is far from the last year's: another share basis
  assert.match(buybacks({ hist: hist.slice(0, 2) }).none, /Only 2 fiscal years/); assert.match(buybacks({ hist: [] }).none, /No fiscal year/)
})

test('signals: each rule applies, does not apply, or says why it cannot be read', () => {
  const closes = Array.from({ length: 30 }, (_, i) => 10 + i) // rising to 39; the quote (2026-11-27) follows the last bar (2026-10)
  const base = charted(closes, { in: { ebitda: 50 }, q: { ...charted(closes).q, close: 40, net_debt_fq: 100, market_cap_basic: 400 } })
  const val = { k: 'pe', name: 'P/E', now: 20, median: 20, zone: 1 }, sig = signals(base, val, { kind: 'buying', year: -0.03, span: 5 })
  // momentum: 40 against 28 twelve months ago (+42.9%) and against the average of the last ten month ends, 31..39 and 40 (35.5)
  assert.deepEqual(sig.mom, { on: true, v: { r: 0.4286, a: 0.1268 } })
  assert.equal(signals({ ...base, q: { ...base.q, close: 20 } }, val, null).mom.on, false) // below both
  assert.match(signals({ ...base, quoteAt: Date.UTC(2027, 1, 1) }, val, null).mom.why, /too stale/); assert.match(signals(charted(closes.slice(0, 8)), val, null).mom.why, /13 are needed/)
  // debt: 100 of net debt on 50 of EBITDA is 2 times (not heavy); on 25 it is 4 times (heavy); net cash is never heavy; a bank is not read
  assert.deepEqual(sig.debt, { on: false, v: { e: 2, c: 0.25 } }); assert.equal(signals({ ...base, in: { ebitda: 25 } }, val, null).debt.on, true)
  assert.equal(signals({ ...base, in: { ebitda: -5 } }, val, null).debt.on, false); assert.equal(signals({ ...base, in: { ebitda: -5 }, q: { ...base.q, net_debt_fq: 130 } }, val, null).debt.on, true) // no EBITDA: 25%, then 32.5% of market value
  assert.equal(signals({ ...base, q: { ...base.q, net_debt_fq: -1 } }, val, null).debt.v.cash, true); assert.match(signals({ ...base, fair: { profile: 'Financial' } }, val, null).debt.why, /bank or insurer/)
  // the earnings record: 7 flat profitable years are neither steady (not higher at the end) nor cyclical
  assert.deepEqual([sig.steady.on, sig.cyc.on, sig.steady.v.n, sig.steady.v.l], [false, false, 7, 0])
  const grow = { ...base, hist: base.hist.map((r, k) => ({ ...r, eps: 1 + k * 0.1, ni: 10 + k })) }; assert.equal(signals(grow, val, null).steady.on, true)
  const lossy = { ...base, hist: base.hist.map((r, k) => (k === 3 ? { ...r, eps: -1 } : r)) }; assert.deepEqual([signals(lossy, val, null).cyc.on, signals(lossy, val, null).cyc.v.l, signals(lossy, val, null).cyc.v.w], [true, 1, -1])
  assert.match(signals({ ...base, hist: base.hist.slice(0, 3) }, val, null).steady.why, /Only 3 fiscal years/)
  // zones and buybacks
  assert.deepEqual([sig.acc.on, sig.sell.on, sig.bb.on], [true, false, true]); assert.match(signals(base, { none: 'No saved price for this stock yet' }, null).acc.why, /No saved price/)
  // expected return: P/E 20 at its usual 20 (no sentiment), earnings yield 5% with flat net income: 1 earns 0.5 in ten years, (1.5)^(1/10) - 1 = 4.14% a year
  assert.deepEqual([sig.ret.v.s, sig.ret.v.b, sig.ret.v.t, sig.ret.v.g, sig.ret.v.band, sig.ret.on], [0, 0.0414, 0.0414, 0, 'hold', false])
  const cheap = signals(grow, { ...val, now: 10, median: 20 }, null).ret // P/E 10 against a usual 20: 2^(1/10) - 1 = 7.18% a year from sentiment alone
  assert.equal(cheap.v.s, 0.0718); assert.equal(cheap.on, true); assert.equal(cheap.v.g, r4t((16 / 10) ** (1 / 6) - 1))
  assert.match(signals(base, { ...val, k: 'ps', name: 'P/S' }, null).ret.why, /read on its P\/S/); assert.match(signals({ ...base, hist: base.hist.map((r) => ({ ...r, ni: -5 })) }, val, null).ret.why, /not positive at both ends/)
  assert.match(signals(grow, { ...val, median: 54 }, null).ret.why, /middle P\/E of its history is 54/)
  assert.deepEqual(Object.keys(applying(sig)).sort(), ['acc', 'bb', 'mom'])
})
const r4t = (x) => +x.toFixed(4)

test('the growth line is 8% a year on top of consumer prices, and the risk line is 40% under the inflation-adjusted peak', () => {
  const ms = Array.from({ length: 61 }, (_, k) => `${2020 + Math.floor(k / 12)}-${String(k % 12 + 1).padStart(2, '0')}`) // 2020-01 .. 2025-01, 5 years
  const cpi = Object.fromEntries(ms.map((m, k) => [m, 100 * 1.02 ** (k / 12)])) // 2% a year
  const up = pace(ms, ms.map((_, k) => 50 * 1.12 ** (k / 12)), cpi) // 12% a year: ahead of 8% + 2%
  assert.equal(up.beat, true); assert.equal(up.cagr, 0.12); assert.equal(up.real, +(1.12 / 1.02 - 1).toFixed(4)); assert.equal(up.years, 5)
  assert.equal(up.base.at(-1), +(1.08 ** 5 * 1.02 ** 5 - 1).toFixed(3)); assert.equal(up.ret.at(-1), +(1.12 ** 5 - 1).toFixed(3)) // +62.2% against +76.2%
  assert.equal(up.dd, 0); assert.equal(up.longest, 0); assert.equal(up.floor.at(-1), +(0.6 * 1.12 ** 5 - 1).toFixed(3)) // always at its peak: the line is 60% of today
  assert.equal(pace(ms, ms.map((_, k) => 50 * 1.09 ** (k / 12)), cpi).beat, false) // 9% a year is behind 8% + 2%
  // a fall by half in month 12 that never recovers: 48 months later it is under the line for 49 months, over the 36-month limit;
  // the price first stood at 100 in month 0, and that 100 is worth 110.4 after 5 years of 2% inflation, so 50 is 54.7% under it, not 50%
  const fell = pace(ms, ms.map((_, k) => (k < 12 ? 100 : 50)), cpi)
  assert.equal(fell.under, 49); assert.equal(fell.longest, 49); assert.equal(fell.broke, true); assert.equal(fell.dd, +(50 / (100 * 1.02 ** 5) - 1).toFixed(4)); assert.equal(fell.beat, false)
  // a month with no published level takes the one before it; a first month with none says so
  const gap = { ...cpi }; delete gap['2022-06']; assert.equal(ms[29], '2022-06'); assert.equal(pace(ms, ms.map(() => 10), gap).base[29], +(1.08 ** (29 / 12) * (cpi['2022-05'] / 100) - 1).toFixed(3))
  assert.match(pace(['1990-01', '1990-02'], [1, 2], cpi).none, /No consumer-price level/)
  assert.deepEqual(monthly('observation_date,X\n2020-01-01,10.5\n2020-02-01,.\n2020-03-01,11'), { '2020-01': 10.5, '2020-03': 11 })
})

test('a stock gets the two lines from its own first month, and the two signals from them', () => {
  const closes = Array.from({ length: 60 }, (_, i) => 10 * 1.2 ** (i / 12)), s = charted(closes, { q: { ...charted(closes).q, close: 10 * 1.2 ** 5 } }) // bars 2021-11 .. 2026-10, quote 2026-11
  const own = ownSeries(s); assert.equal(own.months.length, 61); assert.deepEqual([own.months[0], own.months.at(-1)], ['2021-11', '2026-11'])
  const cpi = Object.fromEntries(own.months.map((m, k) => [m, 100 * 1.03 ** (k / 12)])), pc = pace(own.months, own.closes, cpi)
  const sig = signals(s, { none: 'x' }, null, pc)
  assert.deepEqual([sig.g8.on, sig.g8.v.n, sig.dd40.on, sig.dd40.v.d], [true, 0.2, false, 0])
  assert.match(signals(s, { none: 'x' }, null, pace(own.months.slice(-20), own.closes.slice(-20), cpi)).g8.why, /36 are needed/); assert.match(signals(s, { none: 'x' }, null, null).dd40.why, /No monthly prices/)
  assert.equal(ownSeries({ ...s, quoteAt: Date.UTC(2027, 3, 1) }), null) // prices five months older than the quote
})

test("this year's chart sets every series to 100 at last year's final close; the forecast map needs a positive forecast", () => {
  assert.deepEqual(daily('observation_date,X\n2025-12-31,200\n2026-01-01,\n2026-01-02,210\n2026-01-05,190'), [['2025-12-31', 200], ['2026-01-02', 210], ['2026-01-05', 190]])
  const r = race({ a: { name: 'A', src: 's', d: [['2025-12-31', 200], ['2026-01-02', 210], ['2026-01-05', 190]] } })
  assert.deepEqual(r.a.p, [['2025-12-31', 100], ['2026-01-02', 105], ['2026-01-05', 95]]); assert.equal(r.a.last, -0.05); assert.equal(r.a.from, '2025-12-31')
  const snap = buildSnapshot({ stocks: [stock({ q: { ...stock().q, market_cap_basic: 1e9, earnings_per_share_forecast_next_fy: 4 } }), stock({ sym: 'NYSE:BBB' })] }, Date.UTC(2026, 10, 28))
  assert.deepEqual([snap.stocks[0].fp, snap.stocks[0].xp], [25, 4e7]); assert.equal(snap.stocks[1].fp, undefined) // price 100 over a forecast of 4; 10 million shares x 4
})

test('an older series extends FRED only where FRED has nothing, and only when the shared months agree', () => {
  const fred = { '2017-01': 100, '2017-02': 110 }, older = { '2016-11': 90, '2016-12': 95, '2017-01': 100.05, '2017-02': 140 } // the newest month may still be forming
  assert.deepEqual(withOlder(fred, older), { '2016-11': 90, '2016-12': 95, '2017-01': 100, '2017-02': 110 })
  assert.throws(() => withOlder(fred, { ...older, '2017-01': 103, '2017-03': 1 }), /disagrees with FRED in 2017-01/)
  assert.throws(() => withOlder(fred, { '2016-11': 90, '2016-12': 95 }), /shares no month/)
})

// ---- debt and cash (scripts/site/debt.js): a hand-made SEC company-facts object, every expected number worked by hand
const xf = (start, end, val, filed, over = {}) => ({ ...(start ? { start } : {}), end, val, accn: `a-${filed}`, fy: +filed.slice(0, 4) - 1, fp: 'FY', form: '10-K', filed, ...over })
const yr = (y, val, filed = `${y + 1}-02-20`, over) => xf(`${y}-01-01`, `${y}-12-31`, val, filed, over)
const usd = (...rows) => ({ units: { USD: rows } })
const at25 = (val) => xf(null, '2025-12-31', val, '2026-02-20'), atQ1 = (val) => xf(null, '2026-03-31', val, '2026-05-01', { form: '10-Q', fp: 'Q1', fy: 2026 })
const facts = (over = {}) => ({ cik: 1234, entityName: 'Hand Made Corp', facts: { dei: {}, 'us-gaap': {
  // 2023 was first filed as 150 and restated to 160 in the next annual report; the 10-Q quarter is not a fiscal year
  NetCashProvidedByUsedInOperatingActivities: usd(yr(2021, 100), yr(2022, 120), yr(2023, 150), yr(2023, 160, '2025-02-20'), yr(2024, 200), yr(2025, 250), xf('2026-01-01', '2026-03-31', 40, '2026-05-01', { form: '10-Q', fp: 'Q1' })),
  PaymentsToAcquirePropertyPlantAndEquipment: usd(yr(2021, 30), yr(2022, 40), yr(2023, 45), yr(2025, 500)), // none for 2024
  PaymentsToAcquireProductiveAssets: usd(yr(2023, 99), yr(2024, 70)),
  InterestExpense: usd(yr(2024, 18)), InterestExpenseNonoperating: usd(yr(2025, 20)), OperatingIncomeLoss: usd(yr(2024, 80), yr(2025, 90)),
  // the year end: 800 after a year + 50 maturing + 30 short-term = 880 (LongTermDebt, 850, is the same debt and is not added)
  LongTermDebtNoncurrent: usd(at25(800), atQ1(790)), LongTermDebtCurrent: usd(at25(50)), ShortTermBorrowings: usd(at25(30)), LongTermDebt: usd(at25(850)), DebtCurrent: usd(atQ1(100)),
  CashAndCashEquivalentsAtCarryingValue: usd(at25(100), atQ1(90)), ShortTermInvestments: usd(at25(20)),
  OperatingLeaseLiabilityNoncurrent: usd(at25(60)), OperatingLeaseLiabilityCurrent: usd(at25(10)), FinanceLeaseLiability: usd(at25(5)),
  RevenueRemainingPerformanceObligation: usd(at25(900), atQ1(1000)), ...over } } })

test('debt and cash: fiscal years from the annual filings, the restated year, the fallback tags, and one balance-sheet date', () => {
  const row = extract(facts(), '2026-11-30')
  assert.deepEqual([row.cik, row.name, row.at, row.none], ['0000001234', 'Hand Made Corp', '2026-11-30', undefined])
  assert.deepEqual(row.fy.map((r) => [r.y, r.end, r.cfo.v, r.capex?.v ?? null]), [[2021, '2021-12-31', 100, 30], [2022, '2022-12-31', 120, 40], [2023, '2023-12-31', 160, 45], [2024, '2024-12-31', 200, 70], [2025, '2025-12-31', 250, 500]])
  assert.deepEqual(row.fy[2].cfo, { v: 160, end: '2023-12-31', form: '10-K', filed: '2025-02-20', tag: 'NetCashProvidedByUsedInOperatingActivities', accn: 'a-2025-02-20' }) // the latest filing of a restated year
  assert.deepEqual([row.fy[2].capex.tag, row.fy[3].capex.tag], ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets']) // the second tag only where the first is missing
  assert.deepEqual([row.fy[3].int.tag, row.fy[4].int.tag, row.fy[4].int.v, row.fy[4].oi.v, row.fy[0].int], ['InterestExpense', 'InterestExpenseNonoperating', 20, 90, undefined])
  // the latest date with cash AND borrowings is the quarter (790 + 100 of debt due within a year, 90 of cash); it has no leases, the year end does
  assert.deepEqual([row.bal.end, row.bal.debt.v, row.bal.debt.parts.map((p) => p.tag), row.bal.cash.v, row.bal.opl], ['2026-03-31', 890, ['LongTermDebtNoncurrent', 'DebtCurrent'], 90, null])
  assert.deepEqual([row.lease.end, row.lease.opl.v, row.lease.opl.parts.map((p) => p.tag), row.lease.finl.v], ['2025-12-31', 70, ['OperatingLeaseLiabilityNoncurrent', 'OperatingLeaseLiabilityCurrent'], 5])
  const yearEnd = balanceAt(facts(), '2025-12-31')
  assert.deepEqual([yearEnd.debt.v, yearEnd.debt.how, yearEnd.cash.v, yearEnd.cash.restricted], [880, 'debt due after a year plus debt due within a year', 120, undefined]) // 800 + 50 + 30; cash 100 + 20
  assert.deepEqual([row.rpo.v, row.rpo.end, row.rpo.form, row.rpo.filed], [1000, '2026-03-31', '10-Q', '2026-05-01'])
  // the borrowings rule, case by case, at the year end
  const debt = (over) => balanceAt(facts(over), '2025-12-31').debt, gone = { LongTermDebtNoncurrent: undefined }
  assert.deepEqual([debt({ DebtLongtermAndShorttermCombinedAmount: usd(at25(900)) }).v, debt({ DebtLongtermAndShorttermCombinedAmount: usd(at25(900)) }).how], [900, 'its own total of long- and short-term debt'])
  assert.deepEqual([debt(gone).v, debt(gone).how], [880, 'all long-term debt plus short-term borrowings']) // 850, current maturities included, + 30
  assert.equal(debt({ LongTermDebtCurrent: undefined, ShortTermBorrowings: undefined }).v, 850) // only the after-a-year part is tagged, and LongTermDebt is larger: it stands for both
  assert.equal(debt({ ...gone, LongTermDebt: undefined }), null)
  const leased = balanceAt(facts({ ...gone, LongTermDebt: undefined, LongTermDebtAndCapitalLeaseObligations: usd(at25(805)) }), '2025-12-31')
  assert.deepEqual([leased.debt.v, leased.debt.leaseIn], [885, true]) // 805 + 50 + 30
  assert.equal(debtPanel({ debtFacts: extract(facts({ ...gone, LongTermDebt: undefined, LongTermDebtAndCapitalLeaseObligations: usd(at25(805), atQ1(795)) }), '2026-11-30') }).ndl.v, 795 + 100 - 90 + 70) // the finance leases are inside that tag: not added again
  // POST-HOC rules: the same amount under two within-a-year tags is one debt; other short-term borrowings count when ShortTermBorrowings is not tagged; cash under its other tags
  assert.equal(debt({ ShortTermBorrowings: usd(at25(50)) }).v, 850); assert.equal(debt({ ShortTermBorrowings: undefined, CommercialPaper: usd(at25(7)), OtherShortTermBorrowings: usd(at25(4)) }).v, 861)
  const cashOf = (over) => balanceAt(facts({ CashAndCashEquivalentsAtCarryingValue: undefined, ...over }), '2025-12-31').cash
  assert.deepEqual([cashOf({ Cash: usd(at25(95)) }).v, cashOf({ CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents: usd(at25(110)) }).v, cashOf({ CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents: usd(at25(110)) }).restricted, cashOf({})], [115, 130, true, null])
})

test('debt and cash: the panel numbers behind the claim and the three tiles, each a value or its reason', () => {
  const p = debtPanel({ debtFacts: extract(facts(), '2026-11-30') })
  assert.deepEqual(p.years, [[2021, 30, 100], [2022, 40, 120], [2023, 45, 160], [2024, 70, 200], [2025, 500, 250]])
  assert.deepEqual([p.last, p.prev, p.fcf, p.productive], [{ y: 2025, capex: 500, cfo: 250, r: 2 }, { y: 2023, capex: 45, cfo: 160, r: 0.2813 }, -250, true]) // 500 / 250; 45 / 160
  assert.deepEqual(p.cover, { v: 4.5, oi: 90, int: 20 }) // 90 / 20
  assert.deepEqual(p.nd, { v: 800, end: '2026-03-31', debt: 890, cash: 90 })
  assert.deepEqual(p.ndl, { v: 875, end: '2026-03-31', debt: 890, cash: 90, lease: 75, leaseEnd: '2025-12-31' }) // 800 + the leases of the latest date that tags them, 70 + 5
  // the cross-check: the filed total stands when it is within 10% of the data source's total debt, with the leases (965) or without (890)
  const checked = (total) => debtPanel({ q: { total_debt_fq: total }, debtFacts: extract(facts(), '2026-11-30') })
  assert.deepEqual([checked(1000).nd.v, checked(850).ndl.v, checked(0).nd.v], [800, 875, 800])
  const off = checked(1300); assert.match(off.nd.why, /do not add up to the total debt the data source reports/); assert.deepEqual([off.nd.read, off.nd.vendor, off.nd.end, off.ndl, off.how, off.src.map((x) => x.k)], [965, 1300, '2026-03-31', off.nd, undefined, ['year', 'rpo']])
  assert.match(checked(700).ndl.why, /do not add up/)
  // a lease liability larger than the company's total liabilities is an error in the filing: not read, and said
  const bad = debtPanel({ debtFacts: extract(facts({ Liabilities: usd(at25(2000)), OperatingLeaseLiability: usd(at25(70000)) }), '2026-11-30') })
  assert.deepEqual([bad.nd.v, bad.ndl.v], [800, undefined]); assert.match(bad.ndl.why, /for 2025-12-31 is larger than its total liabilities/)
  assert.deepEqual(p.rpo, { v: 1000, end: '2026-03-31' })
  assert.deepEqual(p.src, [{ k: 'year', form: '10-K', end: '2025-12-31', filed: '2026-02-20' }, { k: 'bal', form: '10-Q', end: '2026-03-31', filed: '2026-05-01' }, { k: 'lease', form: '10-K', end: '2025-12-31', filed: '2026-02-20' }, { k: 'rpo', form: '10-Q', end: '2026-03-31', filed: '2026-05-01' }])
  // operating cash was negative: no ratio is read, the panel still stands; two years earlier negative: that year has none either
  const neg = debtPanel({ debtFacts: extract(facts({ NetCashProvidedByUsedInOperatingActivities: usd(yr(2021, 100), yr(2022, 120), yr(2023, -10), yr(2024, 200), yr(2025, -50)) }), '2026-11-30') })
  assert.deepEqual([neg.last, neg.prev.r, neg.fcf], [{ y: 2025, capex: 500, cfo: -50, r: null }, null, -550])
  // no year two before the latest (2023 is not at the SEC, and the years are still named by their dates); an operating loss; no interest tagged; no leases anywhere; no orders tagged
  const thin = debtPanel({ debtFacts: extract(facts({ NetCashProvidedByUsedInOperatingActivities: usd(yr(2021, 100), yr(2022, 120), yr(2024, 200), yr(2025, 250)), OperatingIncomeLoss: usd(yr(2025, -5)), OperatingLeaseLiabilityNoncurrent: undefined, RevenueRemainingPerformanceObligation: undefined }), '2026-11-30') })
  assert.deepEqual([thin.years.map((r) => r[0]), thin.prev, thin.rpo, thin.nd.v], [[2021, 2022, 2024, 2025], null, null, 800]); assert.match(thin.cover.why, /no operating income in fiscal 2025/); assert.deepEqual([thin.cover.oi, thin.cover.int], [-5, 20]); assert.match(thin.ndl.why, /No operating lease liability is tagged/)
  assert.match(debtPanel({ debtFacts: extract(facts({ InterestExpenseNonoperating: undefined }), '2026-11-30') }).cover.why, /interest expense is not tagged on its own for fiscal 2025/)
  assert.match(debtPanel({ debtFacts: extract(facts({ CashAndCashEquivalentsAtCarryingValue: undefined }), '2026-11-30') }).nd.why, /cash is not tagged at or after 2025-12-31/)
  assert.match(debtPanel({ debtFacts: extract(facts({ LongTermDebtNoncurrent: undefined, LongTermDebt: undefined }), '2026-11-30') }).ndl.why, /borrowings are not tagged in a way this panel reads/)
})

test('debt and cash: a company whose numbers cannot be read gets its reason, and only a heavy-debt stock gets the panel', () => {
  assert.match(extract({}, '2026-11-30').none, /no XBRL facts/); assert.match(debtPanel({}).none, /not been read/); assert.match(debtPanel({ debtFacts: { at: '2026-11-30', none: 'The SEC lists no company number for its ticker' } }).none, /no company number/)
  const ifrs = { cik: 9, entityName: 'Foreign plc', facts: { dei: {}, 'ifrs-full': { CashFlowsFromUsedInOperatingActivities: usd(yr(2025, 5, '2026-03-01', { form: '20-F' })) } } }
  assert.equal(extract(ifrs, '2026-11-30').none, 'It files under IFRS; these tags are not read yet'); assert.equal(extract(ifrs, '2026-11-30').fy, undefined)
  assert.match(extract(facts({ NetCashProvidedByUsedInOperatingActivities: { units: { CAD: [yr(2024, 1), yr(2025, 2)] } } }), '2026-11-30').none, /files in CAD, not US dollars/)
  assert.match(extract(facts({ PaymentsToAcquirePropertyPlantAndEquipment: usd(yr(2025, 500)), PaymentsToAcquireProductiveAssets: usd(yr(2024, 70)) }), '2026-11-30').none, /^Only 2 of its fiscal years have both .*: 3 are needed$/)
  assert.match(debtPanel({ debtFacts: extract(facts({ PaymentsToAcquirePropertyPlantAndEquipment: usd(yr(2021, 30), yr(2022, 40), yr(2023, 45)) }), '2026-11-30') }).none, /capital expenditures are not tagged for fiscal 2025/)
  assert.match(extract(facts({ PaymentsToAcquirePropertyPlantAndEquipment: undefined, PaymentsToAcquireProductiveAssets: undefined }), '2026-11-30').none, /do not tag capital expenditures under either of the two names/)
  assert.match(debtPanel({ debtFacts: extract(facts(), '2027-09-15') }).none, /year ended 2025-12-31: too old/) // 623 days after the year end
  // a year that ends in January and that the company's own report calls fiscal 2025: the earlier years count back from it
  const jan = (y, val) => xf(`${y - 1}-02-01`, `${y}-01-31`, val, `${y}-03-20`, { fy: y - 1 })
  assert.deepEqual(extract(facts({ NetCashProvidedByUsedInOperatingActivities: usd(jan(2024, 1), jan(2025, 2), jan(2026, 3)), PaymentsToAcquirePropertyPlantAndEquipment: usd(jan(2024, 1), jan(2025, 1), jan(2026, 1)) }), '2026-11-30').fy.map((r) => r.y), [2023, 2024, 2025])
  // the snapshot: `debt` only where the heavy-debt signal applies (net debt over 3 times EBITDA)
  const heavy = stock({ sym: 'NYSE:HVY', in: { ...stock().in, ebitda: 100 }, q: { ...stock().q, net_debt_fq: 400 }, debtFacts: extract(facts(), '2026-11-30') }), light = stock({ debtFacts: extract(facts(), '2026-11-30') })
  const snap = buildSnapshot({ stocks: [heavy, light, stock({ sym: 'NYSE:NOF', in: { ...stock().in, ebitda: 100 }, q: { ...stock().q, net_debt_fq: 400 } })] }, Date.UTC(2026, 10, 30))
  const d = (sym) => snap.details[bucketOf(sym)][sym]
  assert.deepEqual([d('NYSE:HVY').sig.debt.on, d('NYSE:HVY').debt.last.r, d('NASDAQ:AAA').sig.debt.on, 'debt' in d('NASDAQ:AAA')], [true, 2, false, false])
  assert.match(d('NYSE:NOF').debt.none, /not been read/)
})

// ---- the Shariah screen: the stocks page's own results, carried by compute.cjs; nothing is screened in scripts/site
const shRows = (marks, vals) => ['act', 'debt', 'int', 'pur'].map((id, i) => ({ id, k: `قراءة ${id}`, lim: id === 'debt' ? 'الحد 30٪' : id === 'int' ? 'الحد 5٪' : null, mark: marks[i], cls: null, v: vals[i], x: `${marks[i] ?? ''} ${vals[i] ?? ''}`.trim(), det: `تفصيل ${id}` }))
const shOf = (state, over = {}) => ({ state, why: `سبب ${state}`, chip: '✓', rows: shRows(['✓', '✓', '✓', null], [null, '12.3%', '1.09%', '$0.0434']), calc: { pps: 0.043437, floor: false }, sell: null, dates: 'القوائم: الربع المنتهي 26 يوليو 2026', notes: ['ملاحظة 1', 'ملاحظة 2'],
  period: { start: '2026-04-27', end: '2026-07-26', form: '10-Q', filed: '2026-08-26', derived: false }, newerFiling: null, activityName: 'Semiconductors', judge: { failed: [], missing: [], activity: 'ok', numbers: { debtRatio: 0.123, illicitShare: 0.0109, purificationPerShare: 0.043437, illicitEstimated: false }, debtRange: null, bound: null, band: null, avgClose: 209.13, days: 62, avgSrc: 'bars', debtUpper: false }, ...over })
const SH_CASES = {
  'NASDAQ:PURE': shOf('حلال (نقي)', { rows: shRows(['✓', '✓', '✓', null], [null, '0.0%', '0.00%', '$0.0000']), calc: { pps: 0, floor: false } }),
  'NASDAQ:MIX': shOf('مختلط جائز'),
  'NYSE:BAD': shOf('غير جائز', { rows: shRows(['✓', '✕', '✓', null], [null, '98.2%', '0.77%', '$0.0372']), sell: 'الراجحي: يُباع في أقرب وقت', judge: { ...shOf('x').judge, failed: ['R2'] } }),
  'NYSE:UNK': shOf('ما ينحكم', { why: 'ما نقدر نحكم: ناقصنا إيراد الفوائد الكامل.', rows: shRows(['✓', '؟', '—', null], [null, '0.5% إلى 5.6%', '—', '$0.1060']), calc: { pps: 0.106, floor: true }, judge: { ...shOf('x').judge, missing: ['illicitRange'] } }),
  'TADAWUL:2222': { state: 'ما ينحكم', why: 'للحين ما عندنا مصدر لقوائم الشركات السعودية.', chip: null, rows: [], calc: null, sell: null, dates: null, notes: [], period: null, newerFiling: null, activityName: null, judge: null },
  'TADAWUL:1120': { state: 'متوافق (قائمة الراجحي)', why: 'متوافقة في قائمة الراجحي المالية للشركات السعودية عن الربع الثالث 2026.', chip: '✓', rows: [], calc: null, sell: null, dates: null, notes: [], period: null, list: 'Q3 2026', newerFiling: null, activityName: null, judge: null }, // plan N2
  'NYSE:ACT': { state: 'غير جائز', why: 'نشاط الشركة محرم (Finance Services)، فما يجوز بغض النظر عن أرقامها.', chip: '✕', rows: [], calc: null, sell: null, dates: null, notes: [], period: null, newerFiling: null, activityName: 'Finance Services', judge: null },
  'NYSE:NEW': shOf('حكم جديد'), // a verdict word this site does not know
  'NASDAQ:NONE': null, // the stocks page shows no block for it
}
const fundOf = (sym, state, over = {}) => ({ sym, state, old: false, as_of: '2026-09-30', filed: '2026-11-25', n: 3, badWeight: 0.007, unknownWeight: 0.01, wd: 1, collateralWeight: 0, purificationPct: 0.00047786, purificationCoveredWeight: 0.9946, head: { weights: 'غير جائز 0.7٪ · ما ينحكم 1.0٪', pur: 'التطهير عن الربع على الأقل 0.048٪ من مبلغك', date: 'المكونات بتاريخ 30 سبتمبر 2026' }, why: `سبب ${state}`, calc: { p: 0.00047786, floor: true }, notes: ['المصدر: تقرير N-PORT'],
  bad: [{ t: 'HPE', n: 'Hewlett Packard Enterprise Co', why: 'الديون فوق 30٪', w: '0.48٪', s: 'غير جائز' }], unknown: { n: 1, title: 'ما ينحكم (1)' }, top: [{ t: 'NVDA', n: 'NVIDIA Corp', why: 'بمتوسط سعر الربع', w: '15.47٪', s: 'مختلط جائز' }, { t: 'PLTR', n: 'Palantir Technologies Inc', why: 'النشاط يحتاج مراجعة', w: '2.44٪', s: 'ما ينحكم' }, { t: 'HPE', n: 'Hewlett Packard Enterprise Co', why: 'الديون فوق 30٪', w: '0.48٪', s: 'غير جائز' }], ...over })
const FUNDS = { built: '2026-11-27T22:38:35.565Z', maxAgeDays: 150, intro: 'حكم الصندوق بقاعدتك أنت', notes: ['ملاحظة الصناديق'], none: [{ sym: 'GLD', why: 'ذهب فعلي، ما فيه شركات' }],
  list: [fundOf('GOOD', 'مختلط جائز'), fundOf('BADF', 'غير جائز', { badWeight: 0.138 }), fundOf('UNKF', 'ما ينحكم', { unknownWeight: 0.2, calc: null, purificationCoveredWeight: 0.16 })] }

test('Shariah: every verdict of the stocks page reaches the snapshot unchanged, with its readings, reasons and calculator inputs', () => {
  const computed = { stocks: Object.entries(SH_CASES).map(([sym, shariah]) => stock({ sym, shariah, ...(sym.startsWith('TADAWUL') ? { market: 'sa', q: null, fair: null, quoteAt: null } : {}) })), funds: FUNDS, shariahBuilt: '2026-11-27T22:17:56.714Z' }
  const before = JSON.stringify(computed), snap = buildSnapshot(computed, Date.UTC(2026, 10, 30))
  assert.equal(JSON.stringify(computed), before) // the builder does not touch what it was given
  for (const [sym, sh] of Object.entries(SH_CASES)) assert.deepEqual(snap.details[bucketOf(sym)][sym].shariah, sh, sym) // state, readings, reasons, notes, dates, pps: word for word
  // the list's code: pure, compliant with purification, not compliant, cannot be judged; none where the page shows none; an unknown word is never a pass
  assert.deepEqual(Object.fromEntries(snap.stocks.map((o) => [o.sym, o.sh])), { 'NASDAQ:PURE': 'p', 'NASDAQ:MIX': 'm', 'NYSE:BAD': 'x', 'NYSE:UNK': 'u', 'TADAWUL:2222': 'u', 'TADAWUL:1120': 'r', 'NYSE:ACT': 'x', 'NYSE:NEW': 'u', 'NASDAQ:NONE': null })
  // the signal: applies on a compliant verdict, does not apply on غير جائز, cannot be read (the page's own sentence) on ما ينحكم or none
  const sig = (sym) => snap.details[bucketOf(sym)][sym].sig.sh
  assert.deepEqual(sig('NASDAQ:MIX'), { on: true, v: { st: 'مختلط جائز', d: '12.3%', i: '1.09%' } })
  assert.deepEqual(sig('NASDAQ:PURE'), { on: true, v: { st: 'حلال (نقي)', d: '0.0%', i: '0.00%' } })
  assert.deepEqual(sig('NYSE:BAD'), { on: false, v: { st: 'غير جائز', d: '98.2%', i: '0.77%' } })
  assert.deepEqual(sig('NYSE:ACT'), { on: false, v: { st: 'غير جائز', d: null, i: null } })
  assert.deepEqual(sig('NYSE:UNK'), { on: null, why: 'ما نقدر نحكم: ناقصنا إيراد الفوائد الكامل.' })
  assert.deepEqual(sig('TADAWUL:2222'), { on: null, why: 'للحين ما عندنا مصدر لقوائم الشركات السعودية.' })
  assert.deepEqual(sig('NYSE:NEW'), { on: null, why: 'سبب حكم جديد' })
  assert.deepEqual(sig('TADAWUL:1120'), { on: true, v: { st: 'متوافق (قائمة الراجحي)', d: null, i: null } }) // Al Rajhi's own Saudi list (plan N2)
  assert.equal(sig('NASDAQ:NONE').on, null); assert.match(sig('NASDAQ:NONE').why, /shows no Shariah verdict/)
  // the checkbox filters on the list row: only the compliant ones carry the signal there
  assert.deepEqual(snap.stocks.filter((o) => o.sg.sh).map((o) => o.sym), ['NASDAQ:PURE', 'NASDAQ:MIX', 'TADAWUL:1120'])
  // the other signals are what they were without a Shariah result
  const plain = buildSnapshot({ stocks: [stock({ sym: 'NASDAQ:MIX' })] }, Date.UTC(2026, 10, 30)), { sh, ...rest } = snap.details[bucketOf('NASDAQ:MIX')]['NASDAQ:MIX'].sig, { sh: none, ...rest0 } = plain.details[bucketOf('NASDAQ:MIX')]['NASDAQ:MIX'].sig
  assert.deepEqual(rest, rest0); assert.equal(none.on, null); assert.equal(plain.funds, undefined)
})

test('Shariah: the funds keep their verdicts, weights and dates; holdings wait in the details; the upload carries them', () => {
  const snap = buildSnapshot({ stocks: [stock(), stock({ sym: 'NYSE:BBB' })], funds: FUNDS, shariahBuilt: '2026-11-27T22:17:56.714Z' }, Date.UTC(2026, 10, 30))
  assert.deepEqual(snap.funds.list.map((f) => [f.sym, f.state]), [['GOOD', 'مختلط جائز'], ['BADF', 'غير جائز'], ['UNKF', 'ما ينحكم']])
  for (const [i, f] of FUNDS.list.entries()) { const { bad, top, ...head } = f; assert.deepEqual(snap.funds.list[i], head); assert.deepEqual(snap.details[bucketOf(`fund:${f.sym}`)][`fund:${f.sym}`], { bad, top }) }
  assert.deepEqual([snap.funds.none, snap.funds.maxAgeDays, snap.funds.built, snap.funds.intro, snap.funds.notes, snap.shAt], [FUNDS.none, 150, FUNDS.built, FUNDS.intro, FUNDS.notes, '2026-11-27T22:17:56.714Z'])
  const docs = Object.fromEntries(documentsOf(snap)), list = JSON.parse(docs['site/snapshot'].json)
  assert.deepEqual(list.funds, snap.funds); assert.equal(list.shAt, snap.shAt)
  assert.deepEqual(JSON.parse(docs[`site/d-${bucketOf('fund:BADF')}`].json)['fund:BADF'], { bad: FUNDS.list[1].bad, top: FUNDS.list[1].top })
  assert.equal('funds' in JSON.parse(Object.fromEntries(documentsOf(buildSnapshot({ stocks: [stock(), stock({ sym: 'NYSE:BBB' })] }, Date.UTC(2026, 10, 30))))['site/snapshot'].json), false)
})

test('N4: a fund\'s past verdicts wait in its details beside its holdings, never in the list document', () => {
  const hist = [{ as_of: '2026-09-30', filed: '2026-11-25', live: true, state: 'غير جائز', badWeight: 0.19, unknownWeight: 0.01, purificationPct: 0.001, purificationCoveredWeight: 0.6 },
    { as_of: '2026-06-30', filed: '2026-08-25', state: 'مختلط جائز', badWeight: 0.02, unknownWeight: 0.01, purificationPct: 0.0012, purificationCoveredWeight: 0.97, bad: [] }]
  const funds = { ...FUNDS, list: FUNDS.list.map((f, i) => (i === 1 ? { ...f, hist } : f)) }
  const snap = buildSnapshot({ stocks: [stock(), stock({ sym: 'NYSE:BBB' })], funds }, Date.UTC(2026, 10, 30))
  // review 2026-12-07 (POST-HOC): the row of the card's own report carries the card's figures, whatever the history file
  // saved for it (the file can be older than the fund data: 26 funds' top row differed from their card, one in its verdict)
  const card = FUNDS.list[1], got = snap.details[bucketOf('fund:BADF')]['fund:BADF'].hist
  assert.deepEqual(got, [{ ...hist[0], badWeight: 0.138, unknownWeight: card.unknownWeight, purificationPct: card.purificationPct, purificationCoveredWeight: card.purificationCoveredWeight }, hist[1]])
  assert.equal(got[0].badWeight, card.badWeight)
  // a live row of another report (the card has moved to a newer one) stays as it was saved
  const older = [{ ...hist[0], as_of: '2026-06-30', filed: '2026-08-25' }]
  assert.deepEqual(buildSnapshot({ stocks: [stock()], funds: { ...FUNDS, list: FUNDS.list.map((f, i) => (i === 1 ? { ...f, hist: older } : f)) } }, Date.UTC(2026, 10, 30)).details[bucketOf('fund:BADF')]['fund:BADF'].hist, older)
  assert.equal(snap.details[bucketOf('fund:GOOD')]['fund:GOOD'].hist, undefined)
  assert.equal(snap.funds.list.some((f) => 'hist' in f), false)
})

test('what if it goes back: each zone edge and the middle value as a price on today\'s figure, and the change from today', () => {
  // ORCL on 2026-11-27: P/E 19.65 at $103.88, so $5.2865 of earnings a share; edges 16.8, 18.4, 23.9, 32.0 and a middle of 19.7
  const per = 103.88 / 19.65, t = whatIf([16.8, 18.4, 23.9, 32], 19.7, per, 103.88)
  assert.deepEqual(t.map((x) => x.k), ['b0', 'b1', 'mid', 'b2', 'b3'])
  assert.deepEqual(t.map((x) => x.p), [88.813, 97.272, 104.14, 126.35, 169.17]) // 16.8 x 5.2865 = 88.813, ... 32 x 5.2865 = 169.17
  assert.deepEqual(t.map((x) => x.c), [-0.145, -0.0636, 0.0025, 0.2163, 0.6285]) // 88.813 / 103.88 - 1 = -14.5%, ... 169.17 / 103.88 - 1 = +62.85%
  // the chart carries them, and the middle value's price is the middle multiple times today's figure
  const closes = Array.from({ length: 50 }, (_, i) => 10 + i * 0.4), v = valuationChart(charted(closes))
  assert.equal(v.targets.length, 5); assert.equal(v.targets[2].m, v.median); assert.equal(v.targets[2].p, +(v.median * 20 / 20).toPrecision(5))
  assert.deepEqual(v.targets.filter((x) => x.k !== 'mid').map((x) => x.p), v.levels) // the four edges are the zone table's prices
})

test('Nasdaq highs against lows: a share per day, the 20 line, and runs under 5 counted once', () => {
  const t0 = Date.UTC(2026, 0, 5) / 1000, n = 40, T = Array.from({ length: n }, (_, i) => t0 + i * 86400)
  const hi = Array.from({ length: n }, (_, i) => (i === 10 ? 1 : i === 39 ? 38 : 30)), lo = Array.from({ length: n }, (_, i) => (i === 10 ? 99 : i === 39 ? 72 : 70))
  const r = (sym, c) => ({ symbol: sym, interval: '1D', bars: { t: T, c } })
  const m = mergeBreadth(null, r('INDEX:MAHQ', hi), r('INDEX:MALQ', lo))
  assert.equal(Object.keys(m.days).length, 40); assert.deepEqual(m.days['2026-01-05'], [30, 70])
  assert.throws(() => mergeBreadth(null, r('INDEX:MAHN', hi), r('INDEX:MALQ', lo)), /INDEX:MAHQ/) // the NYSE count is refused
  const b = breadthPanel(m)
  assert.equal(b.last, 34.55); assert.deepEqual([b.h, b.l], [38, 72]) // 38 / (38 + 72) = 34.55%
  assert.equal(b.p[0][1], 30); assert.equal(b.p[10][1], 1); assert.deepEqual(b.episodes, ['2026-01-15']) // 1 / (1 + 99): one run under 5
  assert.deepEqual([b.under, b.of], [0, 10]); assert.deepEqual(b.low, ['2026-01-24', 30]) // the lowest of the last 21 days (from day 19): day 10's 1% is older than that
  // a later reading replaces the saved one; a day with neither highs nor lows has no share
  const m2 = mergeBreadth(m, r('INDEX:MAHQ', hi.map(() => 0)), r('INDEX:MALQ', lo.map(() => 0)))
  assert.equal(breadthPanel(m2).last, null); assert.match(breadthPanel({ days: {} }).none, /Fewer than 30/)
})

test('interesting: every one of the last 4 quarters above a year earlier, sales up, the price 20% under its high and lower than 6 months ago', () => {
  const at = Date.UTC(2026, 10, 27), base = {
    quoteAt: at, px: { t: Array.from({ length: 9 }, (_, i) => Date.UTC(2026, 2 + i, 1) / 1000), c: [100, 100, 100, 100, 100, 100, 100, 90, 80] }, // monthly bars to November 2026, the quote's month: 6 months ago (7th from the end) 100
    q: { close: 70, price_52_week_high: 100, earnings_release_next_date: Date.UTC(2027, 1, 20) / 1000 },
    quarters: { labels: ['Q4 2024', 'Q1 2025', 'Q2 2025', 'Q3 2025', 'Q4 2025', 'Q1 2026', 'Q2 2026', 'Q3 2026'], eps: [1, 1, 1, 1, 1.1, 1.2, 1.3, 1.4], rev: [10, 10, 10, 10, 11, 11, 12, 12], end: Date.UTC(2026, 8, 30) / 1000 } }
  const x = interesting(base)
  assert.equal(x.on, true); assert.deepEqual(x.v.g, [0.1, 0.2, 0.3, 0.4]); assert.equal(x.v.r, 0.2); assert.deepEqual([x.v.off, x.v.m6], [-0.3, -0.3]) // 70 / 100 - 1
  assert.equal(interesting({ ...base, q: { ...base.q, close: 85 } }).on, false) // only 15% under its high
  assert.equal(interesting({ ...base, quarters: { ...base.quarters, eps: [1, 1, 1, 1, 1.1, 0.9, 1.3, 1.4] } }).on, false) // one quarter below a year earlier
  assert.equal(interesting({ ...base, quarters: { ...base.quarters, rev: [10, 10, 10, 10, 11, 11, 12, 9] } }).on, false) // sales fell
  assert.equal(interesting({ ...base, quarters: { ...base.quarters, eps: [-1, 1, 1, 1, 0.5, 1.2, 1.3, 1.4] } }).on, false) // a loss a year earlier is not growth
  assert.equal(interesting({ ...base, px: { ...base.px, c: [60, 60, 60, 60, 60, 60, 60, 65, 70] } }).on, false) // higher than 6 months ago
  assert.match(interesting({ ...base, q: { ...base.q, earnings_release_next_date: Date.UTC(2026, 10, 18) / 1000 } }).why, /reported again on 2026-11-18/) // a newer quarter exists
  assert.match(interesting({ ...base, quarters: { ...base.quarters, eps: base.quarters.eps.slice(2) } }).why, /8 in a row are needed/)
  assert.match(interesting({ ...base, q: { ...base.q, earnings_release_date: Date.UTC(2026, 10, 20) / 1000 }, quarters: { ...base.quarters, fetched: Date.UTC(2026, 10, 10) } }).why, /after its quarterly results were saved/) // reported on the 20th, saved on the 10th
})

test('logos: the file name is the company name, with legal suffixes off or whole, never shortened further', async () => {
  const { candidates } = await import('../scripts/site/logos.js')
  assert.deepEqual(candidates('Oracle Corporation'), ['oracle', 'oracle-corporation'])
  assert.deepEqual(candidates('Hims & Hers Health, Inc.'), ['hims-and-hers-health', 'hims-and-hers-health-inc'])
  assert.deepEqual(candidates('Alphabet Inc. Class A'), ['alphabet', 'alphabet-inc-class-a'])
})

test('logos: a re-run keeps the entries already in the map (TradingView\'s own logo ids) and tries only the rest', async () => {
  const { pending } = await import('../scripts/site/logos.js')
  const stocks = [{ sym: 'NYSE:A', q: { description: 'A Inc' } }, { sym: 'NYSE:B', q: { description: 'B Inc' } }, { sym: 'NYSE:C', q: null }]
  assert.deepEqual(pending(stocks, { 'NYSE:A': 'tv-own-id' }).map((s) => s.sym), ['NYSE:B'])
})

test('logos (POST-HOC 2026-12-06): a symbol under `rejected` is never tried by name again', async () => {
  const { pending } = await import('../scripts/site/logos.js')
  const stocks = [{ sym: 'NYSE:A', q: { description: 'A Inc' } }, { sym: 'NYSE:B', q: { description: 'B Inc' } }]
  assert.deepEqual(pending(stocks, {}, { 'NYSE:A': 'another company' }).map((s) => s.sym), ['NYSE:B'])
})

test('SEC statements (the switch): a model or key number whose input is missing in the SEC data says the SEC reason; the source is named', () => {
  const EPS = 'In its SEC filings, diluted EPS for Q4 2025 is left empty: Q4 diluted shares derived as 7 (4 x FY - Q1 - Q2 - Q3): below the 9 shares outstanding'
  const sec = { at: '2026-12-01T10:00:00Z', latest: { form: '10-Q', end: '2026-09-30', filed: '2026-11-05', accn: 'x' }, ebitda: 'EBITDA = operating income + D&A, from the SEC filings', why: { eps: EPS } }
  const base = stock(), s = stock({ statements: 'sec', sec, peNow: null, q: { ...base.q, earnings_per_share_diluted_ttm: null }, fair: { ...base.fair, values: { ...base.fair.values, pe: null, peg: null, graham: null } } })
  const by = Object.fromEntries(azizValue(s).models.map((m) => [m.k, m]))
  assert.equal(by.pe.why, EPS); assert.equal(by.peg.why, EPS); assert.equal(by.graham.why, EPS)
  assert.match(by.pbj.why, /P\/B is above 4/) // its input is there: the engine's own reason stays
  // a model that does not apply to a bank keeps that reason
  const bank = stock({ statements: 'sec', sec: { ...sec, why: { fcf: 'In its SEC filings, free cash flow ...' } }, q: { ...base.q, free_cash_flow_ttm: null }, in: { ...base.in, fcf: null }, fair: { ...base.fair, profile: 'Financial', values: { ...base.fair.values, dcf: null } } })
  assert.match(azizValue(bank).models.find((m) => m.k === 'pfcf').why, /^Not used for a bank or insurer/)
  // "usual for banks" in a data-missing reason is not a bank rule: the SEC reason is said
  const noE = stock({ statements: 'sec', sec: { ...sec, why: { ebitda: 'In its SEC filings, EBITDA ...' } }, in: { ...base.in, ebitda: null }, fair: { ...base.fair, values: { ...base.fair.values, ev: null } } })
  assert.equal(azizValue(noE).models.find((m) => m.k === 'ev').why, 'In its SEC filings, EBITDA ...')
  assert.equal(Object.fromEntries(keyNumbers(s).map((r) => [r.k, r])).pe.why, EPS)
  // the same stock on TradingView's statements: the generic reasons
  const tv = { ...s, statements: 'tradingview' }
  assert.notEqual(azizValue(tv).models.find((m) => m.k === 'pe').why, EPS); assert.equal(keyNumbers(tv).find((r) => r.k === 'pe').why, 'Not reported by the data source')
  // no twelve months in the SEC data: its sales say so instead of "It has no sales yet"
  const nt = stock({ statements: 'sec', sec: { ...sec, why: { ttm: 'the last twelve months cannot be added up: no four consecutive quarters with results up to Q3 2026' } }, q: { ...base.q, total_revenue_ttm: null, price_sales_current: null } })
  assert.equal(keyNumbers(nt).find((r) => r.k === 'ps').why, 'In its SEC filings, the last twelve months cannot be added up: no four consecutive quarters with results up to Q3 2026')
  // no 10-K yet
  assert.equal(azizValue(stock({ statements: 'sec', sec: { ...sec, why: { fin: 'its SEC filings hold no annual report (10-K) yet, so there is no fiscal year to value' } }, hasFin: false, noFin: true })).note, 'Its SEC filings hold no annual report (10-K) yet, so there is no fiscal year to value')
  // the inputs are there, but too little history: the empty fiscal year is said beside the engine's reason
  const H = 'In its SEC filings, sales for fiscal 2023 is left empty: no revenue is tagged that the loader reads'
  const hs = stock({ statements: 'sec', sec: { ...sec, why: {}, hist: { revenue: H } }, fair: { ...base.fair, values: { ...base.fair.values, ps: null } } })
  assert.equal(azizValue(hs).models.find((m) => m.k === 'ps').why, 'Too few months with a usable P/S in the last 5 years: in its SEC filings, sales for fiscal 2023 is left empty: no revenue is tagged that the loader reads')
  // short SEC statements (from its first annual report): said beside the engine's reason
  const sh = stock({ statements: 'sec', sec: { ...sec, why: {} }, hist: [{ y: 2025 }, { y: 2026 }], fair: { ...base.fair, values: { ...base.fair.values, ps: null } } })
  assert.equal(azizValue(sh).models.find((m) => m.k === 'ps').why, 'Too few months with a usable P/S in the last 5 years: its SEC statements give only 2 fiscal years (2025 to 2026)')
  // no sales in the SEC data: the note says the SEC's reason, not "It has no sales yet"
  const R = 'In its SEC filings, sales for Q3 2026 is left empty: no revenue is tagged that the loader reads'
  const pre = stock({ statements: 'sec', sec: { ...sec, why: { revenue: R } }, q: { ...base.q, total_revenue_ttm: null }, fair: { profile: 'Pre-revenue', blend: 2, capped: [], values: { cash: 2 } } })
  assert.equal(azizValue(pre).note, `${R}; so it is read as having no sales, and nothing is valued`)
  assert.equal(azizValue({ ...pre, statements: 'tradingview' }).note, 'It has no sales yet, so there is nothing to value')
  assert.deepEqual(statementsSource(s), { kind: 'sec', form: '10-Q', end: '2026-09-30', filed: '2026-11-05', at: '2026-12-01', ebitda: sec.ebitda })
  assert.deepEqual(statementsSource(tv), { kind: 'tradingview' }); assert.equal(statementsSource(base), null)
})

test('debt and cash (POST-HOC 2026-12-01): a 10-Q that tags its non-current debt LongTermNotesAndLoans is read by the panel, once', () => {
  // a synthetic company: its 10-K tags LongTermDebtNoncurrent (800 + 50 + 30 = 880 at the year end); its 10-Q only
  // NotesPayableCurrent 60 and LongTermNotesAndLoans 780 (the way Oracle's 10-Qs do)
  const q = { LongTermDebtNoncurrent: usd(at25(800)), DebtCurrent: undefined, NotesPayableCurrent: usd(atQ1(60)), LongTermNotesAndLoans: usd(atQ1(780)) }
  const row = extract(facts(q), '2026-11-30')
  assert.deepEqual([row.bal.end, row.bal.debt.v, row.bal.debt.parts.map((p) => p.tag), row.bal.later], ['2026-03-31', 840, ['LongTermNotesAndLoans', 'NotesPayableCurrent'], undefined])
  assert.deepEqual([debtPanel({ debtFacts: row }).nd.v, debtPanel({ debtFacts: row }).nd.end], [840 - 90, '2026-03-31'])
  // the same debt under LongTermNotesPayable too is read once (the first tag wins)
  assert.equal(extract(facts({ ...q, LongTermNotesPayable: usd(atQ1(780)) }), '2026-11-30').bal.debt.v, 840)
  // the others that read balanceAt (statements, loader, sector.js, change.js) are unchanged: no borrowings at the quarter
  assert.equal(balanceAt(facts(q), '2026-03-31').debt, null)
})

test('studies (scripts/site/data/studies.json): every figure names a known source and a date; the quarters are numbers', () => {
  const studies = JSON.parse(fs.readFileSync(new URL('../scripts/site/data/studies.json', import.meta.url), 'utf8'))
  for (const [sym, p] of Object.entries(studies)) {
    assert.match(sym, /^[A-Z]+:[A-Z.]+$/); assert.ok(p.title && p.cds && p.read)
    for (const t of p.tiles) { assert.ok(Number.isFinite(t.v) && ['usd', 'x', 'bp'].includes(t.f), t.head); assert.ok(p.src[t.src] && (!t.also || p.src[t.also]), t.head); assert.match(t.at, /^\d{4}-\d\d-\d\d$/) }
    for (const q of p.chart.quarters) assert.ok(Number.isFinite(q.cfo) && Number.isFinite(q.capex) && /^Q[1-4] FY\d\d$/.test(q.q), q.q)
    for (const k of p.chart.src) assert.ok(p.src[k], k)
  }
  // Oracle: the six quarters to 31 Aug 2026 (capex 93,242 against operating cash 61,237, $M) and the 10-Q's borrowings
  const o = studies['NYSE:ORCL'], six = o.chart.quarters.slice(-6), sum = (k) => six.reduce((a, q) => a + q[k], 0)
  assert.deepEqual([sum('capex'), sum('cfo'), six.every((q) => q.capex > q.cfo), o.chart.quarters.at(-7).capex > o.chart.quarters.at(-7).cfo], [93242e6, 61237e6, true, false])
  assert.equal(o.tiles[0].v, 125337e6)
})

// ---- the independent code review of 2026-12-01: each test below failed before its fix
const nearly = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${a} is not ${b}`)
const googl = (over = {}) => { // GOOGL-like: the quote's count is one class (Class A, 5.868B); the market value counts all (12.16B)
  const close = 297.52, all = 12.16e9, t0 = Date.UTC(2022, 0, 15) / 1000
  return stock({ sym: 'NASDAQ:GOOGL', q: { ...stock().q, description: 'Alphabet Inc. Class A', close, market_cap_basic: close * all, total_shares_outstanding: 5.868e9, total_revenue_ttm: 4.71e11, revenue_forecast_next_fy: 5e11, free_cash_flow_ttm: 7.3e10, oper_income_ttm: 1.3e11, net_debt_fq: -1.1e11 },
    in: { ...stock().in, rev: 4.71e11, shares: 12.3e9 }, fair: { ...stock().fair, values: { ...stock().fair.values, ps: 254.82 } }, fyEnd: Date.UTC(2025, 11, 31) / 1000,
    hist: [2021, 2022, 2023, 2024, 2025].map((y) => ({ y, fcf: 6e10, gp: 2.5e11, shares: all })), px: { t: Array.from({ length: 48 }, (_, i) => t0 + i * 30.44 * 86400), c: Array(48).fill(150) }, ...over })
}

test('review fix 1: per-share models use every share class (market value / close), not the one class in the quote (GOOGL)', () => {
  const now = Date.UTC(2026, 11, 1), s = googl(), all = s.q.market_cap_basic / s.q.close, e = extraModels(s, {}, now)
  nearly(e.fps.v, (254.82 * 5e11) / 4.71e11) // P/S times forecast sales over 12-month sales: no share count at all
  nearly(e.pfcf.v, (7.3e10 / all) * ownMedian(s, (r) => r.fcf, now))
  nearly(e.epv.v, ((1.3e11 * 0.79) / R + 1.1e11) / all)
  assert.ok(whyFar('epv', s).includes(`$${((1.3e11 * 0.79) / all).toFixed(2)} a share`), whyFar('epv', s))
  // no market value: the engine's own count (net income / EPS)
  nearly(extraModels(googl({ q: { ...googl().q, market_cap_basic: null } }), {}, now).epv.v, ((1.3e11 * 0.79) / R + 1.1e11) / 12.3e9)
  // the valuation chart's share count today: P/S at the last month is close x all shares / sales
  const c = charted(Array(40).fill(20)); c.q = { ...c.q, total_shares_outstanding: 5 }
  assert.equal(multipleHistory(c, 'ps').points.at(-1)[1], 2) // 20 x 10 / 100, not 20 x about 5 / 100
})

test('review fix 2: forward P/S is the usual P/S times forecast sales over 12-month sales, one share count (BAC-like)', () => {
  // the engine's count (net income / EPS) 8.1B, the market value's 7.3B: the two counts used to be mixed
  const s = stock({ q: { ...stock().q, market_cap_basic: 100 * 7.3e9, total_shares_outstanding: 7.3e9, revenue_forecast_next_fy: 1.05e11 }, in: { ...stock().in, rev: 1e11, shares: 8.1e9 }, fair: { ...stock().fair, values: { ...stock().fair.values, ps: 63.5 } } })
  nearly(extraModels(s, {}, Date.UTC(2026, 11, 1)).fps.v, (63.5 * 1.05e11) / 1e11)
})

test('review fix 3: "interesting" reads the close of the month 6 before the quote\'s month, by date, whatever month the saved bars end in (VG)', () => {
  const at = Date.UTC(2026, 10, 27), q = { close: 70, price_52_week_high: 100, earnings_release_next_date: Date.UTC(2027, 1, 20) / 1000 }
  const quarters = { labels: ['Q4 2024', 'Q1 2025', 'Q2 2025', 'Q3 2025', 'Q4 2025', 'Q1 2026', 'Q2 2026', 'Q3 2026'], eps: [1, 1, 1, 1, 1.1, 1.2, 1.3, 1.4], rev: [10, 10, 10, 10, 11, 11, 12, 12], end: Date.UTC(2026, 8, 30) / 1000 }
  const bars = (lastMonth, c) => ({ t: c.map((_, i) => Date.UTC(2026, lastMonth - (c.length - 1 - i), 1) / 1000), c })
  // bars to October, the quote in November: the quote follows the bars, so 6 months before it is May, the 6th bar from the end
  const oct = interesting({ quoteAt: at, q, quarters, px: bars(9, [50, 50, 50, 100, 60, 60, 60, 60, 60]) })
  assert.equal(oct.v.m6, -0.3) // 70 / 100 - 1, not 70 / 50 - 1
  assert.equal(interesting({ quoteAt: at, q, quarters, px: bars(8, [50, 50, 50, 50, 100, 60, 60, 60, 60]) }).v.m6, -0.3) // bars to September: May is the 5th from the end
  assert.match(interesting({ quoteAt: at, q, quarters, px: bars(4, Array(9).fill(100)) }).why, /end in 2026-05, 6 months before its quote, and that month's close was not final/)
  assert.match(interesting({ quoteAt: at, q, quarters, px: bars(3, Array(9).fill(100)) }).why, /No monthly close is saved for 2026-05/)
})

test('review fix 5: a Saudi stock\'s values are in riyals, never dollars, in the reasons too (TADAWUL:1180)', () => {
  const a = azizValue(stock({ sym: 'TADAWUL:1180', market: 'sa', q: { ...stock().q, currency: 'SAR' } }))
  const g = a.models.find((m) => m.k === 'graham')
  assert.match(g.why, /^Left out of the average: SAR 30\.00 is under a third of the middle value of its 7 models \(SAR 115\.00\)/)
  assert.match(g.why, /earnings SAR 5\.00 x book value SAR 20\.00 a share/)
  assert.match(g.why, /Aziz Value to SAR 110\.83\./)
  assert.ok(!g.why.includes('$'), g.why)
})

test('review fix 6: own-history medians read a fiscal year only from 3 months after its end, by its real end date (ORCL\'s "2024" ends May 2025)', () => {
  const t0 = Date.UTC(2024, 0, 15) / 1000
  const s = stock({ fyEnd: Date.UTC(2025, 4, 31) / 1000, hist: [{ y: 2023, fcf: 2e9, shares: 1e9 }, { y: 2024, fcf: 3e9, shares: 1e9 }],
    px: { t: Array.from({ length: 24 }, (_, i) => t0 + i * 30.44 * 86400), c: Array(24).fill(60) } })
  // "2023" (to May 2024) from August 2024: 30 times, 12 months; "2024" (to May 2025) from August 2025: 20 times, 5 months
  assert.equal(ownMedian(s, (r) => r.fcf, Date.UTC(2026, 10, 29)), 30)
})

test('review fix 7: a missing cash figure is not read as zero; earnings power gives no value and says why (TT)', () => {
  const s = stock({ q: { ...stock().q, oper_income_ttm: 6e9, net_debt_fq: null, total_debt_fq: 4.2e9, cash_n_short_term_invest_fq: null, market_cap_basic: 1e11 } })
  const e = extraModels(s, {}, Date.UTC(2026, 11, 1))
  assert.equal(e.epv.v, null); assert.match(e.epv.why, /cash/)
  const both = extraModels(stock({ q: { ...s.q, cash_n_short_term_invest_fq: 1.2e9 } }), {}, Date.UTC(2026, 11, 1))
  nearly(both.epv.v, ((6e9 * 0.79) / R - 3e9) / 1e9)
})

test('review fix 9: an industry median counts each company once (GOOG and GOOGL by SEC CIK, BRK.A and BRK.B by name)', () => {
  const co = (sym, pe, description, cik) => ({ sym, market: 'us', peNow: pe, q: { industry: 'Widgets', description, price_sales_current: 2 }, ...(cik ? { vf: { cik } } : {}) })
  const p = peerMedians([co('A:A', 10, 'A Inc'), co('A:B', 11, 'B Inc'), co('A:C', 12, 'C Inc'), co('A:D', 13, 'D Inc'),
    co('NASDAQ:GOOGL', 30, 'Alphabet Inc. Class A', '0001652044'), co('NASDAQ:GOOG', 30, 'Alphabet Inc. Class C', '0001652044'),
    co('NYSE:BRK.A', 40, 'Berkshire Hathaway Inc. Class A'), co('NYSE:BRK.B', 40, 'Berkshire Hathaway Inc. Class B')])
  assert.deepEqual([p.Widgets.nPe, p.Widgets.pe], [6, 12.5]) // 10 11 12 13 30 40, not 10 11 12 13 30 30 40 40
  // the backtest's stocks have no name: they are never merged on an empty one
  assert.equal(peerMedians(Array.from({ length: 6 }, (_, i) => co(`A:${i}`, 10 + i, ''))).Widgets.nPe, 6)
})

test('review fix 4: the snapshot is valued at the newest quote\'s time, so the same data built on another day gives the same snapshot', () => {
  const t0 = Date.UTC(2021, 0, 15) / 1000, last = Date.UTC(2026, 10, 27, 21)
  const hist = [2020, 2021, 2022, 2023, 2024, 2025].map((y) => ({ y, fcf: 3e9, gp: 9e9, shares: 1e9 }))
  const c = { asOf: last, stocks: [stock({ hist, quoteAt: last - 864e5, px: { t: Array.from({ length: 70 }, (_, i) => t0 + i * 30.44 * 86400), c: Array.from({ length: 70 }, (_, i) => 40 + i) },
    q: { ...stock().q, free_cash_flow_ttm: 4e9, gross_margin: 50, market_cap_basic: 1e11 } }), stock({ sym: 'NASDAQ:BBB', quoteAt: last })] }
  const real = Date.now
  try {
    const a = buildSnapshot(c)
    Date.now = () => last + 45 * 864e5 // built six weeks later
    assert.deepEqual(buildSnapshot(c), a)
    assert.equal(a.builtAt, new Date(last).toISOString())
    const { asOf, ...old } = c // a computed.json written before compute.cjs gave asOf: the newest quoteAt
    assert.equal(buildSnapshot(old).builtAt, new Date(last).toISOString())
  } finally { Date.now = real }
})

test('B9: a Saudi stock draws its two lines on Saudi consumer prices; with none saved it says so', () => {
  const t = Array.from({ length: 40 }, (_, k) => Date.UTC(2023, 7 + k, 1) / 1000), px = { t, c: t.map((_, k) => 50 * 1.01 ** k) }
  const sa = stock({ sym: 'TADAWUL:1120', market: 'sa', q: { ...stock().q, currency: 'SAR' }, quoteAt: Date.UTC(2026, 10, 27), px })
  const ms = t.map((x) => new Date(x * 1000).toISOString().slice(0, 7)), lvl = (r) => Object.fromEntries(ms.map((m, k) => [m, 100 * r ** k]))
  const snap = buildSnapshot({ stocks: [sa] }, Date.UTC(2026, 10, 29), { cpi: lvl(1.01), cpiSa: lvl(1.001), cpiSaSrc: 'test SA' })
  const p = snap.details[bucketOf('TADAWUL:1120')]['TADAWUL:1120'].pace
  assert.equal(p.cpi, 'sa'); assert.equal(snap.cpiSaSrc, 'test SA')
  assert.equal(p.base.at(-1), +(1.08 ** p.years * 1.001 ** (p.ret.length - 1) - 1).toFixed(3)) // the Saudi level, not the US one
  const none = buildSnapshot({ stocks: [sa] }, Date.UTC(2026, 10, 29), { cpi: lvl(1.01) }).details[bucketOf('TADAWUL:1120')]['TADAWUL:1120'].pace
  assert.equal(none.none, 'No consumer-price series is saved')
})
