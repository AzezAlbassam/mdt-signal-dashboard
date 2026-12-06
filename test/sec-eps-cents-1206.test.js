// POST-HOC 2026-12-06 (scripts/sec/statements.js header "EPS in cents"): a filed EPS in cents tagged as dollars per share.
// Rio Tinto prints its earnings per share in US cents; its FY2017 20-F/A (0001564590-18-007060), FY2018 20-F
// (0001193125-19-062147) and FY2019 20-F (0001628280-20-002536) tag those cents under the unit USD/shares
// (ifrs-full:DilutedEarningsLossPerShare -47.5, 255.3, 486.919), so epsAgrees refused them as "over 10 times apart" and the
// site's history lost 2015-2017 (its 10-year average earnings on 8 years). Its FY2020 20-F tags 2018 in dollars (7.876).
// The rows below are trimmed from its company facts (CIK 863064), as filed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStatements, epsAgrees } from '../scripts/sec/statements.js';
import { localFacts } from '../scripts/sec/foreign-statements.js';

const row = (y, val, accn, fy, form, filed) => ({ start: `${y}-01-01`, end: `${y}-12-31`, val, accn, fy, fp: 'FY', form, filed });
const A = ['0001564590-18-007060', 2017, '20-F/A', '2018-03-29'], B = ['0001193125-19-062147', 2018, '20-F', '2019-03-04'], C = ['0001628280-20-002536', 2019, '20-F', '2020-02-28'], D = ['0001628280-21-003713', 2020, '20-F', '2021-03-02'];
const facts = (rows) => ({ units: rows });
const rio = {
  cik: 863064, entityName: 'RIO TINTO PLC',
  facts: { 'ifrs-full': {
    Revenue: facts({ USD: [row(2015, 34829e6, ...A), row(2016, 33781e6, ...B), row(2017, 40030e6, ...C), row(2018, 40522e6, ...D)] }),
    ProfitLossAttributableToOwnersOfParent: facts({ USD: [row(2015, -866e6, ...A), row(2016, 4617e6, ...B), row(2017, 8762e6, ...C), row(2018, 13638e6, ...D)] }),
    ProfitLossAttributableToOrdinaryEquityHoldersOfParentEntityIncludingDilutiveEffects: facts({ USD: [row(2015, -866e6, ...A), row(2016, 4617e6, ...B), row(2017, 8762e6, ...C), row(2018, 13638e6, ...D)] }),
    DilutedEarningsLossPerShare: facts({ 'USD/shares': [row(2015, -47.5, ...A), row(2016, 255.3, ...B), row(2017, 486.919, ...C), row(2018, 7.876, ...D)] }),
    AdjustedWeightedAverageShares: facts({ shares: [row(2015, 1824.7e6, ...A), row(2016, 1808.6e6, ...B), row(2017, 1799.5e6, ...C), row(2018, 1731.7e6, ...D)] }),
  } },
};

test('Rio Tinto: diluted EPS filed in US cents under USD/shares is read as dollars, 2015-2017; the dollar-tagged 2018 is unchanged', () => {
  const fin = buildStatements(localFacts(rio, 'USD')).fin;
  const eps = Object.fromEntries(fin.labels.map((l, i) => [l, fin.series.eps[i]]));
  assert.equal(eps['2015'].value, -0.475); // -866,000,000 / 1,824,700,000 = -0.4746
  assert.equal(eps['2016'].value, 2.553); // 4,617,000,000 / 1,808,600,000 = 2.5528
  assert.equal(eps['2017'].value, 4.86919); // 8,762,000,000 / 1,799,500,000 = 4.8691
  assert.equal(eps['2018'].value, 7.876);
  for (const y of ['2015', '2016', '2017']) { assert.equal(eps[y].refused, undefined); assert.match(eps[y].cents, /cents/) }
  assert.equal(eps['2018'].cents, undefined);
});

test('only a 100-times gap within 1% is cents: a figure 97.7 times net income / shares is still refused', () => {
  // a steelmaker's Q3 2014 as read in the 2026-12-06 build: filed -38.49 against -0.3938 (97.7 times): not cents
  const p = { series: { eps: [{ value: -38.49, tag: 'EarningsPerShareDiluted' }], net_income: [{ value: -60.3e6 }], net_income_common: [{ value: -60.3e6 }], diluted_shares: [{ value: 153.1e6 }] } };
  assert.match(epsAgrees(p).series.eps[0].refused, /over 10 times apart/);
});
