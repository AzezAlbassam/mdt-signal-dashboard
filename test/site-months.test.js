// POST-HOC 2026-12-01: a month's bar from the daily quotes' last session of that month (quotes.js fillMonths), worked by hand.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fillMonths, lastSession, barOpen } from '../scripts/site/quotes.js'

const T = (iso) => Date.parse(iso) / 1000
const az = (date, market, rows) => ({ at: Date.parse(date + (market === 'us' ? 'T21:00:00Z' : 'T12:00:00Z')), date, market, rows: Object.fromEntries(Object.entries(rows).map(([s, c]) => [s, { close: c }])) })

test('the last session of a month: NYSE holidays and weekends, Tadawul Sunday to Thursday', () => {
  assert.equal(lastSession('2026-11', 'us'), '2026-11-30') // a Monday
  assert.equal(lastSession('2026-10', 'us'), '2026-10-30') // the 31st is a Saturday
  assert.equal(lastSession('2027-12', 'us'), '2027-12-31') // Christmas on a Saturday is observed on Friday the 24th, not the 31st
  assert.equal(lastSession('2026-11', 'sa'), '2026-11-30') // a Monday
  assert.equal(lastSession('2026-10', 'sa'), '2026-10-29') // the 30th and 31st are Friday and Saturday
  assert.equal(lastSession('2027-04', 'us'), '2027-04-30')
})

test("a bar's time is its month's first session open, as TradingView's 1M bars", () => {
  assert.equal(barOpen('2026-11', 'us'), T('2026-11-02T14:30:00Z')) // Monday the 2nd, New York in winter time
  assert.equal(barOpen('2026-10', 'us'), T('2026-10-01T13:30:00Z')) // summer time
  assert.equal(barOpen('2026-08', 'sa'), T('2026-08-02T07:00:00Z')) // Sunday the 2nd, 10:00 Riyadh
})

test('fills the month after the last bar from its last session; never a forming month; a bar saved while forming is replaced (POST-HOC 2026-12-01b)', () => {
  const store = {
    'cache/NYSE:A': { px: { t: [T('2026-09-01T13:30:00Z'), T('2026-10-01T13:30:00Z')], c: [10, 11] } },
    'cache/NYSE:B': { pxAt: Date.parse('2026-11-05T15:00:00Z'), px: { t: [T('2026-10-01T13:30:00Z'), T('2026-11-02T14:30:00Z')], c: [20, 25] } }, // a November bar saved while forming
    'cache/NYSE:C': { px: { t: [T('2026-09-01T13:30:00Z')], c: [30] } }, // ends in September: October is missing, nothing is added after a gap
    'cache/NYSE:D': { px: { t: [T('2026-10-01T13:30:00Z'), T('2026-11-02T14:30:00Z')], c: [40, 40.1] } }, // no pxAt (older saves): not known to be final
    'cache/NYSE:E': { pxAt: Date.parse('2026-12-01T15:00:00Z'), px: { t: [T('2026-10-01T13:30:00Z'), T('2026-11-02T14:30:00Z')], c: [5, 6] } }, // saved after 30 Nov's close (TradingView's final, split-adjusted bar)
    'cache/NYSE:F': { pxAt: Date.parse('2026-11-05T15:00:00Z'), px: { t: [T('2026-10-01T13:30:00Z'), T('2026-11-02T14:30:00Z')], c: [7, 8] } }, // forming, but already the close
    'cache/TADAWUL:1': { px: { t: [T('2026-10-01T07:00:00Z')], c: [5] } },
    'azq/2026-11-27-us': az('2026-11-27', 'us', { 'NYSE:A': 11.5 }), // not the month's last session
    'azq/2026-11-30-us': az('2026-11-30', 'us', { 'NYSE:A': 12, 'NYSE:B': 20, 'NYSE:C': 31, 'NYSE:D': 40, 'NYSE:E': 12, 'NYSE:F': 8 }),
    'azq/2026-12-01-us': az('2026-12-01', 'us', { 'NYSE:A': 13 }), // December is forming
    'azq/2026-12-01-sa': az('2026-12-01', 'sa', { 'TADAWUL:1': 6 }),
    'azq/2026-12-01-01': { at: Date.parse('2026-12-01T14:00:00Z'), date: '2026-12-01', rows: { 'NYSE:A': { close: 99 } } }, // hand-saved, not a session close
  }
  const r = fillMonths(store, Date.parse('2026-12-01T22:00:00Z'))
  assert.deepEqual(store['cache/NYSE:A'].px, { t: [T('2026-09-01T13:30:00Z'), T('2026-10-01T13:30:00Z'), T('2026-11-02T14:30:00Z')], c: [10, 11, 12] })
  // B and D: November saved on 5 Nov / at an unknown time, before its last session: the 30 Nov close replaces it, t kept
  assert.deepEqual(store['cache/NYSE:B'].px, { t: [T('2026-10-01T13:30:00Z'), T('2026-11-02T14:30:00Z')], c: [20, 20] })
  assert.deepEqual(store['cache/NYSE:D'].px.c, [40, 40])
  assert.deepEqual(store['cache/NYSE:E'].px.c, [5, 6]) // saved after the close: kept, reported (a split since is adjusted in it)
  assert.deepEqual(store['cache/NYSE:F'].px.c, [7, 8]) // same value: nothing to replace
  assert.deepEqual(store['cache/NYSE:C'].px.c, [30])
  assert.deepEqual(store['cache/TADAWUL:1'].px.c, [5])
  assert.deepEqual(r.added, { 'NYSE:A': ['2026-11'] })
  assert.deepEqual(r.replaced, [
    { sym: 'NYSE:B', month: '2026-11', old: 25, new: 20, pct: -20 },
    { sym: 'NYSE:D', month: '2026-11', old: 40.1, new: 40, pct: -0.249 },
  ])
  assert.deepEqual(r.differ, [{ sym: 'NYSE:E', month: '2026-11', saved: 6, close: 12, pct: 100 }])
  assert.deepEqual(r.gap, ['NYSE:C'])
  assert.deepEqual(r.basis, [])
})

test('split guard: a close or a saved close of the last 335 days outside the saved quote\'s 52-week range leaves the series (POST-HOC 2026-12-01b)', () => {
  const q = (sym, lo, hi) => ({ sym, at: Date.parse('2026-12-01T15:53:00Z'), row: { price_52_week_low: lo, price_52_week_high: hi } })
  const store = {
    // split 10 for 1 in November: TradingView's range is on the new basis, the saved bars on the old
    'cache/NASDAQ:S': { pxAt: Date.parse('2026-11-05T07:00:00Z'), px: { t: [T('2026-10-01T13:30:00Z'), T('2026-11-02T14:30:00Z')], c: [1150.89, 1037.4] } },
    // a reverse split in November, a month to add
    'cache/NASDAQ:R': { px: { t: [T('2026-10-01T13:30:00Z')], c: [1.02] } },
    // in range: replaced as usual (the range check uses 0.97 x low and 1.03 x high)
    'cache/NASDAQ:N': { pxAt: Date.parse('2026-11-05T07:00:00Z'), px: { t: [T('2025-11-03T14:30:00Z'), T('2026-10-01T13:30:00Z'), T('2026-11-02T14:30:00Z')], c: [500, 98, 120] } },
    'qsnap/b01': { rows: { NASDAQ_S: q('NASDAQ:S', 23.46, 294.3), NASDAQ_R: q('NASDAQ:R', 1.64, 19.9), NASDAQ_N: q('NASDAQ:N', 100, 130) } },
    'azq/2026-11-30-us': az('2026-11-30', 'us', { 'NASDAQ:S': 89.83, 'NASDAQ:R': 3.58, 'NASDAQ:N': 110 }),
  }
  const r = fillMonths(store, Date.parse('2026-12-01T22:00:00Z'))
  assert.deepEqual(store['cache/NASDAQ:S'].px.c, [1150.89, 1037.4])
  assert.deepEqual(store['cache/NASDAQ:R'].px.c, [1.02])
  assert.deepEqual(store['cache/NASDAQ:N'].px.c, [500, 98, 110]) // 500 is 13 months back: outside the window; 98 > 0.97 x 100
  assert.deepEqual(r.basis, ['NASDAQ:R', 'NASDAQ:S'])
  assert.deepEqual(r.replaced, [{ sym: 'NASDAQ:N', month: '2026-11', old: 120, new: 110, pct: -8.333 }])
  assert.deepEqual(r.added, {})
})

test('two months in a row, and a session that has not closed yet is not used', () => {
  const store = {
    'cache/TADAWUL:1': { px: { t: [T('2026-09-01T07:00:00Z')], c: [5] } },
    'azq/2026-10-29-sa': az('2026-10-29', 'sa', { 'TADAWUL:1': 6 }),
    'azq/2026-11-30-sa': az('2026-11-30', 'sa', { 'TADAWUL:1': 7 }),
  }
  fillMonths(store, Date.parse('2026-11-30T11:00:00Z')) // before 30 Nov's close: only October
  assert.deepEqual(store['cache/TADAWUL:1'].px.c, [5, 6])
  fillMonths(store, Date.parse('2026-11-30T13:00:00Z'))
  assert.deepEqual(store['cache/TADAWUL:1'].px, { t: [T('2026-09-01T07:00:00Z'), T('2026-10-01T07:00:00Z'), T('2026-11-01T07:00:00Z')], c: [5, 6, 7] })
})

test('never the current month: a forming bar is not replaced before its last session closes (POST-HOC 2026-12-01b)', () => {
  const store = {
    'cache/NYSE:B': { pxAt: Date.parse('2026-12-02T15:00:00Z'), px: { t: [T('2026-11-02T14:30:00Z'), T('2026-12-01T14:30:00Z')], c: [20, 25] } },
    'azq/2026-12-31-us': az('2026-12-31', 'us', { 'NYSE:B': 30 }), // December's last session, not closed yet
  }
  const r = fillMonths(store, Date.parse('2026-12-31T20:00:00Z'))
  assert.deepEqual(store['cache/NYSE:B'].px.c, [20, 25])
  assert.deepEqual(r.replaced, [])
  fillMonths(store, Date.parse('2026-12-31T21:30:00Z')) // closed: now the month's final close
  assert.deepEqual(store['cache/NYSE:B'].px.c, [20, 30])
})
