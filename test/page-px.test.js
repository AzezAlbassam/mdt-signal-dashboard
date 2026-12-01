// The stocks page's loadPx (pages/stocks.app.js) never saves the forming month as a bar (POST-HOC 2026-12-01b): the
// page saved TradingView's 1M answer as it came, last bar = the month still trading, and that bar was later read as the
// month's close (77 stocks' November bars saved 3-14 Nov; one at 206.69 against the 30 Nov close 152.55).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { monthKey, addMonths } from '../engine/fairvalue.js'
import { pageFns } from './lib/page-fns.js'

const cur = monthKey(Date.now() / 1000)
const barT = (ym) => Date.parse(`${ym}-01T14:30:00Z`) / 1000

function run(cache, bars) {
  const saved = []
  const state = { cache: { 'NASDAQ:X': cache } }
  const { loadPx } = pageFns(['loadPx'], {
    state, T: { px: 'px' }, failedAt: {}, FAIL_MS: 6e5, recent: () => false,
    call: async () => ({ bars }), save: async (k, f) => saved.push([k, f]), compute: () => {}, loadFunds: async () => {},
  })
  return loadPx('NASDAQ:X').then(() => ({ saved, state }))
}

test('a young listing: all bars but the forming month are saved', async () => {
  const ms = [-3, -2, -1, 0].map((k) => addMonths(cur, k))
  const { saved, state } = await run({}, { t: ms.map(barT), c: [1, 2, 3, 4] })
  assert.equal(saved.length, 1)
  assert.equal(saved[0][0], 'cache/NASDAQ:X')
  assert.deepEqual(saved[0][1].px, { t: ms.slice(0, 3).map(barT), c: [1, 2, 3] })
  assert.deepEqual(state.cache['NASDAQ:X'].px.c, [1, 2, 3])
  assert.ok(saved[0][1].pxAt > 0) // the time asked is still saved: pxDue does not ask again this month
})

test('a long series topped up with 6 bars: the saved months stay, the forming month is not added', async () => {
  const old = Array.from({ length: 250 }, (_, i) => addMonths(cur, i - 250)) // ends last month
  const cache = { px: { t: old.map(barT), c: old.map((_, i) => 10 + i) } }
  const six = [-5, -4, -3, -2, -1, 0].map((k) => addMonths(cur, k))
  const { saved } = await run(cache, { t: six.map(barT), c: [255, 256, 257, 258, 259.5, 999] })
  const px = saved[0][1].px
  assert.equal(monthKey(px.t.at(-1)), addMonths(cur, -1))
  assert.equal(px.c.at(-1), 259.5)
  assert.ok(!px.t.some((t) => monthKey(t) === cur))
  assert.equal(px.t.length, 250)
})

test('only the forming month in the answer (listed this month): no px saved, only the time asked', async () => {
  const { saved } = await run({}, { t: [barT(cur)], c: [5] })
  assert.equal(saved[0][1].px, undefined)
  assert.equal(saved[0][1].pxTried, true)
})
