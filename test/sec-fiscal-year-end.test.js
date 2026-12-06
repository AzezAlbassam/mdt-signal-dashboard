import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStatements, annualReports, fiscalYearEnds } from '../scripts/sec/statements.js';

// POST-HOC 2026-12-06 (second fix of the C1 fault, after 8006223): a fiscal year is a 12-month period that ends on the company's
// own fiscal-year end as its annual reports state it, not any 12-month figure that some 10-K happens to tag. 8006223 accepted
// every day of the year on which any 10-K tagged ANY 12-month figure; one stray calendar-year fact per 10-K then let quarter-end
// and calendar "years" back in. Each case below is built on the shape found in one stock's filings (scratchpad fyfix/).
// Rule (scripts/sec/statements.js fiscalYearEnds): the fiscal-year ends are (a) the period of each annual report (10-K, 10-K405,
// 10-KSB, 10-KT, 20-F, 40-F and amendments) in the company's filing index, unless that report is a transition period (a 10-KT,
// or its own XBRL shows no 12-month period ending on its period date), and (b) the comparative years an annual report presents
// on its own fiscal-year day (k years back, within 8 days) with a statement line (revenue, net income, operating cash flow or
// EPS). A year column is kept when it ends within 8 days of one of them.

let n = 0;
const f = (start, end, val, form, accn, filed) => ({ start, end, val, form, fp: /^10-Q/.test(form) ? 'Q3' : 'FY', fy: +end.slice(0, 4), accn: accn ?? `0000000000-00-${String(++n).padStart(6, '0')}`, filed: filed ?? end.replace(/-\d\d$/, '-28') });
const cfOf = (tags) => ({ cik: 1, entityName: 'Test Co', facts: { 'us-gaap': Object.fromEntries(Object.entries(tags).map(([t, rows]) => [t, { units: { [/^EarningsPerShare/.test(t) ? 'USD/shares' : 'USD']: rows } }])) } });
// a 10-K accession with its own year and comparatives (same accn for every fact)
const tenK = (accn, filed, years, form = '10-K') => years.map(([s, e, v]) => f(s, e, v, form, accn, filed));

test('pattern: one calendar-year fact per June 10-K does not make December "years"', () => {
  const ni = [...tenK('k25', '2025-08-06', [['2023-07-01', '2024-06-30', 3], ['2024-07-01', '2025-06-30', 4]]),
    ...tenK('k26', '2026-08-05', [['2024-07-01', '2025-06-30', 4], ['2025-07-01', '2026-06-30', 5]])];
  const stray = [f('2024-01-01', '2024-12-31', 9, '10-K', 'k25', '2025-08-06'), f('2025-01-01', '2025-12-31', 9, '10-K', 'k26', '2026-08-05')];
  const s = buildStatements(cfOf({ NetIncomeLoss: ni, GrossProfit: stray }), { annual: [{ accn: 'k25', form: '10-K', period: '2025-06-30' }, { accn: 'k26', form: '10-K', period: '2026-06-30' }] });
  assert.deepEqual(s.fin.ends, ['2024-06-30', '2025-06-30', '2026-06-30']);
});

test('pattern: calendar-year net income in a March 10-K (a restatement note) is not a fiscal year', () => {
  const ni = [...tenK('k11', '2011-09-23', [['2009-04-01', '2010-03-31', 1], ['2010-04-01', '2011-03-31', 2]]),
    f('2009-01-01', '2009-12-31', -16, '10-K', 'k11', '2011-09-23'), f('2010-01-01', '2010-12-31', 16, '10-K', 'k11', '2011-09-23')];
  const s = buildStatements(cfOf({ NetIncomeLoss: ni }), { annual: [{ accn: 'k11', form: '10-K', period: '2011-03-31' }] });
  assert.deepEqual(s.fin.ends, ['2010-03-31', '2011-03-31']);
  // the same without the filing index (the XBRL alone: the latest 12-month end the 10-K could have filed)
  assert.deepEqual(buildStatements(cfOf({ NetIncomeLoss: ni })).fin.ends, ['2010-03-31', '2011-03-31']);
});

test('pattern: a July 10-K that tags its own year with June dates does not add June "years"', () => {
  const ni = [...tenK('k22', '2022-09-29', [['2020-08-01', '2021-07-31', -20], ['2021-08-01', '2022-07-31', 5]]),
    f('2020-07-01', '2021-06-30', -14, '10-K', 'k22', '2022-09-29'), f('2021-07-01', '2022-06-30', 5, '10-K', 'k22', '2022-09-29')];
  const s = buildStatements(cfOf({ NetIncomeLoss: ni }), { annual: [{ accn: 'k22', form: '10-K', period: '2022-07-31' }] });
  assert.deepEqual(s.fin.ends, ['2021-07-31', '2022-07-31']);
});

test('pattern: a change from September to December years keeps the real years only', () => {
  // FY to 30 Sep 2021 (10-K), a transition quarter Oct-Dec 2021 (10-QT), FY 2022 to 31 Dec (10-K), FY 2023 (10-K)
  const ni = [...tenK('k21', '2021-12-14', [['2019-10-01', '2020-09-30', 35], ['2020-10-01', '2021-09-30', -65]]),
    ...tenK('k22', '2023-03-08', [['2020-10-01', '2021-09-30', -65], ['2022-01-01', '2022-12-31', 118]]),
    f('2021-01-01', '2021-09-30', -57, '10-Q'), f('2021-10-01', '2021-12-31', 21, '10-K', 'k22', '2023-03-08'), // the transition quarter, filed in the 10-K: read as its "year" before
    ...tenK('k23', '2024-03-06', [['2022-01-01', '2022-12-31', 118], ['2023-01-01', '2023-12-31', 60]])];
  const aro = [f('2021-01-01', '2021-12-31', 1, '10-K', 'k22', '2023-03-08')]; // a note's calendar 2021 (asset retirement obligations)
  const dps = [f('2021-10-01', '2022-06-30', 0.9, '10-Q'), f('2022-07-01', '2022-09-30', 0.3, '10-Q')]; // 9M + quarter: Oct 2021 - Sep 2022
  const s = buildStatements(cfOf({ NetIncomeLoss: ni, AssetRetirementObligationAccretionExpense: aro, CommonStockDividendsPerShareDeclared: dps }), {
    annual: [{ accn: 'k21', form: '10-K', period: '2021-09-30' }, { accn: 'qt', form: '10-QT', period: '2021-12-31' }, { accn: 'k22', form: '10-K', period: '2022-12-31' }, { accn: 'k23', form: '10-K', period: '2023-12-31' }] });
  assert.deepEqual(s.fin.ends, ['2020-09-30', '2021-09-30', '2022-12-31', '2023-12-31']);
});

test('pattern: after a change to September years, a derived December "year" from the 10-Qs is not a fiscal year', () => {
  const rev = [...tenK('k24', '2025-03-03', [['2023-01-01', '2023-12-31', 1], ['2024-01-01', '2024-12-31', 2]]),
    ...tenK('k26', '2026-11-18', [['2023-10-01', '2024-09-28', 4], ['2024-09-29', '2025-09-27', 5], ['2025-09-28', '2026-09-30', 6]])];
  // a line filed in the 10-Qs only (income from continuing operations): its 9M to Sep 2025 + the quarter to Dec 2025 = calendar 2025
  const cont = [f('2025-01-01', '2025-09-30', 3, '10-Q'), f('2025-10-01', '2025-12-31', 1, '10-Q')];
  const s = buildStatements(cfOf({ Revenues: rev, IncomeLossFromContinuingOperations: cont }), { annual: [{ accn: 'k24', form: '10-K', period: '2024-12-31' }, { accn: 'k26', form: '10-K', period: '2026-09-30' }] });
  assert.ok(!s.fin.ends.includes('2025-12-31'), s.fin.ends.join(' '));
  for (const e of ['2023-12-31', '2024-09-28', '2024-12-31', '2025-09-27', '2026-09-30']) assert.ok(s.fin.ends.includes(e), e); // own years and the 10-K's comparatives
});

test('pattern (foreign reader): an investee\'s 12 months to 30 November in the 40-F and 6-Ks are not fiscal years', () => {
  // the foreign reader hands buildStatements its 40-F facts as 10-K and its 6-K facts as 10-Q
  const ni = [f('2022-01-01', '2022-12-31', 1, '10-Q'), f('2022-12-01', '2023-11-30', 7, '10-Q'),
    ...tenK('a24', '2025-03-28', [['2023-01-01', '2023-12-31', 2], ['2024-01-01', '2024-12-31', 3]]),
    f('2022-12-01', '2023-11-30', 7, '10-K', 'a24', '2025-03-28'), f('2023-12-01', '2024-11-30', 8, '10-K', 'a24', '2025-03-28')];
  const s = buildStatements(cfOf({ NetIncomeLoss: ni }), { annual: [{ accn: 'a22', form: '40-F', period: '2022-12-31' }, { accn: 'a23', form: '40-F', period: '2023-12-31' }, { accn: 'a24', form: '40-F', period: '2024-12-31' }] });
  assert.deepEqual(s.fin.ends, ['2022-12-31', '2023-12-31', '2024-12-31']);
});

test('regression: the January years of its 20-F era stay; the 11-month transition to December is no 12-month year', () => {
  const ni = [...tenK('f19', '2019-03-29', [['2017-02-01', '2018-01-31', -1], ['2018-02-01', '2019-01-31', -2]], '20-F'),
    f('2019-02-01', '2019-12-31', -3, '20-F', 'f20', '2020-04-30'), // the transition period, 11 months
    ...tenK('k20', '2021-03-31', [['2018-02-01', '2019-01-31', -2], ['2020-01-01', '2020-12-31', -4]]),
    ...tenK('k21', '2022-03-17', [['2020-01-01', '2020-12-31', -4], ['2021-01-01', '2021-12-31', -5]])];
  const amort = [f('2019-01-01', '2019-12-31', 1, '10-Q')]; // a 10-Q's calendar 2019 (amortisation)
  // the domestic loader reads 10-K/10-Q forms only, so the 20-F's own facts give no column; its period comes from the index
  const s = buildStatements(cfOf({ NetIncomeLoss: ni, AmortizationOfIntangibleAssets: amort, DepreciationDepletionAndAmortization: amort }), {
    annual: [{ accn: 'f19', form: '20-F', period: '2019-01-31' }, { accn: 'f20', form: '20-F', period: '2019-12-31' }, { accn: 'k20', form: '10-K', period: '2020-12-31' }, { accn: 'k21', form: '10-K', period: '2021-12-31' }] });
  assert.deepEqual(s.fin.ends, ['2019-01-31', '2020-12-31', '2021-12-31']);
});

test('regression: October years before the change, the March year the company presents, and the March years after', () => {
  // the 10-K to Oct 2009 and the 10-KT to Mar 2010 carry no XBRL; the 10-K for FY2011 presents FY Oct 2008, FY Oct 2009,
  // the year to 31 Mar 2010 ("fiscal year ended March 31, 2010" in its later 10-Ks) and FY2011
  const ni = [...tenK('k11', '2011-05-25', [['2007-11-01', '2008-10-31', 1], ['2008-11-01', '2009-10-31', 2], ['2009-04-01', '2010-03-31', 3], ['2010-04-01', '2011-03-31', 4]]),
    ...tenK('k12', '2012-05-23', [['2008-11-01', '2009-10-31', 2], ['2009-04-01', '2010-03-31', 3], ['2010-04-01', '2011-03-31', 4], ['2011-04-01', '2012-03-31', 5]])];
  const annual = [{ accn: 'k08', form: '10-K', period: '2008-10-31' }, { accn: 'k09', form: '10-K', period: '2009-10-31' }, { accn: 'kt10', form: '10-KT', period: '2010-03-31' }, { accn: 'k11', form: '10-K', period: '2011-03-31' }, { accn: 'k12', form: '10-K', period: '2012-03-31' }];
  const s = buildStatements(cfOf({ NetIncomeLoss: ni }), { annual });
  assert.deepEqual(s.fin.ends, ['2009-10-31', '2010-03-31', '2011-03-31', '2012-03-31']);
});

test('fiscalYearEnds: a 10-KT with no XBRL is a transition, not a fiscal-year end; none known keeps every year', () => {
  assert.deepEqual(fiscalYearEnds(cfOf({}), [{ accn: 'kt', form: '10-KT', period: '2010-03-31' }, { accn: 'k', form: '10-K', period: '2009-10-31' }]), ['2009-10-31']);
  assert.deepEqual(fiscalYearEnds(cfOf({}), []), []);
});

test('annualReports: annual reports of every page of the filing index from 2009, amendments and transition reports included', () => {
  const sub = { filings: { recent: { form: ['10-Q', '10-K', '20-F', '8-K'], reportDate: ['2026-03-31', '2025-12-31', '2019-01-31', ''], accessionNumber: ['a', 'b', 'c', 'd'] },
    files: [{ name: 'p1.json', filingTo: '2012-01-01' }, { name: 'p0.json', filingTo: '2005-01-01' }] } };
  const pages = { 'https://data.sec.gov/submissions/p1.json': { form: ['10-KT', '40-F/A'], reportDate: ['2010-03-31', '2011-12-31'], accessionNumber: ['e', 'f'] } };
  assert.deepEqual(annualReports(sub, (u) => pages[u]).map((x) => x.accn), ['b', 'c', 'e', 'f']);
});

// Regressions found by the measurement on every US stock of out-6 (scratchpad fyfix/pre.mjs): true years a first draft lost.
test('regression: the last year on the old March year end, shown only in a later 20-F beside the nine-month transition', () => {
  const ni = [...tenK('f17', '2018-03-20', [['2014-04-01', '2015-03-31', -212], ['2016-01-01', '2016-12-31', 1], ['2017-01-01', '2017-12-31', 2]], '20-F'),
    f('2015-04-01', '2015-12-31', -300, '20-F', 'f17', '2018-03-20')];
  const ends = fiscalYearEnds(cfOf({ NetIncomeLoss: ni }), [{ accn: 'f15', form: '20-F', period: '2015-12-31' }, { accn: 'f16', form: '20-F', period: '2016-12-31' }, { accn: 'f17', form: '20-F', period: '2017-12-31' }]);
  assert.ok(ends.includes('2015-03-31'), ends.join(' '));
});

test('regression: an index report date that is no period end (a 40-F dated 17 March 2017) stands for the year to 31 December 2016', () => {
  const ends = fiscalYearEnds(cfOf({}), [{ accn: 'a15', form: '40-F', period: '2015-12-31' }, { accn: 'a16', form: '40-F', period: '2017-03-17' }, { accn: 'a17', form: '40-F', period: '2017-12-31' }]);
  assert.deepEqual(ends, ['2015-12-31', '2016-12-31', '2017-12-31']);
});

test('regression: a first fiscal year from inception (11 months, same December day as before) is a fiscal year, not a transition', () => {
  const ni = [...tenK('k21', '2022-03-01', [['2021-02-01', '2021-12-31', -3]]), ...tenK('k22', '2023-03-01', [['2021-02-01', '2021-12-31', -3], ['2022-01-01', '2022-12-31', -4]])];
  const ends = fiscalYearEnds(cfOf({ NetIncomeLoss: ni }), [{ accn: 'k20', form: '10-K', period: '2020-12-31' }, { accn: 'k21', form: '10-K', period: '2021-12-31' }, { accn: 'k22', form: '10-K', period: '2022-12-31' }]);
  assert.ok(ends.includes('2021-12-31'), ends.join(' '));
});

test('regression (an addition the first draft made): the June 10-Ks of the shell it merged into, without XBRL, are not its fiscal years', () => {
  const ni = [f('2009-07-01', '2010-06-30', -0.02, '10-Q'), ...tenK('k12', '2013-03-29', [['2011-01-01', '2011-12-31', -5], ['2012-01-01', '2012-12-31', -6]])];
  const s = buildStatements(cfOf({ NetIncomeLoss: ni }), { annual: [{ accn: 's10', form: '10-K', period: '2010-06-30' }, { accn: 'k12', form: '10-K', period: '2012-12-31' }] });
  assert.deepEqual(s.fin.ends, ['2011-12-31', '2012-12-31']);
});

test('regression (foreign reader): fiscal-year ends come from the company facts as filed, in every currency', () => {
  // its own facts (reporting currency only) lost the first 20-F's statement lines for 2009-2010 (another currency); shares stay
  const own = cfOf({ WeightedAverageNumberOfDilutedSharesOutstanding: [f('2009-01-01', '2009-12-31', 308, '10-K', 'f11', '2012-04-01'), f('2011-01-01', '2011-12-31', 320, '10-K', 'f11', '2012-04-01')],
    NetIncomeLoss: [f('2011-01-01', '2011-12-31', 179, '10-K', 'f11', '2012-04-01')] });
  own.facts['us-gaap'].WeightedAverageNumberOfDilutedSharesOutstanding.units = { shares: own.facts['us-gaap'].WeightedAverageNumberOfDilutedSharesOutstanding.units.USD };
  const filed = cfOf({ NetIncomeLoss: [f('2009-01-01', '2009-12-31', 1, '20-F', 'f11', '2012-04-01'), f('2011-01-01', '2011-12-31', 179, '20-F', 'f11', '2012-04-01')] });
  const annual = [{ accn: 'f11', form: '20-F', period: '2011-12-31' }];
  assert.deepEqual(buildStatements(own, { annual }).fin.ends, ['2011-12-31']);
  assert.deepEqual(buildStatements(own, { annual, fyFacts: filed }).fin.ends, ['2009-12-31', '2011-12-31']);
});
