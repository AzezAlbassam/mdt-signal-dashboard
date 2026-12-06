// Rule V (scripts/site/every.js, POST-HOC 2026-12-06): a value for every listed stock. Hand-worked values.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { azizValue } from '../scripts/site/aziz.js'
import { everyValue, farCheck } from '../scripts/site/every.js'
import { buildSnapshot } from '../scripts/site/snapshot.js'

const stock = (over = {}) => ({ sym: 'NASDAQ:AAA', fav: false, market: 'us', quoteAt: Date.UTC(2026, 10, 27), hasFin: true, noFin: false, months: 60, peNow: 20,
  q: { description: 'Aaa Inc', industry: 'Widgets', close: 100, currency: 'USD', price_book_fq: 5, return_on_equity: 30, net_debt_fq: -1e9, net_income_ttm: 5e9, total_revenue_ttm: 2e10, earnings_per_share_diluted_ttm: 5, market_cap_basic: 1e11, price_sales_current: 5 },
  in: { eps: 5, rev: 2e10, ebitda: 8e9, fcf: 4e9, epsNorm: 4, g: 0.2 }, years: [],
  fair: { profile: 'Growth / tech', blend: 118, capped: [], reit: false, values: { pe: 120, pen: 110, peg: 100, dcf: 130, graham: 30, ev: 125, ps: 115, pb: null, pbj: null, cash: 4 } }, ...over })
const co = (k, over = {}) => stock({ sym: `NASDAQ:${k}`, ...over, q: { ...stock().q, description: `${k} Inc`, ...over.q } })
const peers = { Widgets: { pe: 4, ps: 0.5, nPe: 9, nPs: 9 } }

test('V1: a value within 3 times the price is not checked; a far one is ranked only when the share counts agree and an industry model agrees', () => {
  assert.equal(farCheck(stock(), 250), null)
  // 1e11 / 100 = 1,000M shares in its market value; 5e9 / 5 = 1,000M in its statements; industry P/E 4 x EPS 5 = $20 < 100/3
  const ok = farCheck(stock(), 25, [{ k: 'peerPE', v: 20 }, { k: 'peerPS', v: 50 }])
  assert.equal(ok.rank, true); assert.match(ok.line, /4\.0 times under the price\. Checked: its share counts agree \(1000\.0M and 1000\.0M\), and its industry's P\/E gives \$20\.00, also under a third/)
  // a 2-for-1 split the statements missed: 2,000M shares in the market value against 1,000M
  const split = farCheck(stock({ q: { ...stock().q, market_cap_basic: 2e11 } }), 25, [{ k: 'peerPE', v: 20 }])
  assert.equal(split.rank, false); assert.match(split.line, /share counts disagree: 2000\.0M in its market value against 1000\.0M in its statements \(100% apart\)/)
  const noEps = farCheck(stock({ q: { ...stock().q, earnings_per_share_diluted_ttm: null } }), 25, [{ k: 'peerPE', v: 20 }])
  assert.equal(noEps.rank, false); assert.match(noEps.line, /cannot be checked \(no profit per share to divide by\)/)
  // the industry, which reads no price history, says $60 and $80: within 3 times, so the gap may be the history's
  const hist = farCheck(stock(), 25, [{ k: 'peerPE', v: 60 }, { k: 'peerPS', v: 80 }])
  assert.equal(hist.rank, false); assert.match(hist.line, /give \$60\.00 \(P\/E\) and \$80\.00 \(P\/S\), within 3 times the price/)
  assert.equal(farCheck(stock(), 25, [], 'L'), null) // rule L is not ranked anyway
})

test('V2: rule S with no gross-profit value takes the general method, and says so', () => {
  const s = stock({ sector: { rule: 'S' } })
  const a = azizValue(s, peers)
  assert.equal(a.az, null) // pgp needs a price history this fixture lacks
  const v = everyValue(s, a, peers)
  const g = azizValue({ ...s, sector: null }, peers)
  assert.ok(g.az > 0); assert.equal(v.az, g.az); assert.equal(v.profile, 'S'); assert.equal(v.fb.k, 'V2')
  assert.match(v.fb.line, /^Valued by the general method: rule S values a semiconductor maker on gross profit against its own history, which has no value for it \(/)
})

test('V3: a drug developer with sales is valued on its sales models alone; with no sales it says why', () => {
  const s = stock({ sector: { rule: 'B' } })
  const a = azizValue(s, peers)
  assert.equal(a.az, null); assert.equal(a.profile, 'B')
  const v = everyValue(s, a, peers)
  // P/S against its own history $115 (Sales); its industry's P/S 0.5 x sales a share $20 = $10 (Its industry): (115 + 10) / 2
  assert.equal(v.az, 62.5); assert.equal(v.used, 2); assert.deepEqual(v.families.map((f) => f.k), ['sales', 'peers'])
  assert.ok(v.models.filter((m) => m.used).every((m) => ['ps', 'peerPS'].includes(m.k)))
  assert.ok(v.models.find((m) => m.k === 'pe').used === false)
  assert.match(v.fb.line, /^Valued on its sales alone: its drug pipeline is not priced by its filings \(rule B\)/)
  const none = everyValue({ ...s, q: { ...s.q, total_revenue_ttm: null } }, a, peers)
  assert.equal(none.az, null); assert.match(none.note, /^Valued on its pipeline, which its filings do not price\. It has no sales either, so nothing here can value it/)
  // AI infrastructure (rule P): the same, its contracts not counted
  const ai = everyValue(s, { ...a, profile: 'ai', note: 'Valued on its contracts, not its past' }, peers)
  assert.equal(ai.az, 62.5); assert.match(ai.fb.line, /its contracts is not priced by its filings \(rule P\)/)
})

test('V4: rule L with no peer list takes its industry P/S, on the latest quarter x 4 when 12 months do not add up', () => {
  const s = { sym: 'NASDAQ:NEWCO', market: 'us', q: { close: 10, description: 'Newco', industry: 'Widgets', market_cap_basic: 1e9 }, hasFin: false, noFin: true, fair: null, hist: [],
    sector: { rule: 'L', young: true, why: 'No hand-read list of listed peers exists for it yet' }, sec: { young: { q: [{ q: 'Q2 2026', end: '2026-06-30', rev: 10e6 }, { q: 'Q3 2026', end: '2026-09-30', rev: 20e6 }] } } }
  const a = azizValue(s, peers)
  assert.equal(a.az, null)
  const v = everyValue(s, a, peers)
  // 20M x 4 = 80M a year x P/S 0.5 = 40M over 100M shares (1e9 / 10) = $0.40
  assert.ok(Math.abs(v.az - 0.4) < 1e-12); assert.equal(v.fb.k, 'V4'); assert.match(v.fb.line, /median P\/S \(0\.50×\) on its latest quarter's sales × 4 \(Q3 2026, ended 2026-09-30/)
  const snap = buildSnapshot({ stocks: [s, co('P1'), co('P2'), co('P3'), co('P4'), co('P5')] }, Date.UTC(2026, 11, 1)) // five peers: the industry's median P/S is 5
  const o = snap.stocks.find((x) => x.s === 'NEWCO')
  assert.equal(o.pr, 'L'); assert.equal(o.sus, true); assert.equal(o.fb[0].k, 'V4')
})

test('the snapshot ranks a far value that passes V1 and carries the sentence', () => {
  const far = co('FAR', { q: { close: 400, market_cap_basic: 4e11 } }) // 1,000M shares both ways
  const snap = buildSnapshot({ stocks: [far, co('P1'), co('P2'), co('P3'), co('P4')] }, Date.UTC(2026, 11, 1))
  const o = snap.stocks.find((x) => x.s === 'FAR')
  // its models near $117 against $400: 3.4 times under; its industry's P/E (20, the five's median) x EPS 5 = $100, under 400/3
  assert.equal(o.sus, false); assert.equal(o.note, null); assert.equal(o.fb[0].k, 'V1'); assert.match(o.fb[0].line, /P\/E gives \$100\.00, also under a third of the price\. So the models and the market disagree this much; it is ranked \(rule V1\)$/)
})

test('the valuation chart names its highest and lowest month, and a trough month as such (zones.js hiLo, POST-HOC 2026-12-06)', async () => {
  const { hiLo } = await import('../scripts/site/zones.js')
  // figures (close / multiple): 10, 10, 2 (a trough: under half the median 10), 10, 12; the trough month has the highest P/E
  const pts = [['2024-01', 10], ['2024-02', 12], ['2024-03', 60], ['2024-04', 8], ['2024-05', 9]], closes = [100, 120, 120, 80, 108]
  assert.deepEqual(hiLo(pts, closes), { hi: { m: 60, at: '2024-03', trough: true }, lo: { m: 8, at: '2024-04', trough: false } })
})
