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

test('no price: a bound above 30% of the book equity, or no positive book equity, proves nothing', () => {
  assert.equal(screenStockRange({ ...r, debtUpperBound: 40 }, 0, null, table).state, 'ما ينحكم'); // the price decides
  assert.equal(screenStockRange({ ...r, bookEquity: -5 }, 0, null, table).state, 'ما ينحكم');
  assert.equal(screenStockRange({ ...r, bookEquity: 0 }, 0, null, table).state, 'ما ينحكم');
  assert.equal(screenStockRange({ ...r, bookEquity: null }, 0, null, table).state, 'ما ينحكم');
});

test('an unknown market value is still unknown, and a known one works as before', () => {
  assert.equal(screenStock(r, null, table).state, 'ما ينحكم');
  assert.equal(screenStock(r, undefined, table).state, 'ما ينحكم');
  assert.equal(screenStock({ ...r, debtUpperBound: 40 }, 200, table).state, 'مختلط جائز'); // 40 / 200 = 20%
  assert.equal(screenStock({ ...r, debtUpperBound: 40 }, 110, table).state, 'ما ينحكم');   // 40 / 110 = 36%: a bound never fails
});
