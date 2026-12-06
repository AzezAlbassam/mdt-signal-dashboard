// POST-HOC 2026-12-06 (C1): a 12-month SEC column that is not a fiscal year (a 10-Q's trailing twelve months, or a fact
// filed with a stray date) must never reach the older-years document (scripts/deep/pine-build.mjs, rule R7). Before the
// loader fix of 8006223 one stock's "2008" there was a trailing twelve months with no EPS. Synthetic numbers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { derive } from '../scripts/deep/pine-build.mjs'

const v = (x) => ({ value: x })
const sec = (cols) => ({ fin: { labels: cols.map((c) => c[0]), ends: cols.map((c) => c[1]),
  series: Object.fromEntries(['revenue', 'net_income', 'eps', 'fcf'].map((k, j) => [k, cols.map((c) => v(c[2 + j]))])) } })
const FY09 = ['2009', '2009-12-31', 2400, 90, 0.10, 300], FY10 = ['2010', '2010-12-31', 3400, 115, 0.13, 250]
const TTM = [['2008', '2009-03-31', null, 68, null, 143], ['2009', '2010-03-31', null, 100, null, 200]] // quarter-end 12 months
const pine = Object.fromEntries([[2006, 1000, 20, 0.02, 50], [2007, 1500, 48, 0.05, 120], [2008, 1900, 65, 0.07, 140],
  [2009, 2400, 90, 0.10, 300], [2010, 3400, 115, 0.13, 250]].map(([y, ...x]) => [y, { m: 12, v: x }]))
const s = { hist: [{ y: 2010, rev: 3400, ni: 115, eps: 0.13, fcf: 250 }] }

test('R7: a trailing-twelve-month column never reaches the older-years document', () => {
  const { row } = derive('X:TEST', s, sec([TTM[0], FY09, TTM[1], FY10]), pine)
  const all = Object.values(row).flat()
  for (const x of [68, 143, 100, 200]) assert.ok(!all.includes(x), `TTM figure ${x} reached the document`)
  // the stray early column can only take years away: 2008 is a gap, so Pine's 2006-2007 are not stored (R6)
  assert.deepEqual(row, { 2009: [2400, 90, 0.10, 300], 2010: [3400, 115, 0.13, 250] })
})

test('R7: without the stray columns, Pine fills the years before the SEC and the SEC wins its own', () => {
  const { row } = derive('X:TEST', s, sec([FY09, FY10]), pine)
  assert.deepEqual(Object.keys(row), ['2006', '2007', '2008', '2009', '2010'])
  assert.deepEqual(row[2008], [1900, 65, 0.07, 140])
  assert.deepEqual(row[2009], [2400, 90, 0.10, 300])
})
