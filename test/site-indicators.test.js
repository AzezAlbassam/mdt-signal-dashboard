// The Indicators tab's code (plan E7): scripts/site/indicators.js and pring.js series=bpinfo. Made-up numbers only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { bottoms, mergeTv, checkFred, knownCloses, liveComposites, series, DATA, CLOSED } from '../scripts/site/indicators.js'
import { checkHeader } from '../scripts/site/pring.js'

const bar = (sym, days) => ({ symbol: sym, interval: '1D', bars: { t: days.map(([d]) => Date.parse(`${d}T14:30:00Z`) / 1000), c: days.map(([, c]) => c) } })
const NOW = Date.parse('2026-12-08T00:00:00Z')
const SAVED = [['2026-12-01', 100], ['2026-12-02', 101]]

test('a major bottom is the lowest close between two records, when 20% or more under the first', () => {
  const c = [100, 90, 79, 85, 101, 95, 102, 70, 75]
  const d = c.map((_, i) => `2000-01-${String(i + 3).padStart(2, '0')}`)
  const r = bottoms(d, c)
  assert.deepEqual(r.bottoms.map((b) => [b.date, b.close, b.pct]), [[d[2], 79, -21]]) // 95 is only 6% under 101
  assert.equal(r.lowSoFar.date, d[7]) // 70 is 31% under 102 and no new record yet
})

test('TradingView bars are merged only when every check holds', () => {
  const ok = mergeTv(SAVED, bar('SP:SPX', [['2026-12-02', 101.2], ['2026-12-03', 102], ['2026-12-04', 103]]), { now: NOW })
  assert.deepEqual(ok.added, ['2026-12-03', '2026-12-04'])
  assert.equal(ok.rows.at(-1)[1], 103)
  assert.equal(mergeTv(SAVED, bar('SP:SPX', [['2026-12-07', 104]]), { now: Date.parse('2026-12-07T21:00:00Z') }).added.length, 0, 'an unfinished day waits')
  assert.throws(() => mergeTv(SAVED, bar('SP:SPX', [['2026-12-04', 103]]), { now: NOW }), /leaves out 2026-12-03/)
  assert.throws(() => mergeTv(SAVED, bar('SP:SPX', [['2026-12-03', 102], ['2026-12-05', 103]]), { now: NOW }), /not an NYSE trading day/)
  assert.throws(() => mergeTv(SAVED, bar('SP:SPX', [['2026-12-02', 103]]), { now: NOW }), /over 0\.5%/)
  assert.throws(() => mergeTv(SAVED, bar('SP:SPX', [['2026-12-03', 140]]), { now: NOW }), /from the day before/)
  assert.throws(() => mergeTv(SAVED, bar('SP:SPX', [['2026-12-03', 102]]), { now: NOW, sp500: [['2026-12-03', 103]] }), /FRED SP500/)
  assert.throws(() => mergeTv(SAVED, { ...bar('SP:SPX', [['2026-12-03', 102]]), interval: '1W' }, { now: NOW }), /daily bar file/)
})

test('the bogus $SPX bar of 2001-09-11 (NYSE closed) is never merged nor saved', () => {
  assert.deepEqual(CLOSED.SPX, ['2001-09-11'])
  const r = mergeTv([['2001-09-10', 1092.54], ['2001-09-17', 1038.77]], bar('SP:SPX', [['2001-09-11', 1092.54], ['2001-09-18', 1032.74]]), { now: NOW })
  assert.deepEqual(r.added, ['2001-09-18'])
  if (fs.existsSync(DATA)) assert.ok(!JSON.parse(fs.readFileSync(DATA, 'utf8')).s.SPX.some(([d]) => d === '2001-09-11'))
})

test('a FRED series is refused when out of range, shorter, or revised', () => {
  const old = [['2026-01-02', 0.5], ['2026-01-05', 0.6]]
  assert.equal(checkFred('T10Y3M', [...old, ['2026-02-02', 0.7]], old).length, 3)
  assert.throws(() => checkFred('T10Y3M', [['2026-01-02', 9]], []), /out of/)
  assert.throws(() => checkFred('VIXCLS', [['2026-01-02', 2]], []), /out of/)
  assert.throws(() => checkFred('T10Y3M', [['2026-01-02', 0.9], ['2026-01-05', 0.6], ['2026-02-02', 0.7]], old), /changed/)
})

test("StockCharts' known closes: the backfill wins over a differing daily reading; a day saved twice must agree", () => {
  const bf = { 'bpinfo-2025': { episodes: [{ rows: [{ date: '2025-04-04', close: 7.1 }, { date: '2025-04-07', close: 5.5 }] }] } }
  const r = knownCloses(bf, 'bpinfo-', { '2025-04-07': { v: 6, s: 'h' }, '2025-04-08': { v: 6.5, s: 'h' }, '2025-04-09': { v: 9, s: 'd1' } })
  assert.deepEqual([...r.known], [['2025-04-04', 7.1], ['2025-04-07', 5.5], ['2025-04-08', 6.5]])
  assert.equal(r.warn.length, 1)
  assert.throws(() => knownCloses({ ...bf, 'bpinfo-2025b': { episodes: [{ rows: [{ date: '2025-04-04', close: 8 }] }] } }, 'bpinfo-', {}), /saved twice/)
})

test('the live composites fire on the Pring day when the filter held in the 10 days before, else on the first of the 10 after', () => {
  const days = [], c = []
  for (let i = 0, t = Date.parse('2025-01-02'); days.length < 300; t += 864e5) { const d = new Date(t).toISOString().slice(0, 10), w = new Date(t).getUTCDay(); if (w && w < 6) { days.push(d); c.push(days.length < 280 ? 100 : 85) } }
  const SPX = series(days.map((d, i) => [d, c[i]]))
  const S = { T10Y3M: days.map((d, i) => [d, i < 285 ? -0.5 : 0.3]), VIXCLS: days.map((d) => [d, 20]) }
  const L = liveComposites(S, SPX, days, [{ date: days[282] }], '2026-01-01')
  const by = Object.fromEntries(L.rules.map((r) => [r.name, r]))
  assert.deepEqual(by['A-DD10'].signals.map((s) => s.date), [days[282]]) // 85 is 15% under the year's high
  assert.deepEqual(by['A-CURVE'].signals.map((s) => s.date), [days[285]]) // the curve turned positive 3 days later
  assert.deepEqual(by['A-VIX30'].signals, [])
  assert.deepEqual(by['A-VIX30'].waiting, [])
  assert.deepEqual(liveComposites(S, SPX, days, [{ date: days[295] }], '2026-01-01').rules[2].waiting, [days[295]]) // fewer than 10 days after it are known
  assert.equal(liveComposites(S, SPX, days, [{ date: days[282] }]).rules[0].signals.length, 0, 'signals before the freeze are not live')
})

test('$BPINFO headers: a close must lie in 0..100 and tie to the saved day before', () => {
  const saved = { '2026-12-03': { v: 21.5, s: 'h' } }
  assert.deepEqual(checkHeader({ date: '2026-12-04', close: 22, chg: 0.5 }, saved, 'bpinfo'), [])
  assert.match(checkHeader({ date: '2026-12-04', close: 140, chg: 0.5 }, saved, 'bpinfo').join(), /outside 0 to 100/)
  assert.match(checkHeader({ date: '2026-12-04', close: 22, chg: 1 }, saved, 'bpinfo').join(), /previous close/)
})
