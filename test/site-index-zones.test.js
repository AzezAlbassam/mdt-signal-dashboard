// Plan B1, the index zones (scripts/site/zones-index.js, PROTOCOL-INDEX-ZONES.md), on synthetic data with hand-worked numbers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boxes, entries, study, verdicts, pValue, median, monthsOf, izonesPanel, WIN } from '../scripts/site/zones-index.js'
import { seededRng } from '../engine/null-models.js'
import { buildSnapshot } from '../scripts/site/snapshot.js'

const ym = (i) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`
const I0 = 1990 * 12 // 1990-01
const series = (f, n, i0 = I0) => Object.fromEntries(Array.from({ length: n }, (_, k) => [ym(i0 + k), f(k)]))
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)), `${a} != ${b}`)

test('B1 hand-worked: 1% a month, then one month 30% under the peak: one entry into accumulation, not deep', () => {
  const g = (k) => 100 * 1.01 ** k, c = series((k) => (k === 130 ? 0.7 * g(129) : g(k)), 180), cpi = series(() => 100, 180)
  const rows = boxes(c, cpi)
  assert.equal(rows.length, 181) // 180 finished months and the month in progress
  assert.equal(rows[WIN - 1].box, null); assert.ok(rows[WIN].box) // the first box needs 120 months before it
  const r = rows[130]
  close(r.pk, g(129)) // flat prices: the real peak is last month's close
  close(r.gp, g(130)) // the line through an exact 1% a month is exact
  close(r.box.acc, 0.8 * g(129)); close(r.box.deep, 0.6 * g(129)); close(r.box.risk, 1.25 * g(130)); close(r.box.high, 1.5 * g(130))
  assert.deepEqual(r.in, { acc: true, deep: false, risk: false, high: false })
  assert.deepEqual(entries(rows, 'acc'), [130]); assert.deepEqual(entries(rows, 'deep'), []); assert.deepEqual(entries(rows, 'risk'), [])
  const s = study(c, cpi), acc = s.table.find((t) => t.k === 'acc')
  assert.equal(s.from, '2000-01'); assert.equal(s.to, '2004-12')
  assert.equal(acc.entries.length, 1); assert.equal(acc.entries[0].m, ym(I0 + 130)); assert.equal(acc.months, 1)
  close(acc.entries[0].r12, g(142) / (0.7 * g(129)) - 1) // 1.01^13 / 0.7 - 1 = 62.0%
  close(acc.entries[0].r36, g(166) / (0.7 * g(129)) - 1)
  assert.equal(acc.h12.read, 'too few'); assert.equal(acc.h12.p, null)
  // the month in progress gets its boxes from the finished months: real peak = the last close, flat prices
  close(rows.at(-1).pk, g(179)); assert.equal(rows.at(-1).c, null)
})

test('B1 hand-worked: a close 30% over the growth path near its high is in risk, not high risk', () => {
  const g = (k) => 100 * 1.01 ** k, c = series((k) => (k === 130 ? 1.3 * g(130) : g(k)), 140), rows = boxes(c, series(() => 100, 140))
  assert.deepEqual(rows[130].in, { acc: false, deep: false, risk: true, high: false }) // 1.30 >= max(0.95 x 1.01^-1, 1.25), < 1.50
  assert.deepEqual(entries(rows, 'risk'), [130])
})

test('B1 the real peak uses only the consumer prices published by then (two months late)', () => {
  // flat closes of 100 (99 in month 127, off the path's own 100); CPI doubles from month 125
  const c = series((k) => (k === 127 ? 99 : 100), 130), cpi = series((k) => (k < 125 ? 100 : 200), 130), rows = boxes(c, cpi)
  close(rows[126].pk, 100) // built at the start of month 126: the newest level is month 124's
  close(rows[127].pk, 200) // month 125's level is published: the old peak of 100 is 200 in that money
  assert.equal(rows[127].in.acc, true) // 99 = 50.5% under the real peak, and under the growth path (100): accumulation
  assert.equal(rows[127].in.deep, false) // deep needs 20% under the path
  assert.deepEqual(entries(rows, 'acc'), [127])
})

test('B1 no hindsight: changing a later month never changes an earlier month\'s zone', () => {
  const rnd = seededRng(7), n = 420
  let lvl = 100, cp = 100
  const c = series(() => (lvl *= Math.exp(0.006 + 0.05 * (rnd() - 0.5) * 2)), n), cpi = series(() => (cp *= 1 + 0.004 * rnd()), n)
  const base = boxes(c, cpi), key = (r) => JSON.stringify([r.box, r.in ?? null])
  for (const j of [WIN + 3, 200, 333, n - 1]) {
    for (const f of [0.4, 1.9]) {
      const c2 = { ...c }, cpi2 = { ...cpi }
      c2[ym(I0 + j)] = c[ym(I0 + j)] * f // the close of month j, and every consumer price from month j on
      for (let k = j; k < n; k += 1) cpi2[ym(I0 + k)] = cpi[ym(I0 + k)] * (f + 0.1)
      const alt = boxes(c2, cpi2)
      for (let i = 0; i <= j; i += 1) assert.deepEqual(alt[i].box, base[i].box, `month ${i}'s box moved when month ${j} changed`)
      for (let i = 0; i < j; i += 1) assert.equal(key(alt[i]), key(base[i]), `month ${i}'s zone moved when month ${j} changed`)
      assert.notDeepEqual(alt[j + 1]?.box ?? 1, base[j + 1]?.box ?? 0) // the change is seen from the month after it
    }
  }
  // cutting the series short (no later months at all) gives the same zones for every month kept
  const cut = Object.fromEntries(Object.entries(c).slice(0, 300)), short = boxes(cut, cpi)
  for (let i = 0; i < 300; i += 1) assert.equal(key(short[i]), key(base[i]))
})

test('B1 the benchmark: median, the permutation p and the verdicts', () => {
  assert.equal(median([3, 1, 2]), 2); assert.equal(median([4, 1, 2, 3]), 2.5); assert.equal(median([]), null)
  assert.equal(pValue([1, 1, 1, 1], 3, 1, 'low'), 1) // every draw ties the zone's median
  assert.equal(pValue([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3, 10, 'low'), 0) // the median of 3 can never reach the top value
  // the top 3 of 10 as a zone: a draw's median >= 9 only if it holds 9 and 10 and one more: (C(2,2) x 8) / C(10,3) = 8 / 120
  const p = pValue([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3, 9, 'low')
  assert.ok(Math.abs(p - 8 / 120) < 0.01, `p ${p}`)
  assert.ok(Math.abs(pValue([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3, 2, 'high') - 8 / 120) < 0.01) // the mirror image for a risk zone
  assert.equal(pValue([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3, 9, 'low'), p) // seeded: the same p every run
  const t = (a, b) => ({ table: [{ k: 'acc', h12: { read: a }, h36: { read: b } }, ...['deep', 'risk', 'high'].map((k) => ({ k, h12: { read: 'too few' }, h36: { read: 'too few' } }))] })
  assert.deepEqual(verdicts({ a: t('better', 'better'), b: t('better', 'better'), c: t('no better', 'too few') }).acc, { works: 'works', both: 2, of: 3 })
  assert.equal(verdicts({ a: t('better', 'better'), b: t('better', 'no better'), c: t('no better', 'too few') }).acc.works, 'mixed')
  assert.equal(verdicts({ a: t('no better', 'too few'), b: t('too few', 'too few'), c: t('no better', 'no better') }).deep.works, 'does not work')
})

test('B1 reading the TradingView answers: the month in progress is left out, the symbols checked', () => {
  const at = (iso) => Date.parse(iso) / 1000
  const res = { answer: { symbol: 'SP:SPX', interval: '1M', description: 'S&P 500', has_more: false, bars: { t: [at('1891-10-01T14:30Z'), at('2026-11-02T14:30Z'), at('2026-12-01T14:30Z')], c: [5.33, 7297.49, 7300] } } }
  assert.deepEqual(monthsOf(res, Date.parse('2026-12-02T01:00Z')).c, { '1891-10': 5.33, '2026-11': 7297.49 })
  assert.throws(() => monthsOf({ ...res.answer, symbol: 'AMEX:SPY' }), /SP:SPX/)
  assert.throws(() => monthsOf({ ...res.answer, has_more: true }), /has_more/)
})

test('B1 the panel and the snapshot: edges per month, the month in progress last, today\'s zone', () => {
  const rnd = seededRng(11), n = 400
  let lvl = 100
  const c = series(() => (lvl *= Math.exp(0.007 + 0.06 * (rnd() - 0.5) * 2)), n), cpi = series((k) => 100 * 1.003 ** k, n)
  const data = { fetched: '2026-12-02', cpiSrc: 'FRED CPIAUCSL', cpi, idx: { spx: { name: 'S&P 500', src: 'synthetic', c } } }
  const p = izonesPanel(data), x = p.idx.spx
  assert.equal(x.from, ym(I0 + WIN)); assert.equal(x.to, ym(I0 + n - 1))
  assert.equal(x.c.length, n - WIN); for (const k of ['acc', 'deep', 'risk', 'high']) assert.equal(x.b[k].length, n - WIN + 1)
  assert.equal(x.now.m, ym(I0 + n - 1)); assert.equal(x.now.live, ym(I0 + n))
  assert.equal(x.table.length, 4); assert.equal(p.verdicts.acc.of, 1)
  const s = study(c, cpi)
  for (const t of x.table) assert.equal(t.n, s.table.find((y) => y.k === t.k).entries.length)
  // the recount: every accumulation entry is a month inside the box whose month before was not
  const acc = x.table.find((t) => t.k === 'acc')
  for (const m of acc.at) { const i = x.c.length - (I0 + n - 1 - (+m.slice(0, 4) * 12 + +m.slice(5) - 1)) - 1; assert.ok(x.c[i] <= x.b.acc[i] && x.c[i - 1] > x.b.acc[i - 1]) }
  assert.equal(izonesPanel({}).none, 'No index history has been saved for the zones yet')
  const snap = buildSnapshot({ stocks: [{ sym: 'NASDAQ:T', market: 'us', q: { close: 1 }, fair: null }] }, Date.UTC(2026, 11, 2), { cpi: {}, idx: {}, ytd: {}, indexes: data })
  assert.equal(snap.izones.idx.spx.from, x.from)
  assert.equal(buildSnapshot({ stocks: [{ sym: 'NASDAQ:T', market: 'us', q: { close: 1 }, fair: null }] }, Date.UTC(2026, 11, 2), { cpi: {}, idx: {}, ytd: {} }).izones, undefined)
})
