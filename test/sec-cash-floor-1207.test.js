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

test('a tagged interest figure is never replaced by the minimum', () => {
  const r = run(base(413e3, { InvestmentIncomeInterest: [f(...Q3, 5e3)] }));
  assert.equal(r.illicit, 5e3);
  assert.equal(r.illicitFloorCash, undefined);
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
