// Plan C2 (2026-12-06): an independent review of scripts/site/*.js by two reviewers who did not write it, each trying to
// refute one rule. Each test below is one confirmed finding, written before its fix (all failed first).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listing, multipleHistory, steps, fullHist } from '../scripts/site/zones.js'
import { interesting, signals } from '../scripts/site/signals.js'
import { pace } from '../scripts/site/pace.js'
import { buybacks } from '../scripts/site/buybacks.js'

const bars = (y, m, n, c = () => 10) => { const t = [], cs = []; for (let i = 0; i < n; i += 1) { t.push(Date.UTC(y, m + i, 1) / 1000); cs.push(c(i)) } return { t, c: cs } }

test('C2 F1: a twelve-month count straddling the listing is replaced, and is never the clean count', () => {
  const s = { px: bars(2020, 0, 36), listed: { from: '2021-01' }, fyEnd: Date.UTC(2021, 11, 31) / 1000, quoteAt: Date.UTC(2023, 1, 1), q: {},
    hist: [{ y: 2020, rev: 1000, shares: 50 }, { y: 2021, rev: 1000, shares: 100 }],
    ttmq: [{ d: '2021-08-14', end: '2021-06-30', ps: 1000, n: 75, p: 365 }, { d: '2021-11-14', end: '2021-09-30', ps: 1000, n: 83, p: 365 }, { d: '2022-03-01', end: '2021-12-31', ps: 1000, n: 100, p: 365 }] }
  const h = Object.fromEntries(multipleHistory(s, 'ps').points)
  assert.deepEqual(['2021-04', '2021-08', '2021-10'].map((m) => h[m]), [1, 1, 1]) // 10 x 100 / 1000
})

test('C2 F2: a saved 72-month window that the daily run has since grown by a month is still a window', () => {
  const mk = (n) => ({ px: bars(2020, 10, n), fyEnd: Date.UTC(2025, 11, 31) / 1000, quoteAt: Date.UTC(2026, 11, 5), q: {},
    hist: [2019, 2020, 2021, 2022, 2023, 2024, 2025].map((y) => ({ y, rev: 100, eps: 1, shares: y <= 2020 ? 10 : 14 })) })
  for (const n of [72, 73, 80]) {
    assert.equal(listing(mk(n)).kind, 'window', `${n} bars`)
    assert.equal(Object.fromEntries(multipleHistory(mk(n), 'ps').points)['2021-06'], 1, `${n} bars`)
  }
  assert.equal(listing({ px: bars(2020, 10, 73) }).kind, 'window') // a calm $10 start is not cut as a shell
})

test('C2 F3: a step under a fifth of its neighbours is judged on the counts as saved, whatever their order', () => {
  const mk = (ns) => ({ fyEnd: Date.UTC(2024, 11, 31) / 1000, hist: ns.map((n, i) => ({ y: 2025 - ns.length + i, eps: 1, rev: 100, shares: n })) })
  const flags = (ns) => steps(mk(ns), 'pe').map((x) => !!x.bad)
  assert.deepEqual(flags([100, 1, 15, 100]), [false, true, false, false])
  assert.deepEqual(flags([100, 15, 1, 100]), [false, false, true, false])
})

test('C2 F4: older years are added only when a shared year has EPS in both sources and agrees', () => {
  const hist = [2019, 2020, 2021].map((y) => ({ y, rev: 100, ni: 10, eps: 1 }))
  assert.deepEqual(fullHist({ hist, deep: { 2016: [80, 8, 8, 6], 2019: [100, 10, null, 8] } }).map((r) => r.y), [2019, 2020, 2021])
  assert.deepEqual(fullHist({ hist, deep: { 2016: [80, 8, 0.8, 6], 2019: [100, 10, 1, 8] } }).map((r) => r.y), [2016, 2019, 2020, 2021])
})

test('C2 F5 / P3: a listing month after every saved month leaves no month of the shell', () => {
  const px = bars(2018, 11, 48)
  const l = listing({ px, listed: { from: '2026-12' } })
  assert.equal(l.i, px.t.length); assert.equal(l.from, '2026-12')
  assert.equal(listing({ px, change: { from: '2026-12' } }).i, px.t.length)
})

const at = Date.UTC(2026, 10, 27)
const qbase = { quoteAt: at, px: { t: Array.from({ length: 9 }, (_, i) => Date.UTC(2026, 2 + i, 1) / 1000), c: [100, 100, 100, 100, 100, 100, 100, 90, 80] },
  q: { close: 70, price_52_week_high: 100 },
  quarters: { labels: ['Q4 2022', 'Q1 2023', 'Q2 2023', 'Q3 2023', 'Q4 2023', 'Q1 2024', 'Q2 2024', 'Q3 2024'], eps: [1, 1, 1, 1, 1.1, 1.2, 1.3, 1.4], rev: [10, 10, 10, 10, 11, 11, 12, 12], end: null } }

test('C2 F6: with no next report date and no saved quarter end, the quarters are not read', () => {
  const x = interesting(qbase)
  assert.equal(x.on, null); assert.match(x.why, /no next report date/i)
})

test('C2 F7: the expected return reads at most 10 years of growth, counted in years', () => {
  const hist = []; for (let y = 2012; y <= 2024; y += 1) hist.push({ y, rev: 100, eps: 1, ni: y === 2016 || y === 2017 ? null : 10 * 1.05 ** (y - 2012) })
  const r = signals({ q: { close: 20 }, hist }, { k: 'pe', name: 'P/E', now: 20, median: 20, zone: 2 }, null).ret
  assert.ok(r.v.span <= 10, `span ${r.v.span}`)
})

test('C2 F8: momentum compares with the close of the month 12 before, found by its date', () => {
  const t = [], c = []
  for (let i = 0; i < 20; i += 1) { const d = Date.UTC(2025, i, 1); if (i >= 10 && i <= 12) continue; t.push(d / 1000); c.push(i === 7 ? 95 : 100) } // Nov 2025 to Jan 2026 missing
  const s = { px: { t, c }, quoteAt: Date.UTC(2026, 7, 20), q: { close: 120 }, hist: [] } // the quote's month is the last bar's (Aug 2026)
  const m = signals(s, null, null).mom
  assert.equal(m.v.r, +(120 / 95 - 1).toFixed(4)) // Aug 2025 (95), not the 13th saved close from the end (May 2025, 100)
  const g = signals({ ...s, px: { t: t.filter((_, i) => i !== 7), c: c.filter((_, i) => i !== 7) } }, null, null).mom
  assert.equal(g.on, null) // Aug 2025 not saved: not read
})

test('C2 P1: the lines count calendar months, not rows', () => {
  const p = pace(['2020-01', '2021-01'], [100, 108], { '2020-01': 100, '2021-01': 100 })
  assert.equal(p.years, 1); assert.equal(p.cagr, 0.08); assert.equal(p.base[1], 0.08)
  const q = pace(['2020-01', '2020-02', '2023-06', '2023-07'], [100, 50, 50, 50], { '2020-01': 100 })
  assert.equal(q.longest, 42); assert.equal(q.broke, true)
  assert.deepEqual(q.off, [0, 1, 41, 42]) // the page names each row's month from these
  assert.equal(pace(['2020-01', '2020-02'], [1, 1], { '2020-01': 1 }).off, undefined) // no gap: not carried
})

const H = (ys, sh) => ys.map((y, k) => ({ y, shares: sh[k], ni: 100, eps: 100 / sh[k] }))
test('C2 B1: a reverse split in the last years is refused, not hidden by the middle-count filter', () => {
  assert.match(buybacks({ hist: H([2019, 2020, 2021, 2022, 2023, 2024, 2025], [1000, 970, 940, 910, 100, 120, 150]) }).none, /more than 30%/)
})

test('C2 B2: the total over all saved years starts after the last break', () => {
  const b = buybacks({ hist: H([2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025], [300, 300, 300, 100, 100, 100, 100, 100, 100, 100]) })
  assert.equal(b.since, 2019); assert.equal(b.total, 0)
})

test('C2 B3: the 30% check and the 5-year window are in years, not rows', () => {
  const b = buybacks({ hist: H([2018, 2019, 2020, 2024, 2025], [100, 92, 84, 57, 53]) })
  assert.equal(b.kind, 'buying'); assert.equal(b.span, 5); assert.equal(b.since, 2018)
})
