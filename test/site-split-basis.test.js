// POST-HOC 2026-12-06: a saved TradingView quote still on the basis before a split of the SEC split ledger is put on
// today's basis (quotes.js splitBasis), worked by hand. The case: an 8-for-1 forward split by an 8-K of 19 Nov 2026; the
// quote saved on 2 Dec kept 142.3M shares and an EPS of 124.745 beside a post-split close, so the market value was priced
// on 142.3M shares while the SEC statements were on 1,232M.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { splitBasis } from '../scripts/site/quotes.js'
import { freshQuote, allShares } from '../engine/fairvalue.js'

const SPLIT = [{ ratio: 8, date: '2026-11-19' }]
const FQ_END = Date.parse('2026-09-30') / 1000
const row = (o = {}) => ({ close: 102.46, total_shares_outstanding: 142289370, earnings_per_share_diluted_ttm: 124.745, price_earnings_ttm: 7.0945, earnings_per_share_forecast_next_fy: 227.09, non_gaap_price_to_earnings_per_share_forecast_next_fy: 3.8971, price_target_1y: 2168.8, price_target_high: 3600, price_target_low: 1300, earnings_per_share_fq: 49.51, earnings_per_share_fy: 70.88, market_cap_basic: 125927501172, net_income_ttm: 19422000000, price_52_week_high: 294.30, price_52_week_low: 24.94, fiscal_period_end_fq: FQ_END, currency: 'USD', type: 'stock', ...o })
const store = (at, r) => ({ 'qsnap/b01': { rows: { NASDAQ_FLSH: { sym: 'NASDAQ:FLSH', at: Date.parse(at), row: r } } } })
const got = (s) => s['qsnap/b01'].rows.NASDAQ_FLSH.row

test('a quote saved after the split with the old share count: shares x 8, per-share figures / 8, the close and market value kept', () => {
  const s = store('2026-12-04T21:00:00Z', row()), r = splitBasis(s, { 'NASDAQ:FLSH': { splits: SPLIT, shares: 1232e6 } })
  const q = got(s)
  assert.equal(q.total_shares_outstanding, 142289370 * 8)
  assert.equal(q.earnings_per_share_diluted_ttm, 124.745 / 8)
  assert.equal(q.earnings_per_share_forecast_next_fy, 227.09 / 8)
  assert.equal(q.price_target_1y, 2168.8 / 8)
  assert.equal(q.price_target_low, 1300 / 8)
  assert.equal(q.earnings_per_share_fq, 49.51 / 8)
  assert.equal(q.close, 102.46) // dated after the split: already on today's basis
  assert.equal(q.price_52_week_high, 294.30)
  assert.equal(q.market_cap_basic, 125927501172) // a dollar figure: no basis
  assert.equal(q.price_earnings_ttm, 7.0945) // a ratio: no basis
  assert.deepEqual(r, [{ sym: 'NASDAQ:FLSH', f: 8, prices: 1 }])
  // what the site then prices it on: every share at today's close
  const fq = freshQuote(q)
  assert.ok(Math.abs(allShares(q) / (142289370 * 8) - 1) < 1e-3) // the market value over its ratio price, 1,138M
  assert.ok(Math.abs(fq.market_cap_basic / (102.46 * 142289370 * 8) - 1) < 1e-3) // about $116.6B, not $14.6B
})

test('a quote saved before the split: its close and 52-week range go on today\'s basis too', () => {
  const s = store('2026-11-14T21:00:00Z', row({ close: 820, price_52_week_high: 2354.4, price_52_week_low: 187.7, change_abs: 16 }))
  assert.deepEqual(splitBasis(s, { 'NASDAQ:FLSH': { splits: SPLIT, shares: 1232e6 } }), [{ sym: 'NASDAQ:FLSH', f: 8, prices: 8 }])
  const q = got(s)
  assert.equal(q.close, 820 / 8)
  assert.equal(q.price_52_week_high, 2354.4 / 8)
  assert.equal(q.price_52_week_low, 187.7 / 8)
  assert.equal(q.change_abs, 2)
  assert.equal(q.total_shares_outstanding, 142289370 * 8)
})

test('a quote TradingView already put on the new basis is left as it is (2-for-1, 40.3M against 40.7M)', () => {
  const s = store('2026-12-04T21:00:00Z', row({ total_shares_outstanding: 40279700, earnings_per_share_diluted_ttm: 11.25 }))
  assert.deepEqual(splitBasis(s, { 'NASDAQ:FLSH': { splits: [{ ratio: 2, date: '2026-11-20' }], shares: 40653320 } }), [])
  assert.equal(got(s).total_shares_outstanding, 40279700)
  assert.equal(got(s).earnings_per_share_diluted_ttm, 11.25)
})

test('a reverse split on the old basis: 1-for-20, shares / 20, EPS x 20', () => {
  const s = store('2026-12-04T21:00:00Z', row({ total_shares_outstanding: 1.8e9, earnings_per_share_diluted_ttm: -0.38 }))
  assert.deepEqual(splitBasis(s, { 'NASDAQ:FLSH': { splits: [{ ratio: 0.05, date: '2026-11-06' }], shares: 90.5e6 } }), [{ sym: 'NASDAQ:FLSH', f: 0.05, prices: 1 }])
  assert.ok(Math.abs(got(s).total_shares_outstanding - 90e6) < 1e-3)
  assert.ok(Math.abs(got(s).earnings_per_share_diluted_ttm + 7.6) < 1e-9)
})

test('left as it is: a split dated before the quote\'s quarter end, no SEC share count, or counts that fit neither basis within 25%', () => {
  const led = (splits, shares) => ({ 'NASDAQ:FLSH': { splits, shares } })
  const old = [{ ratio: 8, date: '2026-08-01' }] // before the quarter of 30 Sep: the quote's figures are of a quarter after it
  for (const [s, l] of [[store('2026-12-04T21:00:00Z', row()), led(old, 1232e6)], [store('2026-12-04T21:00:00Z', row()), led(SPLIT, null)],
    [store('2026-12-04T21:00:00Z', row()), led(SPLIT, 1600e6)], [store('2026-12-04T21:00:00Z', row()), {}]]) {
    assert.deepEqual(splitBasis(s, l), [])
    assert.equal(got(s).total_shares_outstanding, 142289370)
  }
})

test('every saved row of the stock is put on today\'s basis once (the newest qsnap and the daily-quote overlay)', () => {
  const s = { 'qsnap/b01': { rows: { NASDAQ_FLSH: { sym: 'NASDAQ:FLSH', at: Date.parse('2026-12-02T10:54:00Z'), row: row({ close: 93.87 }) } } },
    'qsnap/azq': { rows: { NASDAQ_FLSH: { sym: 'NASDAQ:FLSH', at: Date.parse('2026-12-04T21:00:00Z'), row: row() } } } }
  assert.equal(splitBasis(s, { 'NASDAQ:FLSH': { splits: SPLIT, shares: 1232e6 } }).length, 2)
  assert.equal(s['qsnap/b01'].rows.NASDAQ_FLSH.row.total_shares_outstanding, 142289370 * 8)
  assert.equal(s['qsnap/azq'].rows.NASDAQ_FLSH.row.total_shares_outstanding, 142289370 * 8)
  assert.equal(splitBasis(s, { 'NASDAQ:FLSH': { splits: SPLIT, shares: 1232e6 } }).length, 0) // a second pass finds it on today's basis
})


// POST-HOC 2026-12-06: the tangible-book panel's cover count (aztang) is put on the ledger's basis the same way: a cover
// dated before the split counts the old shares (142.3M on the 10-Q of 26 Oct), which divided a post-split price's book by 8
test('a balance sheet\'s cover count of before a ledger split goes on today\'s basis; one of after it stays', async () => {
  const { sharesOnToday } = await import('../scripts/site/tangible.js')
  const f = { filed: '2026-10-30', shares: { v: 142289365, asOf: '2026-10-26', how: 'the cover page' } }
  const g = sharesOnToday(f, SPLIT)
  assert.equal(g.shares.v, 142289365 * 8)
  assert.equal(g.shares.split, 8)
  assert.equal(f.shares.v, 142289365) // the saved document is not changed
  const later = { filed: '2026-12-01', shares: { v: 1138e6, asOf: '2026-11-28' } }
  assert.equal(sharesOnToday(later, SPLIT), later)
  assert.equal(sharesOnToday(f, []), f)
  assert.equal(sharesOnToday(null, SPLIT), null)
})
