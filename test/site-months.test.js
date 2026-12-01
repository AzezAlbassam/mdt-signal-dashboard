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

test('fills the month after the last bar from its last session; never a forming month; never changes a bar', () => {
  const store = {
    'cache/NYSE:A': { px: { t: [T('2026-09-01T13:30:00Z'), T('2026-10-01T13:30:00Z')], c: [10, 11] } },
    'cache/NYSE:B': { px: { t: [T('2026-10-01T13:30:00Z'), T('2026-11-02T14:30:00Z')], c: [20, 25] } }, // a November bar saved while forming
    'cache/NYSE:C': { px: { t: [T('2026-09-01T13:30:00Z')], c: [30] } }, // ends in September: October is missing, nothing is added after a gap
    'cache/NYSE:D': { px: { t: [T('2026-10-01T13:30:00Z'), T('2026-11-02T14:30:00Z')], c: [40, 40.1] } }, // within 0.5%: not reported
    'cache/TADAWUL:1': { px: { t: [T('2026-10-01T07:00:00Z')], c: [5] } },
    'azq/2026-11-27-us': az('2026-11-27', 'us', { 'NYSE:A': 11.5 }), // not the month's last session
    'azq/2026-11-30-us': az('2026-11-30', 'us', { 'NYSE:A': 12, 'NYSE:B': 20, 'NYSE:C': 31, 'NYSE:D': 40 }),
    'azq/2026-12-01-us': az('2026-12-01', 'us', { 'NYSE:A': 13 }), // December is forming
    'azq/2026-12-01-sa': az('2026-12-01', 'sa', { 'TADAWUL:1': 6 }),
    'azq/2026-12-01-01': { at: Date.parse('2026-12-01T14:00:00Z'), date: '2026-12-01', rows: { 'NYSE:A': { close: 99 } } }, // hand-saved, not a session close
  }
  const r = fillMonths(store, Date.parse('2026-12-01T22:00:00Z'))
  assert.deepEqual(store['cache/NYSE:A'].px, { t: [T('2026-09-01T13:30:00Z'), T('2026-10-01T13:30:00Z'), T('2026-11-02T14:30:00Z')], c: [10, 11, 12] })
  assert.deepEqual(store['cache/NYSE:B'].px.c, [20, 25])
  assert.deepEqual(store['cache/NYSE:C'].px.c, [30])
  assert.deepEqual(store['cache/NYSE:D'].px.c, [40, 40.1])
  assert.deepEqual(store['cache/TADAWUL:1'].px.c, [5])
  assert.deepEqual(r.added, { 'NYSE:A': ['2026-11'] })
  assert.deepEqual(r.differ, [{ sym: 'NYSE:B', month: '2026-11', saved: 25, close: 20, pct: -20 }])
  assert.deepEqual(r.gap, ['NYSE:C'])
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
