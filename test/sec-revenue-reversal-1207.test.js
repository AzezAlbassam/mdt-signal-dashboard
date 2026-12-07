// POST-HOC 2026-12-07 (plan N3): a quarter whose revenue the company itself tags below zero (a reversal of revenue booked
// earlier: a collaboration's earlier revenue taken back) has no revenue in that quarter, so any exact interest income fails
// R3 as for a company reporting 0. G6.6 stays for every other negative revenue: a quarter derived from the annual figure
// (annual minus three quarters) below zero is bad data, unjudged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { secInputs } from '../engine/sec-facts.js';
import { screenStock } from '../engine/shariah.js';

const f = (start, end, val, o = {}) => ({ start, end, val, form: '10-Q', filed: o.filed ?? end, fy: 2026, fp: 'Q', ...o });
const i = (end, val) => ({ end, val, form: '10-Q', filed: end });
const ns = (tags) => Object.fromEntries(Object.entries(tags).map(([k, v]) => [k, { units: { USD: v } }]));
const co = (us) => ({ entityName: 'X', facts: { 'us-gaap': us, dei: { EntityCommonStockSharesOutstanding: { units: { shares: [i('2026-10-25', 100)] } } } } });
const bs = (e) => ({ LongTermDebt: [i(e, 10)], DebtCurrent: [i(e, 0)], StockholdersEquity: [i(e, 500)] });
const SIC = { fail: [], review: [] };

test('a tagged quarter of negative revenue is a reversal: no revenue, exact interest fails R3', () => {
  const r = secInputs(co(ns({ Revenues: [f('2026-07-01', '2026-09-30', -188)], InvestmentIncomeInterest: [f('2026-07-01', '2026-09-30', 9323)], ...bs('2026-09-30') })), { yieldPct: 5 });
  assert.equal(r.revenue, -188);
  assert.equal(r.revenueReversal, true);
  const v = screenStock({ ...r, sic: '2836' }, 1e6, SIC);
  assert.equal(v.state, 'غير جائز');
  assert.deepEqual(v.failed, ['R3']);
});

test('a negative quarter derived from the annual figure stays bad data (G6.6), unjudged', () => {
  const q = (s, e, v) => f(s, e, v, { fy: 2025 });
  const r = secInputs(co(ns({
    Revenues: [q('2025-01-01', '2025-03-31', 100), q('2025-04-01', '2025-06-30', 100), q('2025-07-01', '2025-09-30', 100), { start: '2025-01-01', end: '2025-12-31', val: 250, form: '10-K', filed: '2026-02-20', fy: 2025, fp: 'FY' }],
    InvestmentIncomeInterest: [{ start: '2025-10-01', end: '2025-12-31', val: 5, form: '10-K', filed: '2026-02-20', fy: 2025, fp: 'FY' }], ...bs('2025-12-31'),
  })), { yieldPct: 5 });
  assert.equal(r.period?.derived, true);
  assert.equal(r.revenue, -50);
  assert.equal(r.revenueReversal, undefined);
  assert.equal(screenStock({ ...r, sic: '2836' }, 1e6, SIC).state, 'ما ينحكم');
});

test('the stock page says why a reversal quarter fails on any interest', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../pages/stocks.app.js', import.meta.url), 'utf8');
  assert.match(src, /r\.revenueReversal \? ' · إيرادات الربع بالسالب في قوائم الشركة نفسها/);
});
