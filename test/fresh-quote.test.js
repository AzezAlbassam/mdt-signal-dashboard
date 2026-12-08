// engine/fairvalue.js freshQuote (POST-HOC 2026-12-01): TradingView's ratio fields put at the quote's own close.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { freshQuote, ratioPrice, quoteShares } from '../engine/fairvalue.js'
import { pageFns } from './lib/page-fns.js'

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a / b - 1) <= tol, `${a} vs ${b}`)

// ORCL as TradingView answered on 2026-11-27 (saved 09:19 UTC): close from the last trade, every ratio at 125.35.
const ORCL = {
  description: 'Oracle Corporation', type: 'stock', currency: 'USD', close: 103.88, change: -5.132420091324205,
  total_shares_outstanding: 3023740000, net_income_ttm: 18920000000, earnings_per_share_diluted_ttm: 6.3782,
  earnings_per_share_forecast_next_fy: 8.150051, total_revenue_ttm: 71777000000, free_cash_flow_ttm: -28720000000, net_debt_fq: 132066000000,
  market_cap_basic: 379025313513.99994, price_earnings_ttm: 19.652880122918692, non_gaap_price_to_earnings_per_share_forecast_next_fy: 15.380271853513555,
  price_sales_current: 5.312704626830314, price_book_fq: 6.131845188886269, price_free_cash_flow_ttm: null,
  enterprise_value_ebitda_ttm: 14.567307314097139, dividends_yield: 1.5955325089748704,
}

test('freshQuote: ORCL by hand — the ratios were at $125.35, the close is $103.88', () => {
  // The price the ratios were computed at: 19.65288 × 6.3782 = 125.35 = 15.38027 × 8.150051 = $379.03B ÷ 3,023,740,000.
  near(ratioPrice(ORCL), 125.35, 1e-6)
  const q = freshQuote(ORCL)
  // Shares and net income ÷ EPS (18.92B ÷ 6.3782 = 2,966M) agree within 2%, so the count is 3,023,740,000 (its 10-Q cover:
  // 3,023,736,000 on 2026-09-07). Market value = 103.88 × 3,023,740,000 = $314,106,111,200 (TradingView: $379.0B).
  assert.equal(quoteShares(q), 3023740000)
  near(q.market_cap_basic, 314106111200)
  near(q.price_earnings_ttm, 16.28672666) // 103.88 ÷ 6.3782 (TradingView: 19.65)
  near(q.non_gaap_price_to_earnings_per_share_forecast_next_fy, 12.74593251) // 103.88 ÷ 8.150051 (15.38)
  near(q.price_sales_current, 4.37613875) // 314.106B ÷ 71.777B (5.31)
  assert.equal(q.price_free_cash_flow_ttm, null) // free cash flow is negative: none, as TradingView
  near(q.price_book_fq, 5.08158684) // book = 379.025B ÷ 6.13185 = 61.81B; 314.106B ÷ 61.81B (6.13)
  near(q.enterprise_value_ebitda_ttm, 12.71695700) // EBITDA = (379.025 + 132.066)B ÷ 14.5673 = 35.08B; (314.106 + 132.066)B ÷ 35.08B (14.57)
  near(q.dividends_yield, 1.92529842) // $2.00 a share (1.59553% × 125.35) ÷ 103.88 (1.60%)
  // the saved values stay, with the price they were at; a second pass changes nothing
  assert.equal(q.tv.market_cap_basic, ORCL.market_cap_basic)
  assert.equal(q.tv.price_earnings_ttm, ORCL.price_earnings_ttm)
  near(q.tv.px, 125.35, 1e-6)
  assert.equal(freshQuote(q), q)
  assert.equal(ratioPrice(q), 103.88)
  assert.equal(ORCL.market_cap_basic, 379025313513.99994) // the saved quote is not changed
})

test('freshQuote: a quote whose ratios are at its close changes only by the page\'s own definitions', () => {
  const at = { ...ORCL, close: 125.35 }
  const q = freshQuote(at)
  near(q.market_cap_basic, 125.35 * 3023740000)
  near(q.price_earnings_ttm, ORCL.price_earnings_ttm)
  near(q.price_book_fq, ORCL.price_book_fq, 1e-5) // TradingView's market value is 125.3498 × its count
  near(q.dividends_yield, ORCL.dividends_yield)
  near(q.price_sales_current, (125.35 * 3023740000) / 71777000000) // P/S on 12 months' revenue, as the page's own table
})

test('freshQuote: missing shares fall back — rescaled by the price when it is known, TradingView\'s value when it is not', () => {
  // no share count and no net income: the market value's own count, at the price it was computed at (ratioPrice)
  const noShares = { ...ORCL, total_shares_outstanding: null, net_income_ttm: null }
  near(freshQuote(noShares).market_cap_basic, ORCL.market_cap_basic * (103.88 / 125.35), 1e-6)
  // a loss-maker without a forecast either: nothing says when its ratios were computed, so they are kept as saved
  const loss = { description: 'Loss Co.', type: 'stock', currency: 'USD', close: 12.43, market_cap_basic: 17996907730, total_shares_outstanding: null,
    net_income_ttm: -3233000000, earnings_per_share_diluted_ttm: -2.581, earnings_per_share_forecast_next_fy: -2.1, price_earnings_ttm: null,
    price_book_fq: 2.9, enterprise_value_ebitda_ttm: null, total_revenue_ttm: null, price_sales_current: 3.1, dividends_yield: null }
  const l = freshQuote(loss)
  assert.equal(ratioPrice(loss), 12.43)
  assert.equal(l.market_cap_basic, loss.market_cap_basic)
  assert.equal(l.price_earnings_ttm, null)
  assert.equal(l.price_book_fq, 2.9)
  assert.equal(l.price_sales_current, 3.1) // no revenue to divide by: TradingView's
  // no close: nothing to put the ratios at
  assert.equal(freshQuote({ market_cap_basic: 1e9 }).tv, undefined)
  assert.equal(freshQuote(null), null)
})

test('freshQuote: the Shariah split guard still reads the saved market value (1:10 reverse split after the filing)', () => {
  const P = pageFns(['shareMismatch'])
  // the filing counted 1e9 shares; after a 1:10 reverse split TradingView has 1e8 at $30 (market value $3B), and its ratios
  // are at $36 (an older price): the guard compares close × the filing's count with the SAVED market value
  const split = { ...ORCL, close: 30, total_shares_outstanding: 1e8, net_income_ttm: 1e8 * 2, earnings_per_share_diluted_ttm: 2, price_earnings_ttm: 18, market_cap_basic: 36 * 1e8 }
  const q = freshQuote(split)
  assert.equal(q.tv.market_cap_basic, split.market_cap_basic)
  assert.equal(P.shareMismatch(q.close, 1e9, (q.tv ?? q).market_cap_basic), P.shareMismatch(split.close, 1e9, split.market_cap_basic))
  assert.equal(P.shareMismatch(q.close, 1e9, (q.tv ?? q).market_cap_basic), true)
  assert.equal(P.shareMismatch(q.close, 1e8, (q.tv ?? q).market_cap_basic), false) // no split: 30 × 1e8 ÷ 3.6e9 = 0.83
  // both callers in the page pass the saved value, since A4c (POST-HOC 2026-12-08) moved to the close by tvCap
  // (test/page-shariah-a4c-1208.test.js): here the ratios are at $36 and the close is $30, so TradingView's 1e8 shares at $30
  const src = readFileSync(new URL('../pages/stocks.app.js', import.meta.url), 'utf8')
  assert.equal(src.match(/shareMismatch\(q\?\.close, [^)]*, tvCap\(q\)\)/g)?.length, 2)
  const { tvCap } = pageFns(['tvCap'])
  assert.ok(Math.abs(tvCap(q) - 30 * 1e8) < 1)
  assert.equal(P.shareMismatch(q.close, 1e9, tvCap(q)), true)
  assert.equal(P.shareMismatch(q.close, 1e8, tvCap(q)), false)
  assert.equal(src.match(/shareMismatch\(/g).length, 2) // and no other call
})
