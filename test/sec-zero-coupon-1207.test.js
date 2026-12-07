// POST-HOC 2026-12-07 (plan M17/N1; the owner: settle what is left by the most correct reading). Convertible notes at a
// 0.00% coupon COUNT as borrowing in the debt test. They had stayed in the high reading only, waiting for Al Rajhi
// Capital, who did not answer. The research of 2026-11-22 leans this way: Al Rajhi Capital's own zakat book files
// convertible bonds as a debt with its interest; AAOIFI SS19 item 7 forbids a benefit stipulated in a loan (the right to
// convert); no Islamic index provider carves them out of total debt. Our reading, not a fatwa: one line reverses it
// (scripts/shariah/sec-lib.js ZERO_COUNTS).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { zeroCouponOf, countZero, ZERO_COUNTS } from '../scripts/shariah/sec-lib.js';

test('the 0.00% table no longer takes notes out of the debt', () => {
  assert.equal(ZERO_COUNTS, true);
  const table = JSON.parse(readFileSync(new URL('../data/shariah/zero-coupon.json', import.meta.url), 'utf8')).companies;
  assert.ok(Object.keys(table).length >= 5);   // the record of what was read stays
  for (const cik of Object.keys(table)) assert.equal(zeroCouponOf(cik), null);
});

test('a hand read of debt with 0.00% notes beside it gives one figure, the notes included', () => {
  const read = { end: '2026-09-30', debt: { v: 100, zero: 20, where: '10-Q note 7' }, illicit: { v: 1 } };
  const r = countZero(read);
  assert.equal(r.debt.v, 120);
  assert.equal(r.debt.zero, 0);
  assert.match(r.debt.where, /^10-Q note 7 \(with the 0\.00% convertible notes, 20\)$/);
  assert.equal(r.illicit, read.illicit);
  assert.equal(read.debt.v, 100);   // the saved read itself is not changed
  const plain = { end: '2026-09-30', debt: { v: 100, where: 'x' } };
  assert.equal(countZero(plain), plain);
  assert.equal(countZero(null), null);
  assert.equal(countZero(undefined), undefined);
});
