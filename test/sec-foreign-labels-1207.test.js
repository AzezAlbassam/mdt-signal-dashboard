// POST-HOC 2026-12-07 (plan N3): two 6-K results the parser missed. A table whose first header cell states its unit as a
// bare word ('Thousands, except share counts and per-share amounts': a software company's quarterly statements) was read
// with no unit and dropped; a company whose only revenue line is 'ROYALTY REVENUES' (a drug developer's statement of
// operations) had no revenue line at all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { scaleOf, concept, extract } from '../scripts/sec/foreign.js';

test('a bare Thousands or Millions heading a header cell is the unit', () => {
  assert.equal(scaleOf('Three months ended September 30, Thousands, except share counts and per-share amounts 2025 2026'), 1e3);
  assert.equal(scaleOf('Millions 2025 2026'), 1e6);
  assert.equal(scaleOf('Thousands December 31, 2025 September 30, 2026'), 1e3); // its balance sheet's header
  assert.equal(scaleOf('Thousands of shares'), null); // a count, not the amounts' unit
  assert.equal(scaleOf('thousands of customers joined'), null);
});

test('Royalty revenues alone is the revenue line', () => {
  for (const l of ['ROYALTY REVENUES', 'Royalty revenue']) assert.equal(concept('', l), 'revenue', l);
});

test('a statement with Thousands in its header and the prior year first reads the quarter', () => {
  const html = `<table><tr><td></td><td colspan="3">Three months ended September 30,</td><td colspan="4">Nine months ended September 30,</td></tr>
<tr><td>Thousands, except share counts and per-share amounts</td><td>2025</td><td></td><td>2026</td><td></td><td>2025</td><td></td><td>2026</td></tr>
<tr><td>Revenue</td><td>346,668</td><td></td><td>780,222</td><td></td><td>916,714</td><td></td><td>2,085,698</td></tr>
<tr><td>Cost of revenue</td><td>114,334</td><td></td><td>366,568</td><td></td><td>314,452</td><td></td><td>800,219</td></tr></table>`;
  const f = extract(html, { ccy: 'USD' }).facts.find((x) => x.concept === 'revenue' && x.months === 3 && x.end === '2026-09-30');
  assert.equal(f?.value, 780222e3);
});

test('Interest and finance income is a line that holds interest and maybe more (an upper figure)', () => {
  assert.equal(concept('', 'Interest and finance income'), 'finance_income');
});
