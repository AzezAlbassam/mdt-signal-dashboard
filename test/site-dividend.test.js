// scripts/site/dividend.js (plan B4): the dividend yield against its own history, on synthetic data worked by hand.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dividendsAt, steadyRecord, dividendPanel, dividendSignal, SAUDI, NOT_SEC } from '../scripts/site/dividend.js'
import { signals } from '../scripts/site/signals.js'

const Q = (y, q, v) => [`${y}-${['03-31', '06-30', '09-30', '12-31'][q - 1]}`, v]
// fiscal years ending 31 Dec, dividends a share 1.0 1.0 1.2 1.2 1.2 1.6 2.0; quarters from 2024: 0.4 each, 0.5 in 2025, 0.6 in 2026
const years = Object.fromEntries([[2019, 1], [2020, 1], [2021, 1.2], [2022, 1.2], [2023, 1.2], [2024, 1.6], [2025, 2]].map(([y, v]) => [y, { end: `${y}-12-31`, dps: { v } }]))
const dq = [1, 2, 3, 4].map((q) => Q(2024, q, 0.4)).concat([1, 2, 3, 4].map((q) => Q(2025, q, 0.5)), [1, 2, 3].map((q) => Q(2026, q, 0.6)))
const vf = { years, dq, dps: { v: 2.3, how: 'the four quarters to 30 Sep 2026', form: '10-Q', filed: '2026-11-05', tag: 'CommonStockDividendsPerShareDeclared' } }
// 61 month-end closes of 40 from Nov 2021 to Nov 2026; today's quote (27 Nov 2026) stands for November
const stock = (close, over = {}) => ({ sym: 'NYSE:TDIV', market: 'us', statements: 'sec', vf, quoteAt: Date.UTC(2026, 10, 27), q: { close },
  px: { t: Array.from({ length: 61 }, (_, k) => Date.UTC(2021, 10 + k, 2) / 1000), c: Array(61).fill(40) }, ...over })
const NOW = Date.UTC(2026, 10, 27)

test('dividendsAt: the four quarters ended by the month, else the latest fiscal year ended by then (Y2)', () => {
  const nov = dividendsAt(vf, '2026-11') // Q4 2025 0.5 and three 2026 quarters of 0.6
  assert.deepEqual([nov.v.toFixed(10), nov.end, nov.how], [(2.3).toFixed(10), '2026-09-30', 'q'])
  assert.deepEqual(dividendsAt(vf, '2024-02'), { v: 1.2, end: '2023-12-31', how: 'fy' }) // no 2024 quarter has ended
  assert.deepEqual(dividendsAt(vf, '2024-11'), { v: 1.2, end: '2023-12-31', how: 'fy' }) // three 2024 quarters are not four
  assert.deepEqual(dividendsAt(vf, '2024-12'), { v: 1.6, end: '2024-12-31', how: 'q' }) // the year's quarters and the year end together: the quarters
  assert.equal(dividendsAt(vf, '2025-03').v.toFixed(10), (1.7).toFixed(10))
  assert.deepEqual(dividendsAt(vf, '2021-11'), { v: 1, end: '2020-12-31', how: 'fy' }) // 11 months old: still read
  assert.equal(dividendsAt({ years: { 2019: { end: '2019-12-31', dps: { v: 1 } } } }, '2021-01'), null) // 13 months old: no reading
  // a quarter missing between them: the four are not consecutive, so the fiscal year is read
  const gap = { years, dq: [Q(2025, 1, 0.5), Q(2025, 2, 0.5), Q(2025, 4, 0.5), Q(2026, 1, 0.6), Q(2026, 2, 0.6)] }
  assert.deepEqual(dividendsAt(gap, '2026-08'), { v: 2, end: '2025-12-31', how: 'fy' })
  // a quarter not on record (null) among the last four: the fiscal year is read
  assert.equal(dividendsAt({ years, dq: [...dq.slice(0, -1), Q(2026, 3, null)] }, '2026-11').how, 'fy')
})

test('steadyRecord: 5 fiscal years in a row with a dividend, the latest recent (Y3)', () => {
  assert.deepEqual(steadyRecord(vf, '2026-11-27'), { run: 7, from: '2019' })
  const cut = { years: { ...years, 2022: { end: '2022-12-31', dps: { v: 0 } } } }
  assert.match(steadyRecord(cut, '2026-11-27').none, /^Only its last 3 fiscal years in a row have a dividend in its SEC statements \(from 2023\): 5 in a row are needed$/)
  const hole = { years: Object.fromEntries(Object.entries(years).filter(([y]) => y !== '2021')) } // 2021 not on record: 2022-2025 is 4
  assert.match(steadyRecord(hole, '2026-11-27').none, /^Only its last 4 /)
  assert.match(steadyRecord(vf, '2027-04-01').none, /ended more than 15 months ago/)
  assert.match(steadyRecord({ years: { ...years, 2025: { end: '2025-12-31', dps: null } } }, '2026-11-27').none, /^Its latest fiscal year \(2025\) has no dividend a share/)
})

test('dividendPanel: the line, the usual yield, the price at it and the rank, worked by hand (Y2, Y4, Y5)', () => {
  const p = dividendPanel(stock(30), NOW)
  // window: Dec 2021 to Nov 2026 (60 months; Nov 2021 is just before it). Close ÷ dividends: 36 months at 40/1.2, 3 each at
  // 40/1.6 ... 40/2.2, 2 at 40/2.3, and today 30/2.3. The 30th and 31st smallest are both 40/1.2: the median is 33.33.
  assert.equal(p.steady, true); assert.equal(p.run, 7); assert.equal(p.from, '2019'); assert.equal(p.m0, '2021-11'); assert.equal(p.n, 60)
  assert.equal(p.y.length, 61); assert.equal(p.y[0], 0.025); assert.equal(p.y[1], 0.03); assert.equal(p.y[60], +(2.3 / 30).toPrecision(6))
  assert.equal(p.fy, 37) // Nov 2021 to Nov 2024 read a fiscal year
  assert.equal(p.med, 0.03) // its usual yield: 1.2 / 40
  assert.equal(p.value, +(2.3 * 40 / 1.2).toPrecision(6)) // $76.67
  assert.equal(p.rank, 1); assert.equal(p.on, true)
  assert.deepEqual(p.now, { y: +(2.3 / 30).toPrecision(6), d: 2.3, end: '2026-09-30', how: 'q' })
  const hi = dividendPanel(stock(120), NOW) // today 120 / 2.3 = 52.2, above every other month: the lowest yield of the window
  assert.equal(hi.rank, 0); assert.equal(hi.on, false)
  // 80%: today 40 / 2.3 = 17.39, the same as Sep and Oct 2026 (not lower), lower than the other 57 of 59
  const at = dividendPanel(stock(40), NOW)
  assert.equal(at.rank, +(57 / 59).toFixed(4)); assert.equal(at.on, true)
  assert.deepEqual(dividendSignal(at), { on: true, v: { y: at.now.y, m: 0.03, r: at.rank, n: 60, p: at.value } })
})

test('dividendPanel: too few months, no dividend today, Saudi and non-SEC stocks say why (Y3, Y4, Y7)', () => {
  const short = dividendPanel(stock(30, { px: { t: Array.from({ length: 11 }, (_, k) => Date.UTC(2026, k, 2) / 1000), c: Array(11).fill(40) } }), NOW)
  assert.equal(short.steady, true); assert.equal(short.value, undefined)
  assert.equal(short.why, 'Only 11 of its months in the last 5 years have a 12-month dividend and a yield of at least 1%: 12 are needed')
  assert.deepEqual(dividendSignal(short), { on: null, why: short.why })
  const low = dividendPanel(stock(30, { px: { t: Array.from({ length: 61 }, (_, k) => Date.UTC(2021, 10 + k, 2) / 1000), c: Array(61).fill(400) }, q: { close: 400 } }), NOW) // yields under 1%
  assert.match(low.why, /^Only 0 of its months/)
  const stopped = { ...vf, dq: [...dq, Q(2026, 4, 0)], years: { ...years } }
  stopped.dq = [Q(2025, 4, 0), Q(2026, 1, 0), Q(2026, 2, 0), Q(2026, 3, 0)]
  assert.deepEqual(dividendPanel(stock(30, { vf: stopped }), NOW), { none: 'It paid no dividend in its last 12 months on record', steady: false })
  assert.deepEqual(dividendPanel({ ...stock(30), market: 'sa', statements: 'tradingview' }, NOW), { none: SAUDI, steady: false })
  assert.deepEqual(dividendPanel({ ...stock(30), statements: 'tradingview' }, NOW), { none: NOT_SEC, steady: false })
  // the signal in signals.js carries the panel's answer and its reason
  const s = stock(30), sig = signals({ ...s, hist: [] }, null, null, null, dividendPanel({ ...s, market: 'sa' }, NOW))
  assert.deepEqual(sig.dy, { on: null, why: SAUDI })
})
