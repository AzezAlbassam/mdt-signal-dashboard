// Rules B, D, N, E, M and F (scripts/site/sector.js, engine/fairvalue.js), each with numbers worked by hand. Fixtures are
// synthetic or household names.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lossTest, ruleOf, financialSic, throughCycle, cycleMonths, reserveValue, cashPanel, adoptionMiss, smFacts, smTotal, coverShares, NOTE, semiOf, SEMI_WHY } from '../scripts/site/sector.js'
import { profileOf } from '../engine/fairvalue.js'
import { azizValue } from '../scripts/site/aziz.js'
import { buildSnapshot, bucketOf } from '../scripts/site/snapshot.js'

const yrs = (nis) => nis.map((ni, i) => ({ y: 2026 - nis.length + i, ni, rev: 100, shares: 10 }))

test('the loss test (POST-HOC p1): no profitable year in the last 5 saved, a negative 12-month operating cash flow; the exit needs two profitable years', () => {
  assert.equal(lossTest(yrs([5, -1, -2, -3, -4, -5]), -5).in, true) // the profit is 6 years back: before profits
  assert.match(lossTest(yrs([5, -1, -2, -3, -4]), -5).why, /profitable in fiscal 2021, within its last 5 saved fiscal years/) // Boeing's or Moderna's case
  assert.match(lossTest(yrs([-1, -2]), 5).why, /operating cash flow over 12 months is not negative/)
  assert.equal(lossTest(yrs([-1]), -5).in, true) // one saved year, a loss: all its saved years
  assert.equal(lossTest(yrs([-1, -2, -3, -4, -5, 3]), 5).in, true) // its only profitable year after 5 without: still in
  assert.equal(lossTest(yrs([4, 5, -1, -2, -3, -4, -5, 3]), 5).in, false) // POST-HOC p2: Boeing's shape, profits before the losses
  assert.equal(lossTest(yrs([-1, -2, 3]), 5).in, true)
  assert.equal(lossTest(yrs([-1, 1, 2]), -5).in, false) // two profitable years: out
  assert.equal(lossTest(yrs([-1, -2, 0]), -5).in, true) // a break-even year is not a profit
})

test('entry: SIC and the loss test (B, D, N), the hand lists (quantum, solar, gold), E without a loss test, M split', () => {
  const loss = { hist: yrs([-1, -2]), cfo12: -3 }, prof = { hist: yrs([1, 2]), cfo12: 3 }
  assert.equal(ruleOf({ T: 'BA', sic: '3721', hist: yrs([5, 5, -1, -12, -4, -5, -2, -12, 2]), cfo12: 4 }), null) // a mature maker in a bad patch (POST-HOC p2)
  const hand = { quantum: { QQQQ: { quote: 'a quantum computing company' } }, solar: { SOLR: {} }, gold: { SILV: {} } }
  assert.equal(ruleOf({ T: 'MRNA', sic: '2836', ...loss }).rule, 'B')
  assert.equal(ruleOf({ T: 'PFE', sic: '2834', ...prof }), null)
  assert.equal(ruleOf({ T: 'X', sic: '3760', ...loss }).rule, 'D')
  assert.deepEqual([ruleOf({ T: 'QQQQ', sic: '7373', ...loss, hand }).rule, ruleOf({ T: 'QQQQ', sic: '7373', ...loss, hand }).by], ['D', 'quantum'])
  assert.equal(ruleOf({ T: 'OTHR', sic: '7373', ...loss, hand }), null)
  assert.equal(ruleOf({ T: 'SOLR', sic: '3674', ...loss, hand }).rule, 'N')
  assert.equal(ruleOf({ T: 'CHIP', sic: '3674', ...loss, hand }), null) // a loss-making chip maker that is not solar
  assert.equal(ruleOf({ T: 'XOM', sic: '2911', ...prof }).rule, 'E')
  assert.equal(ruleOf({ T: 'DRIL', sic: '1381', ...prof }), null)
  assert.equal(ruleOf({ T: 'DRIL', sic: '1381', ...prof, smTagged: true }).rule, 'E')
  assert.equal(ruleOf({ T: 'NEM', sic: '1040', ...prof }).rule, 'G')
  assert.equal(ruleOf({ T: 'SILV', sic: '1400', ...prof, hand }).rule, 'G')
  assert.equal(ruleOf({ T: 'FCX', sic: '1000', ...prof }).rule, 'Mp')
  assert.equal(ruleOf({ T: 'DEV', sic: '1000', ...prof, preRevenue: true }).rule, 'M')
  assert.equal(ruleOf({ T: 'DEV2', sic: '1040', ...loss }).rule, 'M') // a gold developer is valued on its deposits too
})

test('rule F: the Financial profile by SIC; the sector test stays the default', () => {
  for (const c of [6021, 6036, 6311, 6324, 6411, 6211, 6141, 6153, 6159]) assert.equal(financialSic(c), true, String(c)) // 6324 health insurers
  for (const c of [7389, 6200, 6282, 6798, 6199, 6020, 6037]) assert.equal(financialSic(c), false, String(c)) // V/MA, CME, BX; a REIT and 6199 keep the page's sector test (f1, f2)
  const st = { rev: 100, shares: 10, eps: 2, revG: 0.05 }
  assert.equal(profileOf(st, 40, 'Finance'), 'Financial')
  assert.equal(profileOf(st, 40, 'Finance', false), 'Mature / profitable')
  assert.equal(profileOf(st, 40, 'Commercial Services', true), 'Financial')
})

// ten fiscal years of net income 10 on sales 100 and 10 shares (EPS 1, margin 10%), a flat $20 close for 60 months
const MON = (k) => Date.UTC(2021, 11 + k, 1) / 1000
const cyc = (over = {}) => ({ sym: 'NYSE:OILY', market: 'us', hasFin: true, quoteAt: Date.UTC(2026, 10, 27), months: 60,
  q: { close: 22, total_revenue_ttm: 120, total_shares_outstanding: 10, market_cap_basic: 220, description: 'Oily Corp' }, // a quote always has its market value: 10 shares in all
  hist: Array.from({ length: 10 }, (_, i) => ({ y: 2016 + i, ni: 10, rev: 100, shares: 10 })), px: { t: Array.from({ length: 60 }, (_, k) => MON(k)), c: Array(60).fill(20) },
  fair: { profile: 'Mature / profitable', values: { pe: 50, ps: 30, dcf: 80, pen: 25, graham: 15 }, capped: [] }, in: { eps: 1, rev: 120, epsNorm: 1 }, ...over })

test('rule E: 10-year average earnings and 10-year average margin on their own median multiples', () => {
  const t = throughCycle(cyc())
  assert.equal(t.pen10.v, 20) // EPS 1 x median 20 / 1
  assert.equal(+t.nm.v.toFixed(6), 24) // 10% x today's sales a share 12 = 1.2, x median 20 / (10% x 10) = 20
  assert.match(throughCycle(cyc({ hist: cyc().hist.slice(-4) })).pen10.why, /Fewer than 5 consecutive/)
})

test('rule E: the Aziz Value is the plain mean of the three; spot models are shown with the commodity reason', () => {
  const a = azizValue(cyc({ sector: { rule: 'E', sm: { v: 1e9, nd: 2e8, sh: 4e7, rep: '2025-12-31', filed: '2026-02-20' } } }))
  assert.equal(+a.az.toFixed(6), +((20 + 24 + 30) / 3).toFixed(6))
  assert.equal(a.profile, 'E'); assert.equal(a.used, 3)
  const m = Object.fromEntries(a.models.map((x) => [x.k, x]))
  assert.equal(m.pe.used, false); assert.match(m.pe.why, /reads today's commodity price as permanent/)
  assert.equal(m.dcf.used, false); assert.match(m.dcf.why, /commodity price/)
  assert.match(m.pen.why, /10-year form is counted instead/)
  assert.equal(m.ps.used, true)
  assert.equal(m.res.v, 20); assert.equal(m.res.used, false); assert.match(m.res.why, /^Shown, not counted: .*1\.10 times/) // (1e9 - 2e8) / 4e7 = 20; 22 / 20
  // fewer than 2 of the 3: no Aziz Value, and it says why
  const b = azizValue(cyc({ hist: cyc().hist.slice(-4), sector: { rule: 'Mp' } }))
  assert.equal(b.az, null); assert.match(b.note, /Fewer than 2 of its 3 through-cycle models/)
})

test('rule E: the reserve value per share and its reasons', () => {
  assert.deepEqual(reserveValue({ v: 1e9, nd: 2e8, sh: 4e7 }, 30), { per: 20, ratio: 1.5 })
  assert.match(reserveValue(null, 30).why, /does not tag the standardized measure/)
  assert.match(reserveValue({ v: 1e9, nd: 2e9, sh: 4e7 }, 30).why, /net debt is larger/)
  const xml = '<xbrli:context id="c1"><xbrli:period><xbrli:instant>2025-12-31</xbrli:instant></xbrli:period></xbrli:context><xbrli:context id="c2"><xbrli:entity><xbrli:segment><xbrldi:explicitMember dimension="srt:StatementGeographicalAxis">country:US</xbrldi:explicitMember></xbrli:segment></xbrli:entity><xbrli:period><xbrli:instant>2025-12-31</xbrli:instant></xbrli:period></xbrli:context>' +
    '<us-gaap:StandardizedMeasureOfDiscountedFutureNetCashFlowsRelatingToProvedOilAndGasReserves contextRef="c2" unitRef="usd">700</us-gaap:StandardizedMeasureOfDiscountedFutureNetCashFlowsRelatingToProvedOilAndGasReserves><us-gaap:StandardizedMeasureOfDiscountedFutureNetCashFlowsRelatingToProvedOilAndGasReserves contextRef="c1" unitRef="usd">900</us-gaap:StandardizedMeasureOfDiscountedFutureNetCashFlowsRelatingToProvedOilAndGasReserves>'
  const f = smFacts(xml)
  assert.equal(f.length, 2)
  assert.deepEqual(smTotal(f, '2025-12-31'), { v: 900, how: 'no dimension' })
  assert.match(smTotal(f.filter((x) => x.val === 700), '2025-12-31').why, /only by part/)
})

test('rules B, D, N: no Aziz Value, every model gives the reason; the panel holds cash, net cash and months of runway', () => {
  const row = { rule: 'B', sic: 2836, how: 'net losses', src: 'sec', cash: { v: 1.2e9, end: '2026-09-30', form: '10-Q', filed: '2026-11-06' }, debt: { v: 2e8 }, shares: { v: 1e8 }, cfo12: { v: -6e8, end: '2026-09-30' }, rd12: { v: 5e8 } }
  const s = cyc({ sym: 'NASDAQ:BIOX', sector: row })
  const a = azizValue(s)
  assert.equal(a.az, null); assert.equal(a.note, NOTE.B); assert.equal(a.profile, 'B')
  assert.ok(a.models.every((m) => !m.used && /^Not counted: it is valued on its pipeline, which its filings do not price \(rule B/.test(m.why)))
  const p = cashPanel(s)
  assert.deepEqual([p.cashPS, p.netPS, p.months, p.burning], [12, 10, 24, true]) // 1.2B / 100M; (1.2B - 0.2B) / 100M; 12 x 1.2B / 0.6B
  assert.equal(cashPanel({ ...s, sector: { ...row, cfo12: { v: 1e8 } } }).months, null) // not burning: no runway
  const snap = buildSnapshot({ stocks: [s, cyc({ sector: { rule: 'E' } })] }, Date.UTC(2026, 10, 28))
  const o = snap.stocks.find((x) => x.s === 'BIOX'), d = snap.details[bucketOf(o.sym)][o.sym]
  // rule V3 (every.js, POST-HOC 2026-12-06): with sales it is valued on its sales models alone; the cash panel stays
  assert.deepEqual([o.az, o.pr, o.note, o.fb[0].k, d.sc.months], [30, 'B', null, 'V3', 24])
  assert.equal(snap.stocks.find((x) => x.s === 'OILY').pr, 'E')
})

test('the cover-page share count: the latest, or the first on or after a date, classes summed', () => {
  const cf = { facts: { dei: { EntityCommonStockSharesOutstanding: { units: { shares: [{ end: '2026-02-10', val: 70, form: '10-K', filed: '2026-02-20' }, { end: '2026-02-10', val: 30, form: '10-K', filed: '2026-02-20' }, { end: '2026-10-30', val: 110, form: '10-Q', filed: '2026-11-05' }] } } } } }
  assert.equal(coverShares(cf).v, 110)
  assert.equal(coverShares(cf, '2025-12-31').v, 100)
})

test('the adoption test: median miss of each method 12 months later, on the same stock-months', () => {
  const r = adoptionMiss([{ at: '2025-11', rows: { A: { tc: 100, today: 200 }, B: { tc: 50, today: 100 } } }], (sym, at) => (at === '2026-11' ? 100 : null))
  assert.equal(r.n, 2); assert.equal(r.keep, true)
  assert.equal(+r.tc.toFixed(6), +(Math.log(2) / 2).toFixed(6)) // misses 0 and ln 2
  assert.equal(+r.today.toFixed(6), +(Math.log(2) / 2).toFixed(6)) // misses ln 2 and 0
})

// rule S: ten years of gross profit 40 on 10 shares ($4 a share) under a flat $20 close: its own multiple is 5; today's
// gross profit is 40% of 120 sales = 48, $4.80 a share, so pgp = 4.80 x 5 = $24
const chip = (over = {}) => cyc({ sym: 'NASDAQ:CHPZ', q: { ...cyc().q, description: 'Chpz Semiconductor Inc', gross_margin: 40 }, hist: cyc().hist.map((h) => ({ ...h, gp: 40 })), sector: { rule: 'S', sic: 3674 }, ...over })
const AT = Date.UTC(2026, 10, 28)

test('rule S: the SEMI group by SIC 3670-3679, applied after ruleOf (a loss-making solar maker stays N)', () => {
  assert.equal(semiOf(3674).rule, 'S'); assert.equal(semiOf('3670').rule, 'S'); assert.equal(semiOf(3679).rule, 'S')
  assert.equal(semiOf(3669), null); assert.equal(semiOf(3680), null); assert.equal(semiOf(7372), null)
  const hand = { solar: { SOLR: {} } }, loss = { hist: yrs([-1, -2]), cfo12: -3 }, prof = { hist: yrs([1, 2]), cfo12: 3 }
  assert.equal((ruleOf({ T: 'SOLR', sic: '3674', ...loss, hand }) ?? semiOf(3674)).rule, 'N')
  assert.equal((ruleOf({ T: 'SOLR', sic: '3674', ...prof, hand }) ?? semiOf(3674)).rule, 'S') // a profitable solar maker is in SEMI, as in the protocol
  assert.equal(ruleOf({ T: 'NVDA', sic: '3674', ...prof }), null) // ruleOf itself is unchanged (the backtest's harness calls it)
})

test('rule S: the Aziz Value is gross profit against its own history; every other model is shown, not counted, with the backtest reason', () => {
  const a = azizValue(chip(), {}, AT), m = Object.fromEntries(a.models.map((x) => [x.k, x]))
  assert.equal(a.profile, 'S'); assert.equal(+a.az.toFixed(6), 24); assert.equal(a.used, 1)
  assert.deepEqual(a.families.map((f) => [f.k, f.n]), [['sales', 1]])
  assert.equal(m.pgp.used, true); assert.equal(m.pgp.why, null)
  assert.ok(a.models.filter((x) => x.k !== 'pgp').every((x) => !x.used && x.why.startsWith(SEMI_WHY)))
  assert.equal(m.pe.v, 50); assert.equal(m.pe.why, SEMI_WHY) // a value, shown and not counted
  assert.equal(azizValue(chip({ sector: null }), {}, AT).profile, undefined) // without the row: today's method
})

test('rule S: no pgp value means no Aziz Value with its own reason; the history cut and the Financial profile come first', () => {
  const a = azizValue(chip({ q: { ...chip().q, gross_margin: -5 }, hist: chip().hist.map((h) => ({ ...h, gp: -1 })) }), {}, AT)
  assert.equal(a.az, null); assert.equal(a.profile, 'S'); assert.equal(a.note, 'Gross profit is negative: it sells below cost')
  assert.ok(a.models.every((x) => !x.used))
  const c = azizValue(chip({ change: { kind: 'a', from: '2025-06' } }), {}, AT), cm = Object.fromEntries(c.models.map((x) => [x.k, x]))
  assert.equal(c.az, null); assert.match(c.note, /has traded as itself for 18 months since June 2025/); assert.equal(cm.ps.why, c.note) // the cut sentence, not the backtest reason
  const f = azizValue(chip({ fair: { ...chip().fair, profile: 'Financial' } }), {}, AT)
  assert.notEqual(f.profile, 'S')
})

// ---- the independent code review of 2026-12-01: each test below failed before its fix
test('review fix 1: rule E\'s today\'s sales a share are over every share class (market value / close), not one class', () => {
  // 10 shares in all (market value 220 at 22), the quote's count 5 (one class): 120 / 10 = 12 a share, as in the test above
  const t = throughCycle(cyc({ q: { ...cyc().q, total_shares_outstanding: 5, market_cap_basic: 220 } }))
  assert.equal(+t.nm.v.toFixed(6), 24)
})

test('review fix 7: a missing debt or cash figure is not read as zero; the reserve value and the net cash a share give none', () => {
  assert.match(reserveValue({ v: 1e9, nd: null, sh: 4e7 }, 30).why, /net debt .* not known/)
  const row = { rule: 'B', sic: 2836, how: 'net losses', src: 'quote', cash: { v: 1.2e9 }, debt: null, shares: { v: 1e8 }, cfo12: { v: -6e8 } }
  const p = cashPanel(cyc({ sym: 'NASDAQ:BIOX', sector: row }))
  assert.deepEqual([p.cashPS, p.netPS], [12, null]) // the quote has no debt figure: no net cash, not cash less 0
})

// POST-HOC 2026-12-01 (the independent code review of that day, finding 6): rule E's months read the fiscal year by its
// label (`ufy`: the year labelled with the month's calendar year from May on), so a month could read a year not yet ended.
test('POST-HOC 2026-12-01: rule E\'s monthly multiples (pen10, nm) read no fiscal year before its end plus 3 months', () => {
  // years labelled as ORCL's are (the "2010" year ends 31 May 2011); the newest year (read by today's month) is never changed
  const hist = Array.from({ length: 16 }, (_, k) => { const y = 2010 + k; return { y, end: `${y + 1}-05-31`, ni: 10 + ((k * 7) % 5), rev: 100 + 3 * k, shares: 10 } })
  const px = { t: Array.from({ length: 60 }, (_, i) => Date.UTC(2022, i, 1) / 1000), c: Array.from({ length: 60 }, (_, i) => 20 + (i % 7)) }
  const now = Date.UTC(2026, 11, 15), month = (ms) => { const d = new Date(ms); return d.getUTCFullYear() * 12 + d.getUTCMonth() }
  const all = (h) => Object.fromEntries(['pen10', 'nm'].map((f) => [f, new Map(cycleMonths({ hist: h, px }, f, now))]))
  const base = all(hist)
  assert.equal(base.pen10.size, 60)
  let later = 0
  for (let k = 0; k < hist.length - 1; k += 1) {
    const got = all(hist.map((r, j) => (j === k ? { ...r, ni: r.ni * 9, rev: r.rev * 2 } : r))), from = month(Date.parse(hist[k].end)) + 3
    for (const f of ['pen10', 'nm']) for (const [m, x] of base[f]) {
      if (m < from) assert.equal(got[f].get(m), x, `${f}: year ${hist[k].y} changed month ${Math.floor(m / 12)}-${(m % 12) + 1}`)
      else if (got[f].get(m) !== x) later += 1
    }
  }
  assert.ok(later > 100, 'a changed year does move the later months')
})
