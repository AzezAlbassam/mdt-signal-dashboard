// POST-HOC 2026-12-06: the stock card and the "Market cap" list (scripts/site/card.js, rules K1-K6) and the long sector
// P/E series (scripts/lib/sec-years.js, rules Y1-Y4), on synthetic data with hand-worked numbers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { grade, capOf, quarterSeries, ttm, EST_NOTE } from '../scripts/site/card.js'
import { secYears, deepYears, startOf } from '../scripts/lib/sec-years.js'
import { peMatch } from '../scripts/site/sectors.js'
import { cutStock } from '../scripts/site/change.js'
import { applyStatements } from '../scripts/site/shadow.js'
import { buildSnapshot, bucketOf } from '../scripts/site/snapshot.js'
import { documentsOf } from '../scripts/site/upload.js'

test('POST-HOC 2026-12-06 K1 the letter: the bands of price against Aziz Value, their edges, none when not ranked', () => {
  assert.deepEqual([-0.55, -0.3, -0.2999, -0.1, -0.0999, 0, 0.0999, 0.1, 0.2999, 0.3, 2].map(grade), ['A', 'A', 'B', 'B', 'C', 'C', 'C', 'D', 'D', 'F', 'F'])
  assert.equal(grade(null), null); assert.equal(grade(NaN), null)
})

test('POST-HOC 2026-12-06 K2 market value: TradingView first, else rule L\'s price × filed shares with its filing, else none', () => {
  assert.deepEqual(capOf({ market_cap_basic: 5e11 }, { cap: 1, shares: { v: 1 } }), { v: 5e11, src: null })
  assert.deepEqual(capOf({ market_cap_basic: null }, { cap: 1.48e12, shares: { v: 13366642274, end: '2026-11-20' } }), { v: 1.48e12, src: 'its price × 13.37B shares, as its filing states them for 2026-11-20' })
  assert.equal(capOf({}, null), null); assert.equal(capOf({ market_cap_basic: 0 }, { cap: 5 }), null) // no shares named: no value
})

test('POST-HOC 2026-12-06 K3 quarters: every SEC quarter when there are, else TradingView\'s saved ones, named', () => {
  const all = { labels: ['Q1 2025', 'Q2 2025'], ends: ['2025-03-31', '2025-06-30'], rev: [123456789, null], eps: [1.234567, -0.5] }
  assert.deepEqual(quarterSeries(all, { labels: ['Q2 2025'], rev: [1], eps: [1] }), { l: ['Q1 2025', 'Q2 2025'], e: '2025-06-30', r: [123460000, null], p: [1.2346, -0.5], src: 'sec' })
  assert.equal(quarterSeries(null, { labels: ['Q2 2025'], rev: [7], eps: [0.1] }).src, 'tradingview')
  assert.equal(quarterSeries({ labels: [] }, null), null)
  // a recent listing with neither: its own filings' quarterly sales, each filing named, no EPS
  assert.deepEqual(quarterSeries(null, null, { quarters: [{ q: 'Q2 2026', end: '2026-06-30', rev: 11555000000, src: '424B4 p. 165' }, { q: 'FY 2025', rev: 1 }] }), { l: ['Q2 2026'], e: '2026-06-30', r: [11555000000], p: [null], src: 'filing', f: ['424B4 p. 165'] })
})

test('POST-HOC 2026-12-06 K4 twelve months: four quarters in a row, growth against the four before, the reasons', () => {
  const l = ['Q1 2024', 'Q2 2024', 'Q3 2024', 'Q4 2024', 'Q1 2025', 'Q2 2025', 'Q3 2025', 'Q4 2025', 'Q1 2026']
  // the newest four: 2025 Q2-Q4 + 2026 Q1 = 6+7+8+9 = 30; the four before: 2024 Q2-Q4 + 2025 Q1 = 2+3+4+5 = 14
  assert.deepEqual(ttm(l, [1, 2, 3, 4, 5, 6, 7, 8, 9]), { v: 30, to: 'Q1 2026', g: 30 / 14 - 1, why: null })
  // the newest quarter empty: the run ends a quarter earlier (5+6+7+8 = 26 against 1+2+3+4 = 10)
  assert.deepEqual(ttm(l, [1, 2, 3, 4, 5, 6, 7, 8, null]), { v: 26, to: 'Q4 2025', g: 1.6, why: null })
  // a gap in the labels (no Q3 2025) breaks the run
  const gap = ['Q1 2025', 'Q2 2025', 'Q4 2025', 'Q1 2026']
  assert.equal(ttm(gap, [1, 1, 1, 1]).v, null); assert.match(ttm(gap, [1, 1, 1, 1]).why, /four in a row/)
  // a loss a year earlier: no growth rate
  const t = ttm(l, [-5, -5, -5, -5, -5, 1, 1, 1, 1]); assert.equal(t.v, 4); assert.equal(t.g, null); assert.match(t.why, /loss or zero/)
  assert.match(ttm(l.slice(4), [5, 6, 7, 8, 9]).why, /a year earlier are not all on record/)
})

test('POST-HOC 2026-12-06 K6 no estimate is drawn: the note says why', () => assert.match(EST_NOTE, /^No analyst estimates: TradingView's connection, read on 6 Dec 2026/))

const sec = (labels, eps, ni) => ({ fin: { labels, series: { eps: eps.map((v) => (v == null ? null : { value: v })), net_income: ni.map((v) => (v == null ? null : { value: v })), revenue: labels.map(() => ({ value: 100 })) } } })
test('POST-HOC 2026-12-06 Y1-Y3 the SEC\'s years before 2010: only on a matching 2010, unbroken, with EPS and net income', () => {
  const tv = [{ year: 2010, eps: 1.0 }, { year: 2011, eps: 1.2 }]
  assert.deepEqual(secYears(sec(['2008', '2009', '2010'], [0.5, 0.8, 1.04], [50, 80, 100]), tv), [{ year: 2008, eps: 0.5, ni: 50, rev: 100 }, { year: 2009, eps: 0.8, ni: 80, rev: 100 }])
  assert.deepEqual(secYears(sec(['2008', '2009', '2010'], [0.5, 0.8, 1.06], [50, 80, 100]), tv), []) // 2010 EPS 6% apart: another basis
  assert.deepEqual(secYears(sec(['2007', '2009', '2010'], [0.5, 0.8, 1], [50, 80, 100]), tv), [{ year: 2009, eps: 0.8, ni: 80, rev: 100 }]) // 2008 missing: the run stops
  assert.deepEqual(secYears(sec(['2008', '2009', '2010'], [0.5, 0.8, 1], [50, null, 100]), tv), []) // no 2009 net income: nothing older carried across
  assert.deepEqual(secYears(sec(['2009', '2010', '2011'], [0.8, 1, 1.2], [8, 10, 12]), [{ year: 2011, eps: 1.2 }]), []) // TradingView starts after 2010: nothing
})

test('A7 2026-12-06 Y5 the azdeep years: only on a matching first year, unbroken, with EPS and net income', () => {
  const f = [{ year: 2008, eps: 1.0 }, { year: 2009, eps: 1.1 }]
  const rows = { 2006: [90, 60, 0.6, 5], 2007: [95, 70, 0.7, 6], 2008: [100, 100, 1.04, 7] }
  assert.deepEqual(deepYears(rows, f), [{ year: 2006, eps: 0.6, ni: 60, rev: 90 }, { year: 2007, eps: 0.7, ni: 70, rev: 95 }])
  assert.deepEqual(deepYears({ ...rows, 2008: [100, 100, 1.06, 7] }, f), []) // 2008 EPS 6% apart: another basis
  assert.deepEqual(deepYears({ ...rows, 2007: [95, null, 0.7, 6] }, f), []) // no 2007 net income: nothing older carried across
  assert.deepEqual(deepYears({ 2006: rows[2006], 2008: rows[2008] }, f), []) // 2007 missing: the run stops
  assert.deepEqual(deepYears(undefined, f), [])
  const months = ['2007-05', '2008-05']
  assert.match(startOf([12, 13], months, '2007-05', 0, 5, 40).why, /^the oldest fiscal year read is 2006 \(TradingView's, read through Pine/)
  assert.match(startOf([null, 13], months, '2007-05', 4, 5, 40).why, /\(4\); years before 2010 .* held for 40 companies$/)
})

test('POST-HOC 2026-12-06 the start month of a group\'s series and its reason', () => {
  const months = ['2009-05', '2009-06', '2010-05']
  assert.deepEqual(startOf([12, 13, 14], months, '2009-05', 0, 5), { from: '2009-05', why: "the SEC's structured statements start with fiscal 2008, counted from May 2009; no earlier year is read" })
  const s = startOf([null, null, 14], months, '2009-05', 3, 5)
  assert.equal(s.from, '2010-05'); assert.match(s.why, /^before it, fewer than 5 of its companies had both a monthly price and a profitable fiscal year on record \(3\)/)
  assert.equal(startOf([null], ['2009-05'], '2009-05', 0, 5), null)
  // the Sectors page carries it with the match
  const pe = { groups: [{ kind: 'sector', key: 'Finance', pe: [9, 11], p10: 8, p50: 12, p90: 16, rank: 0.3, from: '2010-05', why: 'x' }] }
  assert.deepEqual([peMatch([{ tvs: 'Finance' }], pe).from, peMatch([{ tvs: 'Finance' }], pe).why], ['2010-05', 'x'])
})

test('POST-HOC 2026-12-06 rule H cuts the SEC\'s full quarters as it cuts the saved ones', () => {
  const s = cutStock({ change: { from: '2025-04' }, quarters: { labels: ['Q1 2025', 'Q2 2025'], eps: [1, 2], rev: [3, 4], end: 9 }, qall: { labels: ['Q4 2024', 'Q1 2025', 'Q2 2025'], ends: ['a', 'b', 'c'], eps: [0, 1, 2], rev: [0, 3, 4] } })
  assert.deepEqual(s.quarters, { labels: ['Q2 2025'], eps: [2], rev: [4], end: 9 })
  assert.deepEqual(s.qall, { labels: ['Q2 2025'], ends: ['c'], eps: [2], rev: [4] })
})

test('POST-HOC 2026-12-06 the SEC loader hands every quarter to the card, not only the saved window', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'card-')); fs.mkdirSync(path.join(dir, 'stocks'))
  const q = (n) => Array.from({ length: n }, (_, i) => ({ value: i + 1 }))
  const labels = Array.from({ length: 20 }, (_, i) => `Q${(i % 4) + 1} ${2021 + Math.floor(i / 4)}`)
  fs.writeFileSync(path.join(dir, 'stocks', 'NASDAQ_X.json'), JSON.stringify({ sym: 'NASDAQ:X', fin: { labels: ['2024'], ends: ['2024-12-31'], series: {} }, fq: { labels, ends: labels.map(() => '2025-01-01'), series: { revenue: q(20), eps: q(20) } } }))
  const store = {}, r = applyStatements(store, dir)
  assert.equal(store['q/NASDAQ:X'].fq.labels.length, 16) // the page keeps its own window
  assert.equal(r.qall['NASDAQ:X'].labels.length, 20); assert.deepEqual(r.qall['NASDAQ:X'].rev.slice(-2), [19, 20])
  fs.rmSync(dir, { recursive: true })
})

test('POST-HOC 2026-12-06 the snapshot: market value, letter and listing day on the row; quarters and twelve months in the details; no rotation graph', () => {
  const labels = ['Q1 2025', 'Q2 2025', 'Q3 2025', 'Q4 2025', 'Q1 2026', 'Q2 2026', 'Q3 2026', 'Q4 2026']
  const stocks = [{ sym: 'NASDAQ:T', market: 'us', q: { close: 10, market_cap_basic: 2e12, description: 'T Inc' }, fair: null, qall: { labels, ends: labels.map(() => 'x'), rev: [1, 1, 1, 1, 2, 2, 2, 2], eps: [1, 1, 1, 1, 1, 1, 1, 1] } }]
  const snap = buildSnapshot({ stocks }, Date.UTC(2026, 11, 1), { cpi: {}, idx: {}, ytd: {}, sectors: { funds: {} } })
  const o = snap.stocks[0], d = snap.details[bucketOf('NASDAQ:T')]['NASDAQ:T']
  assert.equal(o.mc, 2e12); assert.equal(o.mcs, undefined); assert.equal(o.gr, null) // no Aziz Value here: no letter
  assert.equal(d.qs.src, 'sec'); assert.deepEqual([d.kf.rev.v, d.kf.rev.g, d.kf.eps.v, d.kf.eps.g], [8, 1, 4, 0])
  assert.equal(snap.rrg, undefined); assert.equal(snap.est, EST_NOTE); assert.equal(JSON.parse(documentsOf(snap)[0][1].json).est, EST_NOTE)
})
