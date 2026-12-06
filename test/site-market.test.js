// Plan A4 (gold for "This year so far", scripts/site/market.js goldYtd), on synthetic data with hand-worked numbers.
// (Plan B2's sector rotation graph and its tests were removed 2026-12-06: the owner did not like it.)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { goldYtd } from '../scripts/site/market.js'
import { buildSnapshot } from '../scripts/site/snapshot.js'

const at = (iso) => Date.parse(iso) / 1000

test('A4 gold: last year\'s final close first, each bar on its session day, the bar still forming left out', () => {
  // TVC:GOLD bars open at 23:00 UTC the evening before their session day
  const res = { answer: { symbol: 'TVC:GOLD', interval: '1D', description: 'Gold', bars: { t: [at('2025-12-29T23:00Z'), at('2025-12-30T23:00Z'), at('2026-01-01T23:00Z'), at('2026-11-29T23:00Z'), at('2026-11-30T23:00Z')], c: [4300, 4317.949, 4331.575, 3626.321, 3613.12] } } }
  const g = goldYtd(res, Date.parse('2026-12-01T15:00Z')) // 1 Dec still trading: its bar is dropped
  assert.deepEqual(g.d, [['2025-12-31', 4317.949], ['2026-01-02', 4331.575], ['2026-11-30', 3626.321]])
  assert.equal(g.name, 'Gold'); assert.match(g.src, /^TradingView TVC:GOLD/)
  assert.deepEqual(goldYtd(res.answer, Date.parse('2026-12-01T22:30Z')).d.at(-1), ['2026-12-01', 3613.12]) // finished at 22:00 UTC
  assert.throws(() => goldYtd({ answer: { symbol: 'TVC:SILVER', interval: '1D', bars: { t: [1], c: [1] } } }), /TVC:GOLD/)
  assert.throws(() => goldYtd(res, Date.parse('2025-12-30T12:00Z')), /no close before 2025-01-01/)
  // the snapshot's race carries it beside the indexes: its change this year is 3626.321 / 4317.949 - 1 = -16.02%
  const snap = buildSnapshot({ stocks: [{ sym: 'NASDAQ:T', market: 'us', q: { close: 1 }, fair: null }] }, Date.UTC(2026, 11, 1), { cpi: {}, idx: {}, ytd: { gold: g } })
  assert.equal(snap.race.gold.last, -0.1602); assert.equal(snap.race.gold.from, '2025-12-31'); assert.equal(snap.race.gold.to, '2026-11-30')
})
