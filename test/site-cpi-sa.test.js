// Plan B9: Saudi consumer prices joined across GASTAT's base changes (scripts/site/market.js chainCpi)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chainCpi } from '../scripts/site/market.js'

const months = (n) => Array.from({ length: n }, (_, i) => `${2000 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}-01`)
const mk = (n, rebase = {}) => { // true prices +0.3% a month; from each rebase month the published level is re-based by its factor
  const d = months(n), tru = d.map((_, i) => 100 * 1.003 ** i), fac = (i) => Object.entries(rebase).filter(([m]) => d[i] >= m).reduce((x, [, f]) => x * f, 1)
  const level = { series: d.map((date, i) => ({ date, value: +(tru[i] * fac(i)).toFixed(2) })) }
  const yoy = { series: d.map((date, i) => ({ date, value: i >= 12 ? +(100 * (tru[i] / tru[i - 12] - 1)).toFixed(2) : null })) }
  return { level, yoy, tru, d }
}

test('B9: a base change is found from the published yearly rate and the older months are scaled to the newest base', () => {
  const { level, yoy, tru, d } = mk(60, { '2002-07-01': 0.93 })
  const { cpi, breaks } = chainCpi(level, yoy)
  assert.deepEqual(breaks.map((b) => b.m), ['2002-07']); assert.ok(Math.abs(breaks[0].f - 0.93) < 0.001)
  for (const i of [0, 29, 30, 59]) assert.ok(Math.abs(cpi[d[i].slice(0, 7)] / (tru[i] * 0.93) - 1) < 0.0005, d[i]) // one series, on the newest base
})

test('B9: a base change in the last 12 months (run cut by the newest month) is still joined', () => {
  const { level, yoy } = mk(60, { '2004-07-01': 0.91 })
  assert.deepEqual(chainCpi(level, yoy).breaks.map((b) => b.m), ['2004-07'])
})

test('B9: a gap that is not a base change is refused, not patched', () => {
  const { level, yoy } = mk(60)
  level.series[30].value *= 0.9 // one bad month: a run of 12 months whose ratios do not agree
  assert.throws(() => chainCpi(level, yoy), /not a base change/)
})
