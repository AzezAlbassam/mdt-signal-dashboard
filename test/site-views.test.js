// Plan D4: the views beside Aziz Value (scripts/site/views.js), on synthetic stocks with hand-worked numbers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { viewFacts, talkView, secondView, views, talkTestLine, secondTestLine, SECOND, WITHDRAWN } from '../scripts/site/views.js'
import { throughCycle } from '../scripts/site/sector.js'
import { buildSnapshot, bucketOf } from '../scripts/site/snapshot.js'

const NOW = Date.UTC(2026, 10, 28)
const YEARS = [2019, 2020, 2021, 2022, 2023, 2024, 2025]
const near = (a, b, tol = 1e-5) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} is not ${b}`) // the snapshot keeps 6 significant digits
const f10 = (v, tag, more = {}) => ({ v, form: '10-Q', end: '2026-09-30', filed: '2026-11-05', tag, ...more })
/** A computed stock as compute.cjs writes it: seven fiscal years, 60 monthly closes at `close`, its models' values. */
function stock({ sym = 'NYSE:TST', close = 100, values = { pe: 120, ev: 80, dcf: 90 }, profile = 'Value', hist = {}, vf = null, sector = null, q = {} } = {}) {
  return { sym, market: 'us', fav: false, quoteAt: NOW, hasFin: true, noFin: false, months: 60, peNow: 15, score: 5, statements: 'sec', sector, vf,
    q: { description: 'Test Corp', close, currency: 'USD', industry: 'Testing', total_shares_outstanding: 1e8, earnings_per_share_diluted_ttm: 5, net_income_ttm: 5e8, total_revenue_ttm: 4e9, net_debt_fq: 1e8, market_cap_basic: close * 1e8, ...q },
    hist: YEARS.map((y) => ({ y, rev: 4e9, ni: 4e8, eps: 4, fcf: 3e8, shares: 1e8, gp: 1e9, ...hist })),
    px: { t: Array.from({ length: 60 }, (_, k) => Date.UTC(2021, 10 + k, 1) / 1000), c: Array(60).fill(close) },
    in: { eps: 5, rev: 4e9, ebitda: 8e8, fcf: 3e8, epsNorm: 4, g: 0.05, shares: 1e8 }, years: [],
    fair: { profile, blend: close, capped: [], reit: false, values } }
}
const vfOf = (sic, more = {}) => ({ sic, cik: '1', years: Object.fromEntries(YEARS.map((y) => [y, { end: `${y}-12-31`, ni: null, da: null, dps: null, debt: { v: 5e8, form: '10-K', end: `${y}-12-31`, filed: `${y + 1}-02-20`, tag: 'LongTermDebt' }, gp: null }])),
  nic: f10(2e8, 'NetIncomeLoss', { how: 'the four quarters to 30 Sep 2026' }), dps: null, gp: null, eq: f10(1.5e9, 'StockholdersEquity'), debt: f10(5e8, 'LongTermDebt'), cf: null, cfRead: true, ...more })
const units = (tag, rows) => ({ [tag]: { units: { USD: rows } } })

test('a bank: the mean of P/E and the justified price to tangible book, every input with its filing', () => {
  const cf = { facts: { 'us-gaap': units('Goodwill', [{ end: '2026-09-30', val: 3e8, filed: '2026-11-05', form: '10-Q', accn: 'g' }]) } }
  const t = talkView(stock({ profile: 'Financial', vf: vfOf(6021, { cf }) }), {}, NOW)
  // tangible book 1.5B - 0.3B = 1.2B, $12 a share; ROTE 0.2 / 1.2 = 16.7%; multiple (0.1667 - 0.025) / 0.065 = 2.179
  const ptbv = 12 * ((2e8 / 1.2e9 - 0.025) / 0.065)
  assert.equal(t.kind, 'bank')
  near(t.m[1].v, ptbv)
  near(t.v, (120 + ptbv) / 2)
  assert.ok(t.m.every((m) => m.used))
  assert.deepEqual(t.m[1].in.find((x) => x[0] === 'less goodwill'), ['less goodwill', '$300.0M', 'Form 10-Q for the period ended 30 Sep 2026, filed 5 Nov 2026 (Goodwill)'])
  assert.match(t.na[0][1], /^not available: the consensus saved is for the fiscal year in progress only/)
  assert.match(t.test, /financials and real estate \(a typical miss of 55% against 52%\)\. The talk's methods passed the test in no sector\.$/)
  // without the company facts, goodwill is unknown: no value, and the reason, never goodwill counted as 0
  const no = talkView(stock({ profile: 'Financial', vf: vfOf(6021, { cf: null }) }), {}, NOW)
  assert.equal(no.m[1].v, null)
  assert.match(no.m[1].why, /not in the saved cache/)
  near(no.v, 120)
})

test('a property trust: price to FFO against its own history; AFFO not available', () => {
  const gains = YEARS.map((y) => ({ start: `${y}-01-01`, end: `${y}-12-31`, val: 1e7, filed: `${y + 1}-02-20`, form: '10-K' }))
  const vf = vfOf(6798, { cf: { facts: { 'us-gaap': units('GainsLossesOnSalesOfInvestmentRealEstate', gains) } } })
  for (const y of YEARS) vf.years[y].da = { v: 5e7, form: '10-K', end: `${y}-12-31`, filed: `${y + 1}-02-20`, tag: 'DepreciationDepletionAndAmortization' }
  // FFO = 100M + 50M - 10M = 140M, $1.40 a share every year at a $28 price: 20 times, so the value is $28
  const t = talkView(stock({ close: 28, hist: { ni: 1e8 }, vf }), {}, NOW)
  assert.equal(t.kind, 'reit')
  near(t.v, 28)
  assert.ok(t.m[0].in.some((x) => x[0] === 'FFO a share' && x[1] === '$1.40'))
  assert.ok(t.m[0].in.some((x) => x[0] === 'Its usual price to FFO' && x[1] === '20.0×'))
  assert.deepEqual(t.na.map((x) => x[0]), ['AFFO (the talk: the most used for property trusts)'])
})

test('a utility: P/E and its dividend level against its own history', () => {
  const vf = vfOf(4911, { dps: { v: 2.2, how: 'the fiscal year ended 31 Dec 2025', form: '10-K', end: '2025-12-31', filed: '2026-02-20', tag: 'CommonStockDividendsPerShareDeclared' } })
  for (const y of YEARS) vf.years[y].dps = { v: 2, form: '10-K' }
  const t = talkView(stock({ close: 50, vf }), {}, NOW)
  // $50 over a $2 dividend: 25 times; today's $2.20 x 25 = $55
  near(t.m[1].v, 55)
  near(t.v, (120 + 55) / 2)
})

test('technology: P/E and EV/EBITDA, or the DCF without earnings; pharma names its pipeline as not available', () => {
  near(talkView(stock({ vf: vfOf(7372) }), {}, NOW).v, (120 + 80) / 2)
  const loss = talkView(stock({ vf: vfOf(7372), q: { earnings_per_share_diluted_ttm: -1 } }), {}, NOW)
  near(loss.v, 90)
  assert.deepEqual(loss.m.map((m) => m.n), ['Discounted cash flow'])
  const ph = talkView(stock({ vf: vfOf(2834) }), {}, NOW)
  assert.equal(ph.who, 'a pharma or biotech company (health care)')
  assert.ok(ph.na.some(([n, w]) => /drug pipeline/.test(n) && /^not available: the filings do not price a pipeline$/.test(w)))
  assert.match(talkTestLine('PHARMA'), /further from the price a year later than Aziz Value in pharma and biotech \(a typical miss of 56% against 42%\)/)
})

test('a company before profits (rule B) has no value, with the reason; a stock without SEC inputs says why', () => {
  const b = talkView(stock({ vf: vfOf(2836), sector: { rule: 'B' } }), {}, NOW)
  assert.equal(b.v, null)
  assert.match(b.why, /\(rule B\)/)
  assert.match(b.test, /too few companies to be decided/)
  assert.match(talkView(stock(), {}, NOW).none, /not on the SEC's 10-K\/10-Q data/)
  assert.match(talkView({ ...stock({ vf: vfOf(6021) }), market: 'sa' }, {}, NOW).none, /this market's stocks have none/)
  assert.equal(views({ ...stock({ vf: vfOf(6021) }), delist: { kind: 'acquired' } }, {}, NOW), null)
})

test('POST-HOC 2026-12-01: no second option in any group after the look-ahead fixes (addendum 2 rerun, §8.2)', () => {
  assert.deepEqual(SECOND, {})
  for (const sic of [3674, 3845, 7372]) assert.equal(secondView(stock({ vf: vfOf(sic) }), NOW), null, String(sic))
  assert.equal(views(stock({ vf: vfOf(3674) }), {}, NOW).x, undefined)
})

test('the withdrawn second options still compute: the 10-year margin for semiconductors, EV/gross profit for medical', () => {
  const chip = stock({ vf: vfOf(3674) }), x = secondView(chip, NOW, WITHDRAWN)
  assert.equal(x.k, 'nm')
  near(x.v, throughCycle(chip, NOW).nm.v)
  assert.match(x.test, /typical miss of 45% against 47% on the 2010–2023 dates, 101% against 95% on 2024–25/)
  // EV / gross profit each month: ($100 x 100M + $500M) / $1B = 10.5; today (10.5 x $1.2B - $500M) / 100M = $121
  const med = secondView(stock({ vf: vfOf(3845, { gp: f10(1.2e9, 'GrossProfit', { how: 'the four quarters to 30 Sep 2026' }) }) }), NOW, WITHDRAWN)
  assert.equal(med.k, 'evgp')
  near(med.v, 121)
  assert.equal(secondTestLine('MED', WITHDRAWN), 'In the test it landed about as close to the price a year later as Aziz Value: a typical miss of 50% against 53% on the 2010–2023 dates, 81% against 87% on 2024–25. A thin result: 22 companies, 13 test dates.')
  const noGp = secondView(stock({ vf: vfOf(3845) }), NOW, WITHDRAWN)
  assert.equal(noGp.v, null)
  assert.match(noGp.why, /No positive gross profit/)
  assert.equal(secondView(stock({ vf: vfOf(7372) }), NOW, WITHDRAWN), null)
})

test('viewFacts: the twelve months are the four quarters of the site window, a balance the newest of quarters and years', () => {
  const ends = ['2025-09-30', '2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30']
  const q = (vs) => vs.map((value, i) => ({ value, form: '10-Q', filed: `2026-0${i + 1}-15`, end: ends[i], tag: 'T' }))
  const sec = { sym: 'NYSE:TST', sic: '6021', cik: '1',
    fq: { labels: ['Q3 2025', 'Q4 2025', 'Q1 2026', 'Q2 2026', 'Q3 2026'], ends, series: { revenue: q([1, 1, 1, 1, 1]), net_income: q([5, 6, 7, 8, 9]), net_income_common: q([4, 5, 6, 7, 8]), total_equity: q([90, 91, 92, 93, 94]) } },
    fin: { labels: ['2024', '2025'], ends: ['2024-12-31', '2025-12-31'], series: { total_equity: [{ value: 80 }, { value: 85 }], dps: [{ value: 1 }, { value: 1.1, form: '10-K', filed: '2026-02-20', tag: 'D' }], da: [null, { value: 3, form: '10-K' }] } } }
  const vf = viewFacts(sec)
  assert.equal(vf.sic, 6021)
  assert.equal(vf.nic.v, 5 + 6 + 7 + 8)
  assert.match(vf.nic.how, /^the four quarters to 30 Sep 2026$/)
  assert.equal(vf.dps.v, 1.1) // no quarterly dividends: the latest fiscal year
  assert.equal(vf.eq.v, 94)
  assert.equal(vf.years['2025'].da.v, 3)
  assert.equal(vf.cfRead, false)
})

test('the snapshot carries the views in the details and leaves every Aziz Value and list row as it was', () => {
  const plain = [stock({ sym: 'NYSE:AAA', vf: null }), stock({ sym: 'NYSE:BBB', values: { pe: 90, ev: 110, dcf: 95 } })]
  const withVf = plain.map((s) => ({ ...s, vf: vfOf(7372) }))
  const a = buildSnapshot({ stocks: plain }, NOW), b = buildSnapshot({ stocks: withVf }, NOW)
  assert.deepEqual(b.stocks.map(({ gp, ...o }) => o), a.stocks) // gp: the Sectors page's group, read from the same SIC (2026-12-02)
  assert.deepEqual(b.stocks.map((o) => o.gp), ['SW', 'SW'])
  const d = b.details[bucketOf('NYSE:BBB')]['NYSE:BBB']
  near(d.vw.t.v, (90 + 110) / 2)
  assert.equal(d.vw.x, undefined)
  assert.match(a.details[bucketOf('NYSE:AAA')]['NYSE:AAA'].vw.t.none, /not on the SEC/)
})

// ---- the independent code review of 2026-12-01 (fix 1): each test below failed before its fix
test('review fix 1: the views count every share class (market value / close), not the one class in the quote', () => {
  // 100M shares in all (market value $10B at $100); the quote's count 50M is one class
  const cf = { facts: { 'us-gaap': units('Goodwill', [{ end: '2026-09-30', val: 3e8, filed: '2026-11-05', form: '10-Q', accn: 'g' }]) } }
  const t = talkView(stock({ profile: 'Financial', vf: vfOf(6021, { cf }), q: { total_shares_outstanding: 5e7 } }), {}, NOW)
  near(t.m[1].v, 12 * ((2e8 / 1.2e9 - 0.025) / 0.065)) // tangible book $1.2B over 100M shares: $12, as in the bank test above
  const med = secondView(stock({ vf: vfOf(3845, { gp: f10(1.2e9, 'GrossProfit', { how: 'the four quarters to 30 Sep 2026' }) }), q: { total_shares_outstanding: 5e7 } }), NOW, WITHDRAWN)
  near(med.v, 121) // as in the medical test above
  assert.deepEqual(med.in.find((x) => x[0] === 'Shares').slice(1), ['100.0M', 'the market value over the close'])
})
