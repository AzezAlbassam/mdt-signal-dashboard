// POST-HOC 2026-12-06: Rio Tinto's tangible-book panel divided by the 20-F cover's count of Rio Tinto plc shares alone
// (1,256,010,314), so it read about 30% high. Rio Tinto is a dual-listed company: one group, one balance sheet, two
// listed companies whose shareholders own it together. The cover tags the Rio Tinto Limited shares on the same date on
// the legal-entity axis (371,216,214), which the SEC's company facts drop (they keep undimensioned facts only).
// Fixture: test/fixtures/tangible/rio-20251231-cover.xml, Rio Tinto's 20-F for 2025 (accession 0001628280-26-009531,
// rio-20251231_htm.xml), trimmed to the cover's registrants, counts and two listed securities, the Limited's share
// capital and the group's assets and equity at 31 Dec 2025, read 2026-12-06. The balance-sheet figures below are the
// 20-F's consolidated balance sheet (US$ millions): equity attributable to owners of Rio Tinto 62,203, goodwill 2,949,
// intangible assets 5,227.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseInstance } from '../scripts/sec/xbrl.js'
import { readCover, groupCover, tangiblePanel } from '../scripts/site/tangible.js'

const XML = readFileSync(new URL('./fixtures/tangible/rio-20251231-cover.xml', import.meta.url), 'utf8')
const ctx = (id, dim, member) => `<context id="${id}"><entity><identifier scheme="http://www.sec.gov/CIK">0000863064</identifier><segment><xbrldi:explicitMember dimension="${dim}">${member}</xbrldi:explicitMember></segment></entity><period><instant>2025-12-31</instant></period></context>`
const add = (xml, more) => xml.replace('</xbrl>', `${more}\n</xbrl>`)

test('readCover: a dual-listed group\'s two listed companies on one cover are added (Rio Tinto plc + Rio Tinto Limited)', () => {
  const c = readCover(parseInstance(XML))
  assert.equal(c.v, 1256010314 + 371216214); assert.equal(c.v, 1627226528)
  assert.equal(c.asOf, '2025-12-31')
  assert.match(c.how, /2 listed companies of one group/)
})

test('readCover: a co-registrant with a balance sheet of its own (a subsidiary in a combined filing) is not added', () => {
  const own = add(XML, '<ifrs-full:Assets contextRef="c-22" decimals="-6" unitRef="usd">50000000000</ifrs-full:Assets>')
  assert.equal(readCover(parseInstance(own)).v, 1256010314)
})

test('readCover: share classes are added without treasury shares, depositary shares or IFRS-axis classes', () => {
  // the same cover with its plc count moved onto us-gaap share-class members, plus treasury and ADS counts
  const cls = XML.replace(/<dei:EntityCommonStockSharesOutstanding contextRef="c-21"[^>]*>\d+<\/dei:EntityCommonStockSharesOutstanding>/, '')
  const x = add(cls, [ctx('k-a', 'us-gaap:StatementClassOfStockAxis', 'us-gaap:CommonClassAMember'), ctx('k-b', 'us-gaap:StatementClassOfStockAxis', 'us-gaap:CommonClassBMember'),
    ctx('k-t', 'us-gaap:StatementClassOfStockAxis', 'us-gaap:TreasuryStockCommonMember'), ctx('k-d', 'us-gaap:StatementClassOfStockAxis', 'rio:AmericanDepositarySharesMember'),
    // a 20-F that tags its preference shares on IFRS's class axis beside its ordinary shares: that axis is not read
    ctx('k-p', 'ifrs-full:ClassesOfShareCapitalAxis', 'rio:FirstPreferenceSharesMember'),
    '<dei:EntityCommonStockSharesOutstanding contextRef="k-p" decimals="INF" unitRef="shares">7</dei:EntityCommonStockSharesOutstanding>',
    '<dei:EntityCommonStockSharesOutstanding contextRef="k-a" decimals="INF" unitRef="shares">1000</dei:EntityCommonStockSharesOutstanding>',
    '<dei:EntityCommonStockSharesOutstanding contextRef="k-b" decimals="INF" unitRef="shares">200</dei:EntityCommonStockSharesOutstanding>',
    '<dei:EntityCommonStockSharesOutstanding contextRef="k-t" decimals="INF" unitRef="shares">30</dei:EntityCommonStockSharesOutstanding>',
    '<dei:EntityCommonStockSharesOutstanding contextRef="k-d" decimals="INF" unitRef="shares">400</dei:EntityCommonStockSharesOutstanding>'].join('\n'))
  assert.equal(readCover(parseInstance(x)).v, 1000 + 200 + 371216214)
})

// Rio Tinto's saved row as company facts give it (plc count only) and its quote as the site holds it (count 1,626.8M from
// its half-year 6-K, 1 Dec 2026 build; price 80.27)
const ROW = { at: '2026-12-06', name: 'RIO TINTO PLC', ns: 'ifrs-full', sic: 1000, end: '2025-12-31', form: '20-F', filed: '2026-02-19', accn: '0001628280-26-009531',
  lines: { assets: { v: 128102e6 }, equity: { v: 62203e6 }, goodwill: { v: 2949e6 }, intang: { v: 5227e6 }, liab: { v: 61078e6 }, nci: { v: 4821e6 }, cur: { v: 21569e6 }, cash: { v: 8872e6 }, rec: { v: 4996e6 }, inv: { v: 6968e6 } },
  shares: { v: 1256010314, asOf: '2025-12-31', how: 'the cover page' } }
const Q = { close: 80.27, market_cap_basic: 130583236000, total_shares_outstanding: 1626800000 }

test('groupCover: the plc count fails the share check; the filing\'s own cover gives the group\'s count, and tangible book by hand', () => {
  assert.match(tangiblePanel(ROW, Q).none, /1256\.0M common shares/) // the panel withheld before
  const row = groupCover(ROW, Q, (accn) => (accn === ROW.accn ? readCover(parseInstance(XML)) : null))
  assert.equal(row.shares.v, 1627226528)
  const p = tangiblePanel(row, Q)
  // (62,203 − 2,949 − 5,227) = 54,027 ÷ 1,627.226528M = $33.2019 a share (the plc count alone gave 43.01)
  assert.ok(Math.abs(p.tb - 54027 / 1627.226528) < 1e-9); assert.ok(Math.abs(p.tb - 33.2019) < 0.0001, String(p.tb))
})

test('groupCover: a count that passes is left alone, and so is one the filing\'s cover cannot mend', () => {
  let asked = 0
  const ok = { ...ROW, shares: { v: 1627226528, asOf: '2025-12-31', how: 'the cover page' } }
  assert.equal(groupCover(ok, Q, () => { asked += 1; return null }), ok); assert.equal(asked, 0)
  assert.equal(groupCover(ROW, Q, () => ({ v: 1256010314, asOf: '2025-12-31', how: 'the cover page' })), ROW)
  assert.equal(groupCover(ROW, Q, () => ({ v: 9e9, asOf: '2025-12-31', how: 'the cover page, 3 share classes added' })), ROW) // still off: kept, with its reason
})
