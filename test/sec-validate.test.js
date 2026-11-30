import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  unitOf, checkSums, checkEps, checkGross, checkBalance, checkFcf, checkPeriods, checkSplits, checkGolden, bestOffset, likelyCause, compareTv,
  fcfEvidence, summarise, validateStock, checkGaps, compareTtm, epsOf,
} from '../scripts/sec/validate.js';
import { buildStatements, FIELDS } from '../scripts/sec/statements.js';

// a statements object from rows: { label, end, start?, field: value | {value, ...} }
const v = (x, start, end) => (x == null ? { value: null } : typeof x === 'object' ? { start, end, ...x } : { value: x, tag: 'T', start, end, accn: 'a', filed: '2025-01-01' });
const part = (rows) => ({
  labels: rows.map((r) => r.label), ends: rows.map((r) => r.end),
  series: Object.fromEntries(FIELDS.map((f) => [f, rows.map((r) => v(r[f], r.start, r.end))])),
});
const S = (q, y = [], extra = {}) => ({ fq: part(q), fin: part(y), splits: [], twoClass: [], ...extra });
const Q = [['Q1 2024', '2024-01-01', '2024-03-31'], ['Q2 2024', '2024-04-01', '2024-06-30'], ['Q3 2024', '2024-07-01', '2024-09-30'], ['Q4 2024', '2024-10-01', '2024-12-31']]
  .map(([label, start, end]) => ({ label, start, end }));
const FY = { label: '2024', start: '2024-01-01', end: '2024-12-31' };
const bad = (rs) => rs.filter((r) => r.ok === false);

test('unitOf: the rounding unit of a filed figure', () => {
  assert.equal(unitOf(118254000000), 1e6);
  assert.equal(unitOf(1234000), 1e3);
  assert.equal(unitOf(1234567), 1);
  assert.equal(unitOf(2.97), 1);
  assert.equal(unitOf(0), 1);
});

test('sums: four quarters add up to the year within rounding; a gap and a tag change are failures with their cause', () => {
  const ok = S(Q.map((q, i) => ({ ...q, revenue: [100e6, 110e6, 90e6, 101e6][i] })), [{ ...FY, revenue: 401e6 + 1e6 }]);
  assert.equal(bad(checkSums(ok, ['revenue'])).length, 0); // 1 million off with figures in millions: 2.5 units allowed
  const off = S(Q.map((q, i) => ({ ...q, revenue: [100e6, 110e6, 90e6, 101e6][i] })), [{ ...FY, revenue: 410e6 }]);
  assert.equal(bad(checkSums(off, ['revenue']))[0].cause, 'unexplained');
  const gap = S(Q.slice(0, 3).map((q) => ({ ...q, revenue: 1 })), [{ ...FY, revenue: 4 }]);
  assert.equal(bad(checkSums(gap, ['revenue']))[0].cause, 'fewer than four quarters inside the year');
  const tags = S(Q.map((q) => ({ ...q, revenue: { value: 1, tag: 'A' } })), [{ ...FY, revenue: { value: 50, tag: 'B' } }]);
  assert.equal(bad(checkSums(tags, ['revenue']))[0].cause, 'the year and its quarters are under different tags');
});

test('eps: within half a cent or 2%; preferred dividends and two-class explain failures', () => {
  const s = S([{ ...Q[0], eps: 1.5, net_income_common: 15.04e6, diluted_shares: 10e6 }, { ...Q[1], eps: 1.0, net_income_common: { value: 12e6, tag: 'NetIncomeLoss' }, diluted_shares: 10e6, preferred_dividends: 2e6 },
    { ...Q[2], eps: { value: 9, derived: 'x' }, net_income_common: 1, diluted_shares: 1 }]);
  const rs = checkEps(s);
  assert.equal(rs.length, 2); // a derived EPS is not checked
  assert.equal(rs[0].ok, true);
  assert.equal(rs[1].cause, 'preferred dividends (numerator is net income before them)');
  const two = S([{ ...Q[0], eps: 1, net_income_common: 12e6, diluted_shares: 10e6 }], [], { twoClass: ['UndistributedEarningsLossAllocatedToParticipatingSecuritiesBasic'] });
  assert.equal(bad(checkEps(two))[0].cause, 'two-class method (participating securities)');
});

test('gross: filed gross profit = revenue - cost', () => {
  assert.equal(bad(checkGross(S([{ ...Q[0], revenue: 100e6, cost_of_revenue: 60e6, gross_profit: 40e6 }]))).length, 0);
  assert.equal(bad(checkGross(S([{ ...Q[0], revenue: { value: 100e6, tag: 'Revenues' }, cost_of_revenue: 60e6, gross_profit: 30e6 }])))[0].diff, -10e6);
  assert.equal(checkGross(S([{ ...Q[0], revenue: 100, cost_of_revenue: 60, gross_profit: { value: 40, derived: 'x' } }])).length, 0);
});

test('balance: A = L&E and A = L + E (+ temporary equity); no liabilities tag is not checkable', () => {
  const ok = checkBalance(S([{ ...Q[0], total_assets: 100e6, liabilities_and_equity: 100e6, total_liabilities: 60e6, total_equity: 35e6, mezzanine: 5e6 }]));
  assert.deepEqual(ok.map((r) => r.ok), [true, true]);
  const na = checkBalance(S([{ ...Q[0], total_assets: 100, liabilities_and_equity: 100, total_equity: 40 }]));
  assert.deepEqual(na.map((r) => r.ok), [true, null]);
  assert.equal(bad(checkBalance(S([{ ...Q[0], total_assets: 100e6, total_liabilities: 60e6, total_equity: { value: 30e6, tag: 'StockholdersEquity' } }])))[0].diff, 10e6);
});

test('fcf: exactly CFO - capex', () => {
  assert.equal(bad(checkFcf(S([{ ...Q[0], cfo: 30, capex: 9, fcf: 21 }]))).length, 0);
  assert.equal(bad(checkFcf(S([{ ...Q[0], cfo: 30, capex: 9, fcf: 22 }]))).length, 1);
});

test('periods: gaps, duplicates and quarters that do not follow on', () => {
  const s = S([{ ...Q[0], revenue: 1 }, { ...Q[1], revenue: 1 }, { ...Q[3], revenue: 1 }, { ...Q[3], revenue: 1 }]);
  const causes = bad(checkPeriods(s)).map((r) => r.cause);
  assert.ok(causes.includes('gap: 1 quarter(s) missing before it'));
  assert.ok(causes.includes('the same quarter twice'));
  const late = S([{ ...Q[0], revenue: 1 }, { ...Q[1], start: '2024-04-02', revenue: 1 }]);
  assert.equal(bad(checkPeriods(late))[0].cause, 'the quarter does not start the day after the previous one ends');
  assert.equal(bad(checkPeriods(S([], [FY, { ...FY, label: '2026' }])))[0].cause, 'gap: 1 year(s) missing before it');
});

test('splits: a jump a detected split explains is an unadjusted split; EPS halving alone is not', () => {
  const s = S([{ ...Q[0], diluted_shares: 1e9, eps: 4 }, { ...Q[1], diluted_shares: 4e9, eps: 1 }], [], { splits: [{ ratio: 4, date: '2024-08-01' }] });
  const rs = bad(checkSplits(s));
  assert.deepEqual(rs.map((r) => [r.field, r.cause]), [['diluted_shares', 'split of 4 (dated 2024-08-01) not adjusted here'], ['eps', 'split of 4 (dated 2024-08-01) not adjusted here']]);
  assert.equal(bad(checkSplits(S([{ ...Q[0], eps: 2 }, { ...Q[1], eps: 1 }]))).length, 0);
  assert.equal(bad(checkSplits(S([{ ...Q[0], diluted_shares: 1e9 }, { ...Q[1], diluted_shares: 2e9 }])))[0].cause, 'a split-like jump no detected split explains');
});

test('golden: a 10-K value against the year, a 10-Q value against the sum of the quarters to date', () => {
  const s = S(Q.map((q, i) => ({ ...q, cfo: [10, 15, 20, 25][i] })), [{ ...FY, cfo: 70 }]);
  const g = { filings: [{ form: '10-K', start: FY.start, end: FY.end, cfo: { value: 70 } }, { form: '10-Q', start: '2024-01-01', end: '2024-09-30', cfo: { value: 45 } }, { form: '10-Q', start: '2024-01-01', end: '2024-06-30', cfo: { value: 26 } }] };
  assert.deepEqual(checkGolden(s, g).map((r) => [r.ok, r.sec]), [[true, 70], [true, 45], [false, 25]]);
});

test('TradingView comparison: bands, label offsets and likely causes', () => {
  const s = S(Q.map((q, i) => ({ ...q, revenue: [100, 110, 120, 130][i], total_debt: 50, leases: 10, eps: 1.234 })));
  const tv = { labels: ['Q2 2024', 'Q3 2024', 'Q4 2024', 'Q1 2025'], series: { revenue: [100, 110, 120, 130].map((value) => ({ value })), total_debt: [60, 60, 60, 60].map((value) => ({ value })), eps: [1.23, 1.23, 1.23, 1.23].map((value) => ({ value })) } };
  assert.equal(bestOffset(s.fq, tv, (l, off) => { const [q, y] = l.slice(1).split(' ').map(Number), n = y * 4 + q - 1 + off; return `Q${(n % 4) + 1} ${Math.floor(n / 4)}`; }), 1);
  const rs = compareTv(s, tv, null);
  assert.equal(rs[0].cause, 'TradingView labels these periods one later');
  assert.ok(rs.filter((r) => r.field === 'revenue').every((r) => r.ok && r.band === '<=1%'));
  assert.ok(rs.filter((r) => r.field === 'total_debt').every((r) => r.cause === 'TradingView total debt includes lease liabilities'));
  assert.ok(rs.filter((r) => r.field === 'eps').every((r) => r.ok)); // 0.3%: within 1%
  assert.equal(likelyCause('revenue', -5, 5), 'sign');
  assert.equal(likelyCause('revenue', 5, 5000), 'scale x1000');
  assert.equal(likelyCause('eps', 1, 4), 'split ratio 0.25');
  assert.equal(likelyCause('eps', 0.03, 0.034), 'EPS rounding');
  assert.equal(likelyCause('fcf', 70, 100, { cfo: 100 }), 'TradingView FCF = CFO (no capex)');
  assert.equal(likelyCause('revenue', null, 1), 'not in the SEC series');
  assert.equal(likelyCause('revenue', 1, null), 'not in TradingView');
  assert.equal(likelyCause('revenue', 90, 100, { neighbours: [100, null] }), "TradingView's figure is the neighbouring period's");
});

test('fcfEvidence: which capex reading TradingView\'s FCF agrees with', () => {
  const s = S([{ ...Q[0], revenue: 1, cfo: 100, capex: { value: 30, tag: undefined, from: [{ tag: 'PaymentsToAcquirePropertyPlantAndEquipment', value: 20 }, { tag: 'PaymentsToDevelopSoftware', value: 10 }] } }]);
  const tv = { labels: ['Q1 2024'], series: { revenue: [{ value: 1 }], fcf: [{ value: 80 }] } };
  assert.deepEqual(fcfEvidence(s, tv, null), [{ ppeTag: 'PaymentsToAcquirePropertyPlantAndEquipment', software: true, lease: false, rule: false, noSoftware: true, noLease: false, cfoOnly: false }]);
});

test('summarise: counts per check and causes with examples', () => {
  const sum = summarise({ A: [{ check: 'fcf', ok: true }, { check: 'fcf', ok: false, field: 'fcf', cause: 'x', period: 'Q1', sec: 1, other: 2 }], B: [{ check: 'fcf', ok: true }, { check: 'balance', ok: null }] });
  assert.equal(sum.fcf.stocks, 2); assert.equal(sum.fcf.stocksAllPass, 1); assert.equal(sum.fcf.fail, 1); assert.equal(sum.fcf.causes[0].cause, 'fcf: x');
  assert.equal(sum.balance.notCheckable, 1);
});

test('validateStock on real filings: Apple and NVIDIA share counts show no unadjusted split', () => {
  const real = JSON.parse(readFileSync(new URL('./fixtures/sec-splits.json', import.meta.url))).companies;
  for (const t of ['AAPL', 'NVDA']) {
    const rs = validateStock(buildStatements(real[t]), null, null).filter((r) => r.check === 'splits');
    assert.ok(rs.length > 4, t);
    assert.deepEqual(bad(rs), [], t);
  }
});

test('eps (POST-HOC): the unrounded figure must round to the filed cents; a tag 1.00 off is a filer tag error', () => {
  const rs = checkEps(S([{ ...Q[0], eps: 1.5, net_income_common: 15.06e6, diluted_shares: 10e6 }, { ...Q[1], eps: 0.92, net_income_common: 629e6, diluted_shares: 327e6 },
    { ...Q[2], eps: { value: 0.057, split: 10, tag: 'T' }, net_income_common: 0.0571, diluted_shares: 1 }]));
  assert.deepEqual(rs.map((r) => r.ok), [false, false, true]); // 1.506 does not round to 1.50; a split-adjusted figure gets a tenth of the half cent
  assert.equal(rs[0].cause, 'beyond rounding, under 2%');
  assert.equal(rs[1].cause, "filer tag error: the EPS tag disagrees with the filing's own net income / shares");
});

test('gaps: revenue, CFO, EPS or (non-financial) capex missing where the period has its neighbours', () => {
  const rs = checkGaps({ ...S([{ ...Q[0], net_income: 1, cfo: 2 }]), kind: 'general' });
  assert.deepEqual(rs.filter((r) => !r.ok).map((r) => r.field), ['revenue', 'eps', 'capex']);
  assert.deepEqual(checkGaps({ ...S([{ ...Q[0], net_income: 1, cfo: 2 }]), kind: 'bank' }).filter((r) => !r.ok).map((r) => r.field), ['revenue', 'eps']);
});

test('eps_ttm: four quarters summed on each side, SEC unrounded', () => {
  const s = S(Q.map((q) => ({ ...q, revenue: 100, eps: { value: 1.23, unrounded: 1.234 } })));
  const tv = { labels: Q.map((q) => q.label), series: { revenue: Q.map(() => ({ value: 100 })), eps: Q.map(() => ({ value: 1.234 })) } };
  const rs = compareTtm(s, tv);
  assert.equal(rs.length, 1); assert.equal(rs[0].ok, true); assert.ok(Math.abs(rs[0].sec - 4.936) < 1e-9);
  assert.deepEqual(compareTv(s, tv, null).filter((r) => r.field === 'eps').map((r) => r.ok), [true, true, true, true]); // compared unrounded
});

test("tv: a bank's gross revenue at TradingView is named", () => {
  assert.equal(likelyCause('revenue', 177556, 278683, { gross: 278000 }), "TradingView's bank revenue is gross (interest income + noninterest income)");
});

test('golden: a value can name its series (continuing operations)', () => {
  const s = S(Q.map((q, i) => ({ ...q, cfo: 1, cfo_continuing: [10, 15, 20, 25][i] })), [{ ...FY, cfo: 70 }]);
  const rs = checkGolden(s, { filings: [{ form: '10-Q', start: '2024-01-01', end: '2024-09-30', cfo: { value: 45, field: 'cfo_continuing' } }] });
  assert.deepEqual(rs.map((r) => [r.ok, r.field]), [[true, 'cfo_continuing']]);
});

test('eps causes: a sign flipped in the tag, shares at the wrong scale', () => {
  const rs = checkEps(S([{ ...Q[0], eps: 0.18, net_income_common: -10.736e6, diluted_shares: 59.9e6 }, { ...Q[1], eps: -10.95, net_income_common: -859.9e6, diluted_shares: 78545.2 }]));
  assert.deepEqual(rs.map((r) => r.cause), ['filer tag error: EPS tagged with the wrong sign', 'filer tag error: shares or net income tagged at the wrong scale']);
});

test('splits: an EPS halving with steady shares is not a split (a one-off gain the quarter before)', () => {
  const s = S([{ ...Q[0], diluted_shares: 1516.8e6, eps: 0.65 }, { ...Q[1], diluted_shares: 1516.5e6, eps: 0.33 }], [], { splits: [{ ratio: 2, date: '2015-04-28' }] });
  assert.equal(bad(checkSplits(s)).length, 0);
});

test('fcf: a financial company has no FCF by rule, so none is checked', () => {
  assert.equal(checkFcf({ ...S([{ ...Q[0], cfo: 30, capex: 9 }]), kind: 'bank' }).length, 0);
});

test('tv: no SEC borrowings while TradingView shows only the leases', () => {
  assert.equal(likelyCause('total_debt', null, 9.4e6, { leases: 9.43e6 }), 'TradingView total debt is lease liabilities only (no borrowings tagged)');
});

test('sums: a year with no quarter in XBRL is named apart; splits: a x1000 share count is a scale error', () => {
  assert.equal(bad(checkSums(S([], [{ ...FY, revenue: 4 }]), ['revenue']))[0].cause, 'no quarter of the year in XBRL (before its XBRL filings began, or not tagged)');
  assert.equal(bad(checkSplits(S([{ ...Q[0], diluted_shares: 4306 }, { ...Q[1], diluted_shares: 4290e6 }])))[0].cause, 'a share count filed at the wrong scale (x1000)');
});

test('epsOf: unrounded when it rounds to the filed cents, else the filed figure', () => {
  assert.equal(epsOf({ value: 1.5, unrounded: 1.504 }), 1.504);
  assert.equal(epsOf({ value: -1.3, unrounded: -1279.36 }), -1.3);
  assert.equal(epsOf({ value: 0.2, unrounded: 0.2, derived: 'x' }), 0.2);
  assert.equal(epsOf({ value: null }), null);
});
