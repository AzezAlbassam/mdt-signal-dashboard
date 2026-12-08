// POST-HOC 2026-12-07 (plan N3; the owner: settle what is left by the most correct reading). A company that prints no
// interest income at all is estimated on the cautious side (Al Rajhi's own R3, decision A8), and an estimate above 5%
// proved nothing. A minimum now proves the fail: the SMALLER of the quarter's two balances of cash and cash equivalents
// alone (no securities, no unexplained current assets) at ONE TENTH of the corporate yield. When even that is above 5% of
// a positive revenue, R3 fails. Only for a balance of 25 million dollars or more: a smaller one may sit in an operating
// account that pays nothing. The tenth and the 25 million are our margins, not a published body's: the owner can reverse them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { secInputs } from '../engine/sec-facts.js';
import { screenStock } from '../engine/shariah.js';

const f = (start, end, val) => ({ start, end, val, form: '10-Q', filed: end, fy: 2026, fp: 'Q' });
const i = (end, val) => ({ end, val, form: '10-Q', filed: end });
const ns = (tags) => Object.fromEntries(Object.entries(tags).map(([k, v]) => [k, { units: { USD: v } }]));
const co = (us) => ({ entityName: 'X', facts: { 'us-gaap': us, dei: { EntityCommonStockSharesOutstanding: { units: { shares: [i('2026-10-25', 100)] } } } } });
const Q2 = ['2026-04-01', '2026-06-30'], Q3 = ['2026-07-01', '2026-09-30'];
const base = (rev, extra = {}) => co(ns({ Revenues: [f(...Q2, rev), f(...Q3, rev)], CashAndCashEquivalentsAtCarryingValue: [i(Q2[1], 122357e3), i(Q3[1], 116182e3)],
  LongTermDebt: [i(Q3[1], 10)], DebtCurrent: [i(Q3[1], 0)], StockholdersEquity: [i(Q3[1], 500)], ...extra }));
const SIC = { fail: [], review: [] }, run = (cf) => secInputs(cf, { yieldPct: 5.47 });

test('cash so large that a tenth of the yield on its smaller balance is above 5% of revenue: R3 fails', () => {
  const r = run(base(413e3));
  const want = 116182e3 * 0.547 / 100 * 92 / 365;
  assert.ok(Math.abs(r.illicitFloor - want) < 1e-6, String(r.illicitFloor));
  assert.deepEqual(r.illicitFloorCash, { balance: 116182e3, yieldPct: 0.547 });
  assert.equal(r.illicitEstimated, true);
  const v = screenStock({ ...r, sic: '3674' }, 1e9, SIC);
  assert.equal(v.state, 'غير جائز');
  assert.deepEqual(v.failed, ['R3']);
});

test('an estimate above 5% whose minimum is under 5% stays unjudged; one under 5% still passes', () => {
  const mid = run(base(10000e3));
  assert.equal(mid.illicitFloor, null);
  assert.equal(mid.illicitFloorCash, undefined);
  assert.equal(screenStock({ ...mid, sic: '3674' }, 1e9, SIC).state, 'ما ينحكم');
  const low = run(base(1e9));
  assert.equal(low.illicitFloor, null);
  assert.equal(screenStock({ ...low, sic: '3674' }, 1e9, SIC).state, 'مختلط جائز');
});

test('securities and unexplained current assets are not in the minimum; no revenue is left to the other rules', () => {
  const sec = run(co(ns({ Revenues: [f(...Q2, 30e3), f(...Q3, 30e3)], CashAndCashEquivalentsAtCarryingValue: [i(Q2[1], 26e6), i(Q3[1], 26e6)], ShortTermInvestments: [i(Q2[1], 900e6), i(Q3[1], 900e6)],
    AssetsCurrent: [i(Q2[1], 2000e6), i(Q3[1], 2000e6)], LongTermDebt: [i(Q3[1], 10)], DebtCurrent: [i(Q3[1], 0)], StockholdersEquity: [i(Q3[1], 500)] })));
  assert.equal(sec.illicitFloorCash.balance, 26e6);
  assert.equal(run(base(0)).illicitFloorCash, undefined);
});

// review 2026-12-07 (POST-HOC): this test could not fail: a tagged interest line above zero is itself a floor, which
// hides a cash minimum whether or not the guard is there. The guard matters where a figure is tagged that is no floor:
// a combined line (interest with other income) and an interest line of exactly zero
test('a tagged interest figure is never replaced by the minimum', () => {
  const r = run(base(413e3, { InvestmentIncomeInterest: [f(...Q3, 5e3)] }));
  assert.equal(r.illicit, 5e3);
  assert.equal(r.illicitFloorCash, undefined);
  for (const tag of [{ InterestAndOtherIncome: [f(...Q3, 5e3)] }, { InvestmentIncomeInterest: [f(...Q3, 0)] }]) {
    const x = run(base(413e3, tag)), name = Object.keys(tag)[0];
    assert.deepEqual([x.illicit, x.illicitTag, x.illicitFloor, x.illicitFloorCash], [tag[name][0].val, name, null, undefined], name);
    assert.equal(screenStock({ ...x, sic: '3674' }, 1e9, SIC).state, 'مختلط جائز', name); // 1.2% at most; exactly none
  }
});

// POST-HOC 2026-12-08 (C2): a tagged floor (a net interest line) and the cash minimum are both minimums of the same
// income, so the larger one is the floor; the tagged one was kept even when the cash minimum was larger
test('of a tagged floor and the cash minimum, the larger is the floor', () => {
  const cash = 116182e3 * 0.547 / 100 * 92 / 365;
  const small = run(base(413e3, { InterestIncomeExpenseNet: [f(...Q3, 1e3)] })); // 1 thousand of net interest: under the cash minimum
  assert.ok(Math.abs(small.illicitFloor - cash) < 1e-6, String(small.illicitFloor));
  assert.equal(small.illicitFloorTag, null);
  assert.deepEqual(small.illicitFloorCash, { balance: 116182e3, yieldPct: 0.547 });
  assert.deepEqual(screenStock({ ...small, sic: '3674' }, 1e9, SIC).failed, ['R3']);
  const large = run(base(413e3, { InterestIncomeExpenseNet: [f(...Q3, 400e3)] })); // above it: the tagged line stays
  assert.deepEqual([large.illicitFloor, large.illicitFloorTag, large.illicitFloorCash], [400e3, 'InterestIncomeExpenseNet', undefined]);
});

// review 2026-12-07 (POST-HOC): "the smaller of the two balances" needs both. With the closing balance alone, cash that
// arrived on the quarter's last day (a listing, a placement) proved a minimum of interest that was never earned
const rest = { LongTermDebt: [i(Q3[1], 10)], DebtCurrent: [i(Q3[1], 0)], StockholdersEquity: [i(Q3[1], 500)] };
const none = (r, name) => {
  assert.deepEqual([r.illicitFloor, r.illicitFloorCash], [null, undefined], name);
  assert.equal(screenStock({ ...r, sic: '3674' }, 1e9, SIC).state, 'ما ينحكم', name);
};
test('with one of the two balances missing there is no minimum', () => {
  none(run(co(ns({ Revenues: [f(...Q2, 2e6), f(...Q3, 2e6)], CashAndCashEquivalentsAtCarryingValue: [i(Q3[1], 300e6)], ...rest }))), 'no opening balance');
  // (the same company with its opening balance: 1 million, the smaller of the two, proves nothing either)
  none(run(co(ns({ Revenues: [f(...Q2, 2e6), f(...Q3, 2e6)], CashAndCashEquivalentsAtCarryingValue: [i(Q2[1], 1e6), i(Q3[1], 300e6)], ...rest }))), 'opening 1M');
});

// review 2026-12-07 (POST-HOC): the opening balance is the one at the day before the quarter starts; it was looked for
// at the end of the previous quarter of TAGGED revenue, which is another date when that quarter is missing or the
// revenue was read by hand
test('the opening balance is the one at the day before the quarter starts', () => {
  // the first quarter with revenue: no earlier revenue quarter at all
  none(run(co(ns({ Revenues: [f(...Q3, 2e6)], CashAndCashEquivalentsAtCarryingValue: [i(Q2[1], 1e6), i(Q3[1], 300e6)], ...rest }))), 'first revenue quarter');
  // revenue read by hand for Q3 while the tagged revenue stops at Q1: 400M at the end of 2025 is not the opening balance
  none(secInputs(co(ns({ Revenues: [f('2025-10-01', '2025-12-31', 2e6), f('2026-01-01', '2026-03-31', 2e6)],
    CashAndCashEquivalentsAtCarryingValue: [i('2025-12-31', 400e6), i(Q2[1], 1e6), i(Q3[1], 300e6)], ...rest })),
  { yieldPct: 5.47, revenueRead: { start: Q3[0], end: Q3[1], form: '10-Q', filed: '2026-11-05', v: 2e6, where: 'statement' } }), 'revenue read');
  // a quarter of revenue not tagged: 30M at March 31 is not this quarter's opening balance, 400M at June 30 is
  const gap = run(co(ns({ Revenues: [f('2026-01-01', '2026-03-31', 2e6), f(...Q3, 2e6)],
    CashAndCashEquivalentsAtCarryingValue: [i('2026-03-31', 30e6), i(Q2[1], 400e6), i(Q3[1], 300e6)], ...rest })));
  assert.deepEqual(gap.illicitFloorCash, { balance: 300e6, yieldPct: 0.547 });
  assert.ok(Math.abs(gap.illicitFloor - 300e6 * 0.547 / 100 * 92 / 365) < 1e-6);
});

// POST-HOC 2026-12-08 (C2): this test asked for the tagged floor (150,000) under a larger cash minimum (160,185); the
// larger of the two minimums is the floor now, and a tagged floor above the cash minimum is not replaced
test('a tagged floor under the cash minimum gives way to it; one above it stays and the cash minimum is not named', () => {
  const r = run(base(2000e3, { InterestIncomeExpenseNonoperatingNet: [f(...Q3, 150e3)] }));
  assert.ok(Math.abs(r.illicitFloor - 116182e3 * 0.547 / 100 * 92 / 365) < 1e-6, String(r.illicitFloor));
  assert.deepEqual([r.illicitFloorTag, r.illicitFloorCash], [null, { balance: 116182e3, yieldPct: 0.547 }]);
  const above = run(base(2000e3, { InterestIncomeExpenseNonoperatingNet: [f(...Q3, 170e3)] }));
  assert.deepEqual([above.illicitFloor, above.illicitFloorTag, above.illicitFloorCash], [170e3, 'InterestIncomeExpenseNonoperatingNet', undefined]);
});

test('a balance under 25 million proves nothing, however small the revenue', () => {
  const r = run(co(ns({ Revenues: [f(...Q2, 30145), f(...Q3, 30145)], CashAndCashEquivalentsAtCarryingValue: [i(Q2[1], 1180518), i(Q3[1], 4533866)],
    LongTermDebt: [i(Q3[1], 10)], DebtCurrent: [i(Q3[1], 0)], StockholdersEquity: [i(Q3[1], 500)] })));
  assert.equal(r.illicitFloor, null);
  assert.equal(r.illicitFloorCash, undefined);
  const big = run(co(ns({ Revenues: [f(...Q2, 30145), f(...Q3, 30145)], CashAndCashEquivalentsAtCarryingValue: [i(Q2[1], 24.9e6), i(Q3[1], 400e6)],
    LongTermDebt: [i(Q3[1], 10)], DebtCurrent: [i(Q3[1], 0)], StockholdersEquity: [i(Q3[1], 500)] })));
  assert.equal(big.illicitFloorCash, undefined);
});

test('the stock page says the minimum is our reading of the cash, not the company\'s figure', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../pages/stocks.app.js', import.meta.url), 'utf8');
  assert.match(src, /r\.illicitFloorCash \? `الشركة ما تنشر إيراد فوائدها، فحسبنا أقل ما يمكن/);
});
