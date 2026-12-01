// The valuation backtest's harness (scripts/backtest/valuation-bt.js, PROTOCOL-VALUATION-BACKTEST.md) on synthetic data
// where the right answer is known: a planted model that predicts returns must win, a random one must not, training never
// sees an outcome it could not have known, and a statement filed after the date never leaks into a value.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyse, report, rng, ledger, availOf, valueAt, pitPart, stockAt, valuesOf, groupOf, monthEnds, addM } from '../scripts/backtest/valuation-bt.js'

const normal = (R) => () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R())

// 40 quarterly dates x 30 stocks per group. Group X: `pe` is cheap exactly where the stock later rises (planted signal),
// `ps` is noise, today's method (AZ) is noise. Group Y: `pe` is noise exactly as large as today's method's, so nothing
// is better (two independent noisy models would be: their average is nearer the price, a real gain the rule would take).
function synth(seed = 7) {
  const z = normal(rng(seed)), obs = []
  for (const g of ['X', 'Y']) for (let d = 0; d < 40; d += 1) for (let i = 0; i < 30; i += 1) {
    const cheap = z(), TR = Math.exp(0.25 * cheap + 0.3 * z()), P = 100
    const AZ = P * Math.exp(0.3 * z())
    const v = g === 'X' ? { AZ, AZG: AZ, pe: P * Math.exp(0.5 * cheap + 0.2 * z()), ps: P * Math.exp(0.4 * z()) } : { AZ, AZG: AZ, pe: P * Math.exp(0.3 * z()) }
    obs.push({ sym: `${g}${i}`, g, d, P, P12: P * TR, TR, v })
  }
  return obs
}
const fast = { B: 2000 }

test('a planted model that predicts returns wins its group; a random one does not; with no signal today\'s method stays', () => {
  const r = analyse(synth(), fast)
  const X = r.groups.X, Y = r.groups.Y
  assert.equal(X.status, 'ok')
  assert.ok(X.testDates >= 12 && X.stocks === 30)
  assert.ok(X.sum.pe.ic.mean > 0.3 && X.sum.pe.ic.lo > 0 && X.sum.pe.icHolm < 0.05, 'the planted model ranks the returns')
  assert.ok(X.sum.ps.ic.lo < 0 && X.sum.ps.ic.hi > 0, 'the random model\'s IC interval holds 0')
  assert.ok(X.sum.ps.icHolm > 0.05)
  assert.equal(X.sum.N.ic, null) // the price itself ranks nothing
  assert.ok(X.sum.pe.dErr.mean < 0, 'the planted model is also nearer the later price than today\'s method')
  assert.equal(X.final.ic, 'pe') // the walk-forward selector, trained on every date, picks it
  assert.equal(X.decision.adopt, 'WF_IC')
  assert.equal(X.decision.use, 'pe')
  assert.ok(X.sum.pe.hit.mean > 0.8, 'its cheapest fifth beats the group\'s median return')
  assert.equal(Y.decision.adopt, null)
  assert.equal(Y.decision.use, 'AZ')
  assert.match(report(r), /== X: 30 stocks.*\n   decision: ADOPT WF_IC -> pe/)
  assert.match(report(r), /== Y: .*\n   decision: keep AZ/)
  assert.ok(Y.sum.WF_IC.ic.lo < 0.05)
})

test('walk-forward: what is learned for a date reads no outcome after it', () => {
  const a = synth(11), d0 = 30
  // after d0 - 4 (outcomes not yet known at d0), make `ps` a perfect forecaster: a leak would move the pick to it
  const b = a.map((o) => (o.g === 'X' && o.d > d0 - 4 ? { ...o, TR: o.v.ps / o.P, P12: o.v.ps } : o))
  const ra = analyse(a, fast).groups.X, rb = analyse(b, fast).groups.X
  for (let d = 0; d <= d0; d += 1) assert.deepEqual(rb.picks[d], ra.picks[d], `date ${d}`)
  assert.notDeepEqual(rb.final, ra.final) // ...while the choice made with every date does see it (as it should)
})

test('a group under the minimum size is not decided', () => {
  const r = analyse(synth().filter((o) => o.g === 'X' && +o.sym.slice(1) < 10), fast)
  assert.equal(r.groups.X.status, 'insufficient')
})

// ---- point in time
// A December company whose 10-K for year y is filed on 20 February of y+1 and repeats the two years before (as real 10-Ks
// do), so a year's saved value carries the LATEST of those filings; the cover page's share count is the 10-K's own.
function company({ restate = false, late = {} } = {}) {
  const years = [2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018], last = years.at(-1)
  const k = (y) => ({ accn: `K${y}`, form: '10-K', filed: `${y + 1}-02-20` })
  const pt = (y, value) => { const f = k(Math.min(y + 2, last)); return { value, tag: 'T', ...f, start: `${y}-01-01`, end: `${y}-12-31` } }
  const series = { revenue: [], net_income: [], net_income_common: [], eps: [], diluted_shares: [], fcf: [], total_equity: [], shares_outstanding: [], dps: [] }
  for (const y of years) {
    const rev = (late[y] ?? 1) * 1000 * 1.08 ** (y - 2010), ni = rev * 0.15
    series.revenue.push(pt(y, rev)); series.net_income.push(pt(y, ni)); series.net_income_common.push(pt(y, ni))
    series.eps.push(pt(y, ni / 100)); series.diluted_shares.push(pt(y, 100)); series.fcf.push(pt(y, ni * 1.1)); series.dps.push(pt(y, 0.3))
    series.total_equity.push({ ...pt(y, rev * 0.8), start: null })
    series.shares_outstanding.push({ value: 100, tag: 'dei:EntityCommonStockSharesOutstanding', ...k(y), start: null, end: `${y + 1}-02-15` })
  }
  if (restate) { // the 2016 revenue restated in the 10-K for 2017: both versions kept
    const p = series.revenue[6]
    Object.assign(p, { value: p.value * 2, restated: true, versions: [{ value: p.value, accn: 'K2016', filed: '2017-02-20', form: '10-K' }, { value: p.value * 2, accn: 'K2017', filed: '2018-02-20', form: '10-K' }] })
  }
  return { sym: 'TEST:CO', sic: '2080', splits: [], fin: { labels: years.map(String), ends: years.map((y) => `${y}-12-31`), series } }
}
const closes = () => { const m = new Map(); let p = 20; for (let i = 0; i < 132; i += 1) { p *= 1 + 0.01 * Math.sin(i); m.set(addM('2010-01', i), p) } return m }

test('the ledger dates a value by its first filing, not by the later 10-K that repeated it', () => {
  const c = company(), L = ledger(c)
  const fy15 = c.fin.series.revenue[5]
  assert.equal(fy15.filed, '2018-02-20') // saved: the 10-K for 2017 repeated it
  assert.equal(availOf(fy15, L), '2016-02-20') // first public in the 10-K for 2015
  assert.equal(valueAt(fy15, '2016-02-20', L), null) // not on the filing day itself
  assert.equal(valueAt(fy15, '2016-02-21', L), fy15.value)
  const p = pitPart(c, 'fin', '2016-06-30', L)
  assert.deepEqual(p.labels, ['2010', '2011', '2012', '2013', '2014', '2015'])
})

test('a restated value is the version public at the date; a derived value waits for its last input', () => {
  const c = company({ restate: true }), L = ledger(c), p = c.fin.series.revenue[6]
  assert.equal(valueAt(p, '2017-06-30', L), p.versions[0].value)
  assert.equal(valueAt(p, '2018-06-30', L), p.versions[1].value)
  const q4 = { value: 5, start: '2016-10-01', end: '2016-12-31', derived: 'FY - 9M', from: [{ value: 9, accn: 'K2016', filed: '2017-02-20', start: '2016-01-01', end: '2016-12-31' }, { value: 4, accn: 'Q', filed: '2016-11-01', form: '10-Q', start: '2016-01-01', end: '2016-09-30' }] }
  assert.equal(availOf(q4, L), '2017-02-20')
  assert.equal(valueAt(q4, '2017-02-01', L), null)
  assert.equal(availOf(q4, L, false), '2017-02-20') // its inputs' own dates when its year was restated
})

test('a statement filed after the date, or a later price, never changes the value at the date', () => {
  const at = (stmt, cl, m) => { const s = stockAt({ sym: 'TEST:CO', sic: 2080, group: groupOf(2080), stmt, closes: cl }, m); return s && valuesOf(s, {}).v }
  const base = at(company(), closes(), '2018-12')
  assert.ok(base.AZ > 0 && base.pe > 0 && base.ps > 0, 'the synthetic company is valued')
  // its 2018 year (10-K filed 2019-02-20) made ten times larger: invisible in December 2018, visible in March 2019
  const big = company({ late: { 2018: 10 } })
  assert.deepEqual(at(big, closes(), '2018-12'), base)
  assert.notDeepEqual(at(big, closes(), '2019-03'), at(company(), closes(), '2019-03'))
  // prices after the date changed: nothing moves
  const cl = closes(); for (const k of cl.keys()) if (k > '2018-12') cl.set(k, cl.get(k) * 3)
  assert.deepEqual(at(company(), cl, '2018-12'), base)
  // a restatement filed in 2018-02 is not seen in 2017-12
  assert.deepEqual(at(company({ restate: true }), closes(), '2017-12'), at(company(), closes(), '2017-12'))
})

test('groups by SIC and month-end closes', () => {
  assert.equal(groupOf(7372), 'SW'); assert.equal(groupOf(3674), 'SEMI'); assert.equal(groupOf(1311), 'RES'); assert.equal(groupOf(2911), 'RES'); assert.equal(groupOf(1040), 'RES')
  assert.equal(groupOf(3812), 'AERO'); assert.equal(groupOf(6021), 'FIN'); assert.equal(groupOf(1520), 'OTHER')
  const m = monthEnds({ date: ['2020-01-30', '2020-01-31', '2020-02-03', '2020-02-10'], close: [1, 2, 3, 4] })
  assert.deepEqual([...m], [['2020-01', 2]]) // February is not complete
})
