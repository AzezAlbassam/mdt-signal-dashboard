// The SEC statements loader's second round of decisions (2026-12-01, POST-HOC, after the second comparison of Aziz Value
// on SEC statements against today's data): net revenue of brokers that book gross sales of assets, a clean EBITDA,
// continuing-operations EPS for valuation, capex from every PP&E line of the investing section, Q4 EPS only when its
// net income and share count pass their checks, the 60% quarter rule across tags. Synthetic numbers; household names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, buildStatements, rowsOf, refuseQuarters, epsAgrees, impairmentOf, disposalGains, q4Eps, q4Why, assetsSold, EBITDA_DEF } from '../scripts/sec/statements.js';
import { capexLines, capexSums, gainPlacement } from '../scripts/sec/xbrl.js';
import { capexAllLines, latestTenK, handFor, olderYears } from '../scripts/sec/load-statements.js';
import { cell, secTtm } from '../scripts/site/shadow.js';

let n = 0;
const d = (start, end, val, filed = addDays(end, 35), o = {}) => ({ start, end, val, accn: o.accn ?? `0000000000-00-${String(++n).padStart(6, '0')}`, fy: +end.slice(0, 4), fp: o.fp ?? 'Q', form: o.form ?? '10-Q', filed });
const K = { form: '10-K', fp: 'FY' };
const cfOf = (tags, extra = {}) => ({ cik: 1, entityName: 'Test Co', facts: { 'us-gaap': Object.fromEntries(Object.entries(tags).map(([t, rows]) => [t, { units: { [Array.isArray(rows) ? 'USD' : rows.unit]: Array.isArray(rows) ? rows : rows.rows } }])), ...extra } });
const Q = [['2025-01-01', '2025-03-31'], ['2025-04-01', '2025-06-30'], ['2025-07-01', '2025-09-30']], Y = ['2025-01-01', '2025-12-31'];
const NI = (v) => ({ NetIncomeLoss: [d(...Q[0], v)] });

test('1. a broker booking gross sales of assets has its net revenue (revenue less the cost of the assets sold); the gross kept', () => {
  // a digital-asset trader: revenue = gross sales of coins, its "transaction expenses" (the coins' cost) under SellingExpense
  const cf = cfOf({ Revenues: [d(...Q[0], 8057), d(...Q[1], 900)], SellingExpense: [d(...Q[0], 7963)], ...NI(1) });
  const s = buildStatements(cf, { sic: '6211' }), r = s.fq.series.revenue, g = s.fq.series.revenue_gross;
  assert.equal(r[0].value, 94); assert.match(r[0].derived, /SellingExpense \(the cost of the assets sold\)/); assert.equal(g[0].value, 8057);
  // a period without the cost tagged is not on the same basis: empty, with the reason, never the gross figure
  assert.equal(r[1].value, null); assert.match(r[1].refused, /gross sales of assets/); assert.equal(r[1].was, 900);
  // a fee broker: no cost line near its revenue, ordinary revenue as before; an ordinary company is never netted
  assert.equal(assetsSold({ value: 100, start: 'a', end: 'b' }, { selling: { value: 30, start: 'a', end: 'b' } }), null);
  assert.equal(buildStatements(cf).fq.series.revenue[0].value, 8057);
  // a bank's or a broker's filed net revenue stays (RevenuesNetOfInterestExpense), whatever cost it tags
  const ms = buildStatements(cfOf({ RevenuesNetOfInterestExpense: [d(...Q[0], 182)], Revenues: [d(...Q[0], 311)], CostOfRevenue: [d(...Q[0], 300)], ...NI(1) }), { sic: '6211' });
  assert.equal(ms.fq.series.revenue[0].value, 182);
});

test('2. EBITDA: + combined restructuring-and-impairment lines (Air Products), - gains on disposals inside operating income (Boeing)', () => {
  // the larger of the impairments and the combined line, never both
  assert.equal(impairmentOf({ imp_longlived: { value: 425, tag: 'ImpairmentOfLongLivedAssetsToBeDisposedOf' }, imp_combined: { value: 3754, tag: 'RestructuringSettlementAndImpairmentProvisions' } }, true).value, 3754);
  assert.equal(impairmentOf({ imp_longlived: { value: 425 }, imp_combined: { value: 3754 } }).value, 425); // the gross-profit check is unchanged
  const apd = cfOf({ OperatingIncomeLoss: [d(...Y, -800, undefined, K)], DepreciationDepletionAndAmortization: [d(...Y, 1600, undefined, K)],
    RestructuringSettlementAndImpairmentProvisions: [d(...Y, 3754, undefined, K)], ImpairmentOfLongLivedAssetsToBeDisposedOf: [d(...Y, 425, undefined, K)], NetIncomeLoss: [d(...Y, -100, undefined, K)] });
  assert.equal(buildStatements(apd).fin.series.ebitda[0].value, -800 + 1600 + 3754);
  // Boeing 2025: a 9,672 gain on dispositions inside its operating income comes out
  const ba = cfOf({ OperatingIncomeLoss: [d(...Y, 4300, undefined, K)], DepreciationDepletionAndAmortization: [d(...Y, 1800, undefined, K)], AssetImpairmentCharges: [d(...Y, 45, undefined, K)],
    GainLossOnDispositionOfAssets: [d(...Y, 9672, undefined, K)], NetIncomeLoss: [d(...Y, 2200, undefined, K)] });
  const e = buildStatements(ba, { gains: { accn: 'k', w: { GainLossOnDispositionOfAssets: 1 } } }).fin.series.ebitda[0];
  assert.equal(e.value, 4300 + 1800 + 45 - 9672); assert.equal(e.derived, 'operating_income + da + impairment - disposal_gains'); assert.equal(e.definition, EBITDA_DEF);
  // outside operating income (0): left alone; the 10-K not read or not placing it: left in, and flagged
  assert.equal(buildStatements(ba, { gains: { accn: 'k', w: { GainLossOnDispositionOfAssets: 0 } } }).fin.series.ebitda[0].value, 4300 + 1800 + 45);
  const f = buildStatements(ba).fin.series.ebitda[0];
  assert.equal(f.value, 4300 + 1800 + 45); assert.match(f.flag, /left in/);
  // a loss on a sale inside operating income (weight -1 under costs that are subtracted) is put back the same way
  assert.equal(disposalGains({ 'gain:GainLossOnSaleOfBusiness': { value: -50, tag: 'GainLossOnSaleOfBusiness' } }, { w: { GainLossOnSaleOfBusiness: 1 } }).inside.value, -50);
  assert.equal(buildStatements(ba).meta.ebitda.definition, EBITDA_DEF);
});

test('2. xbrl: a gain\'s place in operating income, from the income statement\'s calculation', () => {
  const role = 'http://x/role/ConsolidatedStatementsOfOperations', cash = 'http://x/role/ConsolidatedStatementsOfCashFlows';
  const c = { accn: 'k', arcs: [
    { role, from: 'us-gaap:OperatingIncomeLoss', to: 'us-gaap:Revenues', weight: 1 }, { role, from: 'us-gaap:OperatingIncomeLoss', to: 'us-gaap:CostsAndExpenses', weight: -1 },
    { role, from: 'us-gaap:CostsAndExpenses', to: 'us-gaap:GainLossOnSaleOfBusiness', weight: -1 }, { role, from: 'us-gaap:OperatingIncomeLoss', to: 'us-gaap:GainLossOnDispositionOfAssets', weight: 1 },
    { role, from: 'us-gaap:IncomeLossBeforeTaxes', to: 'us-gaap:GainLossOnSaleOfPropertyPlantEquipment', weight: 1 },
    { role: cash, from: 'us-gaap:NetCashProvidedByUsedInOperatingActivities', to: 'us-gaap:GainsLossesOnSalesOfAssets', weight: -1 }] };
  assert.deepEqual(gainPlacement(c).w, { GainLossOnDispositionOfAssets: 1, GainLossOnSaleOfBusiness: 1, GainLossOnSaleOfPropertyPlantEquipment: 0 });
});

test('3. discontinued operations: continuing-operations EPS for valuation, the total beside it (Occidental Q1 2026)', () => {
  const cf = cfOf({ NetIncomeLoss: [d(...Q[0], 3345e6)], NetIncomeLossAvailableToCommonStockholdersDiluted: [d(...Q[0], 3156e6)], IncomeLossFromDiscontinuedOperationsNetOfTax: [d(...Q[0], 3123e6)],
    EarningsPerShareDiluted: { unit: 'USD/shares', rows: [d(...Q[0], 3.13)] }, IncomeLossFromContinuingOperationsPerDilutedShare: { unit: 'USD/shares', rows: [d(...Q[0], 0.05)] },
    WeightedAverageNumberOfDilutedSharesOutstanding: { unit: 'shares', rows: [d(...Q[0], 1006.9e6)] }, Revenues: [d(...Q[0], 6e9)] });
  const s = buildStatements(cf), x = s.fq.series;
  assert.equal(x.discontinued[0].value, 3123e6); assert.equal(x.eps[0].value, 3.13); assert.equal(x.eps_continuing[0].value, 0.05);
  const e = cell('eps', x, 0), ni = cell('net_income', x, 0);
  assert.deepEqual(e, { value: 0.05, basis: 'continuing operations', total: x.eps[0].unrounded }); // the filed 0.05: (3156 - 3123) / 1006.9 does not round to it
  assert.ok(Math.abs(ni.value - 0.05 * 1006.9e6) < 1); assert.equal(ni.total, 3345e6); // net income / EPS stays the share count
  // a period with no discontinued operations: the total, as before
  const plain = buildStatements(cfOf({ NetIncomeLoss: [d(...Q[0], 10)], EarningsPerShareDiluted: { unit: 'USD/shares', rows: [d(...Q[0], 1)] }, IncomeLossFromContinuingOperationsPerDilutedShare: { unit: 'USD/shares', rows: [d(...Q[0], 0.9)] } })).fq.series;
  assert.deepEqual(cell('eps', plain, 0), { value: 1 });
  // a derived continuing EPS where none is filed; none derivable: empty, with the reason
  const der = buildStatements(cfOf({ NetIncomeLoss: [d(...Q[0], 300)], IncomeLossFromDiscontinuedOperationsNetOfTax: [d(...Q[0], 100)], WeightedAverageNumberOfDilutedSharesOutstanding: { unit: 'shares', rows: [d(...Q[0], 100)] } })).fq.series;
  assert.equal(der.eps_continuing[0].value, 2); assert.equal(cell('eps', der, 0).value, 2);
  assert.match(cell('eps', { discontinued: [{ value: 5 }], eps: [{ value: 1 }] }, 0).why, /no continuing-operations EPS/);
  // the twelve months add the continuing figures
  const fq = { labels: ['Q1 2025', 'Q2 2025', 'Q3 2025', 'Q4 2025'], series: { eps: [1, 1, 1, 3.13].map((value) => ({ value })), eps_continuing: [1, 1, 1, 0.05].map((value) => ({ value })),
    discontinued: [null, null, null, 3].map((value) => ({ value })), net_income: [10, 10, 10, 31].map((value) => ({ value })), diluted_shares: [10, 10, 10, 10].map((value) => ({ value })) } };
  assert.ok(Math.abs(secTtm(fq).earnings_per_share_diluted_ttm - 3.05) < 1e-12); assert.ok(Math.abs(secTtm(fq).net_income_ttm - 30.5) < 1e-12);
});

test('4. capex: every PP&E line of the investing section, by element and label, each kept with its element (a satellite operator)', () => {
  const role = 'http://x/role/ConsolidatedStatementsOfCashFlows', inv = 'us-gaap:NetCashProvidedByUsedInInvestingActivities';
  const c = { accn: 'k', arcs: [
    { role, from: inv, to: 'us-gaap:PaymentsForConstructionInProcess', weight: -1 }, { role, from: inv, to: 'us-gaap:PaymentsToAcquireOtherPropertyPlantAndEquipment', weight: -1 },
    { role, from: inv, to: 'ext:NetworkEquipmentPurchases', weight: -1 }, { role, from: inv, to: 'us-gaap:PaymentsToAcquireIntangibleAssets', weight: -1 },
    { role, from: inv, to: 'ext:PurchasesOfLeasedEquipment', weight: -1 }, { role, from: inv, to: 'us-gaap:ProceedsFromSaleOfPropertyPlantAndEquipment', weight: 1 }],
  labels: { 'ext:NetworkEquipmentPurchases': ['Purchases of network equipment'], 'ext:PurchasesOfLeasedEquipment': ['Purchases of equipment leased to customers'] },
  facts: [{ el: 'us-gaap:PaymentsForConstructionInProcess', start: '2025-01-01', end: '2025-12-31', val: 97, unit: 'USD' }, { el: 'us-gaap:PaymentsForConstructionInProcess', start: '2025-01-01', end: '2025-12-31', val: 97, unit: 'USD' },
    { el: 'us-gaap:PaymentsToAcquireOtherPropertyPlantAndEquipment', start: '2025-01-01', end: '2025-12-31', val: 5.5, unit: 'USD' }, { el: 'ext:NetworkEquipmentPurchases', start: '2025-01-01', end: '2025-12-31', val: 10, unit: 'USD' },
    { el: 'us-gaap:PaymentsToAcquireIntangibleAssets', start: '2025-01-01', end: '2025-12-31', val: 5, unit: 'USD' }, { el: 'ext:PurchasesOfLeasedEquipment', start: '2025-01-01', end: '2025-12-31', val: 7, unit: 'USD' }] };
  assert.deepEqual(capexLines(c).map((l) => l.element), ['us-gaap:PaymentsForConstructionInProcess', 'us-gaap:PaymentsToAcquireOtherPropertyPlantAndEquipment', 'ext:NetworkEquipmentPurchases']);
  const [y] = capexSums(c);
  assert.equal(y.val, 112.5); assert.equal(y.parts.length, 3); // the fact repeated in the document counts once
  // the loader read only the small standard tag (5.5): the filings' lines are read and put under loader:CapexAllLines
  const s = buildStatements(cfOf({ PaymentsToAcquireOtherPropertyPlantAndEquipment: [d(...Y, 5.5, undefined, K)], NetCashProvidedByUsedInOperatingActivities: [d(...Y, 400, undefined, K)], ...NI(1) }));
  const all = capexAllLines(s, c, { accn: 'k', form: '10-K', report: '2025-12-31', filed: '2026-02-20' }, () => ({ none: 'x' }), { filings: { recent: { form: [] } } });
  assert.equal(all.info.sum, 112.5); assert.equal(all.info.loader, 5.5); assert.equal(all.rows[0].element, 'us-gaap:PaymentsForConstructionInProcess + us-gaap:PaymentsToAcquireOtherPropertyPlantAndEquipment + ext:NetworkEquipmentPurchases');
  const cf = cfOf({ PaymentsToAcquireOtherPropertyPlantAndEquipment: [d(...Y, 5.5, undefined, K)], NetCashProvidedByUsedInOperatingActivities: [d(...Y, 400, undefined, K)], ...NI(1) }, { loader: { CapexAllLines: { units: { USD: all.rows } } } });
  assert.equal(rowsOf(cf, 'loader:CapexAllLines').length, 1);
  const t = buildStatements(cf).fin.series;
  assert.equal(t.capex[0].value, 112.5); assert.equal(t.capex[0].tag, 'loader:CapexAllLines'); assert.equal(t.fcf[0].value, 400 - 112.5);
  // the loader's figure already the lines' sum: nothing read
  assert.equal(capexAllLines(buildStatements(cfOf({ PaymentsToAcquirePropertyPlantAndEquipment: [d(...Y, 112.5, undefined, K)], ...NI(1) })), c, { accn: 'k', report: '2025-12-31' }, null, {}), null);
  assert.equal(latestTenK({ filings: { recent: { form: ['10-Q', '10-K', '10-K'], accessionNumber: ['a', 'b', 'c'], reportDate: ['2026-06-30', '2025-12-31', '2024-12-31'], filingDate: ['x', 'y', 'z'], primaryDocument: ['', '', ''] } } }).accn, 'b');
});

test('capex hand list: a company\'s own element whose label names no property counts only when listed for its CIK, only in the investing section', () => {
  const role = 'http://x/role/ConsolidatedStatementsOfCashFlows', inv = 'us-gaap:NetCashProvidedByUsedInInvestingActivities', Y1 = { start: '2025-01-01', end: '2025-12-31', unit: 'USD' };
  const c = { accn: 'k', arcs: [{ role, from: inv, to: 'us-gaap:PaymentsForConstructionInProcess', weight: -1 }, { role, from: inv, to: 'ext:PaymentsUnderSupplyContracts', weight: -1 },
    { role, from: inv, to: 'ext:PaymentOfInterest', weight: -1 }, { role: 'http://x/role/ConsolidatedBalanceSheets', from: 'us-gaap:Assets', to: 'ext:PaymentsUnderSupplyContracts', weight: 1 }],
  labels: { 'ext:PaymentsUnderSupplyContracts': ['Payments under Supply Contracts'], 'ext:PaymentOfInterest': ['Payment Of Interest'] },
  facts: [{ el: 'us-gaap:PaymentsForConstructionInProcess', ...Y1, val: 97 }, { el: 'ext:PaymentsUnderSupplyContracts', ...Y1, val: 442 }, { el: 'ext:PaymentOfInterest', ...Y1, val: 10 }] };
  assert.deepEqual(capexLines(c).map((l) => l.element), ['us-gaap:PaymentsForConstructionInProcess']); // no label rule reads it
  const doc = { companies: { '0000000042': { elements: [{ element: 'PaymentsUnderSupplyContracts', quote: 'used to fund capital expenditures' }] } } };
  const hand = handFor(doc, 42);
  assert.deepEqual([...hand], ['PaymentsUnderSupplyContracts']); assert.equal(handFor(doc, 43).size, 0); assert.equal(handFor(null, 42).size, 0);
  const lines = capexLines(c, hand);
  assert.deepEqual(lines.map((l) => l.element), ['us-gaap:PaymentsForConstructionInProcess', 'ext:PaymentsUnderSupplyContracts']);
  assert.equal(lines[1].label, 'hand list: Payments under Supply Contracts');
  assert.equal(capexSums(c, hand)[0].val, 539); // not the capitalized interest beside it: it is not listed
  // a us-gaap element is never read through the hand list
  assert.equal(capexLines({ ...c, arcs: [{ role, from: inv, to: 'us-gaap:PaymentsToAcquireIntangibleAssets', weight: -1 }] }, new Set(['PaymentsToAcquireIntangibleAssets'])).length, 0);
});

test('capex, an older year no filing links in a statement calculation: its own tag plus the PP&E elements later statements list, from ONE 10-K', () => {
  const Y8 = ['2018-01-01', '2018-12-31'], Y9 = ['2019-01-01', '2019-12-31']
  const k = (accn, filed) => ({ form: '10-K', fp: 'FY', accn, filed })
  const cf = cfOf({ PaymentsToAcquirePropertyPlantAndEquipment: [d(...Y8, 7.3, '2019-02-28', k('a18', '2019-02-28')), d(...Y9, 6, '2020-02-28', k('a19', '2020-02-28'))],
    PaymentsForConstructionInProcess: [d(...Y8, 7.0, '2019-02-28', k('a18', '2019-02-28')), d(...Y8, 7.0, '2020-02-28', k('a19', '2020-02-28'))],
    // the 2019 10-K re-tags 2018's property additions: not added to the 2018 10-K's own tag
    PaymentsToAcquireOtherPropertyPlantAndEquipment: [d(...Y8, 7.3, '2020-02-28', k('a19', '2020-02-28'))], NetCashProvidedByUsedInOperatingActivities: [d(...Y8, 20, '2019-02-28', k('a18', '2019-02-28'))],
    NetCashProvidedByUsedInInvestingActivities: [d(...Y8, -17, '2020-02-28', k('a19', '2020-02-28'))] })
  const s = buildStatements(cf)
  const later = [{ start: '2025-01-01', end: '2025-12-31', val: 1, parts: [{ element: 'us-gaap:PaymentsForConstructionInProcess', val: 1 }, { element: 'us-gaap:PaymentsToAcquireOtherPropertyPlantAndEquipment', val: 0 }, { element: 'ext:Own', val: 0 }] }]
  const [r] = olderYears(s, later, cf)
  assert.equal(r.end, '2018-12-31'); assert.equal(r.accn, 'a19'); assert.ok(Math.abs(r.val - 14.3) < 1e-9)
  assert.deepEqual(r.parts.map((p) => p.element).sort(), ['us-gaap:PaymentsForConstructionInProcess', 'us-gaap:PaymentsToAcquireOtherPropertyPlantAndEquipment'])
  // a year a filing's statement already covers, or with no second line: nothing
  assert.equal(olderYears(s, [...later, { start: Y8[0], end: Y8[1], val: 9, parts: [] }], cf).length, 0)
  assert.equal(olderYears(s, [], cf).length, 0)
  // more than the year's net cash used in investing: not one statement's lines, nothing added
  const big = cfOf({ ...cf.facts['us-gaap'] && Object.fromEntries(Object.entries(cf.facts['us-gaap']).map(([t, v]) => [t, v.units.USD])), NetCashProvidedByUsedInInvestingActivities: [d(...Y8, -10, '2020-02-28', k('a19', '2020-02-28'))] })
  assert.equal(olderYears(buildStatements(big), later, big).length, 0)
});

test('5. Q4 EPS without a release: kept only when Q4 net income to common and the derived share count pass; else empty with the reason', () => {
  const mk = (q4ni, q4sh, so) => ({ fq: { ends: ['2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31'], series: {
    eps: [{ value: -0.9 }, { value: 0.58 }, { value: 0.26 }, { value: q4ni / q4sh, unrounded: q4ni / q4sh, derived: 'net_income_common / diluted_shares' }],
    net_income_common: [-296, 222, 105, q4ni].map((value, k) => ({ value, start: ['2025-01-01', '2025-04-01', '2025-07-01', '2025-10-01'][k], end: ['2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31'][k] })),
    diluted_shares: [{ value: 329.5 }, { value: 382.7 }, { value: 403.2 }, { value: q4sh, derived: '4 x FY - Q1 - Q2 - Q3' }], shares_outstanding: [{ value: 350 }, { value: 363 }, { value: so }, { value: so }] } },
  fin: { ends: ['2025-12-31'], series: { diluted_shares: [{ value: 340.7 }], net_income_common: [{ value: -663, start: '2025-01-01', end: '2025-12-31' }] } } });
  // a bitcoin miner's Q4 2025: 247.5M shares derived against 371M outstanding at both ends of the quarter: refused
  const a = mk(-694, 247.5, 371); q4Eps(a.fq, a.fin);
  assert.equal(a.fq.series.eps[3].value, null); assert.match(a.fq.series.eps[3].refused, /below the 371 shares outstanding/);
  // a share count that is one: kept (net income / shares, as derived)
  const b = mk(-694, 371, 371); q4Eps(b.fq, b.fin);
  assert.ok(Math.abs(b.fq.series.eps[3].value - -694 / 371) < 1e-12);
  // the year's quarters of net income do not add up to the year (a tag mixed within the year): refused
  const c = mk(-500, 371, 371); c.fq.series.net_income_common[3].tag = 'NetIncomeLoss'; assert.match(q4Why(c.fq, c.fin, 3, 0), /are not its -663/);
  const same = mk(-500, 371, 371); assert.equal(q4Why(same.fq, same.fin, 3, 0), null); // one tag: the diluted numerator need not add up
  const upc = mk(-694, 247.5, 604); assert.equal(q4Why(upc.fq, upc.fin, 3, 0), null); // outstanding holding another class (Up-C): not used
  const r = mk(-663 + 296 - 222 - 105 + 0.5, 371, 371); assert.equal(q4Why(r.fq, r.fin, 3, 0), null); // a restated quarter off by under 1%: fine
});

test('6. the 60% quarter rule looks at the line\'s quarters across tags: a lumpy year that adds up keeps its big quarter', () => {
  // an energy-storage maker's 2024: Q1-Q3 under one revenue tag, the year and nine months under another; Q4 is 72% of the year
  const cf = cfOf({ Revenues: [d('2024-01-01', '2024-03-31', 7759), d('2024-04-01', '2024-06-30', 3770), d('2024-07-01', '2024-09-30', 1199)],
    RevenueFromContractWithCustomerExcludingAssessedTax: [d('2024-01-01', '2024-09-30', 12728), d('2024-01-01', '2024-12-31', 46199, undefined, K)], NetIncomeLoss: [d('2024-07-01', '2024-09-30', 1)] });
  const s = buildStatements(cf);
  assert.equal(s.fq.series.revenue.at(-1).value, 33471); assert.equal(s.refused.length, 0);
  // the same Q4 where the quarters do not add up to the year is still refused
  const bad = buildStatements(cfOf({ Revenues: [d('2024-01-01', '2024-03-31', 402), d('2024-04-01', '2024-06-30', 391), d('2024-07-01', '2024-09-30', 410)],
    RevenueFromContractWithCustomerExcludingAssessedTax: [d('2024-01-01', '2024-09-30', 517), d('2024-01-01', '2024-12-31', 1623, undefined, K)], NetIncomeLoss: [d('2024-07-01', '2024-09-30', 1)] }));
  assert.equal(bad.fq.series.revenue.at(-1).value, null); assert.match(bad.fq.series.revenue.at(-1).refused, /of its fiscal year/);
});

test('5. a Q4 with net income but no share count to derive its EPS from: empty, the reason kept as `missing` (still a gap to read)', () => {
  const fq = { ends: ['2025-12-31'], series: { eps: [{ value: null }], net_income_common: [{ value: 5, start: '2025-10-01', end: '2025-12-31' }], diluted_shares: [{ value: null }] } };
  const fin = { ends: ['2025-12-31'], series: { diluted_shares: [{ value: null }], net_income_common: [{ value: 9, start: '2025-01-01', end: '2025-12-31' }] } };
  q4Eps(fq, fin);
  assert.equal(fq.series.eps[0].value, null); assert.match(fq.series.eps[0].missing, /no Q4 EPS/); assert.equal(fq.series.eps[0].refused, undefined);
  assert.match(cell('eps', fq.series, 0).why, /no Q4 EPS/);
});

test('a revenue year tagged 0 beside quarters with revenue is a tag error: refused with the reason', () => {
  const p = { q: new Map([['2026-06-30', { value: 138, start: '2026-04-01', end: '2026-06-30', tag: 'Revenues' }]]), y: new Map([['2026-09-30', { value: 0, start: '2025-10-01', end: '2026-09-30', tag: 'Revenues', accn: 'k' }]]) };
  refuseQuarters(p, 'Revenues');
  assert.equal(p.y.get('2026-09-30').value, null); assert.match(p.y.get('2026-09-30').refused, /tagged 0/);
  const pre = { q: new Map([['2026-06-30', { value: 0, start: '2026-04-01', end: '2026-06-30' }]]), y: new Map([['2026-09-30', { value: 0, start: '2025-10-01', end: '2026-09-30' }]]) };
  refuseQuarters(pre, 'Revenues'); assert.equal(pre.y.get('2026-09-30').value, 0); // a pre-revenue company's 0 stays
});

test('a filed EPS its own net income / shares contradicts (opposite sign, or over 10 times apart) is refused; per-class EPS is not', () => {
  const p = (eps, ni, sh) => epsAgrees({ series: { eps: [{ value: eps, tag: 'EarningsPerShareDiluted' }], net_income_common: [{ value: ni }], diluted_shares: [{ value: sh }] } }).series.eps[0];
  assert.match(p(0.83, -320e6, 385e6).refused, /opposite sign/);
  assert.match(p(-0.82, -2.4e6, 99e6).refused, /over 10 times apart/);
  assert.equal(p(1.43, 169e6, 35e6).value, 1.43); // a class's EPS beside the whole company's net income: 3.4 times, left
  assert.equal(p(0.02, -1e6, 100e6).value, 0.02); // cents either way: not judged
});

test('revenue: the tag the latest 10-K\'s income statement uses comes first; a note\'s Revenues tag is not the total', async () => {
  const { statementRevenueTag } = await import('../scripts/sec/xbrl.js');
  const c = { arcs: [{ role: 'http://x/role/ConsolidatedStatementsOfOperations', from: 'us-gaap:OperatingIncomeLoss', to: 'us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax', weight: 1 }] };
  assert.equal(statementRevenueTag(c, ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax']), 'RevenueFromContractWithCustomerExcludingAssessedTax');
  const cf = cfOf({ Revenues: [d(...Q[0], 568)], RevenueFromContractWithCustomerExcludingAssessedTax: [d(...Q[0], 2870)], ...NI(1) });
  assert.equal(buildStatements(cf, { sic: '6282' }).fq.series.revenue[0].value, 568);
  assert.equal(buildStatements(cf, { sic: '6282', revenueTag: 'RevenueFromContractWithCustomerExcludingAssessedTax' }).fq.series.revenue[0].value, 2870);
  assert.equal(buildStatements(cf, { revenueTag: 'RevenueFromContractWithCustomerExcludingAssessedTax' }).fq.series.revenue[0].value, 2870);
});
