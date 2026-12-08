// review 2026-12-07 (POST-HOC): what the review of the Shariah engine found in the hand reads (withReads) and the lines of
// the 2026-12-07 changes that no test could notice. Each test names the behaviour; each fails when that line is undone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { secInputs, withReads, factsAsOf } from '../engine/sec-facts.js';
import { screenStock, purificationIllicit } from '../engine/shariah.js';

const f = (start, end, val) => ({ start, end, val, form: '10-Q', filed: end, fy: 2026, fp: 'Q' });
const i = (end, val) => ({ end, val, form: '10-Q', filed: end });
const ns = (tags) => Object.fromEntries(Object.entries(tags).map(([k, v]) => [k, { units: { USD: v } }]));
const co = (us) => ({ entityName: 'X', facts: { 'us-gaap': us, dei: { EntityCommonStockSharesOutstanding: { units: { shares: [i('2026-10-25', 100)] } } } } });
const Q2 = ['2026-04-01', '2026-06-30'], Q3 = ['2026-07-01', '2026-09-30'], SIC = { fail: [], review: [], companies: {} };
// revenue 2,000,000; cash 122.4M and 116.2M: the cash minimum is 160,185 (8.0% of revenue), so R3 fails on it
const cashCo = (extra = {}) => secInputs(co(ns({ Revenues: [f(...Q2, 2000e3), f(...Q3, 2000e3)], CashAndCashEquivalentsAtCarryingValue: [i(Q2[1], 122357e3), i(Q3[1], 116182e3)],
  LongTermDebt: [i(Q3[1], 10)], DebtCurrent: [i(Q3[1], 0)], StockholdersEquity: [i(Q3[1], 500)], ...extra })), { yieldPct: 5.47 });
const screen = (r, mv = 1e9) => screenStock({ sic: '3674', ...r }, mv, SIC);

test('a hand read of the interest, exact or a maximum within 5%, removes the cash minimum: the filing beats our own estimate', () => {
  const r = cashCo();
  assert.ok(r.illicitFloorCash && r.illicitFloor > 160e3);
  assert.deepEqual(screen(r).failed, ['R3']);
  for (const [illicit, paid] of [[{ v: 60e3, where: 'note 5' }, 60e3], [{ ceil: 90e3, where: 'other income, net' }, 90e3], [{ v: 0, where: 'no interest earned' }, 0]]) {
    const x = withReads(r, { end: Q3[1], illicit }), name = JSON.stringify(illicit);
    assert.deepEqual([x.illicit, x.illicitFloor, 'illicitFloorCash' in x], [paid, null, false], name);
    assert.deepEqual([screen(x).state, screen(x).failed], ['مختلط جائز', []], name);
    assert.equal(purificationIllicit(x), paid, name);
  }
  // a maximum above 5% of revenue is not applied (it proves nothing), so the minimum stays and still decides
  const high = withReads(r, { end: Q3[1], illicit: { ceil: 150e3, where: 'other income, net' } });
  assert.deepEqual(high, r);
  assert.deepEqual(screen(high).failed, ['R3']);
});

// (POST-HOC 2026-12-08, C2: the cash minimum, 160,185, is the floor of this company before the read; the read removes it
// and the tagged 150,000 it stood above comes back, so the result below is as it was)
test('a TAGGED net-interest floor above the read stays: tagged evidence against the read keeps the cautious fail', () => {
  assert.ok(cashCo({ InterestIncomeExpenseNonoperatingNet: [f(...Q3, 150e3)] }).illicitFloorCash);
  const r = cashCo({ InterestIncomeExpenseNonoperatingNet: [f(...Q3, 150e3)] });
  const x = withReads(r, { end: Q3[1], illicit: { v: 60e3, where: 'note 5' } });
  assert.deepEqual([x.illicit, x.illicitFloor, x.illicitFloorTag], [60e3, 150e3, 'InterestIncomeExpenseNonoperatingNet']);
  assert.deepEqual(screen(x).failed, ['R3']);
  assert.equal(purificationIllicit(x), 150e3);
});

test('a hand-read minimum that replaces the cash minimum is no longer called a cash minimum, and a read beside it does not remove it', () => {
  const r = cashCo();
  const x = withReads(r, { end: Q3[1], illicit: { floor: 200e3, where: 'interest income, net' } });
  assert.deepEqual([x.illicitFloor, x.illicitFloorRead, 'illicitFloorCash' in x], [200e3, 'interest income, net', false]);
  // a smaller read minimum leaves the cash minimum in place, named as such
  const low = withReads(r, { end: Q3[1], illicit: { floor: 100e3, where: 'interest income, net' } });
  assert.deepEqual([low.illicitFloor, low.illicitFloorCash, low.illicitFloorRead], [r.illicitFloor, r.illicitFloorCash, undefined]);
  // the read minimum is the filing's own figure: an exact read beside it does not remove it
  assert.equal(withReads(r, { end: Q3[1], illicit: { floor: 200e3, v: 250e3, where: 'note 5' } }).illicitFloor, 200e3);
});

// SHMD's shape: a read that counts whole instruments "as the most the borrowings can be"
const P = { start: '2026-01-01', end: '2026-06-30' };
const noDebt = { period: P, revenue: 1000, illicit: 10, illicitEstimated: false, debt: null, debtHigh: null, debtUpperBound: 400, bookEquity: -35, shares: 10 };
const ceil = { end: P.end, debt: { ceil: 48, where: 'note 6: four loan lines plus both convertible instruments whole' } };

test('a debt read that is only a maximum (debt.ceil) can prove a pass, never a fail', () => {
  const r = withReads(noDebt, ceil);
  assert.deepEqual([r.debt, r.debtHigh, r.debtUpperBound, r.debtUpperBoundRead, r.debtRead], [null, null, 48, ceil.debt.where, undefined]);
  const pass = screen(r, 1000); // 48 / 1000 = 4.8%
  assert.deepEqual([pass.state, pass.debtUpper, pass.numbers.debtRatio], ['مختلط جائز', true, 0.048]);
  const open = screen(r, 100);  // 48%: the true debt may be lower, so «ما ينحكم», not «غير جائز»
  assert.deepEqual([open.state, open.failed], ['ما ينحكم', []]);
  assert.ok(open.missing.includes('debt'));
  // the same figure read as the exact debt does fail there: the difference the field makes
  assert.deepEqual(screen(withReads(noDebt, { end: P.end, debt: { v: 48, where: 'note 6' } }), 100).failed, ['R2']);
  // another period's read is ignored
  assert.equal(withReads(noDebt, { ...ceil, end: '2026-03-31' }), noDebt);
});

test('beside a debt figure from the statements, the read maximum is the high reading: the lower one alone can fail', () => {
  // the 6-K reader's shape: no line it is sure is debt (0), all liabilities less leases as the high reading
  const r = withReads({ ...noDebt, debt: 0, debtHigh: 150, debtPartial: true, debtUpperBound: null }, ceil);
  assert.deepEqual([r.debt, r.debtHigh, r.debtUpperBound, r.debtUpperBoundRead, r.debtRead, 'debtPartial' in r], [0, 48, 48, ceil.debt.where, undefined, false]);
  const pass = screen(r, 1000);
  assert.deepEqual([pass.state, pass.numbers.debtRatio], ['مختلط جائز', 0.048]); // on the maximum, not on 0
  const open = screen(r, 100);
  assert.deepEqual([open.state, open.failed, open.missing], ['ما ينحكم', [], ['debtRange']]);
  // tagged debt above 30% fails by itself, read or no read; a maximum under the tagged debt is no high reading
  const tagged = withReads({ ...noDebt, debt: 40, debtUpperBound: null }, ceil);
  assert.deepEqual([tagged.debt, tagged.debtHigh], [40, 48]);
  assert.deepEqual(screen(tagged, 100).failed, ['R2']);
  assert.equal(withReads({ ...noDebt, debt: 60, debtUpperBound: null }, ceil).debtHigh, null);
});

test('an exact debt read clears the mark of a partial reading (the high reading is then no liabilities bound)', () => {
  const partial = { ...noDebt, debt: 5, debtHigh: 400, debtPartial: true, debtUpperBound: null };
  const r = withReads(partial, { end: P.end, debt: { v: 50, zero: 300, where: 'note 7' } });
  assert.deepEqual([r.debt, r.debtHigh, 'debtPartial' in r], [50, 350, false]);
  assert.deepEqual(screen(r, 1000).missing, ['debtRange']); // 5% to 35%: two readings of debt lines, not 'debtBound'
  assert.deepEqual(screen(partial, 1000).missing, ['debtBound']);
});

test('an exact interest read or an accepted maximum settles the stock: the old high reading, open mark and published total go', () => {
  const open = { ...noDebt, debt: 0, illicit: 2, illicitHigh: 90, illicitOpen: true, illicitPublished: 120, illicitTag: 'InterestIncomeOther' };
  assert.deepEqual(screen(open).missing, ['illicitRange']);
  for (const illicit of [{ v: 3, where: 'note 9' }, { ceil: 3, where: 'interest and other income' }]) {
    const r = withReads(open, { end: P.end, illicit }), name = JSON.stringify(illicit);
    assert.deepEqual([r.illicit, r.illicitHigh, r.illicitOpen, r.illicitPublished], [3, null, false, null], name);
    assert.deepEqual([screen(r).state, screen(r).missing], ['مختلط جائز', []], name);
    assert.equal(purificationIllicit(r), 3, name);
  }
});

test('a floor that decides R3 is purified at least, beside an open reading too (no lending line tagged)', () => {
  const r = { ...noDebt, debt: 0, revenue: 100, illicit: 20, illicitEstimated: true, illicitOpen: true, illicitFloor: 8, illicitFloorTag: 'InterestIncomeExpenseNet', bookEquity: 500, shares: 4 };
  assert.equal(purificationIllicit(r), 8);
  const v = screen(r);
  assert.deepEqual([v.state, v.failed, v.numbers.purificationPerShare], ['غير جائز', ['R3'], 2]);
});

test('factsAsOf: a fact filed on the date itself is included', () => {
  const cf = { facts: { 'us-gaap': { Revenues: { units: { USD: [{ end: 'a', val: 1, filed: '2026-08-04' }, { end: 'b', val: 2, filed: '2026-08-05' }, { end: 'c', val: 3, filed: '2026-08-06' }] } } } } };
  assert.deepEqual(factsAsOf(cf, '2026-08-05').facts['us-gaap'].Revenues.units.USD.map((x) => x.val), [1, 2]);
});

test('the annual mode ends with its company: the next one is read by quarters again, also after an error', () => {
  const year = co(ns({ Revenues: [f('2025-07-01', '2026-06-30', 400)] })), quarter = co(ns({ Revenues: [f(...Q2, 90), f(...Q3, 100)] }));
  assert.deepEqual(secInputs(year, { yieldPct: 5, annual: true }).period.start, '2025-07-01');
  assert.deepEqual([secInputs(quarter, { yieldPct: 5 }).period.start, secInputs(quarter, { yieldPct: 5 }).revenue], [Q3[0], 100]);
  assert.throws(() => secInputs(null, { yieldPct: 5, annual: true }));
  assert.equal(secInputs(quarter, { yieldPct: 5 }).period.start, Q3[0]);
});

test('a cover count and a weighted count that agree outvote net income / EPS: an EPS tagged a million times too big does not make the share count (an oilfield-services 10-Q, Q3 2024)', () => {
  // as filed 2024-11-07: net income 571,000,000, basic EPS tagged 650,000 (printed 0.65), weighted 881,000,000, cover
  // 878,501,985. Net income / EPS is 878 shares; both tagged counts were dropped for it, and a fund's past report showed
  // 88% of the holding to purify
  const hal = (eps, extra = {}) => secInputs({ entityName: 'X', facts: { dei: { EntityCommonStockSharesOutstanding: { units: { shares: [i('2026-10-25', 878501985)] } } },
    'us-gaap': { ...ns({ Revenues: [f(...Q3, 5697e6)], NetIncomeLoss: [f(...Q3, 571e6)] }), EarningsPerShareBasic: { units: { 'USD/shares': [f(...Q3, eps)] } },
      WeightedAverageNumberOfSharesOutstandingBasic: { units: { shares: [f(...Q3, 881e6)] } }, ...extra } } }, { yieldPct: 5 });
  const r = hal(650000);
  assert.equal(r.sharesMV, 878501985); assert.equal(r.shares, 878501985); assert.equal(r.sharesSource, 'cover');
  assert.equal(hal(0.65).sharesMV, 878501985);
  // one tagged count alone, far from net income / EPS, is still the unit error (the weighted count in thousands)
  const lone = secInputs({ entityName: 'X', facts: { dei: {}, 'us-gaap': { ...ns({ Revenues: [f(...Q3, 1000)], NetIncomeLoss: [f(...Q3, -18131100)] }),
    EarningsPerShareBasic: { units: { 'USD/shares': [f(...Q3, -0.1)] } }, WeightedAverageNumberOfSharesOutstandingBasic: { units: { shares: [f(...Q3, 181311)] } } } } }, { yieldPct: 5 });
  assert.equal(lone.sharesMV, null);
  // two tagged counts a thousand times apart do not agree: net income / EPS still settles which one is right
  const apart = hal(0.65, { WeightedAverageNumberOfSharesOutstandingBasic: { units: { shares: [f(...Q3, 881e3)] } } });
  assert.equal(apart.sharesMV, 878501985);
});
