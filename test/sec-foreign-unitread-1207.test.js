// POST-HOC 2026-12-07 (plan N3): a 6-K whose statements state no unit anywhere in their text (the titles, "in millions of
// US dollars", are images) had its figures set aside, so the company had no period. Two readers' hand read of the period's revenue settles the unit: only
// when it equals the document's own revenue figure for that period times 1, a thousand, a million or a billion; the same
// unit then applies to that document's other figures and its balance sheet. Any other read, or none, leaves them unused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { foreignInputs } from '../scripts/sec/foreign-shariah.js';

const doc = `<p>Income statement</p>
<table><tr><td></td><td>Three months ended September 30, 2025</td><td>Three months ended September 30, 2026</td></tr>
<tr><td>Total revenue</td><td>4,000</td><td>5,000</td></tr><tr><td>Interest income</td><td>10</td><td>20</td></tr><tr><td>Net income</td><td>300</td><td>400</td></tr></table>
<p>Balance sheet</p>
<table><tr><td></td><td>As of December 31, 2025</td><td>As of September 30, 2026</td></tr>
<tr><td>Cash and cash equivalents</td><td>1,000</td><td>1,100</td></tr><tr><td>Total current assets</td><td>3,000</td><td>3,100</td></tr>
<tr><td>Total assets</td><td>9,000</td><td>9,500</td></tr><tr><td>Borrowings</td><td>500</td><td>600</td></tr><tr><td>Accounts payable</td><td>400</td><td>450</td></tr>
<tr><td>Total liabilities</td><td>2,000</td><td>2,100</td></tr><tr><td>Total shareholders' equity</td><td>7,000</td><td>7,400</td></tr>
<tr><td>Total liabilities and shareholders' equity</td><td>9,000</td><td>9,500</td></tr></table>`;
const base = 'https://www.sec.gov/Archives/edgar/data/1/';
const sub = { sic: '1000', fiscalYearEnd: '1231', name: 'Test SA', filings: { recent: { form: ['6-K', '20-F'], filingDate: ['2026-10-30', '2026-03-01'], reportDate: ['', '2025-12-31'],
  accessionNumber: ['0000000001-26-000001', '0000000001-26-000002'], size: [900000, 900000], primaryDocument: ['a.htm', 'b.htm'] } } };
const files = { [`${base}000000000126000001/index.json`]: JSON.stringify({ directory: { item: [{ name: 'ex99.htm', size: 1000 }] } }), [`${base}000000000126000001/ex99.htm`]: doc,
  // (C1, POST-HOC 2026-12-08: the annual report's cover and document; without them the ADS ratio is an error, not 1)
  [`${base}000000000126000002/R1.htm`]: '<p>Title of 12(b) Security Common shares Trading Symbol X</p>', [`${base}000000000126000002/b.htm`]: '<p>Annual report</p>' };
const get = (u, json = true) => (files[u] == null ? null : json ? JSON.parse(files[u]) : files[u]);
const usd = { close: (c) => (c === 'USD' ? 1 : null), avg: (c) => (c === 'USD' ? 1 : null), rate: () => null };
const cf = { entityName: 'Test SA', facts: { 'ifrs-full': { Revenue: { units: { USD: [{ start: '2025-01-01', end: '2025-12-31', val: 1, form: '20-F', fy: 2025, fp: 'FY', filed: '2026-03-01' }] } } } } };
const run = (read) => foreignInputs('0000000001', sub, cf, { get, fx: usd, avgYield: () => 4, today: '2026-12-01', read });
const rd = (v, end = '2026-09-30') => ({ end, revenue: { start: '2026-07-01', end, v, ccy: 'USD', where: 'hand read, income statement' } });

test('without a read, figures with no unit stated stay unused', () => {
  assert.match(run(null).foreignError, /no quarterly or half-year revenue|no 6-K results exhibit/);
});

test('a read equal to the figure times a million gives the document that unit, balance sheet included', () => {
  const r = run(rd(5000e6));
  assert.equal(r.period?.end, '2026-09-30');
  assert.equal(r.revenue, 5000e6);
  assert.equal(r.illicit, 20e6);
  assert.equal(r.bookEquity, 7400e6);
  assert.equal(r.debt, 600e6);
});

test('a read at no power of a thousand, or of another quarter, settles nothing', () => {
  assert.match(run(rd(5100e6)).foreignError, /no quarterly or half-year revenue|no 6-K results exhibit/);
  assert.match(run(rd(5000e5)).foreignError, /no quarterly or half-year revenue|no 6-K results exhibit/);
  assert.match(run(rd(4000e6, '2025-09-30')).foreignError, /hand read of 2025-09-30, not of the latest period 2026-09-30/);
});
