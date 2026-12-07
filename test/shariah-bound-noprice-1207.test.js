// POST-HOC 2026-12-07: with no price at all (a market value somewhere from zero up), the debt test's denominator is at
// least the book equity. A liabilities bound within 30% of a positive book equity therefore proves the pass without any
// price; before, the bound was used only beside a positive market value, so these stocks waited for a price.
import test from 'node:test';
import assert from 'node:assert/strict';
import { screenStock, screenStockRange } from '../engine/shariah.js';

const table = { fail: [], review: [], companies: {} };
const r = { period: { start: '2026-07-01', end: '2026-09-30' }, sic: '3670', revenue: 1000, illicit: 10, illicitEstimated: false,
  debt: null, debtUpperBound: 20, bookEquity: 100, shares: 10 };

test('no price: a liabilities bound within 30% of the book equity alone proves the debt test', () => {
  const v = screenStockRange(r, 0, null, table);
  assert.equal(v.state, 'مختلط جائز');
  assert.equal(v.debtUpper, true);
  assert.equal(v.bound, 'max');
  assert.ok(Math.abs(v.numbers.debtRatio - 0.2) < 1e-9);
});

// review 2026-12-07 (POST-HOC): these two could not fail (the range reports an R2 fail at its low end as «ما ينحكم» too,
// and an unknown price is unjudged whatever the bound branch does): they now look at the no-price end itself and at what
// the bound was used for
test('no price: a bound above 30% of the book equity, or no positive book equity, proves nothing', () => {
  for (const x of [{ debtUpperBound: 40 }, { bookEquity: -5 }, { bookEquity: 0 }, { bookEquity: null }]) {
    const v = screenStock({ ...r, ...x }, 0, table); // the no-price end of the range
    assert.equal(v.state, 'ما ينحكم', JSON.stringify(x));
    assert.deepEqual(v.failed, [], JSON.stringify(x)); // a bound never fails
    assert.equal(v.debtUpper, false, JSON.stringify(x));
    assert.ok(v.missing.includes('debt'), JSON.stringify(x));
    const range = screenStockRange({ ...r, ...x }, 0, null, table);
    assert.equal(range.state, 'ما ينحكم', JSON.stringify(x));
    assert.equal(range.bound, undefined, JSON.stringify(x));
  }
});

test('an unknown market value is still unknown, and a known one works as before', () => {
  for (const mv of [null, undefined]) {
    const v = screenStock(r, mv, table);
    assert.equal(v.state, 'ما ينحكم');
    assert.equal(v.debtUpper, false); // not read as "no price": the bound (20% of the book equity) is not used
    assert.ok(v.missing.includes('debt') && v.missing.includes('marketValue'), v.missing.join());
  }
  const pass = screenStock({ ...r, debtUpperBound: 40 }, 200, table); // 40 / 200 = 20%
  assert.deepEqual([pass.state, pass.debtUpper, pass.numbers.debtRatio], ['مختلط جائز', true, 0.2]);
  const open = screenStock({ ...r, debtUpperBound: 40 }, 110, table); // 40 / 110 = 36%: a bound never fails
  assert.deepEqual([open.state, open.failed, open.debtUpper], ['ما ينحكم', [], false]);
});
