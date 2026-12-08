// POST-HOC 2026-12-07 (plan N3, annual statements): a foreign filer that publishes only a half-year and an annual report
// had no verdict in the months when its annual report is its latest statements (a June year end: from the 20-F in the
// autumn until the half-year report in spring). It is now judged on that fiscal year from the 20-F / 40-F's own XBRL:
// only while the year end is within 400 days, only when no 6-K prints a later balance sheet (an interim we could not
// read), with the same engine over twelve months. IFRS tags are read through a short list of equivalents; a tag not on
// it is not used, so the interest falls back to the estimate as for any company.
import test from 'node:test';
import assert from 'node:assert/strict';
import { foreignInputs } from '../scripts/sec/foreign-shariah.js';
import { screenStock } from '../engine/shariah.js';

const base = 'https://www.sec.gov/Archives/edgar/data/1/';
const f = (val, end, start) => ({ ...(start ? { start } : {}), end, val, form: '20-F', fy: 2026, fp: 'FY', filed: '2026-10-08', accn: '0000000001-26-000002' });
const Y = ['2026-06-30', '2025-07-01'], P = ['2025-06-30', '2024-07-01'];
const u = (...xs) => ({ units: { USD: xs } });
const sub = (extra = { form: [], filingDate: [], reportDate: [], accessionNumber: [], size: [], primaryDocument: [] }) => ({ sic: '3670', fiscalYearEnd: '0630', name: 'Test Ltd', filings: { recent: {
  form: [...extra.form, '20-F'], filingDate: [...extra.filingDate, '2026-10-08'], reportDate: [...extra.reportDate, '2026-06-30'],
  accessionNumber: [...extra.accessionNumber, '0000000001-26-000002'], size: [...extra.size, 900000], primaryDocument: [...extra.primaryDocument, 'b.htm'] } } });
// (C1, POST-HOC 2026-12-08: the annual report's own document is in the fixture too; one that does not load is an error now)
const files = { [`${base}000000000126000002/R1.htm`]: '<p>Title of 12(b) Security Class A ordinary shares Trading Symbol X</p>', [`${base}000000000126000002/b.htm`]: '<p>Annual report</p>' };
const get = (more = {}) => (url, json = true) => { const x = { ...files, ...more }[url]; return x == null ? null : json ? JSON.parse(x) : x; };
const usd = { close: (c) => (c === 'USD' ? 1 : null), avg: (c) => (c === 'USD' ? 1 : null), rate: () => null };
const run = (cf, { today = '2026-12-07', s = sub(), more, read = null, annualRevenueFree = null } = {}) => foreignInputs('0000000001', s, cf, { get: get(more), fx: usd, avgYield: () => 4, today, read, annualRevenueFree });
const dei = { EntityCommonStockSharesOutstanding: { units: { shares: [f(10e6, '2026-06-30')] } } };
const gaap = { entityName: 'Test Ltd', facts: { dei, 'us-gaap': {
  Revenues: u(f(50e6, ...P), f(60e6, ...Y)), InvestmentIncomeInterest: u(f(1.2e6, ...Y)), NetIncomeLoss: u(f(4e6, ...Y)),
  CashAndCashEquivalentsAtCarryingValue: u(f(8e6, P[0]), f(9e6, Y[0])), LongTermDebt: u(f(7e6, Y[0])), Liabilities: u(f(20e6, Y[0])), StockholdersEquity: u(f(30e6, Y[0])) } } };
const ifrs = (over = {}) => ({ entityName: 'Test Ltd', facts: { dei, 'ifrs-full': Object.fromEntries(Object.entries({
  Revenue: u(f(50e6, ...P), f(60e6, ...Y)), AdjustmentsForInterestIncome: u(f(1.2e6, ...Y)), ProfitLoss: u(f(4e6, ...Y)),
  CashAndCashEquivalents: u(f(8e6, P[0]), f(9e6, Y[0])), Borrowings: u(f(7e6, Y[0])), LeaseLiabilities: u(f(1e6, Y[0])), Liabilities: u(f(20e6, Y[0])), Equity: u(f(30e6, Y[0])), ...over }).filter(([, v]) => v)) } });

// POST-HOC 2026-12-08 (C1): the annual report's own document, listed in the submissions, does not load: the company is
// not judged (it had been judged on a ratio of 1 with no mark)
test('an annual report whose document does not load is an error for the company, not a ratio of 1', () => {
  assert.equal(run(gaap).foreign.adsRatio, 1);
  const r = run(gaap, { more: { [`${base}000000000126000002/b.htm`]: null } });
  assert.match(r.foreignError, /annual report's document .* did not load/);
  assert.equal(r.period, undefined);
});

test('the latest annual report is the period when no interim is found: US GAAP', () => {
  const r = run(gaap);
  // (start: the price window, the year's last three months; yearStart: the fiscal year's first day)
  assert.deepEqual({ ...r.period, accession: undefined }, { start: '2026-04-01', yearStart: '2025-07-01', end: '2026-06-30', form: '20-F', filed: '2026-10-08', derived: false, months: 12, annual: true, accession: undefined });
  assert.equal(r.revenue, 60e6);
  assert.equal(r.illicit, 1.2e6);
  assert.equal(r.illicitEstimated, false);
  assert.equal(r.debt, 7e6);
  assert.equal(r.bookEquity, 30e6);
  assert.equal(r.shares, 10e6);
  assert.equal(r.fx.path, '20-F XBRL');
});

test('IFRS: revenue, interest, borrowings and equity through the list of equivalents', () => {
  const r = run(ifrs());
  assert.equal(r.period?.end, '2026-06-30');
  assert.equal(r.period.months, 12);
  assert.equal(r.revenue, 60e6);
  assert.equal(r.illicit, 1.2e6);
  assert.equal(r.illicitEstimated, false);
  assert.equal(r.debt, 7e6);
  assert.equal(r.debtParts.leases, 1e6);
  assert.equal(r.bookEquity, 30e6);
  // 1.2 of 60 is 2%: R3 passes with interest to purify; debt 7 of a market value of 100 passes
  const v = screenStock(r, 100e6, { fail: [], review: [], companies: {} });
  assert.equal(v.state, 'مختلط جائز');
  assert.deepEqual([v.failed, v.missing], [[], []]);
});

test('IFRS: the largest of the lines that are interest alone (interest received beside a smaller adjustment tag)', () => {
  const r = run(ifrs({ AdjustmentsForInterestIncome: u(f(-9786, ...Y)), InterestReceivedClassifiedAsOperatingActivities: u(f(1.88e6, ...Y)) }));
  assert.equal(r.illicit, 1.88e6);
  assert.equal(run(ifrs({ AdjustmentsForInterestIncome: u(f(-9786, ...Y)) })).illicit, 9786); // (tagged with either sign)
});

test('IFRS with no interest line on the list: the estimate over the twelve months, as for any company', () => {
  const r = run(ifrs({ AdjustmentsForInterestIncome: undefined, FinanceCosts: u(f(2e6, ...Y)) }));
  assert.equal(r.illicitEstimated, true);
  assert.equal(r.estimate.days, 365);
  assert.equal(r.estimate.cashStart, 8e6);
  assert.equal(r.estimate.cashEnd, 9e6);
});

test('no revenue line in the annual report and a result line: revenue 0, so exact interest fails R3', () => {
  // review 2026-12-07 (POST-HOC): only when the scan of the report's own XBRL confirms it (test/loaders-review-1207.test.js)
  assert.match(run(ifrs({ Revenue: undefined })).foreignError, /does not confirm a year without revenue/);
  const r = run(ifrs({ Revenue: undefined }), { annualRevenueFree: () => true });
  assert.equal(r.revenue, 0);
  assert.equal(r.revenueTag, 'none');
  assert.deepEqual(screenStock(r, 100e6, { fail: [], review: [], companies: {} }).failed, ['R3']);
  // a revenue-like line the list does not know is no proof of "no revenue": the company stays unread
  assert.match(run(ifrs({ Revenue: undefined, RevenueFromSaleOfGoods: u(f(60e6, ...Y)) })).foreignError, /no 6-K results exhibit/);
});

test('an annual report whose year ended more than 400 days ago is not used', () => {
  assert.match(run(gaap, { today: '2027-08-10' }).foreignError, /no 6-K results exhibit/);
  assert.equal(run(gaap, { today: '2027-08-01' }).period?.end, '2026-06-30');
});

test('a 6-K printing a balance sheet after the year end is an interim we could not read: the annual report is not used', () => {
  const doc = `<p>CONDENSED CONSOLIDATED BALANCE SHEETS Amounts expressed in thousands of US dollars ("$")</p>
<table><tr><td></td><td>As of June 30, 2026</td><td>As of September 30, 2026</td></tr>
<tr><td>Cash and cash equivalents</td><td>1,000</td><td>1,100</td></tr><tr><td>Total current assets</td><td>3,000</td><td>3,100</td></tr>
<tr><td>Total assets</td><td>9,000</td><td>9,500</td></tr><tr><td>Borrowings</td><td>500</td><td>600</td></tr><tr><td>Accounts payable</td><td>400</td><td>450</td></tr>
<tr><td>Total liabilities</td><td>2,000</td><td>2,100</td></tr><tr><td>Total shareholders' equity</td><td>7,000</td><td>7,400</td></tr>
<tr><td>Total liabilities and shareholders' equity</td><td>9,000</td><td>9,500</td></tr></table>
<p>CONDENSED CONSOLIDATED STATEMENT OF OPERATIONS Amounts expressed in thousands of US dollars ("$")</p>
<table><tr><td></td><td>Three Months ended September 30, 2025</td><td>Three Months ended September 30, 2026</td></tr>
<tr><td>General and administrative</td><td>300</td><td>350</td></tr><tr><td>Net loss</td><td>(300)</td><td>(350)</td></tr></table>`;
  const s = sub({ form: ['6-K'], filingDate: ['2026-11-20'], reportDate: [''], accessionNumber: ['0000000001-26-000009'], size: [900000], primaryDocument: ['c.htm'] });
  const more = { [`${base}000000000126000009/index.json`]: JSON.stringify({ directory: { item: [{ name: 'ex99.htm', size: 1000 }] } }), [`${base}000000000126000009/ex99.htm`]: doc };
  const r = run(gaap, { s, more });
  assert.equal(r.period, undefined);
  assert.match(r.foreignError, /no quarterly or half-year revenue/);
});

test('a revenue line the list cannot read is settled by two readers\' hand read of the fiscal year\'s revenue, of that year only', () => {
  const cf = ifrs({ Revenue: undefined, ReceiptsFromSalesOfGoodsAndRenderingOfServices: u(f(63e3, ...Y)) });
  const rd = (end) => ({ end, revenue: { start: '2025-07-01', end, v: 100e3, form: '20-F', where: 'hand read, statement of profit or loss' } });
  assert.match(run(cf).foreignError, /no 6-K results exhibit/);
  const r = run(cf, { read: rd('2026-06-30') });
  assert.equal(r.period?.end, '2026-06-30');
  assert.equal(r.revenue, 100e3);
  assert.match(r.revenueRead, /hand read/);
  assert.match(run(cf, { read: rd('2025-06-30') }).foreignError, /no 6-K results exhibit/);
});
