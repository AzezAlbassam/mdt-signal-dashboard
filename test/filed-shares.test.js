// POST-HOC 2026-12-02: a year's (and a twelve months') share count is the filed weighted diluted count where the SEC
// series carries one; net income / EPS only as the fallback (TradingView's saves carry no count and must not change).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseFundamentals, ttmFromQuarters, liveContext } from '../engine/fairvalue.js'
import { cell } from '../scripts/site/shadow.js'

const col = (xs) => xs.map((value) => (value != null && typeof value === 'object' ? value : { value }))
const fy = (labels, s) => ({ labels, series: Object.fromEntries(Object.entries(s).map(([k, v]) => [k, col(v)])) })

test('parseFundamentals: the filed diluted count, not net income / EPS (preferred dividends, an ARRY-like year)', () => {
  // ARRY's 2025 10-K: net income before preferred dividends gives 71.1M "shares" on its diluted EPS; it filed 152.5M
  const sec = fy(['2024', '2025'], { revenue: [916e6, 1.2e9], net_income: [-240e6, 52e6], eps: [-1.71, 0.3409], diluted_shares: [151.8e6, 152.5e6] })
  assert.deepEqual(parseFundamentals(sec).map((f) => f.shares), [151.8e6, 152.5e6])
  // the same years from TradingView (no count): unchanged, net income / EPS
  const tv = fy(['2024', '2025'], { revenue: [916e6, 1.2e9], net_income: [-240e6, 52e6], eps: [-1.71, 0.3409] })
  assert.deepEqual(parseFundamentals(tv).map((f) => f.shares), [-240e6 / -1.71, 52e6 / 0.3409])
})

test('parseFundamentals: a filed count 3x from every neighbour, or not EPS\'s own denominator, falls back to net income / EPS', () => {
  const s = fy(['2022', '2023', '2024'], { revenue: [1, 1, 1], net_income: [150, 151, 152], eps: [1, 1, 1], diluted_shares: [150, 1.51, 152] })
  assert.deepEqual(parseFundamentals(s).map((f) => f.shares), [150, 151, 152]) // 1.51 (a scale slip) is not taken
  const one = fy(['2024', '2025'], { revenue: [1, 1], net_income: [117, 118], eps: [1, 1], diluted_shares: [{ value: 35, notEpsBasis: 'x' }, 35] })
  assert.deepEqual(parseFundamentals(one).map((f) => f.shares), [117, 35])
  // opposite signs keep the filed count as before (6b40743), and a missing EPS still gives none
  const odd = fy(['2020', '2021'], { revenue: [1, 1], net_income: [230, 5], eps: [-5.44, null], diluted_shares: [42.9, 43] })
  assert.deepEqual(parseFundamentals(odd).map((f) => f.shares), [42.9, null])
})

test('ttmFromQuarters and liveContext: the twelve months\' count is the mean of the four filed quarterly counts', () => {
  const labels = ['Q1 2025', 'Q2 2025', 'Q3 2025', 'Q4 2025']
  const base = { revenue: [10, 10, 10, 10], net_income: [5, 5, 5, 5], eps: [0.01, 0.01, 0.01, 0.01] } // ni / eps: 500
  const sec = ttmFromQuarters(fy(labels, { ...base, diluted_shares: [148, 150, 152, 154] }))
  assert.equal(sec.at(-1).filed, 151)
  const tv = ttmFromQuarters(fy(labels, base))
  assert.equal(tv.at(-1).filed, null)
  const funds = parseFundamentals(fy(['2024'], { revenue: [40], net_income: [20], eps: [0.04] }))
  // a history month (not today): its per-share values on the count
  const at = (t) => liveContext(funds, [t[0], { ...t[0], label: 'Q1 2026', n: t[0].n + 1 }], '2026-04').state('2026-01')
  assert.equal(at(sec).shares, 151)
  assert.equal(at(sec).eps, 0.04) // the filed EPS is kept
  assert.equal(at(tv).shares, 500) // TradingView: unchanged
  assert.equal(liveContext(funds, sec, '2026-01').f0.shares, 151)
  // one quarter without a count (or not EPS's denominator): no mean, net income / EPS
  const gap = ttmFromQuarters(fy(labels, { ...base, diluted_shares: [148, { value: 150, notEpsBasis: 'x' }, 152, 154] }))
  assert.equal(gap.at(-1).filed, null)
  // four counts more than 2x apart (a slipped quarter, an Up-C's basis switching): no mean
  assert.equal(ttmFromQuarters(fy(labels, { ...base, diluted_shares: [175.1, 174.5, 0.2, 174.5] })).at(-1).filed, null)
  assert.equal(ttmFromQuarters(fy(labels, { ...base, diluted_shares: [196.2, 194.6, 75.9, 74.2] })).at(-1).filed, null)
  assert.equal(ttmFromQuarters(fy(labels, { ...base, diluted_shares: [21.1, 23.5, 34.3, 34.4] })).at(-1).filed, (21.1 + 23.5 + 34.3 + 34.4) / 4) // real dilution
})

test('shadow cell: a filed diluted count that is not the filed EPS\'s denominator is marked (one class of several)', () => {
  // a two-class company: net income 169M to both classes, diluted EPS 1.43, the count tagged is one class's 35M
  const s = { diluted_shares: col([35e6, 152.5e6]), net_income_common: col([169e6, 52e6]), eps: col([1.43, 0.34]) }
  assert.match(cell('diluted_shares', s, 0).notEpsBasis, /not the denominator/)
  assert.equal(cell('diluted_shares', s, 0).value, 35e6)
  assert.equal(cell('diluted_shares', s, 1).notEpsBasis, undefined) // ARRY-like: 52M / 152.5M = 0.34
  const small = { diluted_shares: col([145.9e6]), net_income_common: col([1.1e6]), eps: col([0.02]) } // under 10 cents: rounding
  assert.equal(cell('diluted_shares', small, 0).notEpsBasis, undefined)
})
