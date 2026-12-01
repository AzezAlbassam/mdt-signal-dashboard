// What would be left for the common shareholders (scripts/site/tangible.js), checked against numbers worked by hand from
// two companies' own filings: Apple's 10-K for the year ended 26 Sep 2026 and Ford's 10-Q for 30 Sep 2026 (the SEC's
// XBRL company facts, read 2026-12-01; amounts in $ millions below).
import test from 'node:test'
import assert from 'node:assert/strict'
import { extract, tangiblePanel, priceToTangible, RATES } from '../scripts/site/tangible.js'

const facts = (end, accn, form, filed, usd, cover) => ({ cik: 1, entityName: 'Test', facts: {
  'us-gaap': Object.fromEntries(Object.entries(usd).map(([t, v]) => [t, { units: { USD: [{ end, val: v * 1e6, accn, form, filed }] } }])),
  dei: cover ? { EntityCommonStockSharesOutstanding: { units: { shares: [{ end: cover[0], val: cover[1], accn, form, filed }] } } } : {} } })
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.0005, `${msg}: ${a} against ${b}`)

const AAPL = facts('2026-09-26', '0000320193-26-000026', '10-K', '2026-11-03', {
  Assets: 404548, AssetsCurrent: 173857, Liabilities: 292455, StockholdersEquity: 112093, IntangibleAssetsNetExcludingGoodwill: 25700,
  CashAndCashEquivalentsAtCarryingValue: 36305, MarketableSecuritiesCurrent: 20417, AccountsReceivableNetCurrent: 43817, NontradeReceivablesCurrent: 39896,
  InventoryNet: 14541, MarketableSecuritiesNoncurrent: 80213, PropertyPlantAndEquipmentNet: 52084 }, ['2026-10-23', 14532182000])

test('Apple, by hand: tangible book $5.94, net current assets −$8.16, liquidation value −$3.68 a share', () => {
  const row = extract(AAPL, '2026-12-01', { sic: '3571' })
  assert.equal(row.end, '2026-09-26'); assert.equal(row.shares.v, 14532182000); assert.equal(row.shares.how, 'the cover page')
  const p = tangiblePanel(row, { close: 355.58, market_cap_basic: 5167359676000 })
  // (112,093 − 25,700 intangibles) ÷ 14,532.182M = 5.94494
  near(p.tb, 86393 / 14532.182, 'tangible book'); near(p.tb, 5.94494, 'tangible book, rounded')
  // (173,857 − 292,455) ÷ 14,532.182M = −8.16106
  near(p.ncav, -8.16106, 'net current assets')
  // cash 36,305 + 20,417 = 56,722 x 1; receivables 43,817 + 39,896 = 83,713 x 0.8 = 66,970.4; inventories 14,541 x 2/3 = 9,694;
  // other current 173,857 − 56,722 − 83,713 − 14,541 = 18,881 x 0.15 = 2,832.15; non-current securities 80,213 x 1;
  // fixed and other 404,548 − 173,857 − 80,213 = 150,478 x 0.15 = 22,571.7. Sum 239,003.25 − 292,455 = −53,451.75 ÷ 14,532.182M = −3.67816
  assert.deepEqual(p.liq.lines.map((x) => [x.k, x.book / 1e6]), [['cash', 56722], ['rec', 83713], ['inv', 14541], ['oca', 18881], ['secNc', 80213], ['fixed', 150478]])
  near(p.liq.got / 1e6, 239003.25, 'what the assets would fetch ($M)'); near(p.liq.v, -3.67816, 'liquidation value')
  near(priceToTangible(p), 355.58 / 5.94494, 'price to tangible book')
})

const F = facts('2026-09-30', '0000037996-26-000191', '10-Q', '2026-10-29', {
  Assets: 292484, AssetsCurrent: 121277, Liabilities: 255524, StockholdersEquity: 36923, StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest: 36960, MinorityInterest: 37,
  CashAndCashEquivalentsAtCarryingValue: 22275, MarketableSecuritiesCurrent: 11832, AccountsReceivableNetCurrent: 19456, NotesAndLoansReceivableNetCurrent: 46163, InventoryNet: 16232 })

test('Ford, by hand: its two share classes added from the cover; tangible book $9.25, net current assets −$33.63, liquidation value −$32.97 a share', () => {
  // company facts hold no cover count for Ford (one count per class): the filing's own cover gives 3,922,365,390 common
  // and 70,852,076 class B shares as of 26 Oct 2026
  const row = extract(F, '2026-12-01', { sic: '3711', cover: (accn) => (accn === '0000037996-26-000191' ? { v: 3922365390 + 70852076, asOf: '2026-10-26', how: 'the cover page, 2 share classes added' } : null) })
  const p = tangiblePanel(row, { close: 12.17, market_cap_basic: 48597457015 })
  assert.equal(p.shares, 3993217466)
  near(p.tb, 9.24643, 'tangible book: 36,923 ÷ 3,993.217M (no goodwill or intangibles tagged)')
  near(p.ncav, -33.62802, 'net current assets: (121,277 − 255,524 − 37 minority) ÷ 3,993.217M')
  // 34,107 + 65,619 x 0.8 + 16,232 x 2/3 + 5,319 x 0.15 + 171,207 x 0.15 = 123,902.433; − 255,561 = −131,658.567 ÷ 3,993.217M
  near(p.liq.got / 1e6, 123902.4333, 'what the assets would fetch ($M)'); near(p.liq.v, -32.97055, 'liquidation value')
  assert.equal(p.liq.lines.find((x) => x.k === 'rec').book, 65619e6) // trade receivables plus Ford Credit's current finance receivables
})

test('temporary equity is a claim ahead of common but is not taken off equity twice', () => {
  // assets 100, liabilities 70, redeemable preferred (temporary equity) 40, so equity is −10: common holders are 10 short
  const cf = facts('2026-09-30', 'a', '10-Q', '2026-11-01', { Assets: 100, AssetsCurrent: 50, Liabilities: 70, StockholdersEquity: -10, TemporaryEquityCarryingAmountAttributableToParent: 40, CashAndCashEquivalentsAtCarryingValue: 50 }, ['2026-10-30', 10e6])
  const p = tangiblePanel(extract(cf, '2026-12-01'), { close: 1, market_cap_basic: 10e6 })
  near(p.tb, -1, 'tangible book −10 ÷ 10M'); near(p.ncav, -6, '(50 − 70 − 40) ÷ 10M'); near(p.liq.v, (50 + 50 * RATES.misc[1] - 110) / 10, 'liquidation')
})

test('a bank keeps its tangible book only; a share count off the market value, a foreign currency and an old balance sheet each give their reason', () => {
  const bank = facts('2026-09-30', 'b', '10-Q', '2026-11-01', { Assets: 1000, Liabilities: 900, StockholdersEquity: 100, Goodwill: 20 }, ['2026-10-30', 10e6])
  const p = tangiblePanel(extract(bank, '2026-12-01', { sic: '6021' }), { close: 5, market_cap_basic: 50e6 })
  near(p.tb, 8, 'bank tangible book'); assert.equal(p.ncav, null); assert.equal(p.liq, null); assert.match(p.why, /bank/)
  // preferred filed with its paid-in capital, and a larger liquidation preference: the preference comes off, (100 − 11 − 20) ÷ 10M
  const pref = facts('2026-09-30', 'b', '10-Q', '2026-11-01', { Assets: 1000, Liabilities: 900, StockholdersEquity: 100, Goodwill: 20, PreferredStockIncludingAdditionalPaidInCapitalNetOfDiscount: 10, PreferredStockLiquidationPreferenceValue: 11 }, ['2026-10-30', 10e6])
  const pp = tangiblePanel(extract(pref, '2026-12-01', { sic: '6021' }), { close: 5, market_cap_basic: 50e6 })
  near(pp.tb, 6.9, 'tangible book after the preferred'); assert.equal(pp.prefNote, 'its liquidation preference')
  assert.match(tangiblePanel(extract(bank, '2026-12-01'), { close: 5, market_cap_basic: 5e9 }).none, /share class worth many times another, or a depositary share/)
  const eur = { cik: 2, facts: { 'ifrs-full': { Assets: { units: { EUR: [{ end: '2026-06-30', val: 1, accn: 'c', form: '20-F', filed: '2026-09-01' }] } } } } }
  assert.match(extract(eur, '2026-12-01').none, /reports in EUR/)
  assert.match(extract(facts('2024-12-31', 'd', '10-K', '2025-02-20', { Assets: 1 }), '2026-12-01').none, /too old/)
})
