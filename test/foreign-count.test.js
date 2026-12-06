// POST-HOC 2026-12-06 (C1 outside check): a foreign filer's share count on the site was TradingView's saved one, a quarter
// behind its 6-K (a 20-F filer's market value and P/S were 7% low).
// The newest dated count from a filing read today wins (foreign-statements.js outstandingIn, quotes.js newerCount).
// Sentences shaped as the 6-K results exhibits print them; numbers synthetic.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { outstandingIn } from '../scripts/sec/foreign-statements.js'
import { newerCount } from '../scripts/site/quotes.js'

test('outstandingIn: the dated outstanding counts a results exhibit prints, newest first', () => {
  const t = (s) => outstandingIn(s).map((x) => [x.v, x.asOf])
  assert.deepEqual(t('Outstanding Shares The total number of shares issued and outstanding as of September 30, 2026 was 300,123,456, including 260,111,222 Class A shares'), [[300123456, '2026-09-30']])
  assert.deepEqual(t('As of September 26, 2026, the number of shares of common stock outstanding was 895,970,755 (888,768,152 as of December 31, 2025).'), [[895970755, '2026-09-26']])
  assert.deepEqual(t('Share capital At September 30, 2026, there were 435,532,978 common shares outstanding.'), [[435532978, '2026-09-30']])
  assert.deepEqual(t('On September 30, 2026, the Company had 112,690,313 (111,402,979 as of December 31, 2025) common shares outstanding.'), [[112690313, '2026-09-30']])
  assert.deepEqual(t('The Company had 222,622,889 ordinary shares outstanding as of September 30, 2026.'), [[222622889, '2026-09-30']])
  assert.deepEqual(t('Ordinary shares outstanding as of September 30, 2026 was 243,359,390.'), [[243359390, '2026-09-30']])
  assert.deepEqual(t('Outstanding share data As at November 3, 2026 Common shares 474,130,694 Options to purchase common shares 1,804,098'), [[474130694, '2026-11-03']])
  assert.deepEqual(t('As of October 27, 2026, the number of common shares outstanding is 1,628,632,690. At June 30, 2026, there were 1,600,000,000 common shares outstanding.'), [[1628632690, '2026-10-27'], [1600000000, '2026-06-30']])
  // not a count of all the company's shares: depositary shares, options, units
  assert.deepEqual(t("As of September 30, 2026, the total issued and outstanding ADSs were 1,062,645 thousand units, representing 5,313,225 thousand common shares."), [])
  assert.deepEqual(t('At September 30, 2026, 1,890,000 TRS units were outstanding.'), [])
})

const quote = (at, fq, extra = {}) => ({ 'qsnap/b1': { rows: { X_Y: { sym: 'X:Y', at: Date.parse(at), row: { close: 90, price_earnings_ttm: 500, earnings_per_share_diluted_ttm: 0.2, market_cap_basic: 280e6 * 500 * 0.2, total_shares_outstanding: 245e6, fiscal_period_end_fq: Date.parse(fq) / 1000, ...extra } } } } })

test('newerCount: a filed count dated on or after the quote\'s latest period wins, the market value at its ratio price', () => {
  const store = quote('2026-12-02', '2026-09-30')
  const r = newerCount(store, { 'X:Y': { v: 300123456, asOf: '2026-09-30' } })
  const row = store['qsnap/b1'].rows.X_Y.row
  assert.equal(row.total_shares_outstanding, 300123456)
  assert.ok(Math.abs(row.market_cap_basic / (300123456 * 500 * 0.2) - 1) < 1e-12)
  assert.equal(r.length, 1); assert.ok(Math.abs(r[0].was - 280e6) < 1)
  // a 52/53-week quarter that ended 4 days before the calendar date of the quote's period is the same quarter
  const s2 = quote('2026-12-02', '2026-09-30')
  assert.equal(newerCount(s2, { 'X:Y': { v: 290e6, asOf: '2026-09-26' } }).length, 1)
})

test('newerCount: an older filed count, or none, leaves TradingView\'s', () => {
  for (const counts of [{ 'X:Y': { v: 250000000, asOf: '2025-12-31' } }, {}]) {
    const store = quote('2026-12-02', '2026-09-30'), before = JSON.stringify(store)
    assert.deepEqual(newerCount(store, counts), [])
    assert.equal(JSON.stringify(store), before)
  }
})
