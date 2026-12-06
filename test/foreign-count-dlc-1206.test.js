// POST-HOC 2026-12-06: Rio Tinto's share count on the site was 1,711.5M, TradingView's market value over the ADR's price.
// Rio Tinto is a dual-listed company (one ADR = one Rio Tinto plc share); TradingView's market value adds the Rio Tinto
// Limited shares at their own ASX price (about 22% over the plc's on 13 Nov 2026: 1,255.0M x $82.95 + 371.8M x A$149.52 x
// 0.6775 = $141.8B, its saved 141.97B), so market value / ADR price is no share count. Its half-year report prints the
// count of both arms (fixtures: lines quoted from its 6-K of 2026-07-29, rio-20260630_d2.htm; a half-year multi-class
// filer's balance-sheet lines from its 6-K of the half year to 30 June 2026; a quote's fields as saved).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { outstandingIn, sharesNowOf } from '../scripts/sec/foreign-statements.js'
import { newerCount } from '../scripts/site/quotes.js'

const RIO = '(a) At 30 June 2026 , Rio Tinto plc had 1,255.0 million ordinary shares in issue and held by the public, and Rio Tinto Limited had 371.8 million shares in issue and held by the public. There were no cross holdings of shares between Rio Tinto Limited and Rio Tinto plc in either period presented.'
const TWO_CLASSES = 'Class A ordinary shares, $0.0000695652173913043 par value, 852,581,250 shares authorized, 90,581,566 shares issued and outstanding as of June 30, 2026 and December 31, 2025 2,347 2,347 Class B ordinary shares, $0.0000695652173913043 par value, 225,543,750 shares authorized, 22,554,375 shares issued and outstanding as of June 30, 2026 and December 31, 2025 587 587'

test('outstandingIn: a dual-listed company\'s two arms, in millions, added up', () => {
  assert.deepEqual(outstandingIn(RIO).map((x) => [x.v, x.asOf]), [[1626800000, '2026-06-30']])
})

const halfYear = (doc, dil) => ({ fq: { ends: [], series: {} }, fh: { ends: ['2025-12-31', '2026-06-30'], series: { diluted_shares: [{ value: dil }, { value: dil, element: `x from ${doc}` }] } }, foreign: { ads: 1 } })

test('sharesNowOf: a half-year filer\'s count is read from its half year\'s documents', () => {
  const r = sharesNowOf(halfYear('https://www.sec.gov/a.htm', 1640.2e6), () => `<p>${RIO}</p>`)
  assert.equal(r.sharesNow?.v, 1626800000); assert.equal(r.sharesNow?.asOf, '2026-06-30')
})

test('sharesNowOf: counts of several share classes on one date are added up; several counts without a class each are refused', () => {
  const r = sharesNowOf(halfYear('https://www.sec.gov/b.htm', 113135941), () => TWO_CLASSES)
  assert.equal(r.sharesNow?.v, 113135941) // = its filed weighted count, both classes
  const two = '90,581,566 shares issued and outstanding as of June 30, 2026. 22,554,375 shares issued and outstanding as of June 30, 2026.'
  const q = sharesNowOf(halfYear('https://www.sec.gov/c.htm', 113135941), () => two)
  assert.equal(q.sharesNow, undefined); assert.match(q.sharesNowWhy, /2 different counts/)
})

// Rio's saved quote: no quarter (a half-year reporter), its fiscal year 2025, saved 2 Dec 2026
const rio = () => ({ 'qsnap/b02': { rows: { NYSE_RIO: { sym: 'NYSE:RIO', at: Date.parse('2026-12-02T10:54:23Z'), row: { close: 77.78, price_earnings_ttm: 11.25661555163523, earnings_per_share_diluted_ttm: 7.369, market_cap_basic: 141970076910.54898, total_shares_outstanding: 1254777089, net_income_ttm: 12080355813.534199, fiscal_period_end_fq: null, fiscal_period_end_fy: 1767139200 } } } } })

test('newerCount: a quote with no quarter compares the filed count with its fiscal year', () => {
  const store = rio(), r = newerCount(store, { 'NYSE:RIO': { v: 1626800000, asOf: '2026-06-30' } })
  const row = store['qsnap/b02'].rows.NYSE_RIO.row
  assert.equal(r.length, 1); assert.equal(row.total_shares_outstanding, 1626800000)
  assert.ok(Math.abs(row.market_cap_basic / (1626800000 * 11.25661555163523 * 7.369) - 1) < 1e-12)
  assert.deepEqual(newerCount(rio(), { 'NYSE:RIO': { v: 1620e6, asOf: '2025-06-30' } }), []) // older than its fiscal year
})
