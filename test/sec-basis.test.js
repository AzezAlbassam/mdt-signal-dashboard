// The share basis of the SEC statements (statements.js POST-HOC fourth round; shadow.js (f); validate.js "basis"):
// share counts tagged 1,000 times too big, a split ledger that counted one basis change twice, a ledger that cannot
// reconcile the filings, net income in a period with discontinued operations, a 10-K filed without XBRL.
// Synthetic companies and numbers only, worked by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, fixShareScale, detectSplits, basisBreak, buildStatements } from '../scripts/sec/statements.js';
import { tenKsWithoutFacts } from '../scripts/sec/load-statements.js';
import { checkBasis } from '../scripts/sec/validate.js';
import { cell, secInfo } from '../scripts/site/shadow.js';

let n = 0;
const acc = () => `0000000000-00-${String(++n).padStart(6, '0')}`;
const d = (start, end, val, filed, o = {}) => ({ start, end, val, accn: o.accn ?? acc(), fy: +end.slice(0, 4), fp: o.fp ?? 'Q1', form: o.form ?? '10-Q', filed });
const i = (end, val, filed, o = {}) => ({ end, val, accn: o.accn ?? acc(), fy: +end.slice(0, 4), fp: 'Q1', form: o.form ?? '10-Q', filed });
const cfOf = (tags, dei = {}) => ({ cik: 1, entityName: 'Synthetic Widgets Inc.', facts: {
  'us-gaap': Object.fromEntries(Object.entries(tags).map(([t, [unit, rows]]) => [t, { units: { [unit]: rows } }])),
  dei: Object.fromEntries(Object.entries(dei).map(([t, rows]) => [t, { units: { shares: rows } }])) } });

test('fixShareScale: a weighted count tagged 1,000 times too big is divided back when the filing\'s outstanding count fits', () => {
  // one 10-Q: a $12M loss, EPS -0.12 on 100M shares, tagged as 100,000,000,000 (the scale of thousands on a count in units)
  const a = 'q1', f = '2026-05-15', q = ['2026-01-01', '2026-03-31'];
  const cf = cfOf({ NetIncomeLoss: ['USD', [d(...q, -12e6, f, { accn: a })]], EarningsPerShareDiluted: ['USD/shares', [d(...q, -0.12, f, { accn: a })]],
    WeightedAverageNumberOfDilutedSharesOutstanding: ['shares', [d(...q, 100e9, f, { accn: a })]], CommonStockSharesOutstanding: ['shares', [i('2026-03-31', 104e6, f, { accn: a })]] });
  const { fixed } = fixShareScale(cf);
  assert.deepEqual(fixed.map((x) => [x.factor, x.asTagged]), [[0.001, 100e9]]);
  const s = buildStatements(cf);
  assert.equal(s.fq.series.diluted_shares[0].value, 100e6);
  assert.equal(s.fq.series.eps[0].value, -0.12); // agrees with net income / shares now: not refused
  assert.deepEqual(s.refused, []);
  // no outstanding count near 100M in the filing: the other reading (an EPS tagged too big) is not ruled out, nothing moves
  const lone = cfOf({ NetIncomeLoss: ['USD', [d(...q, -12e6, f, { accn: 'b' })]], EarningsPerShareDiluted: ['USD/shares', [d(...q, -0.12, f, { accn: 'b' })]],
    WeightedAverageNumberOfDilutedSharesOutstanding: ['shares', [d(...q, 100e9, f, { accn: 'b' })]], CommonStockSharesOutstanding: ['shares', [i('2026-03-31', 101e9, f, { accn: 'b' })]] });
  assert.deepEqual(fixShareScale(lone).fixed, []);
});

test('fixShareScale: a count is not multiplied back when the filing\'s outstanding count says its net income is the mis-scaled figure', () => {
  // net income tagged in dollars for thousands (-500,000,000 for -500,000), 10M shares, EPS -0.05: r = 1,000
  const q = ['2023-07-01', '2023-09-30'], f = '2023-11-14';
  const cf = cfOf({ NetIncomeLoss: ['USD', [d(...q, -500e6, f, { accn: 'c' })]], EarningsPerShareDiluted: ['USD/shares', [d(...q, -0.05, f, { accn: 'c' })]],
    WeightedAverageNumberOfDilutedSharesOutstanding: ['shares', [d(...q, 10e6, f, { accn: 'c' })]], CommonStockSharesOutstanding: ['shares', [i('2023-09-30', 10.2e6, f, { accn: 'c' })]] });
  assert.deepEqual(fixShareScale(cf).fixed, []);
});

test('detectSplits: a pair whose window holds splits already found is not another split', () => {
  // a 1-for-5 then a 1-for-8 reverse split. One period refiled across both says 1/40, another across the second only says
  // 1/8: the ledger is 1/5 (dated by the 1/8 pair's old filing, already on its basis) then 1/8, never 1/40 x 1/8.
  const W = 'WeightedAverageNumberOfDilutedSharesOutstanding';
  const cf = cfOf({ [W]: ['shares', [d('2024-04-01', '2024-06-30', 1100, '2024-08-09'), d('2024-04-01', '2024-06-30', 27.5, '2026-05-11'),
    d('2025-01-01', '2025-03-31', 300, '2025-05-12'), d('2025-01-01', '2025-03-31', 37.5, '2026-05-11')]] });
  const { splits } = detectSplits(cf);
  assert.deepEqual(splits.map((x) => [+x.ratio.toFixed(6), x.date, x.window[0]]), [[0.2, '2025-05-12', '2024-08-09'], [0.125, '2026-05-11', '2025-05-12']]);
  assert.equal(basisBreak(cf, splits), null); // the filings agree on today's basis
  // two 2-for-1 splits, and a period refiled across both (x4): two splits, not three (x16)
  const two = cfOf({ [W]: ['shares', [d('2024-01-01', '2024-03-31', 100, '2024-05-10'), d('2024-01-01', '2024-03-31', 200, '2024-08-09'),
    d('2024-07-01', '2024-09-30', 210, '2024-11-08'), d('2024-07-01', '2024-09-30', 420, '2025-02-07'),
    d('2023-10-01', '2023-12-31', 95, '2024-02-20'), d('2023-10-01', '2023-12-31', 380, '2025-02-07')]] });
  assert.deepEqual(detectSplits(two).splits.map((x) => [x.ratio, x.date]), [[2, '2024-08-09'], [2, '2025-02-07']]);
});

test('basisBreak: a 1-for-200 reverse split no pair names leaves per-share figures filed before it refused, with the reason', () => {
  const Y = ['2024-01-01', '2024-12-31'], Q = ['2025-01-01', '2025-03-31'];
  // the 10-K of 2025-03-01 (before the split): 2024 at 20M shares, EPS -0.50; the 10-Q of 2025-05-15 (after it) restates
  // 2024's count to 100,000 and its year-end outstanding from 20.4M to 102,000; 200 is beyond the split ratios read
  const cf = cfOf({
    NetIncomeLoss: ['USD', [d(...Y, -10e6, '2025-03-01', { form: '10-K', fp: 'FY' }), d(...Q, -3e6, '2025-05-15')]],
    EarningsPerShareDiluted: ['USD/shares', [d(...Y, -0.5, '2025-03-01', { form: '10-K', fp: 'FY' }), d(...Q, -27.27, '2025-05-15')]],
    WeightedAverageNumberOfDilutedSharesOutstanding: ['shares', [d(...Y, 20e6, '2025-03-01', { form: '10-K', fp: 'FY' }), d(...Y, 100e3, '2025-05-15'), d(...Q, 110e3, '2025-05-15')]],
    CommonStockSharesOutstanding: ['shares', [i('2024-12-31', 20.4e6, '2025-03-01', { form: '10-K' }), i('2024-12-31', 102e3, '2025-05-15'), i('2025-03-31', 115e3, '2025-05-15')]],
  });
  const { splits } = detectSplits(cf);
  assert.deepEqual(splits, []);
  const b = basisBreak(cf, splits);
  assert.equal(b.date, '2025-05-15');
  assert.match(b.reason, /200\.0 times apart/);
  const s = buildStatements(cf);
  assert.equal(s.basisBreak.date, '2025-05-15');
  const y = s.fin.labels.indexOf('2024');
  assert.equal(s.fin.series.eps[y].value, null); assert.equal(s.fin.series.eps[y].was, -0.5); assert.equal(s.fin.series.eps[y].refused, b.reason);
  assert.equal(s.fin.series.net_income[y].value, -10e6); // net income is not per share: kept
  const q = s.fq.labels.indexOf('Q1 2025');
  assert.equal(s.fq.series.eps[q].value, -27.27); // filed after the break, on today's basis: kept
  assert.ok(s.refused.some((r) => r.field === 'eps' && r.period === 'FY 2024'));
  // one stray count (a tag error in one filing) is not a basis: no break
  const stray = cfOf({ WeightedAverageNumberOfDilutedSharesOutstanding: ['shares', [d(...Y, 20e6, '2025-03-01', { form: '10-K', fp: 'FY' }), d(...Y, 33e6, '2026-03-01', { form: '10-K', fp: 'FY' })]] });
  assert.equal(basisBreak(stray, []), null);
});

test('shadow cell: with discontinued operations and no diluted share count, net income is net income to common less them', () => {
  const series = { eps: [{ value: null }], eps_continuing: [{ value: -40, unrounded: -40 }], diluted_shares: [{ value: null }],
    net_income: [{ value: -6e6 }], net_income_common: [{ value: -6e6 }], discontinued: [{ value: -2e6 }] };
  assert.deepEqual(cell('net_income', series, 0), { value: -4e6, basis: 'continuing operations', total: -6e6 });
  assert.equal(cell('eps', series, 0).value, -40);
  // a continuing EPS the loader refused says its own reason
  const refused = { ...series, eps_continuing: [{ value: null, refused: 'per-share figures filed before 2025-05-15 are on a basis ...' }] };
  assert.match(cell('eps', refused, 0).why, /per-share figures filed before/);
  assert.equal(cell('net_income', refused, 0).value, -4e6);
});

test('validate checkBasis: a share count 1,000 times off, the basis break, EPS over 100 times the price, the page\'s net income empty', () => {
  const row = (x) => [x];
  const s = {
    fq: { labels: ['Q1 2026'], series: { diluted_shares: row({ value: 116e9 }), shares_outstanding: row({ value: 127e6 }) } },
    fin: { labels: ['2025'], ends: ['2025-12-31'], series: { eps: row({ value: null }), eps_continuing: row({ value: -4.35e6 }), diluted_shares: row({ value: null }), shares_outstanding: row({ value: null }),
      net_income: row({ value: -4.3e6 }), net_income_common: row({ value: null }), discontinued: row({ value: -2.6e6 }) } },
    basisBreak: { date: '2025-11-14', accn: '0000000000-25-000001', reason: 'x' },
  };
  const bad = checkBasis(s, 3.08).filter((r) => r.ok === false).map((r) => `${r.field}: ${r.cause.split(':')[0]}`);
  assert.deepEqual(bad, [
    'diluted_shares: diluted and outstanding share counts 1,000 times apart',
    'per-share: per-share history refused',
    'eps: EPS over 100 times today\'s price',
    'net_income: the page\'s net income is empty where the SEC\'s is filed',
  ]);
  const good = { fq: { labels: [], series: {} }, fin: { labels: ['2025'], series: { eps: row({ value: 2.5 }), net_income: row({ value: 250e6 }) } } };
  assert.ok(checkBasis(good, 40).every((r) => r.ok));
});

test('a 10-K filed without XBRL: found from the submissions, and the site says so instead of "no 10-K yet"', () => {
  const sub = { filings: { recent: { form: ['10-Q', '10-K', '10-Q'], accessionNumber: ['a3', 'k1', 'a2'], reportDate: ['2026-03-31', '2025-12-31', '2025-09-30'], filingDate: ['2026-05-15', '2026-03-20', '2025-11-14'] } } };
  const cf = cfOf({ NetIncomeLoss: ['USD', [d('2026-01-01', '2026-03-31', -1e6, '2026-05-15', { accn: 'a3' })]] });
  const bare = tenKsWithoutFacts(sub, cf, '');
  assert.deepEqual(bare, [{ accn: 'k1', period: '2025-12-31', filed: '2026-03-20' }]);
  assert.deepEqual(tenKsWithoutFacts(sub, cf, '2025-12-31'), []); // a year the statements already hold
  const info = secInfo({ fq: { labels: [], ends: [], series: {} }, fin: { labels: [], ends: [], series: {} }, tenKNoXbrl: bare });
  assert.match(info.why.fin, /10-K for the year ended 31 Dec 2025, filed 20 Mar 2026\) was filed without XBRL data/);
  assert.match(secInfo({ fq: { labels: [], ends: [], series: {} }, fin: { labels: [], ends: [], series: {} } }).why.fin, /no annual report \(10-K\) yet/);
});
