// Rules H, P and T (scripts/site/change.js), each with numbers worked by hand. Fixtures are synthetic or household names.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SOLD_BUSINESS, okShare, reverseMerger, saleOfBusiness, resumedAfter, revenueLines, aiShare, kindOf, quarters, aiPivot, treasuryPivot, changeOf, changeSentence, changeNote, cutStock, contractFigures, contractsPanel, navOf, closeOn, flow12, lastInstant, monthsSince, stem, nice, AI_MEMBER } from '../scripts/site/change.js'
import { azizValue, AI_NOTE } from '../scripts/site/aziz.js'
import { valuationChart, listing } from '../scripts/site/zones.js'
import { buildSnapshot, bucketOf } from '../scripts/site/snapshot.js'

const NOV27 = Date.UTC(2026, 10, 27)
const sub = (filings, formerNames = [], name = 'Newco Inc') => ({ name, formerNames, filings: { recent: { form: filings.map((x) => x[0]), filingDate: filings.map((x) => x[1]), items: filings.map((x) => x[2] ?? ''), accessionNumber: filings.map((_, i) => `000-${i}`), primaryDocument: filings.map(() => 'a.htm') } } })

test('H1b: a reverse merger is an 8-K with 2.01 and 5.01 (or an 8-K12B with 2.01) with a former name ending within 45 days', () => {
  const s = sub([['8-K12B', '2021-12-13', '1.01,2.01,2.03,5.01,5.03']], [{ name: 'ACME CORP', to: '2021-12-13T00:00:00Z' }], 'NEWCO INC.')
  const r = reverseMerger(s, '2020-11-01')
  assert.equal(r.kind, 'b'); assert.equal(r.from, '2021-12'); assert.equal(r.was, 'Acme Corp')
  // 2.01 without 5.01: an acquisition, not a change of control
  assert.equal(reverseMerger(sub([['8-K', '2024-12-27', '1.01,2.01']], [{ name: 'Old Co', to: '2025-01-10T00:00:00Z' }]), '2020-01-01'), null)
  // the name ended 76 days after the 8-K (2019-05-16 -> 2019-07-31): more than 45, so not read as one event
  assert.equal(reverseMerger(sub([['8-K', '2019-05-16', '2.01,5.01,5.03']], [{ name: 'Shell Vr Inc', to: '2019-07-31T00:00:00Z' }]), '2019-01-01'), null)
  // before the first saved month: nothing to cut
  assert.equal(reverseMerger(s, '2022-01-01'), null)
  // a rename only (same name without its legal ending) is not a former business
  assert.equal(stem('Acme Gaming, Inc.'), stem('Acme Gaming Ltd.'))
  assert.equal(nice('OLD HOLDING N.V.'), 'Old Holding N.V.'); assert.equal(nice('acmeTV Inc. /FL'), 'acmeTV Inc.')
})

test('H1c: the sale of most of the business, dated at the later of the sale and the end of a trading suspension', () => {
  // the saved years as restated: 7,461M in 2022, then 21M in 2023 (21 < 0.3 x 7,461 = 2,238.3)
  const hist = [{ y: 2021, rev: 4833e6 }, { y: 2022, rev: 7461e6 }, { y: 2023, rev: 21e6 }, { y: 2024, rev: 92e6 }]
  const t = (m) => Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1, 28) / 1000
  const px = { t: ['2022-01', '2022-02', '2024-10', '2024-11'].map(t), c: [1, 1, 1, 1] }
  assert.equal(resumedAfter(px, '2024-07-15'), '2024-10') // the gap 2022-03 .. 2024-09 holds July 2024
  assert.equal(resumedAfter({ t: ['2024-06', '2024-07', '2024-08'].map(t) }, '2024-07-15'), null)
  const r = saleOfBusiness([{ d: '2024-07-15', how: '6-K', sale: true }, { d: '2024-08-16', how: 'name', sale: false, was: 'Old Holding N.V.' }], hist, px)
  assert.equal(r.from, '2024-10'); assert.equal(r.until, '2024-07'); assert.equal(r.was, 'Old Holding N.V.')
  assert.match(r.src, /from 7461M in 2022 to 21M in 2023/)
  // no suspension: the month of the sale
  assert.equal(saleOfBusiness([{ d: '2024-07-15', how: '8-K', sale: true }], hist, { t: [], c: [] }).from, '2024-07')
  // sales that kept growing: no change (a purchase, or a rename)
  assert.equal(saleOfBusiness([{ d: '2022-04-15', how: '8-K', sale: true }], [{ y: 2021, rev: 14e6 }, { y: 2022, rev: 29e6 }, { y: 2023, rev: 21e6 }], px), null)
})

// an XBRL instance with one quarter: AI cloud services 135, AI cloud lease 65, bitcoin mining 28; total revenue 228
const ctx = (id, s, e, dim) => `<xbrli:context id="${id}"><xbrli:entity><xbrli:identifier scheme="x">1</xbrli:identifier>${dim ? `<xbrli:segment><xbrldi:explicitMember dimension="srt:ProductOrServiceAxis">iren:${dim}</xbrldi:explicitMember></xbrli:segment>` : ''}</xbrli:entity><xbrli:period><xbrli:startDate>${s}</xbrli:startDate><xbrli:endDate>${e}</xbrli:endDate></xbrli:period></xbrli:context>`
const XML = ctx('c0', '2026-07-01', '2026-09-30') + ctx('c1', '2026-07-01', '2026-09-30', 'AICloudServicesMember') + ctx('c2', '2026-07-01', '2026-09-30', 'AICloudLeaseMember') + ctx('c3', '2026-07-01', '2026-09-30', 'BitcoinMiningMember') +
  '<us-gaap:Revenues contextRef="c0" unitRef="usd" decimals="-6">228000000</us-gaap:Revenues>' +
  '<us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax contextRef="c1" unitRef="usd">135000000</us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax>' +
  '<us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax contextRef="c2" unitRef="usd">65000000</us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax>' +
  '<us-gaap:RevenueNotFromContractWithCustomer contextRef="c3" unitRef="usd">28000000</us-gaap:RevenueNotFromContractWithCustomer>' +
  '<us-gaap:NatureOfOperations contextRef="c0">&lt;p&gt;We build AI cloud data centers.&lt;/p&gt;</us-gaap:NatureOfOperations>'

test('P1a: the AI/HPC members of the latest quarter, their share of revenue and the kind (P3)', () => {
  const { periods, note } = revenueLines(XML)
  assert.equal(periods.length, 1); assert.equal(note, 'We build AI cloud data centers.')
  const a = aiShare(periods[0])
  assert.equal(a.total, 228e6); assert.equal(a.ai, 200e6); assert.equal(a.share, 0.877) // 200 / 228 = 0.8772
  assert.equal(kindOf(a.members), 'cloud') // compute 135 against leased capacity 65
  assert.equal(kindOf([['ColocationMember', 215, true], ['HostingMember', 10, true], ['CloudMember', 5, true]]), 'landlord')
  // the frozen names: "AI" only when a word follows (AICloud), so "Retail" or "MAIN" do not match
  assert.ok(AI_MEMBER.test('AICloudServicesMember') && AI_MEMBER.test('HPCHostingMember') && !AI_MEMBER.test('RetailMember') && !AI_MEMBER.test('BitcoinMiningMember'))
  // one line and no members: read as single (P1b decides by the business note)
  assert.equal(aiShare({ total: 3661e6, axes: {} }).single, true)
})

test('H1d: quarters from 10-Qs and a 10-K (Q4 = the year less its three quarters) and the first quarter at 50%', () => {
  const q = (s, e, total, ai) => ({ start: s, end: e, total, axes: { ProductOrServiceAxis: { AICloudMember: ai, MiningMember: total - ai } } })
  const qs = quarters([q('2025-07-01', '2025-09-30', 50, 10), q('2025-10-01', '2025-12-31', 80, 40), q('2026-01-01', '2026-03-31', 120, 100), q('2025-07-01', '2026-06-30', 400, 300)])
  assert.equal(qs.length, 4)
  assert.deepEqual(qs.map((x) => x.share), [0.2, 0.5, 0.833, 1]) // Q4 = 400 - 250 = 150, AI 300 - 150 = 150
  assert.equal(qs[3].derived, true); assert.equal(qs[3].start, '2026-04-01')
  const p = aiPivot(qs)
  assert.equal(p.from, '2025-10'); assert.equal(p.share, 0.5); assert.equal(p.before, 0.2)
  assert.equal(aiPivot([{ start: '2026-07-01', end: '2026-09-30', share: 0.22 }]).from, null) // not yet
})

test('H1e: the treasury pivot is the later of the policy 8-K and the first quarter with crypto at half of total assets', () => {
  const sh = [{ end: '2020-09-30', share: 0.49 }, { end: '2020-12-31', share: 0.72 }, { end: '2021-03-31', share: 0.8 }]
  const a = treasuryPivot(sh, { d: '2020-08-11', acc: 'x' })
  assert.equal(a.from, '2020-10'); assert.equal(a.by, 'quarter') // Oct-Dec 2020 starts in October, after August
  const b = treasuryPivot(sh, { d: '2021-02-08', acc: 'y' })
  assert.equal(b.from, '2021-02'); assert.equal(b.by, 'policy')
  assert.equal(treasuryPivot([{ end: '2026-09-30', share: 0.46 }], null).from, null)
})

test('H1 and H3: the latest change wins; the panel sentence below 36 months, none from 36', () => {
  assert.equal(changeOf([{ kind: 'b', from: '2021-12' }, { kind: 'd', from: '2026-01' }]).kind, 'd')
  assert.equal(changeOf([{ kind: 'b', from: '2021-12' }, { kind: 'd', from: null }]).from, null) // no pivot quarter yet: all cut
  assert.equal(changeOf([]), null)
  assert.equal(monthsSince('2024-10', NOV27), 26) // October 2024 to November 2026, both counted
  const co = { kind: 'c', from: '2024-10', until: '2024-07', was: 'Old Holding N.V.', src: 's' }
  assert.equal(changeSentence(co, 'New Group N.V.', NOV27), 'Until July 2024 this listing was Old Holding N.V.; New Group N.V. has traded as itself for 26 months since October 2024: too few to know its usual range (36 are needed)')
  assert.equal(changeSentence({ ...co, from: '2023-12' }, 'X', NOV27), null) // 36 months: a verdict again
  assert.match(changeSentence({ ...co, from: '2023-12' }, 'X', NOV27) ?? changeNote({ ...co, from: '2023-12' }), /starts in December 2023/)
  assert.match(changeSentence({ kind: 'd', from: '2026-01', share: 0.62 }, 'X', NOV27), /AI-infrastructure company in January 2026.*62%.*11 months/)
  assert.match(changeSentence({ kind: 'd', from: null, share: 0.22, end: '2026-09-30' }, 'X', NOV27), /not yet been half.*22% in the quarter to 2026-09-30/)
  assert.match(changeSentence({ kind: 'e', from: '2025-07', coin: 'Ether' }, 'X', NOV27), /Ether treasury company in July 2025.*17 months/)
})

const mT = (m) => Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1, 28) / 1000
test('H2: months, fiscal years and quarters before the change month are cut', () => {
  const s = { change: { kind: 'c', from: '2024-10' }, fyEnd: Date.UTC(2025, 11, 31) / 1000, px: { t: ['2022-01', '2024-09', '2024-10', '2025-01'].map(mT), c: [1, 2, 3, 4] },
    hist: [{ y: 2023, rev: 1 }, { y: 2024, rev: 2 }, { y: 2025, rev: 3 }], years: [{ y: 2023 }, { y: 2024 }, { y: 2025 }], deep: { 2009: [1] }, quarters: { labels: ['Q3 2024', 'Q4 2024'], eps: [1, 2], rev: [3, 4] } }
  const c = cutStock(s)
  assert.deepEqual(c.px.c, [3, 4]); assert.deepEqual(c.hist.map((r) => r.y), [2024, 2025]) // FY2024 ends Dec 2024, after October
  assert.deepEqual(c.quarters.labels, ['Q4 2024']); assert.equal(c.deep, null)
  assert.equal(cutStock({ px: 1 }).px, 1) // no change: untouched
  assert.deepEqual(cutStock({ ...s, change: { kind: 'd', from: null } }).px.t, []) // no pivot yet: nothing is its present business
})

// a computed stock as compute.cjs writes it
const stock = (over = {}) => ({ sym: 'NASDAQ:AAA', market: 'us', quoteAt: NOV27, hasFin: true, months: 60, peNow: 20, fyEnd: Date.UTC(2025, 11, 31) / 1000,
  q: { description: 'Aaa Inc', close: 100, currency: 'USD', price_book_fq: 5, return_on_equity: 30, net_debt_fq: -1e9, net_income_ttm: 5e9, total_revenue_ttm: 2e10, earnings_per_share_diluted_ttm: 5, market_cap_basic: 1e11, total_shares_outstanding: 1e9 },
  in: { eps: 5, rev: 2e10, ebitda: 8e9, fcf: 4e9, epsNorm: 4, g: 0.2 }, fair: { profile: 'Growth / tech', capped: [], values: { pe: 120, pen: 110, peg: 100, dcf: 130, graham: 90, ev: 125, ps: 115 } }, ...over })

test('H3 in the models: each own-history model shows the sentence, the others still count', () => {
  const a = azizValue(stock({ change: { kind: 'b', from: '2025-06', until: '2025-06', was: 'Oldco' } }))
  const by = Object.fromEntries(a.models.map((m) => [m.k, m]))
  for (const k of ['pe', 'pen', 'ps', 'ev']) { assert.equal(by[k].v, null); assert.match(by[k].why, /^Until June 2025 this listing was Oldco; Aaa Inc has traded as itself for 18 months since June 2025, after a reverse merger/) }
  // counted: PEG 100, Graham 90 (earnings: 95), DCF 130 (cash: 130) -> (95 + 130) / 2 = 112.5
  assert.equal(by.peg.used, true); assert.equal(a.az, 112.5)
  const v = valuationChart(stock({ change: { kind: 'b', from: '2025-06', was: 'Oldco' }, px: { t: [mT('2025-06')], c: [100] }, hist: [{ y: 2025, eps: 5, rev: 2e10 }] }))
  assert.match(v.none, /18 months since June 2025/)
  assert.equal(listing({ px: { t: ['2024-01', '2025-06'].map(mT), c: [1, 1] }, change: { from: '2025-06', kind: 'b' } }).kind, 'change')
  assert.equal(listing({ px: { t: ['2024-01', '2025-06'].map(mT), c: [1, 1] }, change: { from: '2025-06', kind: 'b' } }).i, 1)
})

test('P5: an AI-infrastructure company has no Aziz Value and every model says why it is not counted', () => {
  const a = azizValue(stock({ ai: { kind: 'cloud' }, change: { kind: 'd', from: '2026-01', share: 0.62 } }))
  assert.equal(a.az, null); assert.equal(a.note, AI_NOTE); assert.equal(a.models.filter((m) => m.used).length, 0)
  const by = Object.fromEntries(a.models.map((m) => [m.k, m]))
  assert.match(by.pe.why, /AI-infrastructure company in January 2026/) // H3's sentence on own-history models
  assert.match(by.graham.why, /building, so its earnings/); assert.match(by.dcf.why, /free cash flow is negative by design/)
  assert.equal(by.graham.v, 90) // still shown
})

test('P5: EV, backlog and the members table, from the market value and the filed figures', () => {
  // market value 100, net debt 50 -> EV 150; the company's backlog 300 -> 0.5x; 12-month sales 30 -> 5x; forecast 60 -> 2.5x
  const m = (sym, over) => ({ sym, quoteAt: NOV27, q: { market_cap_basic: 100, revenue_forecast_next_fy: 60 }, ai: { kind: 'cloud', nd: { v: 50 }, said: { v: 300 }, rev12: { v: 30 }, ...over } })
  const f = contractFigures(m('N:A', {}))
  assert.deepEqual([f.ev, f.evb, f.evs, f.evf, f.ndm, f.backlogIs], [150, 0.5, 5, 2.5, 0.5, 'company'])
  // no company figure: the tagged RPO + lease payments to receive (100 + 50) -> 1x
  assert.deepEqual([contractFigures(m('N:B', { said: null, rpo: { v: 100 }, lease: { v: 50 } })).evb, contractFigures(m('N:B', { said: null, rpo: { v: 100 }, lease: { v: 50 } })).backlogIs], [1, 'tagged'])
  const all = [m('N:A', {}), m('N:B', { said: { v: 150 } }), m('N:C', { said: { v: 75 }, kind: 'landlord' })] // 0.5x, 1x, 2x
  const p = contractsPanel(all[1], all, NOV27)
  assert.equal(p.rank, 2); assert.equal(p.nB, 3); assert.equal(p.medB, 1); assert.equal(p.peers.find((x) => x.me).s, 'B')
})

test('T2: NAV per share and mNAV, every part at one balance-sheet date; a missing input gives the reason', () => {
  // 10 coins x 100 = 1,000; other crypto = 1,100 filed - 10 x 100 at the balance date = 100; + cash 50 - debt 200 - preferred 150 = 800; / 8 shares = 100
  const tr = { coin: 'btc', coinName: 'Bitcoin', end: '2026-09-30', form: '10-Q', units: { v: 10 }, fair: { v: 1100 }, cash: { v: 50 }, debt: { v: 200 }, pref: { v: 150 }, shares: { v: 8 } }
  const prices = { btc: [['2026-09-30', 100], ['2026-11-26', 100], ['2026-11-28', 999]] }
  const n = navOf(tr, prices, '2026-11-27', 120)
  assert.equal(n.nav, 800); assert.equal(n.per, 100); assert.equal(n.mnav, 1.2); assert.deepEqual(n.price, ['2026-11-26', 100]) // the last close on or before the price date
  assert.deepEqual(closeOn(prices.btc, '2026-01-01'), null)
  assert.match(navOf({ ...tr, coin: 'sol', coinName: 'Solana' }, prices, '2026-11-27', 1).why, /no price series for Solana/)
  assert.match(navOf({ ...tr, pref: null }, prices, '2026-11-27', 1).why, /preferred stock is not read/)
  assert.match(navOf({ preferredOf: 'Strategy' }, prices, '2026-11-27', 1).why, /preferred share of Strategy/)
  assert.match(navOf({ ...tr, debt: { v: 5000 } }, prices, '2026-11-27', 1).why, /not positive/)
  // the Aziz Value of a treasury company is its NAV per share; the other models are shown, not counted
  const a = azizValue(stock({ treasury: tr, nav: n }))
  assert.equal(a.az, 100); assert.equal(a.models[0].k, 'nav'); assert.equal(a.models.filter((m) => m.used).length, 1); assert.match(a.models.find((m) => m.k === 'pe').why, /worth the coins it holds/)
})

test('flow12: 12 months = the last fiscal year + this year to date - the same months a year earlier', () => {
  const r = (start, end, val, form = '10-Q') => ({ start, end, val, form, filed: end, accn: 'a' })
  const cf = { facts: { 'us-gaap': { PaymentsToAcquirePropertyPlantAndEquipment: { units: { USD: [r('2025-01-01', '2025-12-31', 100, '10-K'), r('2025-01-01', '2025-09-30', 60), r('2026-01-01', '2026-09-30', 90)] } }, X: { units: { USD: [{ end: '2026-06-30', val: 5, form: '10-Q', filed: 'a' }, { end: '2026-09-30', val: 7, form: '10-Q', filed: 'b' }] } } } } }
  const f = flow12(cf, ['PaymentsToAcquirePropertyPlantAndEquipment'])
  assert.equal(f.v, 130); assert.equal(f.end, '2026-09-30') // 100 + 90 - 60
  assert.equal(lastInstant(cf, 'X').v, 7)
})

test('the snapshot carries the change, the contracts panel and the NAV panel; the list marks the profiles', () => {
  const px = { t: ['2025-06', '2025-07'].map(mT), c: [100, 100] }
  const tr = { coin: 'btc', coinName: 'Bitcoin', end: '2026-09-30', form: '10-Q', units: { v: 10 }, cash: { v: 50 }, debt: { v: 200 }, pref: { v: 0 }, shares: { v: 8 } }
  const snap = buildSnapshot({ stocks: [
    stock({ sym: 'NASDAQ:CUT', px, hist: [{ y: 2025, eps: 5, rev: 2e10 }], change: { kind: 'b', from: '2025-06', was: 'Oldco', src: 's' } }),
    stock({ sym: 'NASDAQ:GPU', px, hist: [], ai: { kind: 'cloud', by: 'a', share: 0.9, nd: { v: 5e9 }, said: { v: 4e10, src: 'x' }, rev12: { v: 1e10 } }, change: { kind: 'd', from: '2026-01', share: 0.62 } }),
    stock({ sym: 'NASDAQ:BTC', px, hist: [], treasury: tr, change: { kind: 'e', from: '2025-07', coin: 'Bitcoin' } }) ] }, NOV27, { coins: { btc: { d: [['2026-11-26', 100]] } } })
  const d = (sym) => snap.details[bucketOf(sym)][sym], row = (sym) => snap.stocks.find((o) => o.sym === sym)
  assert.match(d('NASDAQ:CUT').ch.cut, /18 months since June 2025/); assert.match(d('NASDAQ:CUT').val.none, /18 months/)
  assert.equal(row('NASDAQ:GPU').az, null); assert.match(row('NASDAQ:GPU').note, new RegExp(`^${AI_NOTE}\\. No sales model has a value for it either`)); // rule V3 (every.js): its history is cut, and it has no industry peers here assert.equal(row('NASDAQ:GPU').pr, 'ai')
  assert.equal(d('NASDAQ:GPU').ct.evb, 2.63) // (100B + 5B) / 40B
  // NAV = 10 x 100 + 50 - 200 = 850 / 8 = 106.25
  assert.equal(row('NASDAQ:BTC').az, 106.25); assert.equal(row('NASDAQ:BTC').pr, 'treasury'); assert.equal(d('NASDAQ:BTC').tr.mnav, 0.941)
})

test('POST-HOC c1, c2, d1, b1: a fall from under $20M is noise; a sale must be of a business; an impossible share is not read; a listing keeps its years', () => {
  // c1: 7M -> 1M (a fall to 14%) does not count: the year before had under $20M of sales
  assert.equal(saleOfBusiness([{ d: '2021-11-04', how: '8-K', sale: true }], [{ y: 2019, rev: 7e6 }, { y: 2020, rev: 1e6 }], { t: [], c: [] }), null)
  // c2: the sale of rights is not the sale of a business
  assert.ok(SOLD_BUSINESS.test('On October 31, 2023 the Company completed the sale of its subsidiary and the related business to the buyer'))
  assert.ok(!SOLD_BUSINESS.test('the Company completed the sale of its opt-in rights to certain programs'))
  // d1: a derived fiscal Q4 at 223% (segments and quarters on different bases) is not read
  assert.deepEqual([okShare(2.227), okShare(-0.1), okShare(0.5)], [null, null, 0.5])
  // b1: a listing (rule a) cuts the months before it and keeps the fiscal years, which are the operating company's own
  const s = { change: { kind: 'a', from: '2021-08', years: true }, fyEnd: Date.UTC(2025, 11, 31) / 1000, px: { t: ['2021-06', '2021-08'].map(mT), c: [10, 12] }, hist: [{ y: 2020, rev: 35e6 }, { y: 2021, rev: 62e6 }] }
  const c = cutStock(s)
  assert.deepEqual(c.px.c, [12]); assert.deepEqual(c.hist.map((r) => r.y), [2020, 2021])
})

test('rule f (POST-HOC 2026-12-06): a rename read by hand as a change of business takes its month from the SEC former names', async () => {
  const { renamedBusiness, changeNote, cutStock } = await import('../scripts/site/change.js')
  // Riot Platforms' SEC record as it stands: the medical company's names, then the blockchain one from 4 Oct 2017
  const sub = { name: 'Riot Platforms, Inc.', formerNames: [{ name: 'Riot Blockchain, Inc.', from: '2017-10-04T04:00:00.000Z', to: '2022-12-19T05:00:00.000Z' }, { name: 'Bioptix, Inc.', from: '2016-12-01T05:00:00.000Z', to: '2017-09-29T04:00:00.000Z' }, { name: 'Venaxis, Inc.', from: '2012-12-20T05:00:00.000Z', to: '2016-11-30T05:00:00.000Z' }] }
  const f = renamedBusiness(sub, { was: 'Bioptix', why: 'a diagnostics company before', src: '8-K of 2017-10-04' })
  assert.deepEqual([f.kind, f.from, f.was, f.now], ['f', '2017-10', 'Bioptix, Inc.', 'Riot Blockchain, Inc.'])
  assert.match(f.src, /^its SEC name "Bioptix, Inc\." ended 2017-09-29 and "Riot Blockchain, Inc\." began 2017-10-04; a diagnostics company before \(8-K of 2017-10-04\)$/)
  assert.match(changeNote(f), /^Its history here starts in October 2017, when its present business did \(it changed its business from the one it ran as Bioptix, Inc\. and renamed itself Riot Blockchain, Inc\.\)/)
  // the last former name: the month after it ended
  assert.equal(renamedBusiness({ name: 'New Co', formerNames: [{ name: 'OLD MED CORP', from: '2010-01-01', to: '2019-05-20' }] }, { was: 'Old Med', why: 'x' }).from, '2019-06')
  assert.match(renamedBusiness(sub, { was: 'Nothing Like It', why: 'x' }).none, /no former SEC name matches/)
  // its months and fiscal years before October 2017 are cut
  const t = (y, m) => Date.UTC(y, m - 1, 28) / 1000
  const s = cutStock({ change: f, fyEnd: Date.UTC(2018, 11, 31) / 1000, px: { t: [t(2017, 9), t(2017, 10), t(2018, 1)], c: [1, 2, 3] }, hist: [{ y: 2016 }, { y: 2017 }, { y: 2018 }], years: [{ y: 2016 }, { y: 2017 }] })
  assert.deepEqual(s.px.c, [2, 3]); assert.deepEqual(s.hist.map((r) => r.y), [2017, 2018])
})
