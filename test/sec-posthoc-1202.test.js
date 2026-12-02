// POST-HOC fixes of 2026-12-02 to the SEC statements loader (scripts/sec/statements.js header), after the check of the
// fourth round's share-count rule against the filings: (1) a net income tagged only as "available to common stockholders"
// (Booking Holdings since 2016) is the period's net income when no preferred dividends are tagged; (2) the EPS-in-thousands
// rule of epsAgrees never lets an EPS tagged a million times too big stand (a numerator on net income's own scale).
// Figures quoted from the filings named in each test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, buildStatements, epsAgrees } from '../scripts/sec/statements.js';

let n = 0;
const d = (start, end, val, o = {}) => ({ start, end, val, accn: o.accn ?? `0000000000-00-${String(++n).padStart(6, '0')}`, fy: +end.slice(0, 4), fp: 'FY', form: '10-K', filed: addDays(end, 50) });
const cfOf = (tags) => ({ cik: 1, entityName: 'Test Co', facts: { 'us-gaap': Object.fromEntries(Object.entries(tags).map(([t, rows]) => [t, { units: { [t.startsWith('EarningsPerShare') ? 'USD/shares' : t.startsWith('Weighted') ? 'shares' : 'USD']: rows } }])) } });
const Y = ['2025-01-01', '2025-12-31'];

test('a travel company (Booking Holdings): net income tagged only as available to common stockholders (basic) is the net income; not with preferred dividends', () => {
  // 10-K 0001075531-26-000009, FY2025: NetIncomeLossAvailableToCommonStockholdersBasic 5,404,000,000, no NetIncomeLoss and no
  // ProfitLoss in any 10-K or 10-Q since 2016 (company facts); diluted EPS 6.6228 (split-adjusted) on 815,975,000 shares
  const bk = { NetIncomeLossAvailableToCommonStockholdersBasic: [d(...Y, 5404e6)], EarningsPerShareDiluted: [d(...Y, 165.57)], WeightedAverageNumberOfDilutedSharesOutstanding: [d(...Y, 32639000)] };
  const ni = buildStatements(cfOf(bk)).fin.series.net_income[0];
  assert.equal(ni.value, 5404e6);
  assert.match(ni.derived, /AvailableToCommonStockholdersBasic/);
  // a company with preferred dividends: net income to common is not its net income, so it stays empty
  const pref = buildStatements(cfOf({ ...bk, PreferredStockDividendsIncomeStatementImpact: [d(...Y, 48e6)] })).fin.series.net_income[0];
  assert.equal(pref.value ?? null, null);
  // NetIncomeLoss, where tagged, is still the one read
  assert.equal(buildStatements(cfOf({ ...bk, NetIncomeLoss: [d(...Y, 5410e6)] })).fin.series.net_income[0].value, 5410e6);
  // a stray twelve months with no EPS and no revenue (an aluminium maker's 2015-04-01..2016-03-31 to-common figure) is not an
  // income statement: no net income there, so the history gets no second 2015
  const stray = buildStatements(cfOf({ NetIncomeLossAvailableToCommonStockholdersBasic: [d('2015-04-01', '2016-03-31', -149252000)] })).fin;
  assert.ok(stray.series.net_income.every((x) => x?.value == null));
});

test('an oilfield-services 10-Q: an EPS tagged a million times too big is refused again; a numerator tagged in thousands (the solar maker) still stands', () => {
  // 10-Q for Q2 2020: net loss attributable to the company -1,676,000,000, diluted shares 877,000,000, its EPS read as
  // -1,910,000 (the printed figure is (1.91)): the numerator is on net income's own scale, so the EPS is the mis-scaled figure
  const oil = { series: { eps: [{ value: -1910000, tag: 'EarningsPerShareBasicAndDiluted' }], net_income: [{ value: -1676e6 }], net_income_common: [{ value: -1676e6 }], diluted_shares: [{ value: 877e6 }] } };
  const e = epsAgrees(oil).series.eps[0];
  assert.equal(e.value, null);
  assert.match(e.refused, /over 10 times apart/);
  // the solar maker's FY2020 (20-F 0001410578-23-000828): net income +230,384,653 (RMB), diluted numerator tagged -232,367 (thousands)
  const solar = { series: { eps: [{ value: -1.36, tag: 'EarningsPerShareDiluted' }], net_income: [{ value: 230384653 }], net_income_common: [{ value: -232367 }], diluted_shares: [{ value: 171438853 }] } };
  assert.equal(epsAgrees(solar).series.eps[0].value, -1.36);
});
