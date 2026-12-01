import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  qLabel, yLabel, kindOf, splitRatio, detectSplits, splitFactor, adjust, pick, yearStarts, periodsOfTag, splitPeriods, flowField,
  instantField, sharesAt, canonicalEnds, mergePredecessor, buildStatements, epsField, fiscalYearOf, filerType, rowsOf, addDays, span, TAGS,
  fiscalQuarterOf, firstReport, releaseEps, applyReleases, dropOverlapping,
} from '../scripts/sec/statements.js';
import { predecessorOf, htmlToRows, releasesFor } from '../scripts/sec/load-statements.js';
import { cacheKey, secGet } from '../scripts/sec/fetch.js';

// companyfacts-shaped helpers: d(start, end, val, filed, extra) a duration fact; i(end, val, filed) an instant
let n = 0;
const d = (start, end, val, filed = addDays(end, 35), o = {}) => ({ start, end, val, accn: o.accn ?? `0000000000-00-${String(++n).padStart(6, '0')}`, fy: o.fy ?? +end.slice(0, 4), fp: o.fp ?? 'Q', form: o.form ?? '10-Q', filed });
const i = (end, val, filed = addDays(end, 35), o = {}) => ({ end, val, accn: o.accn ?? `0000000000-00-${String(++n).padStart(6, '0')}`, form: o.form ?? '10-Q', filed, fy: o.fy ?? +end.slice(0, 4), fp: o.fp ?? 'Q' });
const K = { form: '10-K', fp: 'FY' };
const cfOf = (tags, unit = 'USD', extra = {}) => ({ cik: 1, entityName: 'Test Co', facts: { 'us-gaap': Object.fromEntries(Object.entries(tags).map(([t, rows]) => [t, { units: { [Array.isArray(rows) ? unit : rows.unit]: Array.isArray(rows) ? rows : rows.rows } }])), ...extra } });
const real = JSON.parse(readFileSync(new URL('./fixtures/sec-splits.json', import.meta.url))).companies;

test('labels: quarters by the calendar quarter of end - 10 days; years as TradingView names them', () => {
  assert.equal(qLabel('2026-09-26'), 'Q3 2026');
  assert.equal(qLabel('2026-01-03'), 'Q4 2025'); // a 52/53-week quarter closing in the first days of January
  assert.equal(qLabel('2026-04-04'), 'Q1 2026');
  assert.equal(yLabel('2026-01-25'), '2025'); // NVDA's fiscal 2026
  assert.equal(yLabel('2026-05-31'), '2025'); // ORCL's fiscal 2026
  assert.equal(yLabel('2026-06-30'), '2026'); // MSFT
  assert.equal(yLabel('2026-09-26'), '2026'); // AAPL
  assert.equal(yLabel('2027-01-02'), '2026'); // a 53-week year ending in January's first days
});

test('kindOf: banks and insurers by SIC', () => {
  assert.equal(kindOf('6021'), 'bank');
  assert.equal(kindOf(6331), 'insurer');
  assert.equal(kindOf('3571'), 'general');
  assert.equal(kindOf(null), 'general');
});

test('splitRatio: split-like ratios within 0.3%, forward and reverse', () => {
  assert.equal(splitRatio(4.0003), 4);
  assert.equal(splitRatio(18595651000 / 4648913000), 4);
  assert.equal(splitRatio(0.1), 0.1);
  assert.equal(splitRatio(1.5), 1.5);
  assert.equal(splitRatio(1.2), null);
  assert.equal(splitRatio(4.1), null);
  assert.equal(splitRatio(-2), null);
});

test('detectSplits: AAPL 4:1 of 2020, dated by the first filing on the new basis and confirmed by the ratio tag', () => {
  const { splits, unplaced } = detectSplits(real.AAPL);
  assert.equal(splits.length, 1);
  assert.equal(splits[0].ratio, 4);
  assert.equal(splits[0].confirmed, true);
  assert.ok(splits[0].window[0] < '2020-08-28' && splits[0].date >= '2020-08-28' && splits[0].date <= '2020-10-30', JSON.stringify(splits[0]));
  assert.deepEqual(unplaced, []);
});

test('detectSplits: NVDA 4:1 (2021) and 10:1 (2024)', () => {
  const { splits } = detectSplits(real.NVDA);
  assert.deepEqual(splits.map((s) => s.ratio), [4, 10]);
  assert.ok(splits[0].date > '2021-05-26' && splits[0].date <= '2021-08-20');
  assert.ok(splits[1].date > '2024-05-29' && splits[1].date <= '2024-08-28');
  assert.ok(splits.every((s) => s.confirmed));
  assert.ok(splits.every((s) => s.evidence.pairs > 0));
});

test('split ledger: a share-count jump between quarters is applied only when the ratio tag confirms it', () => {
  const sh = (end, val, filed) => d(addDays(end, -90), end, val, filed);
  const jump = { WeightedAverageNumberOfDilutedSharesOutstanding: { unit: 'shares', rows: [sh('2024-03-31', 1e8, '2024-05-01'), sh('2024-06-30', 1e9, '2024-08-01')] } };
  const plain = detectSplits(cfOf(jump));
  assert.deepEqual(plain.splits, []);
  assert.deepEqual(plain.unconfirmed, [{ ratio: 10, window: ['2024-05-01', '2024-08-01'] }]);
  const tagged = detectSplits(cfOf({ ...jump, StockholdersEquityNoteStockSplitConversionRatio1: { unit: 'pure', rows: [i('2024-06-30', 10)] } }));
  assert.deepEqual(tagged.splits.map((x) => [x.ratio, x.date, x.evidence.jumps, x.confirmed]), [[10, '2024-08-01', 1, true]]);
});

test('NVDA fiscal 2011 EPS on today\'s basis: 0.43 / 40, as TradingView shows it', () => {
  const nv = buildStatements(real.NVDA), at = nv.fin.ends.indexOf('2011-01-30');
  assert.ok(Math.abs(nv.fin.series.eps[at].value - 0.43 / 40) < 1e-12);
  assert.equal(nv.fin.series.eps[at].asFiled, 0.43);
  assert.equal(nv.fin.series.eps[at].split, 40);
});

test('detectSplits: a ratio tagged with no pair of filings is unplaced, not applied; a reverse split is found', () => {
  const cf = cfOf({ StockholdersEquityNoteStockSplitConversionRatio1: { unit: 'pure', rows: [i('2025-03-31', 3)] } });
  assert.deepEqual(detectSplits(cf), { splits: [], unplaced: [3], unconfirmed: [] });
  const rev = cfOf({ WeightedAverageNumberOfDilutedSharesOutstanding: { unit: 'shares', rows: [d('2024-01-01', '2024-03-31', 1e9, '2024-05-01'), d('2024-01-01', '2024-03-31', 1e8, '2025-05-01')] } });
  assert.deepEqual(detectSplits(rev).splits.map((s) => [s.ratio, s.date]), [[0.1, '2025-05-01']]);
});

test('splitFactor and adjust: values filed before a split go on the new basis, per-share divided, shares multiplied', () => {
  const splits = [{ ratio: 4, date: '2021-08-20' }, { ratio: 10, date: '2024-08-28' }];
  assert.equal(splitFactor('2021-02-26', splits), 40);
  assert.equal(splitFactor('2023-02-24', splits), 10);
  assert.equal(splitFactor('2024-08-28', splits), 1);
  const e = adjust({ val: 6.9, filed: '2023-02-24' }, 'USD/shares', splits);
  assert.ok(Math.abs(e.val - 0.69) < 1e-12); assert.equal(e.asFiled, 6.9); assert.equal(e.split, 10);
  assert.equal(adjust({ val: 2510e6, filed: '2023-02-24' }, 'shares', splits).val, 25100e6);
  assert.equal(adjust({ val: 5, filed: '2020-01-01' }, 'USD', splits).val, 5);
});

test('splits applied: NVDA fiscal 2021 (last filed before the 10:1) is on today\'s basis; AAPL 2019 from the restated filing', () => {
  const nv = buildStatements(real.NVDA), at = nv.fin.ends.indexOf('2021-01-31');
  assert.ok(at >= 0);
  assert.equal(nv.fin.labels[at], '2020');
  assert.equal(nv.fin.series.diluted_shares[at].value, 25100e6);
  assert.equal(nv.fin.series.diluted_shares[at].split, 10);
  assert.ok(Math.abs(nv.fin.series.eps[at].value - 0.173) < 1e-9);
  const ap = buildStatements(real.AAPL), y = ap.fin.ends.indexOf('2019-09-28');
  assert.equal(ap.fin.series.eps[y].value, 2.97);
  assert.equal(ap.fin.series.eps[y].orig.value, 11.89 / 4); // the first filing, put on the new basis
  assert.equal(ap.fin.series.eps[y].restated, true);
  assert.deepEqual(ap.fin.series.eps[y].versions.map((v) => v.asFiled ?? v.value), [11.89, 2.97, 2.97]);
  assert.ok(Math.abs(ap.fin.series.eps[y].unrounded - 2.97) < 0.005); // net income / diluted shares rounds to the filed cents
  assert.equal(ap.fin.series.diluted_shares[y].value, 18595651000);
});

test('pick: the latest filing wins and the first is kept when it differs', () => {
  const a = d('2024-01-01', '2024-03-31', 10, '2024-05-01'), b = d('2024-01-01', '2024-03-31', 12, '2025-05-01', { form: '10-Q/A' });
  const p = pick([b, a], 'Revenues');
  assert.equal(p.value, 12); assert.equal(p.form, '10-Q/A'); assert.deepEqual(p.orig, { value: 10, accn: a.accn, filed: a.filed });
  assert.equal(p.restated, true);
  assert.deepEqual(p.versions.map((v) => [v.value, v.accn, v.form]), [[10, a.accn, '10-Q'], [12, b.accn, '10-Q/A']]);
  assert.equal(pick([a], 'Revenues').orig, undefined);
});

test('rowsOf: only 10-K/10-Q forms (and amendments, transition reports), from 2009', () => {
  const cf = cfOf({ Revenues: [d('2024-01-01', '2024-03-31', 1), d('2024-01-01', '2024-03-31', 2, undefined, { form: '8-K' }), d('2024-01-01', '2024-03-31', 3, undefined, { form: '10-KT' }), d('2008-01-01', '2008-03-31', 4)] });
  assert.deepEqual(rowsOf(cf, 'Revenues').map((x) => x.val), [1, 3]);
});

test('yearStarts: starts of filed year-to-date and fiscal-year periods', () => {
  const cf = cfOf({ Revenues: [d('2024-01-01', '2024-03-31', 1), d('2024-01-01', '2024-06-30', 2), d('2023-01-01', '2023-12-31', 3, undefined, K)] });
  assert.deepEqual([...yearStarts(cf)].sort(), ['2023-01-01', '2024-01-01']);
});

test('de-cumulation: cash flow filed year-to-date gives every quarter; Q4 = FY - 9M, flagged derived', () => {
  const rows = [d('2024-01-01', '2024-03-31', 10), d('2024-01-01', '2024-06-30', 25), d('2024-01-01', '2024-09-30', 45), d('2024-01-01', '2024-12-31', 70, '2025-02-15', K)];
  const { q, y } = splitPeriods(periodsOfTag(rows, 'NetCashProvidedByUsedInOperatingActivities', new Set(['2024-01-01'])));
  assert.deepEqual([...q.values()].sort((a, b) => a.end.localeCompare(b.end)).map((x) => [x.start, x.end, x.value, x.derived ?? 'filed']),
    [['2024-01-01', '2024-03-31', 10, 'filed'], ['2024-04-01', '2024-06-30', 15, 'H1 - quarter'], ['2024-07-01', '2024-09-30', 20, '9M - H1'], ['2024-10-01', '2024-12-31', 25, 'FY - 9M']]);
  const q4 = q.get('2024-12-31');
  assert.deepEqual(q4.from.map((x) => [x.value, x.accn]), [[70, rows[3].accn], [45, rows[2].accn]]);
  assert.equal(y.get('2024-12-31').value, 70);
});

test('Q4 = fiscal year minus three filed quarters when no 9-month figure is filed', () => {
  const rows = [d('2024-01-01', '2024-03-31', 10), d('2024-04-01', '2024-06-30', 11), d('2024-07-01', '2024-09-30', 12), d('2024-01-01', '2024-12-31', 50, '2025-02-15', K)];
  const { q } = splitPeriods(periodsOfTag(rows, 'Revenues', new Set(['2024-01-01'])));
  assert.equal(q.get('2024-12-31').value, 17);
  assert.equal(q.get('2024-12-31').start, '2024-10-01');
  assert.equal(q.get('2024-12-31').derived, 'FY - 9M');
  assert.equal(q.get('2024-09-30').derived, undefined); // the filed quarters stay filed
  // a missing quarter: no Q4 (nothing invented)
  const gap = splitPeriods(periodsOfTag([rows[0], rows[2], rows[3]], 'Revenues', new Set(['2024-01-01'])));
  assert.equal(gap.q.has('2024-12-31'), false);
});

test('52/53-week and non-calendar years: a 14-week quarter and a 371-day year are read as filed', () => {
  const S = '2022-09-25', rows = [d(S, '2022-12-31', 97), d(S, '2023-04-01', 180), d(S, '2023-07-01', 260), d(S, '2023-09-30', 350, '2023-11-03', K)];
  assert.equal(span(S, '2023-09-30'), 370);
  const { q, y } = splitPeriods(periodsOfTag(rows, 'Revenues', new Set([S])));
  assert.deepEqual([...q.keys()].sort(), ['2022-12-31', '2023-04-01', '2023-07-01', '2023-09-30']);
  assert.equal(q.get('2023-09-30').value, 90);
  assert.equal(q.get('2023-09-30').start, '2023-07-02');
  assert.equal(y.get('2023-09-30').value, 350);
});

test('weighted shares are de-cumulated day-weighted', () => {
  const rows = [d('2024-01-01', '2024-09-30', 106), d('2024-01-01', '2024-12-31', 110, '2025-02-15', K)];
  const { q } = splitPeriods(periodsOfTag(rows, 'WeightedAverageNumberOfDilutedSharesOutstanding', new Set(['2024-01-01']), true));
  assert.ok(Math.abs(q.get('2024-12-31').value - (110 * 366 - 106 * 274) / 92) < 1e-9);
});

test('Q4 weighted shares = 4 x FY - Q1 - Q2 - Q3 when the three quarters are filed', () => {
  const cf = cfOf({ WeightedAverageNumberOfDilutedSharesOutstanding: { unit: 'shares', rows: [d('2024-01-01', '2024-03-31', 100), d('2024-04-01', '2024-06-30', 104),
    d('2024-07-01', '2024-09-30', 108), d('2024-01-01', '2024-09-30', 104), d('2024-01-01', '2024-12-31', 106, '2025-02-15', K)] } });
  const r = flowField(cf, TAGS.diluted_shares, 'shares', [], yearStarts(cf), true);
  assert.equal(r.q.get('2024-12-31').value, 4 * 106 - 100 - 104 - 108);
  assert.equal(r.q.get('2024-12-31').derived, '4 x FY - Q1 - Q2 - Q3');
});

test('flowField: tag priority per period, one tag per derivation, negative capex not read', () => {
  const cf = cfOf({
    Revenues: [d('2024-04-01', '2024-06-30', 100)],
    RevenueFromContractWithCustomerExcludingAssessedTax: [d('2024-04-01', '2024-06-30', 90), d('2024-01-01', '2024-03-31', 80)],
    PaymentsToAcquirePropertyPlantAndEquipment: [d('2024-01-01', '2024-03-31', -5), d('2024-04-01', '2024-06-30', 6)],
  });
  const r = flowField(cf, TAGS.revenue, 'USD', [], new Set());
  assert.equal(r.q.get('2024-06-30').value, 100);
  assert.equal(r.q.get('2024-06-30').tag, 'Revenues');
  assert.equal(r.q.get('2024-03-31').tag, 'RevenueFromContractWithCustomerExcludingAssessedTax');
  const c = flowField(cf, TAGS.capex_ppe, 'USD', [], new Set());
  assert.equal(c.q.has('2024-03-31'), false);
  assert.equal(c.q.get('2024-06-30').value, 6);
});

test('instantField and sharesAt: balance-sheet shares, else the next cover page as of its own date', () => {
  const cf = cfOf({ CommonStockSharesOutstanding: { unit: 'shares', rows: [i('2024-03-31', 1000)] }, Assets: [i('2024-03-31', 5, '2024-05-01'), i('2024-03-31', 6, '2025-05-01')] },
    'USD', { dei: { EntityCommonStockSharesOutstanding: { units: { shares: [i('2024-07-25', 990), i('2024-10-25', 980)] } } } });
  assert.equal(instantField(cf, ['Assets'], '2024-03-31').value, 6);
  assert.equal(sharesAt(cf, '2024-03-31', []).value, 1000);
  const c = sharesAt(cf, '2024-06-30', []);
  assert.equal(c.value, 990); assert.equal(c.asOf, '2024-07-25'); assert.equal(c.tag, 'dei:EntityCommonStockSharesOutstanding');
  assert.equal(sharesAt(cf, '2025-06-30', []), null);
});

test('canonicalEnds: ends a few days apart are one period, the end most fields use', () => {
  const m = (...ends) => new Map(ends.map((e) => [e, 1]));
  assert.deepEqual(canonicalEnds([m('2024-03-30', '2024-06-29'), m('2024-03-30'), m('2024-03-31')]), [{ end: '2024-03-30', all: ['2024-03-30', '2024-03-31'] }, { end: '2024-06-29', all: ['2024-06-29'] }]);
});

test('mergePredecessor: the old registrant fills the periods the new CIK does not file', () => {
  const now = cfOf({ Revenues: [d('2026-01-01', '2026-03-31', 5)] }), old = { cik: 34088, entityName: 'Old Co', facts: { 'us-gaap': { Revenues: { units: { USD: [d('2026-01-01', '2026-03-31', 4), d('2025-01-01', '2025-12-31', 20, undefined, K)] } } } } };
  const m = mergePredecessor(now, old);
  assert.deepEqual(m.facts['us-gaap'].Revenues.units.USD.map((x) => x.val), [5, 20]);
  assert.deepEqual(m.predecessor, { cik: 34088, name: 'Old Co' });
  assert.equal(mergePredecessor(now, null), now);
});

test('predecessorOf: a short history looks up the accession prefixes for a company of the same name', () => {
  const cf = { cik: 2115436, entityName: 'ExxonMobil Holdings Corp', facts: { 'us-gaap': { NetCashProvidedByUsedInOperatingActivities: { units: { USD: [d('2026-01-01', '2026-06-30', 1, undefined, { accn: '0000034088-26-000093' })] } } } } };
  const asked = [];
  const get = (url) => { asked.push(url); return url.includes('CIK0000034088') ? { cik: 34088, entityName: 'EXXON MOBIL CORP', facts: {} } : null; };
  assert.equal(predecessorOf(cf, get).cik, 34088);
  assert.equal(predecessorOf({ ...cf, entityName: 'Another Co' }, get), null);
});

const general = () => cfOf({
  Revenues: [d('2024-01-01', '2024-03-31', 100), d('2024-01-01', '2024-12-31', 400, '2025-02-15', K), d('2024-01-01', '2024-06-30', 210), d('2024-01-01', '2024-09-30', 300)],
  CostOfRevenue: [d('2024-01-01', '2024-03-31', 60)],
  OperatingIncomeLoss: [d('2024-01-01', '2024-03-31', 20)],
  DepreciationDepletionAndAmortization: [d('2024-01-01', '2024-03-31', 5)],
  NetIncomeLoss: [d('2024-01-01', '2024-03-31', 15)],
  WeightedAverageNumberOfDilutedSharesOutstanding: { unit: 'shares', rows: [d('2024-01-01', '2024-03-31', 10)] },
  NetCashProvidedByUsedInOperatingActivities: [d('2024-01-01', '2024-03-31', 30)],
  PaymentsToAcquirePropertyPlantAndEquipment: [d('2024-01-01', '2024-03-31', 7)],
  PaymentsToDevelopSoftware: [d('2024-01-01', '2024-03-31', 2)],
  PaymentsToAcquireEquipmentOnLease: [d('2024-01-01', '2024-03-31', 1)],
});

test('buildStatements: TradingView shape, derived gross profit, EPS, EBITDA, capex with software, FCF', () => {
  const s = buildStatements(general(), { sic: '7372' });
  assert.deepEqual(s.fq.labels, ['Q1 2024', 'Q2 2024', 'Q3 2024', 'Q4 2024']);
  assert.deepEqual(s.fin.labels, ['2024']);
  const q = (f) => s.fq.series[f][0];
  assert.equal(q('gross_profit').value, 40); assert.equal(q('gross_profit').derived, 'revenue - cost_of_revenue');
  assert.equal(q('eps').value, 1.5); assert.equal(q('eps').derived, 'net_income_common / diluted_shares');
  assert.equal(q('ebitda').value, 25);
  assert.equal(q('capex').value, 10); assert.deepEqual(q('capex').from.map((x) => x.tag), ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToDevelopSoftware', 'PaymentsToAcquireEquipmentOnLease']);
  assert.equal(q('capex_ppe').value, 7); assert.equal(q('capex_software').value, 2); assert.equal(q('equipment_on_lease').value, 1);
  assert.equal(q('fcf').value, 20); assert.equal(q('fcf').derived, 'cfo - capex');
  assert.deepEqual(s.fq.series.revenue.map((x) => x.value), [100, 110, 90, 100]);
  assert.equal(s.fq.series.fcf[1].value, null); // no capex for Q2: no FCF
  assert.deepEqual(s.meta.revenue.tags, { Revenues: 5 });
  assert.equal(s.kind, 'general');
});

test('buildStatements: software is not added to PaymentsToAcquireProductiveAssets (it already holds intangibles)', () => {
  const cf = general();
  cf.facts['us-gaap'].PaymentsToAcquireProductiveAssets = cf.facts['us-gaap'].PaymentsToAcquirePropertyPlantAndEquipment;
  delete cf.facts['us-gaap'].PaymentsToAcquirePropertyPlantAndEquipment;
  const s = buildStatements(cf);
  assert.equal(s.fq.series.capex[0].value, 8); assert.deepEqual(s.fq.series.capex[0].from.map((x) => x.tag), ['PaymentsToAcquireProductiveAssets', 'PaymentsToAcquireEquipmentOnLease']);
  assert.equal(s.fq.series.fcf[0].value, 22);
});

test('buildStatements: a bank gets no derived gross profit and no FCF; its revenue is the filed net revenue, gross apart', () => {
  const cf = general();
  Object.assign(cf.facts['us-gaap'], { RevenuesNetOfInterestExpense: { units: { USD: [d('2024-01-01', '2024-03-31', 90)] } }, InterestAndDividendIncomeOperating: { units: { USD: [d('2024-01-01', '2024-03-31', 120)] } },
    NoninterestIncome: { units: { USD: [d('2024-01-01', '2024-03-31', 30)] } }, InterestIncomeExpenseNet: { units: { USD: [d('2024-01-01', '2024-03-31', 60)] } } });
  const s = buildStatements(cf, { sic: '6022' });
  assert.equal(s.kind, 'bank');
  assert.equal(s.fq.series.revenue[0].value, 90); assert.equal(s.fq.series.revenue[0].tag, 'RevenuesNetOfInterestExpense');
  assert.equal(s.fq.series.revenue_gross[0].value, 150);
  assert.equal(s.fq.series.gross_profit[0].value, null);
  assert.equal(s.fq.series.fcf[0].value, null);
  assert.match(s.meta.gross_profit.notMeaningful, /bank/);
  assert.match(s.meta.fcf.notMeaningful, /bank/);
  delete cf.facts['us-gaap'].RevenuesNetOfInterestExpense; delete cf.facts['us-gaap'].Revenues;
  const nii = buildStatements(cf, { sic: '6211' });
  assert.equal(nii.kind, 'broker');
  assert.equal(nii.fq.series.revenue[0].value, 90); assert.equal(nii.fq.series.revenue[0].derived, 'net interest income + noninterest income');
});

test('discontinued operations: cfo is the total (or continuing + discontinued), never the continuing figure alone unnamed', () => {
  const cf = cfOf({ NetCashProvidedByUsedInOperatingActivitiesContinuingOperations: [d('2026-01-01', '2026-03-31', 28)], CashProvidedByUsedInOperatingActivitiesDiscontinuedOperations: [d('2026-01-01', '2026-03-31', 2)],
    IncomeLossFromContinuingOperations: [d('2026-01-01', '2026-03-31', 9)], NetIncomeLoss: [d('2026-01-01', '2026-03-31', 10)], PaymentsToAcquireProductiveAssets: [d('2026-01-01', '2026-03-31', 5)],
    NetCashProvidedByUsedInOperatingActivities: [d('2025-01-01', '2025-03-31', 40)] });
  const s = buildStatements(cf), q = (f, k = 1) => s.fq.series[f][k];
  assert.equal(q('cfo').value, 30); assert.equal(q('cfo').derived, 'continuing + discontinued operations');
  assert.equal(q('cfo_continuing').value, 28); assert.equal(q('fcf').value, 25); assert.equal(q('fcf_continuing').value, 23);
  assert.equal(q('income_continuing').value, 9); assert.equal(q('net_income').value, 10);
  assert.equal(q('cfo', 0).value, 40); assert.equal(q('cfo', 0).tag, 'NetCashProvidedByUsedInOperatingActivities');
  delete cf.facts['us-gaap'].CashProvidedByUsedInOperatingActivitiesDiscontinuedOperations;
  assert.match(buildStatements(cf).fq.series.cfo[1].derived, /^continuing operations; no discontinued/);
});

test('pre-IPO periods are kept as filed and flagged', () => {
  const s = buildStatements(general(), { ipo: '2024-06-30' });
  assert.equal(s.fq.series.revenue[0].preIpo, true); // Q1 2024 ended before the first report as a public company
  assert.equal(s.fq.series.revenue[1].preIpo, undefined);
  assert.equal(s.ipo, '2024-06-30');
});

test('labels: the company\'s own fiscal quarter beside the calendar label and the end date', () => {
  const cf = cfOf({ NetIncomeLoss: [d('2025-09-28', '2025-12-27', 1, '2026-01-30', { fy: 2026, fp: 'Q1' }), d('2024-09-29', '2025-09-27', 4, '2025-10-31', { ...K, fy: 2025 }),
    d('2024-09-29', '2024-12-28', 1, '2025-01-31', { fy: 2025, fp: 'Q1' }), d('2024-09-29', '2025-06-28', 3, '2025-08-01', { fy: 2025, fp: 'Q3' })] });
  const s = buildStatements(cf);
  const at = (e) => s.fq.ends.indexOf(e);
  assert.equal(s.fq.fiscal[at('2025-12-27')], 'FY2026 Q1'); assert.equal(s.fq.labels[at('2025-12-27')], 'Q4 2025');
  assert.equal(s.fq.fiscal[at('2025-09-27')], 'FY2025 Q4');
  assert.equal(fiscalQuarterOf(cf, '2030-01-01'), null);
});

test('EPS: the filed cents, and net income to common / diluted shares unrounded beside them', () => {
  const cf = general();
  cf.facts['us-gaap'].EarningsPerShareDiluted = { units: { 'USD/shares': [d('2024-01-01', '2024-03-31', 1.5)] } };
  cf.facts['us-gaap'].NetIncomeLoss.units.USD[0].val = 15.04;
  const e = buildStatements(cf).fq.series.eps[0];
  assert.equal(e.value, 1.5); assert.ok(Math.abs(e.unrounded - 1.504) < 1e-12); assert.equal(e.derived, undefined);
});

test('PaymentsToAcquireOtherPropertyPlantAndEquipment is read as PP&E (LLY)', () => {
  assert.ok(TAGS.capex_ppe.includes('PaymentsToAcquireOtherPropertyPlantAndEquipment'));
});

test('firstReport: the first 10-Q/10-K as a public company, only when the submissions reach back to it', () => {
  const sub = (form, filingDate, reportDate, files = []) => ({ filings: { recent: { form, filingDate, reportDate }, files } });
  // a registration statement before the first 10-Q in a list with older pages is not enough (shelf prospectuses)
  assert.equal(firstReport(sub(['10-K', '10-Q', 'S-1'], ['2025-03-01', '2024-11-10', '2024-06-01'], ['2024-12-31', '2024-09-30', ''], [{ name: 'x' }])), null);
  assert.equal(firstReport(sub(['10-K', '10-Q'], ['2025-03-01', '2024-11-10'], ['2024-12-31', '2024-09-30'])), '2024-09-30');
  assert.equal(firstReport(sub(['10-K', '10-Q'], ['2025-03-01', '2024-11-10'], ['2024-12-31', '2024-09-30'], [{ name: 'older' }])), null);
});

test('releases: the diluted EPS row of an earnings release; Q4 takes it when it agrees, split-adjusted; otherwise flagged', () => {
  const text = 'Net income per share:\nBasic | $ | 2.12 | 1.66\nDiluted | $ | 2.10 | 1.64\nShares used in computing EPS: Diluted | 14,650 | 15,000\nAdjusted EPS (diluted) | $2.46 | 2.04\nNet loss per share, diluted | (0.10) | (0.20)';
  assert.deepEqual(releaseEps(text), [2.1, -0.1]);
  assert.deepEqual(htmlToRows('<p>Q4 &amp; year</p><table><tr><td>Diluted</td><td>$</td><td>1.92</td></tr></table>').split('\n'), ['Q4 & year', 'Diluted | 1.92']);
  const mk = () => ({ splits: [{ ratio: 10, date: '2024-08-28' }], fq: { ends: ['2024-01-28'], series: { eps: [{ value: 0.4929, unrounded: 0.4929, derived: 'net_income_common / diluted_shares', from: [] }] } } });
  const s = applyReleases(mk(), [{ end: '2024-01-28', accn: '0001045810-24-000028', filed: '2024-02-21', eps: [4.93] }]);
  assert.ok(Math.abs(s.fq.series.eps[0].value - 0.493) < 1e-12); assert.equal(s.fq.series.eps[0].accn, '0001045810-24-000028'); assert.equal(s.fq.series.eps[0].split, 10);
  assert.equal(s.fq.series.eps[0].derived, undefined); assert.equal(s.fq.series.eps[0].unrounded, 0.4929);
  const off = applyReleases(mk(), [{ end: '2024-01-28', accn: 'a', filed: '2024-02-21', eps: [5.5] }]);
  assert.equal(off.fq.series.eps[0].value, 0.4929); assert.deepEqual(off.fq.series.eps[0].release, { value: 0.55, accn: 'a', differs: true });
});

test('releasesFor: the item 2.02 8-K within 75 days of a year end whose Q4 EPS is derived, its EX-99.1', () => {
  const s = { cik: '0000000001', fin: { ends: ['2025-12-31'] }, fq: { ends: ['2025-12-31'], series: { eps: [{ derived: 'x' }] } } };
  const sub = { filings: { recent: { form: ['8-K', '8-K', '10-K'], items: ['5.02', '2.02,9.01', ''], filingDate: ['2026-02-10', '2026-01-29', '2026-02-20'], accessionNumber: ['1', '0000000001-26-000002', '3'], primaryDocument: ['a.htm', 'k8.htm', 'k.htm'] } } };
  const get = (url) => (url.endsWith('index.json') ? { directory: { item: [{ name: 'k8.htm' }, { name: 'pr.htm' }, { name: 'ex991.htm' }] } } : url.endsWith('ex991.htm') ? '<table><tr><td>Diluted</td><td>0.77</td></tr></table>' : '');
  assert.deepEqual(releasesFor(s, sub, get), [{ end: '2025-12-31', accn: '0000000001-26-000002', filed: '2026-01-29', doc: 'ex991.htm', eps: [0.77], rows: [{ head: 'Diluted', nums: [0.77] }] }]);
});

test('buildStatements: a series under two tags says so', () => {
  const cf = general();
  cf.facts['us-gaap'].SalesRevenueNet = { units: { USD: [d('2023-01-01', '2023-03-31', 90)] } };
  const s = buildStatements(cf);
  assert.equal(s.meta.revenue.mixed, true);
  assert.deepEqual(s.meta.revenue.tags, { SalesRevenueNet: 1, Revenues: 5 });
});

test('epsField: filed EPS only, never subtracted', () => {
  const cf = cfOf({ EarningsPerShareDiluted: { unit: 'USD/shares', rows: [d('2024-01-01', '2024-09-30', 3), d('2024-01-01', '2024-12-31', 4, '2025-02-15', K), d('2024-01-01', '2024-03-31', 1)] } });
  const e = epsField(cf, []);
  assert.deepEqual([...e.q.keys()], ['2024-03-31']);
  assert.equal(e.y.get('2024-12-31').value, 4);
});

test('fiscalYearOf: the fiscal-year focus of the first 10-K that reported the year', () => {
  const cf = cfOf({ NetIncomeLoss: [d('2025-01-27', '2026-01-25', 1, '2026-02-25', { ...K, fy: 2026 }), d('2025-01-27', '2026-01-25', 1, '2027-02-25', { ...K, fy: 2027 })] });
  assert.equal(fiscalYearOf(cf, '2026-01-25'), 2026);
  assert.equal(fiscalYearOf(cf, '2024-12-31'), 2024);
});

test('filerType: the newest periodic form decides', () => {
  const sub = (forms) => ({ filings: { recent: { form: forms } } });
  assert.equal(filerType(sub(['8-K', '10-Q', '20-F'])), 'domestic');
  assert.equal(filerType(sub(['6-K', '20-F', '10-K'])), 'foreign');
  assert.equal(filerType(sub(['40-F'])), 'foreign');
  assert.equal(filerType(sub(['8-K'])), 'none');
  assert.equal(filerType(null), 'none');
});

test('fetch: cache key, cached answers (404 as null), only sec.gov hosts', () => {
  assert.equal(cacheKey('https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json'), 'data.sec.gov_api_xbrl_companyfacts_CIK0000320193.json');
  const dir = mkdtempSync(join(tmpdir(), 'secget-')), other = mkdtempSync(join(tmpdir(), 'secget-'));
  writeFileSync(join(dir, cacheKey('https://data.sec.gov/a.json')), '{"x":1}');
  writeFileSync(join(other, cacheKey('https://data.sec.gov/b.json')), '__404__');
  const get = secGet(dir, [other]);
  assert.deepEqual(get('https://data.sec.gov/a.json'), { x: 1 });
  assert.equal(get('https://data.sec.gov/b.json'), null);
  assert.throws(() => get('https://example.com/x.json'), /not a sec.gov host/);
});

test('dropOverlapping: a year made by adding periods goes when a filed year overlaps it (a changed fiscal year)', () => {
  const y = new Map([['2021-09-30', { start: '2020-10-01', end: '2021-09-30', value: 151 }], ['2021-12-31', { start: '2021-01-01', end: '2021-12-31', value: 185, derived: '9M + quarter' }],
    ['2022-12-31', { start: '2022-01-01', end: '2022-12-31', value: 300, derived: '9M + quarter' }]]);
  assert.deepEqual([...dropOverlapping(y).keys()], ['2021-09-30', '2022-12-31']);
});

test('Q4 shares: a quarter filed at the wrong scale keeps the day-weighted rule', () => {
  const cf = cfOf({ WeightedAverageNumberOfDilutedSharesOutstanding: { unit: 'shares', rows: [d('2024-01-01', '2024-03-31', 4306), d('2024-04-01', '2024-06-30', 4290e6),
    d('2024-07-01', '2024-09-30', 4295e6), d('2024-01-01', '2024-09-30', 4297e6), d('2024-01-01', '2024-12-31', 4299e6, '2025-02-15', K)] } });
  const q4 = flowField(cf, TAGS.diluted_shares, 'shares', [], yearStarts(cf), true).q.get('2024-12-31');
  assert.equal(q4.derived, 'FY - 9M');
  assert.ok(Math.abs(q4.value / 4.305e9 - 1) < 0.001);
});

test('releases: one filed inside a split window may already be on the new basis', () => {
  const s = { splits: [{ ratio: 5, date: '2026-02-10', window: ['2025-10-30', '2026-02-10'] }], fq: { ends: ['2025-12-31'], series: { eps: [{ value: 0.3834, unrounded: 0.3834, derived: 'x' }] } } };
  applyReleases(s, [{ end: '2025-12-31', accn: 'a', filed: '2026-01-28', eps: [0.38] }]);
  assert.equal(s.fq.series.eps[0].value, 0.38); assert.equal(s.fq.series.eps[0].split, undefined);
});

test('oil and gas: capex = oil and gas property and equipment + other property (EOG 2024)', () => {
  const cf = cfOf({ NetCashProvidedByUsedInOperatingActivities: [d('2024-01-01', '2024-12-31', 12143, '2025-02-20', K)], PaymentsToAcquireOilAndGasPropertyAndEquipment: [d('2024-01-01', '2024-12-31', 5353, '2025-02-20', K)],
    PaymentsToAcquireOtherPropertyPlantAndEquipment: [d('2024-01-01', '2024-12-31', 1019, '2025-02-20', K)], PaymentsToAcquireOilAndGasProperty: [d('2024-01-01', '2024-12-31', 146, '2025-02-20', K)] });
  const s = buildStatements(cf);
  assert.equal(s.fin.series.capex[0].value, 6372); assert.equal(s.fin.series.fcf[0].value, 5771);
});
