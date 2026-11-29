import { test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import zlib from 'node:zlib'
import { seal, open, publicFromPrivate } from '../scripts/site/crypto.js'
import { azizValue, whyMissing, MODELS, FAMILIES } from '../scripts/site/aziz.js'
import { extraModels, ownMedian, peerMedians, R } from '../scripts/site/models.js'
import { buildSnapshot, bucketOf, keyNumbers, suspect } from '../scripts/site/snapshot.js'
import { hostedPage } from '../scripts/site/build.js'
import { documentsOf } from '../scripts/site/upload.js'
import { planFor, rowsOf } from '../scripts/site/quotes.js'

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
  assert.equal(ownMedian(s, (r) => r.fcf, now), 25) // $60 is 30 times 2023's $2 a share in the 12 months of 2024, and 20 times 2024's $3 in the 12 of 2025
  const e = extraModels(s, { Widgets: { pe: 25, ps: 4 } }, now)
  assert.equal(e.fpe.v, 6 * (120 / 5)) // next year's EPS on the usual P/E the engine found (120 / 5)
  assert.equal(e.fps.v, (2.4e10 / 1e9) * (115 / (2e10 / 1e9)))
  assert.equal(e.pfcf.v, (4e9 / 1e9) * 25)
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
  assert.match(s.note, /over 3 times the price/)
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
  assert.throws(() => documentsOf({ ...snap, details: { b00: { A: { pad: 'x'.repeat(950e3) } } } }), /over 900 KB/)
})

test('a quote run asks for the favourites and the quarter of the rest with the oldest quotes', () => {
  const us = Array.from({ length: 120 }, (_, i) => `NYSE:S${String(i).padStart(3, '0')}`), sa = ['TADAWUL:1120', 'TADAWUL:2222'], fav = ['NYSE:S005', 'NYSE:S110']
  const ages = Object.fromEntries(us.map((s, i) => [s, 1000 + i])) // the Saudi stocks were never quoted
  const plan = planFor({ us, sa, fav }, ages)
  const all = plan.batches.flat()
  assert.deepEqual(all.slice(0, 2), fav)
  assert.equal(plan.staged, 30) // a quarter of the 120 others
  assert.deepEqual(all.slice(2, 6), ['TADAWUL:1120', 'TADAWUL:2222', 'NYSE:S000', 'NYSE:S001']) // never quoted first, then the oldest
  assert.ok(!all.slice(2).includes('NYSE:S005') && plan.batches.every((b) => b.length <= 50) && new Set(all).size === all.length)
  // after that run the next one takes the following stocks
  const next = planFor({ us, sa, fav }, { ...ages, ...Object.fromEntries(all.map((s) => [s, 9999])) }).batches.flat()
  assert.ok(next.includes('NYSE:S040') && !next.includes('NYSE:S001') && !next.includes('TADAWUL:1120'))
  assert.deepEqual(rowsOf({ data: { A: { close: 5 }, B: { close: 0 }, X: { close: 9 } }, success: true }, ['A', 'B']), { A: { close: 5 } })
  assert.throws(() => rowsOf({ success: false, error: 'TOOL_QUOTA_EXCEEDED' }, ['A']), /not a batch answer/)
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
  assert.ok(page.includes('window.azStart = (SNAP, getDetail) => {'))
  assert.ok(!page.includes('/*DATA*/') && !page.includes('/*DETAILS*/') && !page.includes('Design preview') && !page.includes('first preview') && !page.includes('jsdelivr'))
  assert.ok(page.includes('[hidden]{display:none!important}')) // .wrap and .gate set display, which would un-hide them
  assert.ok(page.includes('id="app" hidden') && page.includes("doc('site/snapshot')") && page.includes("doc('site/d-' + bucketOf(sym))") && page.includes('/__/firebase/init.js'))
  assert.throws(() => hostedPage(template.replace('<!--PILL-->', '')), /build mark/)
  for (const m of page.matchAll(/<script>\n([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(m[1])) // the scripts still parse
})

test('the rules template gives the site documents to the owner only', () => {
  const rules = fs.readFileSync('site/firestore.rules.template', 'utf8')
  assert.match(rules, /match \/site\/\{doc\}[\s\S]*email_verified == true[\s\S]*== "__OWNER_EMAIL__"[\s\S]*allow write: if false/)
  assert.match(rules, /match \/\{document=\*\*\}[\s\S]*allow read, write: if false/)
})
