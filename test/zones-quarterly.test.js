// The valuation history on the twelve months as investors had them (owner decision 2026-12-06; scripts/site/zones.js
// header "history, quarterly", POST-HOC to the zones protocol). Written before the rule ran on the list.
import test from 'node:test'
import assert from 'node:assert/strict'
import { multipleHistory, valuationChart } from '../scripts/site/zones.js'
import { ttmSteps } from '../scripts/site/shadow.js'
import { firstFiled } from '../scripts/sec/statements.js'

const ends = ['2024-03-31', '2024-06-30', '2024-09-30', '2024-12-31', '2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31']
const labels = ['Q1 2024', 'Q2 2024', 'Q3 2024', 'Q4 2024', 'Q1 2025', 'Q2 2025', 'Q3 2025', 'Q4 2025']
// EPS 0.50 a quarter, then a jump: Q3 and Q4 2025 earn 4.50 each (fiscal 2024: 2.00; fiscal 2025: 10.00); 10 shares
const eps = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 4.5, 4.5]
// Q3 2025's 10-Q is filed on 3 November, after October's close; Q4s come with the 10-K at the end of January
const FILED = ['2024-04-30', '2024-07-30', '2024-10-30', '2025-01-29', '2025-04-30', '2025-07-30', '2025-11-03', '2026-01-29']
const sec = (filed = FILED) => ({
  fq: { labels, ends, filed, series: { eps: eps.map((v) => ({ value: v })), net_income: eps.map((v) => ({ value: v * 10 })), revenue: eps.map(() => ({ value: 100 })), fcf: eps.map((v) => ({ value: v * 8 })), diluted_shares: eps.map(() => ({ value: 10 })) } },
  fin: { ends: ['2024-12-31', '2025-12-31'], series: { total_debt: [{ value: 0 }, { value: 0 }] } },
})
const monthT = (y, m) => Date.UTC(y, m, 1) / 1000
// monthly closes of 60 from 2024-01 to 2026-10; the quote of 27 Nov 2026
const stock = (over = {}) => {
  const t = Array.from({ length: 34 }, (_, i) => monthT(2024, i))
  return { sym: 'NASDAQ:ZZZ', quoteAt: Date.UTC(2026, 10, 27), fyEnd: Date.UTC(2025, 11, 31) / 1000, px: { t, c: t.map(() => 60) },
    hist: [{ y: 2024, eps: 2, rev: 400, ni: 20, fcf: 16, shares: 10 }, { y: 2025, eps: 10, rev: 400, ni: 100, fcf: 80, shares: 10 }],
    q: { close: 60, earnings_per_share_diluted_ttm: 10, total_revenue_ttm: 400, market_cap_basic: 600 }, ttmq: ttmSteps(sec()), ...over }
}

test('the steps are the four quarters added up (the same secTtm as today), from the day each was filed', () => {
  assert.deepEqual(ttmSteps(sec()).map((x) => [x.d, x.end, x.pe, x.n]), [
    ['2025-01-29', '2024-12-31', 2, 10], ['2025-04-30', '2025-03-31', 2, 10], ['2025-07-30', '2025-06-30', 2, 10],
    ['2025-11-03', '2025-09-30', 6, 10], ['2026-01-29', '2025-12-31', 10, 10]])
})

test('a big quarterly jump: the step from its filing, where the old line between fiscal years read it months early', () => {
  const h = Object.fromEntries(multipleHistory(stock(), 'pe').points)
  assert.equal(h['2024-12'], undefined) // nothing public yet for the first fiscal year the site keeps (2024)
  assert.equal(h['2025-01'], 30) // 60 / 2.00 from the 10-K of 29 January
  // June 2025: 60 / 2.00 = 30. The old line read 2 + 8 x 152/365 = 5.33 on 1 June (fiscal 2025's jump, not yet earned): 11.26
  assert.equal(h['2025-06'], 30)
  assert.equal(h['2025-11'], 10) // 60 / (0.5 + 0.5 + 0.5 + 4.5) once Q3 is filed
  assert.equal(h['2026-01'], 6) // 60 / 10.00 from the 10-K
  assert.equal(h['2026-10'], 6)
  // P/S on the quarter's diluted count: 60 x 10 / 400
  assert.equal(Object.fromEntries(multipleHistory(stock(), 'ps').points)['2025-06'], 1.5)
})

test('no look-ahead: a month that closes before a filing does not see its numbers', () => {
  const h = Object.fromEntries(multipleHistory(stock(), 'pe').points)
  assert.equal(h['2025-10'], 30) // Q3's 10-Q came on 3 November: October still on the twelve months to June
  // a filing on the month's last day counts for that month
  const f = [...FILED]; f[6] = '2025-10-31'
  assert.equal(Object.fromEntries(multipleHistory(stock({ ttmq: ttmSteps(sec(f)) }), 'pe').points)['2025-10'], 10)
  // and the fiscal year's own figure waits for the annual report too (here 29 January, not the year's end)
  assert.equal(h['2025-12'], 10)
})

test('no filing date: a quarter is public 45 days after its end, a fiscal year\'s last quarter 75 days after', () => {
  const f = [...FILED]; f[6] = null; f[7] = null
  const st = ttmSteps(sec(f)).map((x) => [x.d, x.end])
  assert.deepEqual(st.slice(-2), [['2025-11-14', '2025-09-30'], ['2026-03-16', '2025-12-31']])
  const h = Object.fromEntries(multipleHistory(stock({ ttmq: ttmSteps(sec(f)) }), 'pe').points)
  assert.equal(h['2025-10'], 30); assert.equal(h['2025-11'], 10); assert.equal(h['2026-02'], 10); assert.equal(h['2026-03'], 6)
})

test('annual figures only: a step from the fiscal year end + 75 days, never a line', () => {
  const h = Object.fromEntries(multipleHistory(stock({ ttmq: undefined }), 'pe').points)
  assert.equal(h['2025-02'], undefined); assert.equal(h['2025-03'], 30) // fiscal 2024 public from 16 March 2025
  assert.equal(h['2025-09'], 30) // not 2 + 8 x 8/12
  assert.equal(h['2026-02'], 30); assert.equal(h['2026-03'], 6)
})

test('today\'s month, not ended yet, is on today\'s twelve months', () => {
  const s = stock(); s.px = { t: [...s.px.t, monthT(2026, 10)], c: [...s.px.c, 80] } // a November bar; the quote is of 27 November
  s.q.earnings_per_share_diluted_ttm = 8
  assert.equal(multipleHistory(s, 'pe').points.at(-1)[1], 10) // 80 / 8, not 80 / 10
})

test('firstFiled: the earliest results filing holding a figure for the period, never one filed before the period ended', () => {
  const row = (end, filed, form) => ({ start: '2025-01-01', end, filed, form, val: 1 })
  const cf = { facts: { 'us-gaap': { Revenues: { units: { USD: [row('2025-03-31', '2026-04-30', '10-Q'), row('2025-03-31', '2025-05-01', '10-Q'), row('2025-03-31', '2025-04-10', '8-K'), row('2026-03-31', '2025-05-01', '10-Q')] } } },
    'ifrs-full': { Revenue: { units: { EUR: [row('2025-06-30', '2025-08-01', '6-K')] } } } } }
  const m = firstFiled(cf)
  assert.equal(m.get('2025-03-31'), '2025-05-01'); assert.equal(m.get('2026-03-31'), undefined); assert.equal(m.get('2025-06-30'), '2025-08-01')
})

test('a figure older than 15 months is no figure: the months after it are gaps', () => {
  const s = stock({ ttmq: undefined }); s.hist = [{ y: 2023, eps: 2, rev: 400, ni: 20, fcf: 16, shares: 10 }, { y: 2024, eps: null }, { y: 2025, eps: 10 }]
  s.fyEnd = Date.UTC(2025, 11, 31) / 1000; s.px = { t: Array.from({ length: 48 }, (_, i) => monthT(2023, i)), c: Array(48).fill(60) }
  const h = Object.fromEntries(multipleHistory(s, 'pe').points)
  assert.equal(h['2024-03'], 30) // fiscal 2023 from 16 March 2024
  assert.equal(h['2025-03'], 30) // 15 months after its end: still current (its successor has no EPS)
  assert.equal(h['2025-04'], undefined) // over 456 days after 31 Dec 2023: a gap, not fiscal 2023's EPS
  assert.equal(h['2026-03'], 6) // fiscal 2025 from 16 March 2026
})

// POST-HOC 2026-12-06, after the coordinator's review of the first list (zones.js header "basis" and "today over 200")
test('a share count under a fifth of its neighbours is another per-share basis: its months are gaps, not an older figure', () => {
  // an ADS ratio or split not restated (the 2010 year of a foreign filer: 4.4 million "shares" against 355 million)
  const hist = [{ y: 2023, eps: 20, rev: 400, ni: 20, fcf: 16, shares: 1 }, { y: 2024, eps: 2, rev: 400, ni: 20, fcf: 16, shares: 10 }, { y: 2025, eps: 2, rev: 400, ni: 20, fcf: 16, shares: 10 }]
  const t = Array.from({ length: 46 }, (_, i) => monthT(2023, i)), s = stock({ ttmq: [], hist, px: { t, c: t.map(() => 60) } })
  for (const k of ['pe', 'ps']) {
    const h = Object.fromEntries(multipleHistory(s, k).points)
    assert.equal(h['2024-06'], undefined, k) // fiscal 2023 is public from 14 March 2024 but on another basis: a gap
    assert.equal(h['2025-06'], k === 'pe' ? 30 : 1.5, k) // fiscal 2024 from 15 March 2025
  }
  // a misread quarter: EPS 300,000 makes a count of ~0.0003 (net income / EPS): that step is a gap, the next one reads again
  const bad = ttmSteps(sec()).map((x) => (x.end === '2025-09-30' ? { ...x, pe: 300000, n: x.n * 2e-5 } : x))
  const h = Object.fromEntries(multipleHistory(stock({ ttmq: bad }), 'pe').points)
  assert.equal(h['2025-11'], undefined); assert.equal(h['2025-10'], 30); assert.equal(h['2026-01'], 6)
})

test('today\'s multiple over 200 is no reading, as a month over 200 is a gap: the next measure is read, or none', () => {
  const t = Array.from({ length: 60 }, (_, i) => monthT(2021, i))
  const hist = [2019, 2020, 2021, 2022, 2023, 2024, 2025].map((y) => ({ y, rev: 100, ni: 10, eps: 1, fcf: 8, shares: 10 }))
  const base = { sym: 'NASDAQ:ZZZ', hasFin: true, quoteAt: Date.UTC(2026, 10, 27), fyEnd: Date.UTC(2025, 11, 31) / 1000, hist, px: { t, c: t.map(() => 20) }, fair: { profile: 'Profitable' },
    q: { close: 20, earnings_per_share_diluted_ttm: 0.04, total_revenue_ttm: 100, free_cash_flow_ttm: -1, market_cap_basic: 200, price_sales_current: 2 } }
  const v = valuationChart({ ...base, peNow: 500 })
  assert.equal(v.k, 'ps'); assert.equal(v.now, 2); assert.match(v.why, /P\/E today \(500×\) is over 200/)
  const none = valuationChart({ ...base, peNow: 500, q: { ...base.q, price_sales_current: 250 } })
  assert.equal(none.k, undefined); assert.match(none.none, /over 200/)
})
