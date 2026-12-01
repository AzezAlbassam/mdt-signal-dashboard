// Plan A4 (gold for "This year so far", scripts/site/market.js goldYtd) and plan B2 (the sector rotation graph,
// scripts/site/rrg.js), on synthetic data with hand-worked numbers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { goldYtd } from '../scripts/site/market.js'
import { rotation, quadrant, rrgPanel, weeksOf, FUNDS, N, M, TAIL } from '../scripts/site/rrg.js'
import { buildSnapshot } from '../scripts/site/snapshot.js'
import { documentsOf } from '../scripts/site/upload.js'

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

test('B2 the formulas: RS = 100 x fund / SPY, RS-Ratio against its 26-week mean, RS-Momentum against 8 weeks before', () => {
  assert.deepEqual([N, M, TAIL], [26, 8, 6])
  // 34 flat weeks, then a 26% jump in the fund's last week (SPY flat at 100):
  // RS = 126; mean of the last 26 = (25 x 100 + 126) / 26 = 101; RS-Ratio = 12600 / 101 = 124.7525; 8 weeks before it was 100
  const fund = [...Array(34).fill(50), 63], spy = Array(35).fill(50), r = rotation(fund, spy)
  assert.equal(r[24].rr, null); assert.equal(r[25].rr, 100); assert.equal(r[32].rm, null); assert.equal(r[33].rm, 100)
  assert.equal(r[34].rs, 126); assert.equal(+r[34].rr.toFixed(4), 124.7525); assert.equal(+r[34].rm.toFixed(4), 124.7525)
  assert.deepEqual([quadrant(101, 101), quadrant(101, 99), quadrant(99, 99), quadrant(99, 101), quadrant(100, 100)], ['leading', 'weakening', 'lagging', 'improving', 'leading'])
})

test('B2 the panel: only weeks all 12 funds hold, the tail, each quadrant and how long it has held', () => {
  const weeks = Array.from({ length: 40 }, (_, i) => new Date(Date.UTC(2026, 0, 5 + 7 * i)).toISOString().slice(0, 10))
  const series = (f) => ({ c: Object.fromEntries(weeks.map((w, i) => [w, f(i)])) })
  const funds = Object.fromEntries(FUNDS.map((k) => [k, series(() => 100)]))
  funds.SPY = series(() => 200)
  funds.XLK = series((i) => (i === 39 ? 126 : 100)) // jumps in the last week: leading
  funds.XLE = series((i) => (i === 39 ? 74 : 100)) // falls in the last week: RS 37, mean 49.5 -> RS-Ratio 74.7475, lagging
  funds.XLU = series((i) => (i >= 37 ? 98 : 100)) // RS-Ratio about 98.2, momentum below 100: lagging for 3 weeks
  const p = rrgPanel({ funds, src: 'test', fetched: '2026-10-10' })
  assert.equal(p.week, weeks[39]); assert.equal(p.tailFrom, weeks[34]); assert.equal(p.funds.length, 11)
  const by = Object.fromEntries(p.funds.map((x) => [x.k, x]))
  assert.equal(by.XLK.pts.length, 6); assert.deepEqual(by.XLK.pts.at(-1), [124.75, 124.75]); assert.deepEqual(by.XLK.pts[0], [100, 100])
  assert.deepEqual([by.XLK.q, by.XLK.weeks, by.XLK.name], ['leading', 7, 'Technology']) // leading (ties count as leading) since its first point, week 33
  assert.deepEqual([by.XLE.q, by.XLE.weeks, by.XLE.pts.at(-1)[0]], ['lagging', 1, 74.75])
  assert.deepEqual([by.XLU.q, by.XLU.weeks], ['lagging', 3])
  // a week one fund lacks is left out for all: the newest common week is then the one before it
  delete funds.XLB.c[weeks[39]]
  assert.equal(rrgPanel({ funds }).week, weeks[38])
  delete funds.XLB
  assert.match(rrgPanel({ funds }).none, /missing for XLB/)
  assert.match(rrgPanel({ funds: Object.fromEntries([...FUNDS, 'SPY'].map((k) => [k, { c: { '2026-01-05': 1 } }])) }).none, /Only 1 weeks/)
  // it reaches the browser: in the snapshot and in the Firestore document the site reads
  const snap = buildSnapshot({ stocks: [{ sym: 'NASDAQ:T', market: 'us', q: { close: 1 }, fair: null }] }, Date.UTC(2026, 11, 1), { cpi: {}, idx: {}, ytd: {}, sectors: { funds: { ...funds, XLB: series(() => 100) } } })
  assert.equal(snap.rrg.week, weeks[39]); assert.equal(JSON.parse(documentsOf(snap)[0][1].json).rrg.funds.length, 11)
})

test('B2 the weekly refresh: a week counts once its Friday close has passed, a Monday holiday included', () => {
  const res = (t) => ({ input: {}, answer: { symbol: 'AMEX:XLK', interval: '1W', description: 'State Street Technology Select Sector SPDR ETF', bars: { t, c: t.map((_, i) => 100 + i) } } })
  const r = res([at('2026-11-23T14:30Z'), at('2026-11-30T14:30Z')])
  assert.deepEqual(weeksOf(r, Date.parse('2026-12-04T20:00Z')).c, { '2026-11-23': 100 })
  assert.deepEqual(weeksOf(r, Date.parse('2026-12-05T12:00Z')).c, { '2026-11-23': 100, '2026-11-30': 101 }) // a Saturday run
  assert.deepEqual(weeksOf(res([at('2026-01-20T14:30Z')]), Date.parse('2026-01-24T09:00Z')).c, { '2026-01-20': 100 }) // Tuesday start (Martin Luther King Day)
  assert.throws(() => weeksOf({ symbol: 'AMEX:XLK', interval: '1D', bars: { t: [1], c: [1] } }), /weekly/)
})
