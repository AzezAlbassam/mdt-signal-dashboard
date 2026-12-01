// Rule L (scripts/site/young.js): synthetic companies only (the repository is public).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fiscalYears, youngFacts, quartersOf, ttmOf, lossOnQuarters, peerRow, multiples, youngValue, youngRow, MIN_PEERS } from '../scripts/site/young.js'

const cell = (value, end, extra = {}) => ({ value, end, form: '10-Q', accn: `acc-${end}`, filed: '2026-10-20', ...extra })
const sec = (labels, ends, rev, fin = [], notes = []) => ({ fin: { labels: fin }, notes, fq: { labels, ends, series: { revenue: rev.map((v, i) => cell(v, ends[i])), net_income: rev.map((v, i) => cell(v == null ? null : -v / 10, ends[i])), cfo: rev.map((v, i) => cell(v == null ? null : -v / 20, ends[i])) } } })

test('L0: the comparative prior year of a first 10-K counts; two years leave the rule', () => {
  assert.deepEqual(fiscalYears(sec([], [], [])), { own: 0, before: 0, n: 0 })
  assert.equal(fiscalYears(sec([], [], [], ['2025'], ['2 fiscal year(s) ending before its first 10-K (for the year ended 2025-12-31) left out'])).n, 2)
  assert.equal(fiscalYears(sec([], [], [], ['2025'])).n, 1)
  assert.equal(youngFacts(sec([], [], [], ['2025'], ['1 fiscal year(s) ending before its first 10-K (for the year ended 2025-12-31) left out'])), null)
  const y = youngFacts(sec(['Q2 2026', 'Q3 2026'], ['2026-06-30', '2026-09-30'], [10, 20]))
  assert.equal(y.fy, 0)
  assert.deepEqual(y.q.map((x) => [x.q, x.rev, x.ni, x.cfo]), [['Q2 2026', 10, -1, -0.5], ['Q3 2026', 20, -2, -1]])
  assert.match(y.q[1].src, /^10-Q acc-2026-09-30 \(filed 2026-10-20\)$/)
})

test('L1: hand quarters fill the gaps, the SEC wins, four consecutive quarters make the last 12 months', () => {
  const young = youngFacts(sec(['Q2 2025', 'Q3 2025', 'Q2 2026', 'Q3 2026'], ['2025-06-30', '2025-09-30', '2026-06-30', '2026-09-30'], [40, 55, 78, 145]))
  const hand = { quarters: [{ q: 'Q4 2025', end: '2025-12-31', rev: 49, src: 'prospectus p. F-6 less 10-Q p. 5' }, { q: 'Q1 2026', end: '2026-03-31', rev: 47, src: 'prospectus p. F-65' }, { q: 'Q3 2026', end: '2026-09-30', rev: 999, src: 'never used' }] }
  const qs = quartersOf(young, hand)
  assert.deepEqual(qs.map((x) => [x.q, x.rev, x.from]), [['Q2 2025', 40, 'sec'], ['Q3 2025', 55, 'sec'], ['Q4 2025', 49, 'hand'], ['Q1 2026', 47, 'hand'], ['Q2 2026', 78, 'sec'], ['Q3 2026', 145, 'sec']])
  assert.equal(ttmOf(qs).v, 49 + 47 + 78 + 145)
  assert.match(ttmOf(qs.filter((x) => x.q !== 'Q1 2026')).why, /not consecutive/)
  assert.match(ttmOf(qs.slice(-2)).why, /only 2 quarters/)
  assert.deepEqual(lossOnQuarters(quartersOf(young, null)), { in: true, ni: -31.8, cfo: -15.9, n: 4 })
  assert.equal(lossOnQuarters([{ ni: -1, cfo: 2 }]).in, false)
})

test('L3: a peer is EV over its sales; over 100 or missing parts are left out, with the reason', () => {
  const s = (q) => ({ quoteAt: 1, q: { market_cap_basic: 1000, total_revenue_ttm: 100, revenue_forecast_next_fy: 125, ...q } })
  assert.deepEqual(peerRow({ sym: 'X:AAA', why: 'w' }, s({}), { cash: 200, debt: 300, how: 'SEC' }), { sym: 'X:AAA', why: 'w', at: 1, ev: 1100, bal: 'SEC', evs: 11, fevs: 8.8 })
  const q = peerRow({ sym: 'X:BBB', why: 'w' }, s({ cash_n_short_term_invest_fq: 100, total_debt_fq: 0 }), null)
  assert.equal(q.evs, 9); assert.equal(q.bal, "the data source's latest quarter")
  const hi = peerRow({ sym: 'X:CCC', why: 'w' }, s({ total_revenue_ttm: 5 }), { cash: 0, debt: 0 })
  assert.equal(hi.evs, null); assert.equal(hi.evsOut, 200)
  assert.equal(peerRow({ sym: 'X:DDD', why: 'w' }, null, null).none, 'no saved quote')
  assert.equal(peerRow({ sym: 'X:EEE', why: 'w' }, s({ market_cap_basic: null }), { cash: 0, debt: 0 }).none, 'no saved market value')
})

test('L2/L3: medians per group, weighted by segment sales; fewer than 5 peers -> no leg', () => {
  const rows = (v) => v.map((x, i) => ({ sym: `X:P${i}`, evs: x, fevs: x / 2 }))
  const m = multiples([{ k: 'a', name: 'A', wT: 0.25, wF: 0.5, rows: rows([1, 2, 3, 4, 5]) }, { k: 'b', name: 'B', wT: 0.75, wF: 0.5, rows: rows([10, 20, 30, 40, 50, 60]) }])
  assert.equal(m.groups[0].medT, 3); assert.equal(m.groups[1].medT, 35)
  assert.equal(m.mT, 0.25 * 3 + 0.75 * 35); assert.equal(m.mF, 0.5 * 1.5 + 0.5 * 17.5)
  const few = multiples([{ k: 'a', name: 'A', wT: 1, wF: 1, rows: rows([1, 2, 3, 4]) }])
  assert.equal(few.mT, null); assert.match(few.whyT, new RegExp(`too few listed peers.*A 4 \\(${MIN_PEERS} are needed\\)`))
})

test('L4/L5/L7: two legs, their mean, and the sales the price needs', () => {
  const r = { mT: 5, mF: 4, ttm: { v: 100 }, last: { rev: 40 }, cash: { v: 50 }, debt: { v: 30 }, shares: { v: 10 } }
  const v = youngValue(r, 120)
  assert.deepEqual(v.legs.map((x) => x.v), [(5 * 100 + 20) / 10, (4 * 160 + 20) / 10])
  assert.equal(v.v, (52 + 66) / 2)
  assert.equal(v.cap, 1200); assert.equal(v.ev, 1180); assert.equal(v.needs, 236); assert.equal(v.ratio, 2.36)
  const one = youngValue({ ...r, mF: null, whyF: 'too few listed peers' }, 120)
  assert.equal(one.v, 52); assert.equal(one.legs[1].why, 'too few listed peers')
  assert.match(youngValue({ ...r, mT: null, mF: null, whyT: 'a', whyF: 'b' }, 120).why, /^No leg of rule L has a value: a; b$/)
  assert.equal(youngValue({ ...r, debt: { v: 10000 } }, 120).v, null)
  assert.equal(youngValue({ why: 'No hand-read list' }, 120).why, 'No hand-read list')
})

test('youngRow: no hand list, a financial company, and a full row with segments', () => {
  const young = youngFacts(sec(['Q4 2025', 'Q1 2026', 'Q2 2026', 'Q3 2026'], ['2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30'], [10, 20, 30, 40]))
  assert.match(youngRow({ s: {}, young, hand: null, sic: 7372 }).why, /No hand-read list of listed peers/)
  assert.match(youngRow({ s: {}, young, hand: { peers: {} }, sic: 6022 }).why, /P\/B/)
  const peersOf = (list) => list.map((p) => ({ sym: p.sym, why: p.why, evs: p.m, fevs: p.m }))
  const P = (m) => Array.from({ length: 5 }, (_, i) => ({ sym: `X:P${i}`, why: 'w', m }))
  const hand = { listed: '2026-06-01', segments: [{ k: 'a', name: 'A', ttm: 75, q: 30 }, { k: 'b', name: 'B', ttm: 25, q: 10 }], peers: { a: P(2), b: P(6) } }
  const r = youngRow({ s: {}, young, hand, sic: 7370, peersOf, bal: { cash: { v: 5 }, debt: { v: 0 } }, shares: { v: 1 } })
  assert.equal(r.ttm.v, 100); assert.equal(r.last.rev, 40)
  assert.equal(r.mT, 0.75 * 2 + 0.25 * 6); assert.equal(r.mF, 0.75 * 2 + 0.25 * 6)
  assert.equal(youngValue(r, 10).v, (300 + 5 + 480 + 5) / 2)
})

test('aziz.js and snapshot.js: an L stock has an early valuation, shown and not ranked; a young pipeline stock gets that rule', async () => {
  const { azizValue } = await import('../scripts/site/aziz.js')
  const { buildSnapshot, bucketOf } = await import('../scripts/site/snapshot.js')
  const { L_NOTE, L_WHY } = await import('../scripts/site/young.js')
  const row = { rule: 'L', young: true, mT: 5, mF: 4, ttm: { v: 100e6 }, last: { rev: 40e6 }, cash: { v: 50e6 }, debt: { v: 30e6 }, shares: { v: 10e6 }, groups: [] }
  const s = { sym: 'NASDAQ:NEWCO', market: 'us', q: { close: 120, description: 'Newco' }, hasFin: false, noFin: true, fair: null, hist: [], sector: row }
  const a = azizValue(s)
  assert.equal(a.profile, 'L'); assert.equal(a.az, (52 + 66) / 2); assert.equal(a.used, 2)
  assert.deepEqual(a.models.slice(0, 2).map((m) => [m.k, m.fam, m.used]), [['lt', 'peers', true], ['lf', 'peers', true]])
  assert.ok(a.models.slice(2).every((m) => !m.used && m.why === L_WHY))
  const none = azizValue({ ...s, sector: { ...row, why: 'No hand-read list of listed peers exists for it yet' } })
  assert.equal(none.az, null); assert.match(none.note, /No hand-read list/); assert.match(none.models[0].why, /No hand-read list/)
  const bio = azizValue({ ...s, sym: 'NASDAQ:NEWBIO', sector: { rule: 'B', young: true } })
  assert.equal(bio.profile, 'B'); assert.match(bio.models[0].why, /listed recently/)
  const snap = buildSnapshot({ stocks: [s, { ...s, sym: 'NASDAQ:NOPEER', sector: { ...row, why: 'No hand-read list of listed peers exists for it yet' } }] }, Date.UTC(2026, 11, 1))
  const o = snap.stocks.find((x) => x.s === 'NEWCO'), d = snap.details[bucketOf(o.sym)][o.sym]
  assert.deepEqual([o.pr, o.az, o.sus, o.note], ['L', 59, true, L_NOTE])
  assert.equal(d.ly.ratio, 2.36); assert.equal(d.ly.legs.length, 2)
  const n = snap.stocks.find((x) => x.s === 'NOPEER')
  assert.deepEqual([n.pr, n.az, n.sus], ['L', null, false]); assert.match(n.note, /No hand-read list/)
})

test("L0's pipeline arm: the rule a company on B, D, N or M's lists takes inside L", async () => {
  const { pipelineOf } = await import('../scripts/site/sector.js')
  assert.deepEqual([2834, 3721, 3690, 1000, 7370, 3674].map((c) => pipelineOf(c, 'X')), ['B', 'D', 'N', 'M', null, null])
  assert.equal(pipelineOf(7372, 'QQ', { quantum: { QQ: {} } }), 'D')
  assert.equal(pipelineOf(3674, 'SS', { solar: { SS: {} } }), 'N')
})
