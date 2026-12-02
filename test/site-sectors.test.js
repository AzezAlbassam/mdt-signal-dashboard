// The Sectors page (scripts/site/sectors.js, rules R1-R7), on synthetic stocks with hand-worked numbers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupKey, ruleCode, peMatch, sectorsPanel, sicOf, MIN } from '../scripts/site/sectors.js'

test('R1 groups: the backtest\'s SIC groups, PIPE for a company before profits, none without a SIC or outside the US', () => {
  assert.equal(groupKey({ market: 'us', vf: { sic: 7372 } }, '-'), 'SW')
  assert.equal(groupKey({ market: 'us', vf: { sic: 3674 } }, 'S'), 'SEMI')
  assert.equal(groupKey({ market: 'us', sector: { sic: 2836 } }, 'B'), 'PIPE') // rule B: PIPE, whatever its SIC
  assert.equal(groupKey({ market: 'us', sic: 2836 }, '-'), 'PHARMA') // a profitable drug maker stays in its SIC group
  assert.equal(groupKey({ market: 'us', sic: 9999 }, '-'), 'OTHER')
  assert.equal(groupKey({ market: 'us' }, '-'), null)
  assert.equal(groupKey({ market: 'sa', sic: 7372 }, '-'), null)
  assert.equal(sicOf({ vf: { sic: 6021 }, sector: { sic: 1311 }, sic: 3674 }), 6021) // the statements' SIC first
})

test('R5 rule codes: Mp apart from E, P and T, F only without another rule', () => {
  assert.equal(ruleCode({ sector: { rule: 'Mp' } }, 'E'), 'Mp')
  assert.equal(ruleCode({ sector: { rule: 'E' } }, 'E'), 'E')
  assert.equal(ruleCode({}, 'ai'), 'P'); assert.equal(ruleCode({}, 'treasury'), 'T')
  assert.equal(ruleCode({ fair: { profile: 'Financial' } }, undefined), 'F')
  assert.equal(ruleCode({ fair: { profile: 'Financial' } }, 'L'), 'L')
  assert.equal(ruleCode({ fair: { profile: 'Growth / tech' } }, undefined), '-')
})

const PE = { asOf: '2026-10', first: '2011-05', stocks: 9, groups: [
  { kind: 'sector', key: 'Electronic Technology', pe: [20, 25], p10: 12, p50: 18, p90: 26, rank: 0.8 },
  { kind: 'sector', key: 'Finance', pe: [9, 11], p10: 8, p50: 12, p90: 16, rank: 0.3 },
  { kind: 'industry', key: 'Semiconductors', pe: [30, 22], p10: 15, p50: 24, p90: 35, rank: 0.25 },
] }

test('R4 P/E match: the industry holding half or more first, then the sector, else the reason', () => {
  const semi = [{ tvi: 'Semiconductors', tvs: 'Electronic Technology' }, { tvi: 'Semiconductors', tvs: 'Electronic Technology' }, { tvi: 'Electronic Components', tvs: 'Electronic Technology' }, { tvi: 'Other', tvs: 'Producer Manufacturing' }]
  assert.deepEqual(peMatch(semi, PE), { kind: 'industry', key: 'Semiconductors', held: 2, of: 4, now: 22, rank: 0.25, p10: 15, p50: 24, p90: 35 })
  const hw = [{ tvi: 'Semiconductors', tvs: 'Electronic Technology' }, { tvi: 'Computers', tvs: 'Electronic Technology' }, { tvi: 'Telecom Equipment', tvs: 'Electronic Technology' }]
  assert.equal(peMatch(hw, PE).key, 'Electronic Technology') // one of three in the industry: the sector, which holds all three
  const mix = [{ tvs: 'Finance' }, { tvs: 'Utilities' }, { tvs: 'Retail Trade' }]
  assert.match(peMatch(mix, PE).none, /^No TradingView sector holds half of its stocks \(the largest, \w[\w ]*, holds 1 of 3\)/)
  assert.match(peMatch(mix, null).none, /not saved/)
})

// 12 US stocks and 2 Saudi: SW 6 ranked (one above), SEMI 2 ranked (under MIN), PIPE 2 (no value), FIN 1, one US with no SIC
const row = (gp, d, more = {}) => ({ m: 'us', gp, d, rk: '-', tvs: null, tvi: null, kind: null, vv: false, ...more })
const ROWS = [
  ...[-0.5, -0.4, -0.3, -0.2, -0.1, 0.2].map((d) => row('SW', d, { tvs: 'Technology Services', kind: 'tech', vv: true })),
  row('SEMI', -0.6, { rk: 'S', tvi: 'Semiconductors', tvs: 'Electronic Technology' }), row('SEMI', 0.1, { rk: 'S', tvi: 'Semiconductors', tvs: 'Electronic Technology' }),
  row('PIPE', null, { rk: 'B' }), row('PIPE', null, { rk: 'D' }),
  row('FIN', 0.3, { rk: 'F', tvs: 'Finance', kind: 'bank' }),
  row(null, -0.9), { m: 'sa', gp: null, d: -0.2 }, { m: 'sa', gp: null, d: null },
]
const RRG = { week: '2026-11-23', funds: [{ k: 'XLK', q: 'lagging', weeks: 7 }, { k: 'XLF', q: 'leading', weeks: 4 }] }

test('the panel: counts, the middle stock from 5 ranked up, funds, rules, the view and the titles', () => {
  assert.equal(MIN, 5)
  const p = sectorsPanel(ROWS, { rrg: RRG, pe: PE })
  assert.deepEqual(p.groups.map((g) => g.k), ['SW', 'SEMI', 'FIN', 'PIPE']) // the backtest's order, empty groups left out
  const [sw, semi, fin, pipe] = p.groups
  assert.deepEqual([sw.n, sw.ranked, sw.below, sw.above, sw.med], [6, 6, 5, 1, -0.25]) // median of -0.5 … 0.2: (-0.3 - 0.2) / 2
  assert.deepEqual([semi.n, semi.ranked, semi.med], [2, 2, null]); assert.match(semi.medWhy, /^Only 2 of its stocks have a ranked Aziz Value, under the 5/)
  assert.equal(pipe.med, null); assert.match(pipe.medWhy, /no Aziz Value by rule/)
  assert.deepEqual(pipe.rules, [['B', 1], ['D', 1]])
  assert.deepEqual(sw.funds, [{ k: 'XLK', name: 'Technology', q: 'lagging', weeks: 7 }])
  assert.deepEqual(fin.funds.map((f) => [f.k, f.q]), [['XLF', 'leading'], ['XLRE', null]]) // XLRE not in the graph: no quadrant
  assert.deepEqual(pipe.funds, [])
  assert.equal(semi.pe.key, 'Semiconductors'); assert.equal(fin.pe.key, 'Finance'); assert.equal(sw.pe.none, 'Its TradingView sector, Technology Services (6 of its 6 stocks), has no P/E series on the stocks page')
  assert.deepEqual(sw.view.kinds, [['P/E and EV/EBITDA; DCF for one without earnings', 6]]); assert.equal(sw.view.valued, 6)
  assert.match(sw.view.test, /^In the 2010–2025 test this method landed closer to the price a year later than Aziz Value in software and IT services/)
  assert.match(pipe.view.test, /too few companies to be decided/)
  assert.deepEqual([p.n, p.us, p.out.sa, p.out.nosic, p.ruled, p.all.ranked], [11, 12, 2, 1, 5, 9])
  assert.equal(p.all.med, -0.2) // the 9 ranked grouped stocks: -0.6 … 0.3, the fifth is -0.2
  assert.deepEqual(p.titles, {
    value: 'Software and IT services is the cheapest sector against Aziz Value: its middle stock is priced 25% below',
    history: 'Semiconductors and electronic components is the cheapest sector against its own history: its P/E of 22 is lower than in 75% of its months',
    groups: 'Software and IT services holds the most of the list: 6 of the 11 grouped US stocks',
    rules: '5 of the 11 grouped US stocks are valued under a sector rule; the rest by today\'s method',
  })
})

test('the titles\' neutral branches: no sector below value, every P/E above its middle, too few ranked', () => {
  const up = sectorsPanel([0.1, 0.2, 0.3, 0.4, 0.5].map((d) => row('FIN', d, { tvs: 'Finance' })), { pe: { ...PE, groups: [{ ...PE.groups[1], rank: 0.7 }] } })
  assert.equal(up.titles.value, "No sector's middle stock is priced below its Aziz Value; financials and real estate is closest, at 30% above")
  assert.equal(up.titles.history, "Every sector's P/E is above the middle of its own history; financials and real estate is lowest, higher than in 70% of its months")
  const few = sectorsPanel([row('SW', -0.1)], {})
  assert.equal(few.titles.value, 'No sector has 5 stocks with a ranked Aziz Value yet')
  assert.equal(few.titles.history, "No sector's stocks match a sector P/E history")
  assert.match(few.groups[0].pe.none, /not saved/)
})
