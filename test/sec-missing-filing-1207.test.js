// POST-HOC 2026-12-07 (plan N3): SEC's companyfacts can lack a 10-Q that was filed (a utility's and a data-centre REIT's
// third-quarter 10-Qs, filed 2026-10-30, were absent from it on 2026-12-07 while later prospectus fee exhibits were in). The
// filing's own XBRL instance then supplies its facts, as companyfacts would carry them: contexts without a dimension,
// amounts in USD, counts in shares, per-share figures in USD/shares; a filing companyfacts already holds is not read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withMissingFiling } from '../scripts/shariah/sec-lib.js';

const inst = `<xbrl xmlns="http://www.xbrl.org/2003/instance">
<context id="q"><entity><identifier scheme="http://www.sec.gov/CIK">0000000007</identifier></entity><period><startDate>2026-07-01</startDate><endDate>2026-09-30</endDate></period></context>
<context id="i"><entity><identifier scheme="http://www.sec.gov/CIK">0000000007</identifier></entity><period><instant>2026-09-30</instant></period></context>
<context id="seg"><entity><identifier scheme="http://www.sec.gov/CIK">0000000007</identifier><segment><xbrldi:explicitMember dimension="dei:LegalEntityAxis">x:SubMember</xbrldi:explicitMember></segment></entity><period><startDate>2026-07-01</startDate><endDate>2026-09-30</endDate></period></context>
<unit id="usd"><measure>iso4217:USD</measure></unit><unit id="sh"><measure>xbrli:shares</measure></unit>
<unit id="ps"><divide><unitNumerator><measure>iso4217:USD</measure></unitNumerator><unitDenominator><measure>xbrli:shares</measure></unitDenominator></divide></unit>
<unit id="eur"><measure>iso4217:EUR</measure></unit>
<us-gaap:Revenues contextRef="q" unitRef="usd" decimals="-6">5617000000</us-gaap:Revenues>
<us-gaap:Revenues contextRef="seg" unitRef="usd" decimals="-6">2000000000</us-gaap:Revenues>
<us-gaap:NetIncomeLoss contextRef="q" unitRef="usd" decimals="-6">1160000000</us-gaap:NetIncomeLoss>
<us-gaap:NetIncomeLoss contextRef="q" unitRef="usd" decimals="-6">1160000000</us-gaap:NetIncomeLoss>
<us-gaap:LongTermDebt contextRef="i" unitRef="usd" decimals="-6">-5</us-gaap:LongTermDebt>
<us-gaap:EarningsPerShareDiluted contextRef="q" unitRef="ps" decimals="2">1.36</us-gaap:EarningsPerShareDiluted>
<dei:EntityCommonStockSharesOutstanding contextRef="i" unitRef="sh" decimals="INF">853000000</dei:EntityCommonStockSharesOutstanding>
<us-gaap:Cash contextRef="i" unitRef="eur" decimals="-6">7</us-gaap:Cash>
<us-gaap:Goodwill contextRef="i" unitRef="usd" xsi:nil="true"/>
</xbrl>`;
const dir = 'https://www.sec.gov/Archives/edgar/data/7/000000000726000009';
const sub = { filings: { recent: { form: ['424B2', '10-Q'], filingDate: ['2026-11-03', '2026-10-30'], reportDate: ['', '2026-09-30'], accessionNumber: ['0000000007-26-000010', '0000000007-26-000009'] } } };
const files = { [`${dir}/index.json`]: { directory: { item: [{ name: 'x-20260930_htm.xml' }, { name: 'FilingSummary.xml' }] } }, [`${dir}/x-20260930_htm.xml`]: inst };
const get = (u) => files[u] ?? null;
const old = { facts: { 'us-gaap': { Revenues: { units: { USD: [{ start: '2026-04-01', end: '2026-06-30', val: 5000000000, accn: '0000000007-26-000005', form: '10-Q', filed: '2026-07-31' }] } } } } };

test('a filed 10-Q missing from companyfacts is read from its own XBRL instance', () => {
  const cf = withMissingFiling(7, old, sub, get);
  const rev = cf.facts['us-gaap'].Revenues.units.USD;
  assert.equal(rev.length, 2); // the old quarter kept, the dimensioned (subsidiary) figure left out
  assert.deepEqual(rev[1], { start: '2026-07-01', end: '2026-09-30', val: 5617000000, accn: '0000000007-26-000009', form: '10-Q', filed: '2026-10-30' });
  assert.equal(cf.facts['us-gaap'].NetIncomeLoss.units.USD.length, 1); // a repeated fact once
  assert.equal(cf.facts['us-gaap'].LongTermDebt.units.USD[0].val, -5);
  assert.deepEqual(cf.facts['us-gaap'].LongTermDebt.units.USD[0].start, undefined); // an instant: no start
  assert.equal(cf.facts['us-gaap'].EarningsPerShareDiluted.units['USD/shares'][0].val, 1.36);
  assert.equal(cf.facts.dei.EntityCommonStockSharesOutstanding.units.shares[0].val, 853000000);
  assert.equal(cf.facts['us-gaap'].Cash.units.EUR[0].val, 7);
  assert.equal(cf.facts['us-gaap'].Goodwill, undefined); // nil
  assert.equal(old.facts['us-gaap'].Revenues.units.USD.length, 1); // the input is not changed
});

test('a filing companyfacts already holds is not read again', () => {
  const have = { facts: { 'us-gaap': { Revenues: { units: { USD: [{ start: '2026-07-01', end: '2026-09-30', val: 1, accn: '0000000007-26-000009', form: '10-Q', filed: '2026-10-30' }] } } } } };
  let asked = 0;
  assert.equal(withMissingFiling(7, have, sub, (u) => { asked++; return get(u); }), have);
  assert.equal(asked, 0);
  assert.equal(withMissingFiling(7, old, { filings: { recent: { form: ['8-K'], filingDate: ['2026-11-01'], reportDate: [''], accessionNumber: ['a'] } } }, get), old);
});
