// scripts/site/contrib.js (plan B3): each stock's share of the S&P 500's gain, on synthetic data worked by hand.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseNport, membersOf, priceAgrees, contribPanel } from '../scripts/site/contrib.js'

const sec = (iso) => Date.parse(`${iso}T14:30:00Z`) / 1000
const px = (dec, last) => ({ t: [sec('2025-11-03'), sec('2025-12-01'), sec('2026-11-02')], c: [dec * 0.9, dec, last] })

test('parseNport reads the equity holdings, their ISIN and the report date', () => {
  const xml = `<edgarSubmission><repPdDate>2025-12-31</repPdDate><netAssets>1000.5</netAssets>
    <invstOrSec><name>AT&amp;T Inc</name><title>AT&amp;T Inc</title><cusip>00206R102</cusip><identifiers><isin value="US00206R1023"/></identifiers>
      <balance>10.00</balance><units>NS</units><valUSD>250.00</valUSD><assetCat>EC</assetCat><securityLending><isCashCollateral>N</isCashCollateral></securityLending></invstOrSec>
    <invstOrSec><name>Cash fund</name><balance>5</balance><units>NS</units><valUSD>5</valUSD><assetCat>STIV</assetCat><securityLending><isCashCollateral>Y</isCashCollateral></securityLending></invstOrSec>
  </edgarSubmission>`
  const r = parseNport(xml)
  assert.equal(r.asOf, '2025-12-31'); assert.equal(r.netAssets, 1000.5); assert.equal(r.holdings.length, 2)
  assert.deepEqual([r.holdings[0].name, r.holdings[0].isin, r.holdings[0].usd, r.holdings[0].collateral, r.holdings[1].collateral], ['AT&T Inc', 'US00206R1023', 250, false, true])
})

test('membersOf: weights over the stocks only, report price, two holdings on one ticker both unmatched', () => {
  const h = [
    { name: 'A', asset: 'EC', usd: 600, balance: 6, units: 'NS', t: 'AAA' },
    { name: 'B', asset: 'EC', usd: 300, balance: 10, units: 'NS', t: 'BBB' },
    { name: 'C1', asset: 'EC', usd: 50, balance: 1, units: 'NS', t: 'CC.A' },
    { name: 'C2', asset: 'EC', usd: 50, balance: 1, units: 'NS', t: 'CC-A' },
    { name: 'Bills', asset: 'STIV', usd: 1000, balance: 1000, units: 'NS', t: 'X' },
  ]
  const m = membersOf(h, (x) => x.t)
  assert.deepEqual(m.map((x) => [x.n, x.t, x.w, x.p]), [['A', 'AAA', 0.6, 100], ['B', 'BBB', 0.3, 30], ['C1', null, 0.05, 50], ['C2', null, 0.05, 50]])
})

test('priceAgrees: within 2%, across a whole split either way, not otherwise', () => {
  assert.ok(priceAgrees(101.5, 100)); assert.ok(priceAgrees(400, 100.5)); assert.ok(priceAgrees(10, 100)) // 4:1 split, 1:10 reverse
  assert.ok(!priceAgrees(103, 100)); assert.ok(!priceAgrees(250, 100)); assert.ok(!priceAgrees(null, 100))
})

test('contribPanel: contributions, the SPY check, half of the gain, top and bottom, what is left out', () => {
  const data = {
    nport: { accession: 'x' }, spy: { c: { '2025-12-31': 100, '2026-11-30': 110 } },
    members: [
      { n: 'Alpha', t: 'AAA', w: 0.5, p: 100 }, // +20% -> 10 pts
      { n: 'Beta', t: 'BBB', w: 0.2, p: 50 },   // -10% -> -2 pts
      { n: 'Gamma', t: 'CCC', w: 0.2, p: 40 },  // 4:1 split during the year: saved Dec close 10 -> 11, +10% -> 2 pts
      { n: 'Delta', t: 'DDD', w: 0.05, p: 10 }, // not on the lists
      { n: 'Eps', t: null, w: 0.05, p: 10 },    // not matched
    ],
  }
  const stocks = [{ sym: 'NASDAQ:AAA', market: 'us', px: px(100, 118) }, { sym: 'NYSE:BBB', market: 'us', px: px(50, 46) }, { sym: 'NYSE:CCC', market: 'us', px: px(10, 10.8) }]
  const p = contribPanel(data, stocks, { date: '2026-11-30', rows: { 'NASDAQ:AAA': 120, 'NYSE:BBB': 45, 'NYSE:CCC': 11 } })
  assert.equal(p.n, 3); assert.equal(p.covered, 0.9); assert.equal(p.full, true); assert.equal(p.complete, false)
  assert.equal(p.sum, 0.1); assert.ok(Math.abs(p.spy.r - 0.1) < 1e-12); assert.equal(p.gap, 0)
  assert.equal(p.half, 1)                                    // AAA's 10 points reach half of SPY's 10% move
  assert.equal(p.top10, 1)                                   // 10 - 2 + 2 = 10 of 10
  assert.deepEqual(p.best.map((m) => [m.t, m.c]), [['AAA', 0.1], ['CCC', 0.02], ['BBB', -0.02]])
  assert.deepEqual(p.worst.map((m) => m.t), ['BBB'])
  assert.deepEqual(p.left.map((l) => [l.why, l.n, l.w]), [["not on the site's lists", 1, 0.05], ['not matched to a ticker', 1, 0.05]])
})

test('contribPanel: price check failure, a split after the monthly prices, a missing close, a falling year', () => {
  const data = {
    spy: { c: { '2025-12-31': 100, '2026-11-30': 90 } },
    members: [{ n: 'A', t: 'AAA', w: 0.4, p: 100 }, { n: 'B', t: 'BBB', w: 0.3, p: 70 }, { n: 'C', t: 'CCC', w: 0.2, p: 50 }, { n: 'D', t: 'DDD', w: 0.1, p: 20 }],
  }
  const stocks = [
    { sym: 'NYSE:AAA', market: 'us', px: px(100, 80) },   // -20% -> -8 pts
    { sym: 'NYSE:BBB', market: 'us', px: px(50, 50) },    // report 70 against 50: price check failed
    { sym: 'NYSE:CCC', market: 'us', px: px(50, 50) },    // close 20 against the last monthly 50: a split may lie between
    { sym: 'NYSE:DDD', market: 'us', px: px(20, 20) },    // no close on the end date
  ]
  const p = contribPanel(data, stocks, { date: '2026-11-30', rows: { 'NYSE:AAA': 80, 'NYSE:CCC': 20 } })
  assert.equal(p.n, 1); assert.equal(p.full, false); assert.equal(p.sum, -0.08); assert.equal(p.half, 1) // -8 reaches half of -10
  assert.ok(Math.abs(p.gap - -0.02) < 1e-9)
  assert.deepEqual(p.left.map((l) => l.why), ['price check failed', 'no close on the end date', 'a split may lie between the saved prices'])
  assert.equal(contribPanel(data, stocks, { date: '2026-11-30', rows: {} }).half, null)        // nothing priced: no count
  assert.equal(contribPanel(data, stocks, { date: '2026-12-01', rows: { 'NYSE:AAA': 80 } }).spy, null) // no SPY close that day
  assert.ok(contribPanel({ members: [] }, [], null).none)
})
