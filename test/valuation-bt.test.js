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

// ---- addendum 1: the talk's sector consensus (PROTOCOL-VALUATION-BACKTEST-ADDENDUM-1.md)
import { talkKind, talkValue, talkIn, cfInstant, cfAnnual, TAGS } from '../scripts/backtest/valuation-bt.js'

test('addendum 1: each SIC gets the talk\'s method', () => {
  const k = (c) => talkKind(c)
  assert.equal(k(6021), 'bank'); assert.equal(k(6798), 'reit'); assert.equal(k(1311), 'oil'); assert.equal(k(4911), 'util')
  assert.equal(k(2911), 'pe'); assert.equal(k(6199), 'pe'); assert.equal(k(2080), 'pe'); assert.equal(k(3021), 'pe'); assert.equal(k(3711), 'pe'); assert.equal(k(1040), 'pe')
  assert.equal(k(7372), 'tech'); assert.equal(k(3674), 'tech')
  assert.equal(k(2834), 'pe_ev'); assert.equal(k(3721), 'pe_ev'); assert.equal(k(4813), 'pe_ev'); assert.equal(k(3841), 'pe_ev')
})

test('addendum 1: the talk\'s value per kind, none for a company before profits', () => {
  const v = { pe: 10, ev: 20, dcf: 30 }
  assert.equal(talkValue({ kind: 'pe_ev' }, v), 15)
  assert.equal(talkValue({ kind: 'tech', loss: false }, v), 15)
  assert.equal(talkValue({ kind: 'tech', loss: true }, v), 30) // fast-growing without earnings: DCF
  assert.equal(talkValue({ kind: 'pe' }, v), 10)
  assert.equal(talkValue({ kind: 'bank', ptbv: 30 }, v), 20)
  assert.equal(talkValue({ kind: 'util', dyv: 14 }, v), 12)
  assert.equal(talkValue({ kind: 'oil', res: 40 }, v), 40); assert.equal(talkValue({ kind: 'oil' }, v), 10) // no reserve value: P/E
  assert.equal(talkValue({ kind: 'reit' }, v), null)
  assert.equal(talkValue({ kind: 'pe_ev', pipe: true }, v), null)
})

const fact = (val, end, filed, start = null, form = '10-K') => ({ val, end, filed, form, ...(start ? { start } : {}) })
test('addendum 1: company facts are read point in time (a later filing or a restatement does not leak)', () => {
  const cf = { facts: { 'us-gaap': { Goodwill: { units: { USD: [fact(100, '2019-12-31', '2020-02-20'), fact(120, '2020-12-31', '2021-02-20'), fact(130, '2020-12-31', '2022-02-20')] } } } } }
  assert.equal(cfInstant(cf, TAGS.goodwill, '2020-12-31').v, 100)
  assert.equal(cfInstant(cf, TAGS.goodwill, '2021-03-31').v, 120) // the 2022 restatement is not yet public
  assert.equal(cfInstant(cf, TAGS.goodwill, '2022-03-31').v, 130)
  assert.equal(cfInstant(cf, TAGS.goodwill, '2020-02-20'), null) // not on the filing day itself
  assert.equal(cfInstant(cf, TAGS.goodwill, '2024-06-30'), null) // over 18 months old
  const g = { facts: { 'us-gaap': { GainLossOnSaleOfRealEstateInvestmentProperty: { units: { USD: [fact(5, '2020-12-31', '2021-02-20', '2020-01-01'), fact(2, '2020-06-30', '2020-08-01', '2020-04-01', '10-Q')] } } } } }
  assert.deepEqual([...cfAnnual(g, TAGS.gains, '2021-03-01')], [['2020-12-31', 5]]) // a quarter is not a year
})

test('addendum 1: justified price to tangible book reproduces the talk\'s two banks', () => {
  // a bank with tangible equity 100 and 10 shares: ROTE 18% gives (0.18 - 0.025) / (0.09 - 0.025) = 2.38x book; ROTE 7%, 0.69x
  const cf = { facts: { 'us-gaap': { Goodwill: { units: { USD: [fact(20, '2025-12-31', '2026-02-20')] } }, IntangibleAssetsNetExcludingGoodwill: { units: { USD: [fact(5, '2025-12-31', '2026-02-20')] } } } } }
  const t = (nic) => talkIn({ sic: 6021, cf }, { quoteAt: Date.parse('2026-03-31'), hist: [], px: {} }, { day: '2026-03-31', eps: 1, nic, sh: 10, eq: 125 })
  assert.ok(Math.abs(t(18).ptbv - 10 * (0.155 / 0.065)) < 1e-9)
  assert.ok(Math.abs(t(7).ptbv / 10 - 0.6923) < 1e-4)
  assert.equal(t(1).ptbv, null) // ROTE under g: no value
})

test('addendum 1: a utility\'s dividend level against its own history, point in time', () => {
  // a utility (SIC 4911) paying a steady dividend: its value is today's dividend x its usual price / dividend
  const c = company(); c.sic = '4911'
  const at = (stmt, m) => { const s = stockAt({ sym: 'TEST:UT', sic: 4911, group: groupOf(4911), stmt, closes: closes() }, m); return s && { t: s.talk, v: valuesOf(s, {}).v } }
  const a = at(c, '2018-12')
  assert.equal(a.t.kind, 'util')
  assert.ok(a.t.dyv > 0 && a.v.talk > 0)
  assert.ok(Math.abs(a.v.talk - (a.v.pe + a.t.dyv) / 2) < 1e-9)
  const big = company({ late: { 2018: 10 } }); big.sic = '4911'
  assert.deepEqual(at(big, '2018-12'), a) // the 2018 10-K, filed in 2019, is not seen
})

test('addendum 1: its candidates are scored but never change the original study', () => {
  const base = synth(5), withTalk = base.map((o) => ({ ...o, v: { ...o.v, talk: o.v.pe } }))
  const a = analyse(base, fast).groups.X, b = analyse(withTalk, fast).groups.X
  assert.deepEqual(b.picks, a.picks); assert.deepEqual(b.decision, a.decision); assert.deepEqual(b.sum.WF_IC, a.sum.WF_IC)
  assert.ok(Math.abs(b.sum.TALK.ic.mean - b.sum.pe.ic.mean) < 1e-12) // TALK = the planted model here
  assert.equal(b.decisionAdd.adopt, 'TALK')
  assert.ok(b.sum.TALK50.ic.mean > 0)
  const y = analyse(withTalk, fast).groups.Y
  assert.equal(y.decisionAdd.adopt, null) // a noise model as good as today's method's noise: today's method stays
})

test('addendum 1: a REIT on P/FFO against its own history, FFO = net income + D&A - gains on property sales', () => {
  // 10 shares, net income 50, D&A 40, a 10 gain each year: FFO 80, 8 a share; at a steady price of 100 the usual P/FFO is 12.5
  const hist = [2014, 2015, 2016, 2017, 2018].map((y) => ({ y, ni: 50, da: 40, shares: 10, end: `${y}-12-31` }))
  const t = [], c = []
  for (let i = 0; i < 48; i += 1) { t.push(Date.UTC(2015 + Math.floor(i / 12), i % 12, 1) / 1000); c.push(100) }
  const gains = { facts: { 'us-gaap': { GainsLossesOnSalesOfInvestmentRealEstate: { units: { USD: hist.map((h) => fact(10, h.end, `${h.y + 1}-02-20`, `${h.y}-01-01`)) } } } } }
  const r = talkIn({ sic: 6798, cf: gains }, { quoteAt: Date.parse('2018-12-31'), hist: hist.map((h) => ({ ...h })), px: { t, c } }, { day: '2019-03-31' })
  assert.ok(Math.abs(r.pffo - 100) < 1e-9) // 8 x 12.5
  const none = talkIn({ sic: 6798, cf: null }, { quoteAt: Date.parse('2018-12-31'), hist: hist.map((h) => ({ ...h })), px: { t, c } }, { day: '2019-03-31' })
  assert.ok(Math.abs(none.pffo - 100) < 1e-9) // no gains tagged: FFO 90, usual P/FFO 11.1, the same value
})

// ---- addendum 2 (PROTOCOL-VALUATION-BACKTEST-ADDENDUM-2.md)
import { ols, riValue, mrmValue, shrinkFit, crossFits, analyse2, report2, NEW8 } from '../scripts/backtest/valuation-bt.js'

test('addendum 2: least squares recovers a known fit; a singular design gives none', () => {
  const X = [], y = []
  for (let i = 0; i < 20; i += 1) { const a = i % 7, b = (i * 3) % 5; X.push([1, a, b]); y.push(1 + 2 * a - 3 * b) }
  ols(X, y).forEach((b, i) => assert.ok(Math.abs(b - [1, 2, -3][i]) < 1e-9))
  assert.equal(ols(X.map((r) => [1, r[1], 2 * r[1]]), y), null)
})

test('addendum 2: residual income and margin reversion against hand values', () => {
  // B 100, last year's 90, net income 15, r 9%, omega 0.62: 100 + 0.62 x (15 - 8.1) / 0.47 = 109.1021, over 10 shares
  assert.ok(Math.abs(riValue({ B: 100, B1: 90, nic: 15, sh: 10 }) - 10.910213) < 1e-6)
  assert.ok(Math.abs(riValue({ B: 100, B1: null, nic: 15, sh: 10 }) - (100 + (0.62 * 6) / 0.47) / 10) < 1e-12) // no last year: B
  assert.equal(riValue({ B: -5, nic: 15, sh: 10 }), null)
  assert.equal(riValue({ B: 100, B1: 100, nic: -100, sh: 10 }), null) // a negative result
  // sales 1000, 12-month margin 5%, usual margin 10%: 10% + 0.62 x (5% - 10%) = 6.9%; x P/E 20 on 10 shares = 138
  assert.ok(Math.abs(mrmValue({ rev: 1000, ni: 50, sh: 10, margins: [0.1, 0.08, 0.12], medPE: 20 }) - 138) < 1e-9)
  assert.equal(mrmValue({ rev: 1000, ni: 50, sh: 10, margins: [0.1, 0.08], medPE: 20 }), null) // fewer than 3 years
})

test('addendum 2: the shrinkage fit recovers a known w', () => {
  const z = normal(rng(3)), dates = []
  for (let d = 0; d < 12; d += 1) { const a = []; for (let i = 0; i < 80; i += 1) { const lb = 0.5 * z(); a.push([lb, 0.02 + 0.4 * lb + 0.05 * z()]) } dates.push(a) }
  const f = shrinkFit(dates)
  assert.equal(f.w, 0.4)
  assert.ok(Math.abs(f.a - 0.02) < 0.02)
  assert.equal(shrinkFit(dates.map((a) => a.map(([lb]) => [lb, 0]))).w, 0) // outcomes unrelated to the base: the price
})

test('addendum 2: the cross-sectional fits (warranted EV/S, P/B on ROE, harmonic EV/EBIT)', () => {
  const lev = [0.1, 0.3, 0.5], items = []
  for (let i = 0; i < 90; i += 1) { // ln(EV/S) planted exactly: no regressor beyond the 1st-99th percentiles, so the fit is exact
    const g = i % 2 ? 'A' : 'B', gpta = [0.2, 0.4, 0.6][i % 3], mg = [0.05, 0.1, 0.2][(i >> 1) % 3], g3 = [0, 0.1, 0.3][(i >> 2) % 3], dta = lev[(i >> 3) % 3]
    const rev = 100 + i, ta = 200, debt = dta * ta, evs = Math.exp(0.2 + (g === 'B' ? 0.3 : 0) + 1.5 * gpta + 2 * mg + 0.8 * g3 - 0.7 * dta), sh = 10
    items.push({ g, fin: false, close: (evs * rev - debt) / sh, sh, debt, ta, rev, gp: gpta * ta, ebit: mg * rev, g3, eq: 50, nic: 1 + (i % 7) })
  }
  items.push({ ...items[0], fin: true }) // a Financial profile: no EV value
  const out = crossFits(items)
  items.slice(0, 90).forEach((it, i) => assert.ok(Math.abs(out[i].wEVS / it.close - 1) < 1e-9, `stock ${i}`))
  assert.equal(out[90].wEVS, null); assert.equal(out[90].peerEVEBIT, null)
  assert.ok(out[90].wPB > 0) // P/B on ROE covers financials
  assert.ok(crossFits(items.slice(0, 59)).every((x) => x.wEVS == null)) // under 60 stocks: no fit
  // peers: EV/EBIT of 5, 10, 10, 20, 20 -> harmonic mean 10
  const p = [5, 10, 10, 20, 20].map((m) => ({ g: 'C', fin: false, close: m, sh: 1, debt: 0, ebit: 1, eq: 1, nic: 0.1 }))
  crossFits(p).forEach((x) => assert.ok(Math.abs(x.peerEVEBIT - 10) < 1e-12))
  assert.ok(crossFits(p.slice(0, 4)).every((x) => x.peerEVEBIT == null))
  // P/B on ROE: ln(P/B) = 0.1 + 2 ROE within the group, exactly
  const b = Array.from({ length: 12 }, (_, i) => { const roe = -0.1 + 0.05 * i; return { g: 'D', close: Math.exp(0.1 + 2 * roe) * 4, sh: 10, eq: 40, nic: roe * 40 } })
  crossFits(b).forEach((x, i) => assert.ok(Math.abs(x.wPB / b[i].close - 1) < 1e-9))
})

// 63 quarterly dates (development 0-52, gap 53-55, held-out 56-62), as the protocol's. Group X: `evebit` is planted near
// the later price; group Y: nothing new is better than today's method.
function synth2(seed = 9, n = 20) {
  const z = normal(rng(seed)), obs = []
  for (const g of ['X', 'Y']) for (let d = 0; d < 63; d += 1) for (let i = 0; i < n; i += 1) {
    const TR = Math.exp(0.05 + 0.3 * z()), P = 100, P12 = P * TR, AZ = P * Math.exp(0.3 * z())
    const v = { AZ, AZG: AZ, REF: AZ, pe: P * Math.exp(0.3 * z()), ps: P * Math.exp(0.35 * z()), ri: P * Math.exp(0.4 * z()), wPB: P * Math.exp(0.3 * z()),
      evebit: g === 'X' ? P12 * Math.exp(0.08 * z()) : P * Math.exp(0.3 * z()) }
    obs.push({ sym: `${g}${i}`, g, d, P, P12, TR, v })
  }
  return obs
}
const fast2 = { BF: 2000, BS: 300 }

test('addendum 2: a planted accurate model becomes the default, confirmed on the held-out dates; with none, REF stays', () => {
  const r = analyse2(synth2(), fast2), X = r.groups.X, Y = r.groups.Y, A = r.groups.ALL
  assert.equal(X.status, 'ok'); assert.equal(X.heldDates, 7); assert.equal(X.gapDates, 3)
  assert.equal(X.final2.err, 'evebit')
  assert.equal(X.decision.default, 'evebit'); assert.equal(X.decision.status, 'adopted')
  assert.ok(X.holmF['evebit|err'] < 0.05 && X.dev.evebit.dErr.mean < -0.1)
  assert.ok(X.held.evebit.dErrCI.hi < 0, 'the held-out interval over stocks')
  assert.ok(X.decision.own.some((o) => o.k === 'evebit' && o.arm === 'accuracy'))
  assert.equal(Y.decision.default, 'REF')
  assert.ok(A.status === 'ok' && A.dev.SECT && A.dev.SECTvWF2)
  assert.ok(A.dev.SECT.dErr.mean < -0.05, 'SECT carries group X\'s pick')
  assert.equal(r.nTests, 3 * 20 + 1)
  assert.match(report2(r), /== X: .*\n {3}default: evebit \(adopted/)
  // SHR_AZ shrinks a noisy today's method toward the price: w small
  assert.ok(X.shrFrozen.AZ.w < 0.25 && X.decision.shr.SHR_AZ.priceDoesTheWork)
})

test('addendum 2: no look-ahead — changing every gap and held-out outcome leaves development, choices and p-values unchanged', () => {
  const a = synth2(4), z = normal(rng(99))
  const b = a.map((o) => { if (o.d < 53) return o; const TR = o.TR * Math.exp(z()); return { ...o, TR, P12: o.P * TR } })
  const ra = analyse2(a, fast2), rb = analyse2(b, fast2)
  for (const g of ['X', 'Y', 'ALL']) {
    const A = ra.groups[g], B = rb.groups[g], dev = (p) => Object.fromEntries(Object.entries(p).filter(([d]) => +d <= 52))
    assert.deepEqual(B.dev, A.dev, g); assert.deepEqual(B.final2, A.final2); assert.deepEqual(B.shrFrozen, A.shrFrozen)
    assert.deepEqual(dev(B.picks2), dev(A.picks2)); assert.deepEqual(dev(B.shr), dev(A.shr)); assert.deepEqual(B.holmF, A.holmF)
    assert.equal(B.decision.step1, A.decision.step1); assert.equal(B.decision.icPass, A.decision.icPass)
    assert.deepEqual(B.picks2[60], A.picks2[60]) // the held-out choice is the frozen one
    assert.notDeepEqual(B.held, A.held) // ...while the held-out scores do move
  }
})

test('addendum 2: the original study and addendum 1 are unchanged by the new candidates', () => {
  const base = synth(5), withNew = base.map((o) => ({ ...o, v: { ...o.v, REF: o.v.AZ, ...Object.fromEntries(NEW8.map((k) => [k, o.v.pe * 1.1])) } }))
  assert.deepEqual(analyse(withNew, fast), analyse(base, fast))
})

test('addendum 2: REF in semiconductors is gross profit against its own history (rule S), the old method elsewhere', () => {
  const at = (sic) => { const c = company(); c.sic = String(sic); c.fin.series.gross_profit = c.fin.series.revenue.map((p) => ({ ...p, value: p.value * 0.5 })); const s = stockAt({ sym: 'TEST:CO', sic, group: groupOf(sic), stmt: c, closes: closes() }, '2018-12'); return valuesOf(s, {}) }
  const semi = at(3674), other = at(3570)
  assert.ok(semi.semiS && semi.v.pgp > 0 && semi.v.REF === semi.v.pgp && semi.v.REF !== semi.v.AZ)
  assert.ok(!other.semiS && other.v.REF === other.v.AZ)
  assert.ok(semi.v.ri > 0 && semi.v.mrm > 0, 'the new single-stock models value the synthetic company')
})

// POST-HOC 2026-12-01 (the independent code review of that day, finding 6): ownEV, like models.js ownMedian, read a
// fiscal year by its label (`y <= calendar year - 1`), so a month could use a year that had not ended or been filed yet.
import { ownEV } from '../scripts/backtest/valuation-bt.js'
import { ownMedian } from '../scripts/site/models.js'

test('POST-HOC 2026-12-01: own-history medians (ownEV, ownMedian) read no fiscal year before its end plus 3 months', () => {
  // years labelled as ORCL's are (the "2018" year ends 31 May 2019), with a later year kept as the newest row so that
  // today's month (which reads the newest filed year) is never the one changed. Each year's multiple is above the
  // years' before it and the change (x 9 the figure) puts it below them, so a single month that reads it moves the median.
  const hist = Array.from({ length: 9 }, (_, k) => { const y = 2015 + k; return { y, end: `${y + 1}-05-31`, shares: 1e9, gp: (20 - k) * 1e9, ebit: (12 - k) * 1e9, cfo: (12 - k) * 1e9, debt: 1e9 } })
  const px = { t: [], c: [] }
  for (let i = 0; i < 132; i += 1) { px.t.push(Date.UTC(2015, i, 1) / 1000); px.c.push(40 + ((i * 7) % 23)) }
  const month = (ms) => { const d = new Date(ms); return d.getUTCFullYear() * 12 + d.getUTCMonth() }
  const nows = Array.from({ length: 84 }, (_, i) => Date.UTC(2018, i + 1, 0)) // month ends, 2018-01 to 2024-12
  const upTo = (now) => { const n = px.t.filter((t) => t * 1000 <= now).length; return { t: px.t.slice(0, n), c: px.c.slice(0, n) } } // stockAt's closes to the date
  const all = (h) => nows.map((now) => { const s = { px: upTo(now), hist: h }; return [ownEV(s, (r) => r.gp, now), ownEV(s, (r) => r.ebit, now), ownMedian(s, (r) => r.cfo, now)] })
  const base = all(hist)
  let later = 0
  for (let k = 0; k < hist.length - 1; k += 1) {
    const h = hist.map((r, j) => (j === k ? { ...r, gp: r.gp * 9, ebit: r.ebit * 9, cfo: r.cfo * 9 } : r)), got = all(h)
    const from = month(Date.parse(hist[k].end)) + 3
    nows.forEach((now, i) => {
      if (month(now) < from) assert.deepEqual(got[i], base[i], `year ${hist[k].y} changed ${new Date(now).toISOString().slice(0, 7)}`)
      else if (JSON.stringify(got[i]) !== JSON.stringify(base[i])) later += 1
    })
  }
  assert.ok(later > 50, 'a changed year does move the later months')
})
