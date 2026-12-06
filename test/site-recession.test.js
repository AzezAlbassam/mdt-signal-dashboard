// Plan B8 (scripts/site/recession.js, rules RC1-RC8 and G1-G4): synthetic stocks with hand-worked numbers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recession, growth, drawdownOf } from '../scripts/site/recession.js'

const T = (y, m) => Date.UTC(y, m - 1, 1) / 1000
// A December fiscal year, 2006 to 2025. EPS 2.5 in 2007 (the peak), 1.5 in 2008 and 2009 (the low: -40%), 2.2 in 2010,
// then 3.0 flat. Sales 100, 110 (the peak), 90 (-18.18%). Closes 50, except 80 in Oct 2007 (the high), 20 in Mar 2009
// (the low: -75%), and 60 from 2012 on, where the P/E is 60 / 3.0 = 20 in 168 of the 228 months with a P/E, so its
// middle P/E is 20. P/E in Mar 2009: 20 / 1.5 = 13.33 (fiscal 2008's EPS, public from 16 March 2009).
// (2026-12-06, zones.js "history, quarterly": each fiscal year is public from its end + 75 days, so the P/E months start
// in 2007-03, not 2007-01: 226 of them, still 168 at a P/E of 20.)
function stock(over = {}) {
  const eps = { 2006: 2, 2007: 2.5, 2008: 1.5, 2009: 1.5, 2010: 2.2 }, rev = { 2007: 100, 2008: 110, 2009: 90 }
  const hist = []
  for (let y = 2006; y <= 2025; y += 1) { const e = eps[y] ?? 3; hist.push({ y, eps: e, ni: e * 1000, shares: 1000, rev: rev[y] ?? 100, fcf: 1000 }) }
  const t = [], c = []
  for (let y = 2005; y <= 2025; y += 1) for (let m = 1; m <= 12; m += 1) {
    if (y === 2005 && m < 12) continue
    t.push(T(y, m)); c.push(y >= 2012 ? 60 : y === 2007 && m === 10 ? 80 : y === 2009 && m === 3 ? 20 : 50)
  }
  return { sym: 'X:TEST', market: 'us', fyEnd: Date.UTC(2025, 11, 31) / 1000, hist, px: { t, c }, peNow: 20, q: { close: 60, earnings_per_share_diluted_ttm: 3 }, fair: { profile: 'General' }, ...over }
}

test('B8 RC3-RC7: the 2008-2009 record and the recession buy price, worked by hand', () => {
  const r = recession(stock())
  assert.deepEqual(r.eps, { peak: { y: 2007, end: '2007-12', v: 2.5 }, low: { y: 2008, end: '2008-12', v: 1.5 }, c: -0.4 })
  assert.deepEqual(r.rev, { peak: { y: 2008, end: '2008-12', v: 110 }, low: { y: 2009, end: '2009-12', v: 90 }, c: -0.1818 })
  assert.deepEqual(r.px, { hi: { m: '2007-10', c: 80 }, lo: { m: '2009-03', c: 20 }, c: -0.75 })
  assert.equal(r.k, 'pe'); assert.equal(r.fell, true)
  assert.deepEqual(r.at, { m: '2009-03', x: 13.33 })
  // today's EPS 60 / 20 = 3; cut by 40% = 1.8; times its middle P/E of 20 = $36, 40% under today's $60
  assert.deepEqual(r.buy, { p: 36, chg: -0.4, per: 3, cut: -0.4, mid: 20, n: 226 })
})

test('B8 RC4: earnings that held up get the record but no price, with the reason', () => {
  const s = stock(); s.hist.find((r) => r.y === 2008).eps = 2.4; s.hist.find((r) => r.y === 2009).eps = 2.4 // -4%
  const r = recession(s)
  assert.equal(r.fell, false); assert.equal(r.buy, null); assert.match(r.why, /fell only 4%/)
})

test('B8 RC7: a loss in the low year goes to P/S, and a bank is not read on its sales', () => {
  const s = stock({ fair: { profile: 'Financial' } }); s.hist.find((r) => r.y === 2009).eps = -0.5
  const r = recession(s)
  assert.equal(r.k, 'ps'); assert.equal(r.eps.c, -1.2); assert.equal(r.buy, null); assert.match(r.why, /bank or insurer/)
})

test('B8 RC2, RC3, RC5, RC8: what cannot be read says why, never a number', () => {
  assert.match(recession(stock({ market: 'sa' })).none, /US one/)
  const late = stock(); const k = late.px.t.findIndex((x) => x === T(2010, 1)); late.px = { t: late.px.t.slice(k), c: late.px.c.slice(k) }
  assert.match(recession(late).none, /saved monthly prices start in 2010-01.*not listed then, or deeper prices/)
  assert.match(recession(stock({ listed: { from: '2010-01' } })).none, /began trading as itself in 2010-01/) // its SEC listing month
  const short = stock(); short.hist = short.hist.filter((r) => r.y >= 2009)
  assert.match(recession(short).none, /start with 2009 .*ending in 2007 is needed/)
  const gap = stock(); gap.hist = gap.hist.filter((r) => r.y !== 2008)
  assert.match(recession(gap).none, /fiscal year 2008 is not saved/)
  const loss = stock(); loss.hist.find((r) => r.y === 2007).eps = -1; loss.hist.find((r) => r.y === 2008).eps = -1
  assert.match(recession(loss).none, /not above zero before the recession/)
  const px = stock().px, i = px.t.indexOf(T(2008, 5))
  assert.match(drawdownOf({ t: [...px.t.slice(0, i), ...px.t.slice(i + 1)], c: [...px.c.slice(0, i), ...px.c.slice(i + 1)] }).why, /2008-05/)
})

test('B8 G1-G4: growth a year over 5 and 10 years, its direction, and the reading', () => {
  const h = (rows) => ({ hist: rows.map(([y, rev, eps, fcf]) => ({ y, rev, eps, ni: eps * 10, shares: 10, fcf })) })
  // sales 100 -> 200 -> 400: 2^(1/5) - 1 = 14.87% over both spans; EPS 1 -> 2 -> 3: 1.5^(1/5) - 1 = 8.45%, 3^(1/10) - 1 = 11.61%
  const g = growth(h([[2015, 100, 1, 5], [2020, 200, 2, 5], [2025, 400, 3, -10]]))
  assert.equal(g.last, 2025); assert.equal(g.kind, 'growing')
  assert.deepEqual(g.rows[0].y5, { r: 0.1487, d: 1, why: null }); assert.equal(g.rows[0].y10.r, 0.1487)
  assert.equal(g.rows[1].y5.r, 0.0845); assert.equal(g.rows[1].y10.r, 0.1161)
  assert.deepEqual(g.rows[2].y5, { r: null, d: -1, why: 'fiscal 2025 at or under zero' }) // cash flow a share 0.5 -> -1
  // sales 200 -> 150 and a profit turned to a loss: shrinking; a year not saved says so
  const s = growth(h([[2020, 200, 2, 5], [2025, 150, -1, 5]]))
  assert.equal(s.kind, 'shrinking'); assert.deepEqual(s.rows[1].y5, { r: null, d: -1, why: 'fiscal 2025 at or under zero' })
  assert.equal(s.rows[0].y10.why, 'fiscal 2015 not saved')
  assert.equal(growth(h([[2020, 200, 2, 5], [2025, 300, 1, 5]])).kind, 'mixed')
  assert.match(growth({ hist: [] }).none, /No yearly statements/)
})
