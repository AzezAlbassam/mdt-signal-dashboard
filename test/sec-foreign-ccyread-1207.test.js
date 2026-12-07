// POST-HOC 2026-12-07 (plan N3): the reporting currency of a 6-K whose statements print only '$'. A software company's
// statements state no currency and the document's one '€' (a share capital note) made its dollars euros; a miner's interim
// statements moved to US dollars after its last annual report (in Canadian dollars) and were refused. Two readers' read of
// the quarter's revenue, in a currency, settles it when the read equals the figure the parser found; nothing else changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { foreignInputs } from '../scripts/sec/foreign-shariah.js';

const doc = (title, note) => `<p>CONDENSED CONSOLIDATED STATEMENT OF OPERATIONS${title}</p>
<table><tr><td>Thousands</td><td>Three Months ended September 30, 2025</td><td>Three Months ended September 30, 2026</td></tr>
<tr><td>Revenue</td><td>$ 4,000</td><td>$ 5,000</td></tr><tr><td>Interest income</td><td>10</td><td>20</td></tr><tr><td>Net income</td><td>300</td><td>400</td></tr></table>
<p>CONDENSED CONSOLIDATED BALANCE SHEETS${title}</p>
<table><tr><td>Thousands</td><td>As of December 31, 2025</td><td>As of September 30, 2026</td></tr>
<tr><td>Cash and cash equivalents</td><td>1,000</td><td>1,100</td></tr><tr><td>Total current assets</td><td>3,000</td><td>3,100</td></tr>
<tr><td>Total assets</td><td>9,000</td><td>9,500</td></tr><tr><td>Borrowings</td><td>500</td><td>600</td></tr><tr><td>Accounts payable</td><td>400</td><td>450</td></tr>
<tr><td>Total liabilities</td><td>2,000</td><td>2,100</td></tr><tr><td>Total shareholders' equity</td><td>7,000</td><td>7,400</td></tr>
<tr><td>Total liabilities and shareholders' equity</td><td>9,000</td><td>9,500</td></tr></table><p>Notes. ${'Other notes. '.repeat(30)}${note}</p>`;
function fake(html) {
  const base = 'https://www.sec.gov/Archives/edgar/data/1/';
  const sub = { sic: '7372', fiscalYearEnd: '1231', name: 'Test SpA', filings: { recent: { form: ['6-K'], filingDate: ['2026-11-12'], reportDate: [''],
    accessionNumber: ['0000000001-26-000003'], size: [900000], primaryDocument: ['c.htm'] } } };
  const files = { [`${base}000000000126000003/index.json`]: JSON.stringify({ directory: { item: [{ name: 'ex99.htm', size: 1000 }] } }), [`${base}000000000126000003/ex99.htm`]: html };
  return { sub, get: (u, json = true) => (files[u] == null ? null : json ? JSON.parse(files[u]) : files[u]) };
}
const fx = { close: (c) => ({ USD: 1, EUR: 1.15, CAD: 0.7 })[c] ?? null, avg: (c) => ({ USD: 1, EUR: 1.15, CAD: 0.7 })[c] ?? null, rate: () => 2 };
const run = (html, read, cf = null) => { const f = fake(html); return foreignInputs('0000000001', f.sub, cf, { get: f.get, fx, avgYield: () => 4, today: '2026-12-01', read }); };
const rd = (v, ccy) => ({ end: '2026-09-30', revenue: { start: '2026-07-01', end: '2026-09-30', v, ccy, where: 'hand read' } });

test('a stray euro sign in a note: the readers\' dollar read of the revenue settles the currency', () => {
  const html = doc('', 'The split was made through a share capital increase of €12,123,744.48.');
  assert.equal(run(html, null).foreign.ccy, 'EUR'); // as before, without a read
  const r = run(html, rd(5000e3, 'USD'));
  assert.equal(r.foreign.ccy, 'USD'); assert.equal(r.revenue, 5000e3);
  assert.equal(run(html, rd(5100e3, 'USD')).foreign.ccy, 'EUR'); // a read of another figure settles nothing
});

test('interim statements in dollars after a Canadian-dollar annual report: settled by a read in dollars only', () => {
  const html = doc(' (Expressed in thousands of US dollars)', '');
  const cf = { facts: { 'ifrs-full': { Assets: { units: { CAD: [{ form: '40-F', filed: '2026-03-01', end: '2025-12-31', val: 1 }] } } } } };
  assert.match(run(html, null, cf).foreignError, /balance sheet states USD, the annual XBRL CAD/);
  const r = run(html, rd(5000e3, 'USD'), cf);
  assert.equal(r.foreign.ccy, 'USD'); assert.equal(r.revenue, 5000e3);
  assert.match(run(html, rd(5000e3, 'CAD'), cf).foreignError, /balance sheet states USD/);
});

test('the same for a company without revenue: its read of 0 in dollars', () => {
  const html = doc(' (Expressed in thousands of US dollars)', '').replace(/<tr><td>Revenue<\/td>.*?<\/tr>/, '');
  const cf = { facts: { 'ifrs-full': { Assets: { units: { CAD: [{ form: '40-F', filed: '2026-03-01', end: '2025-12-31', val: 1 }] } } } } };
  const r = run(html, rd(0, 'USD'), cf);
  assert.equal(r.foreign?.ccy, 'USD'); assert.equal(r.revenue, 0);
  assert.match(run(html, rd(0, 'CAD'), cf).foreignError, /balance sheet states USD/);
});
