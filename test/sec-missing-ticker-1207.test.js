// POST-HOC 2026-12-07: SEC's company_tickers.json leaves out a listed company (Roku) whose own SEC submissions name the
// ticker, so the stock had "no CIK" and no verdict. Such a ticker is added from a short checked list, never over SEC's own row.
import test from 'node:test';
import assert from 'node:assert/strict';
import { companies } from '../scripts/shariah/sec-lib.js';

const rows = (extra = {}) => ({ ...Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [i, { cik_str: i + 1, ticker: `T${i}`, title: `Co ${i}` }])), ...extra });

test('a ticker SEC\'s list leaves out is added with the CIK of its own submissions', () => {
  const c = companies(() => rows());
  assert.deepEqual(c.filter((x) => x.ticker === 'ROKU'), [{ cik: '0001428439', ticker: 'ROKU', title: 'ROKU, INC' }]);
});

test('SEC\'s own row wins when the list has the ticker', () => {
  const c = companies(() => rows({ x: { cik_str: 77, ticker: 'ROKU', title: 'Other' } }));
  assert.deepEqual(c.filter((x) => x.ticker === 'ROKU'), [{ cik: '0000000077', ticker: 'ROKU', title: 'Other' }]);
});
