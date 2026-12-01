// The SEC statements loader's fixes of 2026-12-01 (POST-HOC, after the comparison of Aziz Value on SEC statements against
// today's data): Q4 EPS from the earnings release, the filings' own XBRL for extension tags and share classes, the sanity
// checks, share counts for history, and the definitions. Synthetic numbers, household names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, buildStatements, pick, redate, refuseQuarters, fixShareScale, q4Eps, applyReleases, releaseRows, releaseColumn, impairmentOf, partialCost,
} from '../scripts/sec/statements.js';
import { firstTenK, gapsOf, filingsFor, holdsFor } from '../scripts/sec/load-statements.js';
import { parseInstance, parseCalc, parseLabels, mapElements, classOf, extract, inject, roleKind } from '../scripts/sec/xbrl.js';
import { epsValue, debtFree, secDocs } from '../scripts/site/shadow.js';

let n = 0;
const d = (start, end, val, filed = addDays(end, 35), o = {}) => ({ start, end, val, accn: o.accn ?? `0000000000-00-${String(++n).padStart(6, '0')}`, fy: +end.slice(0, 4), fp: o.fp ?? 'Q', form: o.form ?? '10-Q', filed });
const i = (end, val, filed = addDays(end, 35), o = {}) => ({ end, val, accn: o.accn ?? `0000000000-00-${String(++n).padStart(6, '0')}`, form: o.form ?? '10-Q', filed, fy: +end.slice(0, 4), fp: 'Q' });
const K = { form: '10-K', fp: 'FY' };
const cfOf = (tags) => ({ cik: 1, entityName: 'Test Co', facts: { 'us-gaap': Object.fromEntries(Object.entries(tags).map(([t, rows]) => [t, { units: { [Array.isArray(rows) ? 'USD' : rows.unit]: Array.isArray(rows) ? rows : rows.rows } }])) } });
const sh = (rows) => ({ unit: 'shares', rows }), ps = (rows) => ({ unit: 'USD/shares', rows });
// a calendar-year company's four quarters and year
const Q = [['2025-01-01', '2025-03-31'], ['2025-04-01', '2025-06-30'], ['2025-07-01', '2025-09-30']], Y = ['2025-01-01', '2025-12-31'];

test('Q4 EPS: share counts tagged in millions are multiplied back (McDonald\'s 2025: 3.03, not 3,031,236.87)', () => {
  const ni = [1868, 2253, 2278, 8563].map((x) => x * 1e6), sharesM = [720.4, 717.7, 716.0, 716.4], eps = [2.60, 3.14, 3.18, 11.95];
  // one filing per period: its net income, shares and EPS share an accession
  const per = (vals, o = {}) => [...Q.map(([a, b], k) => d(a, b, vals[k], undefined, { accn: `q${k}` })), d(...Y, vals[3], '2026-02-24', { ...K, accn: 'k' })];
  const cf = cfOf({ NetIncomeLoss: per(ni), WeightedAverageNumberOfDilutedSharesOutstanding: sh(per(sharesM)), EarningsPerShareDiluted: ps(per(eps)) });
  const { fixed } = fixShareScale(cf);
  assert.equal(fixed.length, 4); assert.ok(fixed.every((x) => x.factor === 1e6));
  const s = buildStatements(cf);
  const q4 = s.fq.series.eps[3];
  assert.equal(s.fq.series.diluted_shares[0].value, 720.4e6); assert.equal(s.fq.series.diluted_shares[0].asTagged, 720.4);
  assert.ok(Math.abs(q4.value - (8563 - 1868 - 2253 - 2278) / (4 * 716.4 - 720.4 - 717.7 - 716.0)) < 1e-9, String(q4.value));
  assert.ok(Math.abs(q4.value - 3.03) < 0.015);
  // the company's own release, oldest quarter first (an oil producer prints its quarters that way): agreed to the cent
  const rows = releaseRows('Net income attributable to common stockholders | 1,868 | 2,253 | 2,278 | 2,164 | 8,563\nReported diluted income per share | 2.60 | 3.14 | 3.18 | 3.03 | 11.95\nAdjusted diluted EPS (non-GAAP) | 2.67 | 3.19 | 3.22 | 3.12 | 12.20');
  assert.equal(rows.length, 2);
  applyReleases(s, [{ end: '2025-12-31', accn: '0000063908-26-000032', filed: '2026-02-11', rows }]);
  assert.equal(s.fq.series.eps[3].value, 3.03); assert.equal(s.fq.series.eps[3].accn, '0000063908-26-000032'); assert.equal(s.fq.series.eps[3].how, 'agrees');
});

test('Q4 EPS: a release that differs beyond rounding wins by its net-income column; a restating 10-K keeps its own figure', () => {
  const mk = (u) => ({ splits: [], fq: { ends: ['2025-12-31'], series: { eps: [{ value: u, unrounded: u, derived: 'net_income_common / diluted_shares' }], net_income_common: [{ value: -68e6 }], net_income: [{ value: -60e6 }] } } });
  // the derived figure is off (a bad share estimate); the release's net income column for the quarter is -68: its EPS is -0.07
  const rows = releaseRows('Net income (loss) attributable to common stockholders | 718 | 992 | (68) | 1,647\nReported diluted income (loss) per share | 0.75 | 1.03 | (0.07) | 1.61\nNet income attributable to noncontrolling interest | 8 | 7 | 7 | 22');
  assert.deepEqual(releaseColumn(rows, [-68e6]), { eps: -0.07, k: 2 });
  const s = applyReleases(mk(-0.5), [{ end: '2025-12-31', accn: 'a', filed: '2026-02-18', rows }]);
  assert.equal(s.fq.series.eps[0].value, -0.07); assert.equal(s.fq.series.eps[0].derivedValue, -0.5); assert.match(s.fq.series.eps[0].how, /column/);
  // the release prints net income, but not the 10-K's -68 (the 10-K filed later changed the quarter): the 10-K-based figure stays
  const other = releaseRows('Net income attributable to common stockholders | 718 | 992 | (61) | 1,654\nDiluted | 0.75 | 1.03 | (0.04) | 1.62');
  const t = applyReleases(mk(-0.0677), [{ end: '2025-12-31', accn: 'b', filed: '2026-02-18', rows: other }]);
  assert.equal(t.fq.series.eps[0].value, -0.0677); assert.equal(t.fq.series.eps[0].release.restated, true);
});

test('Q4 EPS: a derived share count that is not one is refused; a missing Q4 is the year less the three quarters', () => {
  const fq = { ends: ['2025-09-27', '2025-12-27', '2026-03-28', '2026-06-27'], series: {
    eps: [{ value: 0.05, start: '2025-06-29', end: '2025-09-27', tag: 'EarningsPerShareDiluted' }, { value: 0.89, start: '2025-09-28', end: '2025-12-27', tag: 'EarningsPerShareDiluted' },
      { value: 1.5, start: '2025-12-28', end: '2026-03-28', tag: 'EarningsPerShareDiluted' }, { value: -198.39, unrounded: -198.39, start: '2026-03-29', end: '2026-06-27', derived: 'net_income_common / diluted_shares' }],
    diluted_shares: [{ value: 72.3e6 }, { value: 74.8e6 }, { value: 76.2e6 }, { value: 36.1e6, derived: '4 x FY - Q1 - Q2 - Q3' }] } };
  const fin = { ends: ['2026-06-27'], series: { eps: [{ value: -92.96, start: '2025-06-29', end: '2026-06-27', tag: 'EarningsPerShareDiluted' }], diluted_shares: [{ value: 74.6e6 }] } };
  q4Eps(fq, fin);
  const e = fq.series.eps[3];
  assert.match(e.refusedDerived, /not a share count/);
  assert.equal(e.derived, 'FY EPS - Q1 - Q2 - Q3 EPS'); assert.ok(Math.abs(e.value - (-92.96 - 0.05 - 0.89 - 1.5)) < 1e-9);
  assert.equal(e.start, '2026-03-29');
  // a share count that moved more than 25% within the year (a listing year): no subtraction, the reason kept
  fq.series.eps[3] = { value: null, start: '2026-03-29', end: '2026-06-27' }; fq.series.diluted_shares[2] = { value: 96.2e6 };
  q4Eps(fq, fin);
  assert.equal(fq.series.eps[3].value, null); assert.match(fq.series.eps[3].refused, /moved more than 25%/);
});

test('Q4 EPS: a release figure must be plausible against the year\'s shares, and come from the net income row\'s own table', () => {
  // two tables: the first pairs the quarter's net income with an EPS row of another length; the right one comes later
  const rows = releaseRows(['Net income (loss) attributable to stockholders | (3,310) | (2,961) | (349) | (11.8)', 'EPS-diluted | (3.60) | (1.64) | (1.96)',
    'Net income attributable to stockholders | 2,697 | 6,008 | (3,311) | (55.1)', 'EPS-diluted | 3.27 | 6.37 | (3.10) | (48.7)',
    'Net income (loss) attributable to common stockholders | (3,330) | (1,725) | 3,180 | 7,189', 'Diluted earnings per common share | (3.60) | (1.64) | 3.27 | 6.37'].join('\n'));
  assert.deepEqual(releaseColumn(rows, [-3330e6, -3310e6]), { eps: -3.6, k: 0 });
  // a share count in a row named "Diluted" is not an EPS
  const shares = releaseRows('Net income | 591 | 2,568\nDiluted | 223.6 | 225.1');
  assert.equal(releaseColumn(shares, [591e6], (x) => (x * 224e6) / 591e6 <= 2.5), null);
});

test('a 10-Q never replaces a 10-K full year; a 10-K year filed with quarter dates is the year', () => {
  const year = [{ ...d(...Y, 9101.641e6, '2026-02-19', K) }, { ...d(...Y, 1831.286e6, '2026-04-23') }];
  assert.equal(pick(year, 'Revenues').value, 9101.641e6);
  assert.equal(pick(year, 'Revenues').form, '10-K');
  // 10-K: the year's 21,865 tagged 2025-10-04..2026-01-02; the 10-Q's nine months are 16,217
  const rows = redate([{ ...d('2025-01-04', '2025-10-03', 16217e6, '2025-10-30') }, { ...d('2025-10-04', '2026-01-02', 21865e6, '2026-02-12', { ...K, accn: 'k' }) },
    { ...d('2023-12-30', '2025-01-03', 21325e6, '2026-02-12', { ...K, accn: 'k' }) }, { ...d('2024-09-28', '2025-01-03', 21325e6, '2026-02-12', { ...K, accn: 'k' }) }]);
  assert.equal(rows.length, 3); // the 2024 year tagged twice by the same 10-K: the quarter-dated copy goes
  const y = rows.find((x) => x.end === '2026-01-02');
  assert.equal(y.start, '2025-01-04'); assert.match(y.misdated, /quarter's dates/);
  const s = buildStatements(cfOf({ RevenueFromContractWithCustomerExcludingAssessedTax: [d('2025-01-04', '2025-10-03', 16217e6, '2025-10-30'), d('2025-07-05', '2025-10-03', 5659e6, '2025-10-30'),
    d('2025-10-04', '2026-01-02', 21865e6, '2026-02-12', K)], NetIncomeLoss: [d('2025-07-05', '2025-10-03', 1)] }));
  assert.equal(s.fin.series.revenue[0].value, 21865e6); assert.equal(s.fq.series.revenue.at(-1).value, 21865e6 - 16217e6);
});

test('revenue sanity: a negative derived quarter and a quarter worth over 60% of its year are refused, with the reason', () => {
  const p = { q: new Map([['2025-12-31', { value: -36.9e6, start: '2025-10-01', end: '2025-12-31', derived: 'FY - 9M' }], ['2025-09-30', { value: 300, start: '2025-07-01', end: '2025-09-30', accn: 'x' }]]),
    y: new Map([['2025-12-31', { value: 400, start: '2025-01-01', end: '2025-12-31', accn: 'k' }]]) };
  const refused = [];
  refuseQuarters(p, 'Revenues', refused);
  assert.equal(p.q.get('2025-12-31').value, null); assert.match(p.q.get('2025-12-31').refused, /negative/);
  assert.equal(p.q.get('2025-09-30').value, null); assert.match(p.q.get('2025-09-30').refused, /75% of its fiscal year/); assert.equal(p.q.get('2025-09-30').was, 300);
  assert.equal(refused.length, 2);
});

test('gross profit: a cost tag holding only part of the cost of revenue is flagged and not used (CVS-like)', () => {
  const out = { revenue: { value: 402 }, cost_of_revenue: { value: 221, tag: 'CostOfGoodsAndServicesSold' }, gross_profit: { value: 181 }, operating_income: { value: 4.7 } };
  assert.match(partialCost(out, { claims: { value: 125.5, tag: 'PolicyholderBenefitsAndClaimsIncurredNet' } }), /PolicyholderBenefitsAndClaimsIncurredNet .* outside it/);
  assert.match(partialCost(out, { opex: { value: 45 } }), /exceeds the operating expenses/);
  // a company whose operating expenses account for the gross profit, impairments and restructuring included, is fine
  assert.equal(partialCost({ ...out, gross_profit: { value: 60 }, operating_income: { value: 10 } }, { opex: { value: 35 }, restructuring: { value: 15 } }), null);
  assert.equal(partialCost(out, { sga: { value: 45 } }), null); // no total of operating expenses tagged: not checked (other lines have other names)
  assert.equal(partialCost({ ...out, gross_profit: { value: -5 } }, { opex: { value: 1 } }), null); // a negative gross profit is not "too high"
  const cf = cfOf({ Revenues: [d(...Q[0], 100)], CostOfGoodsAndServicesSold: [d(...Q[0], 50)], OperatingIncomeLoss: [d(...Q[0], 2)], PolicyholderBenefitsAndClaimsIncurredNet: [d(...Q[0], 31)], NetIncomeLoss: [d(...Q[0], 1)] });
  const g = buildStatements(cf).fq.series.gross_profit[0];
  assert.equal(g.value, null); assert.equal(g.was, 50); assert.match(g.refused, /cost tag/);
});

test('EBITDA = operating income + D&A + tagged impairment charges', () => {
  assert.equal(impairmentOf({ impairment: { value: 50, tag: 'AssetImpairmentCharges' }, imp_goodwill: { value: 30 } }).value, 50);
  const parts = impairmentOf({ imp_goodwill: { value: 30, tag: 'GoodwillImpairmentLoss', start: 'a', end: 'b' }, imp_longlived: { value: 12, tag: 'ImpairmentOfLongLivedAssetsHeldForUse', start: 'a', end: 'b' } });
  assert.equal(parts.value, 42); assert.equal(impairmentOf({ imp_goodwill: { value: -3 } }), null);
  const cf = cfOf({ OperatingIncomeLoss: [d(...Q[0], -877)], DepreciationDepletionAndAmortization: [d(...Q[0], 390)], ImpairmentOfLongLivedAssetsToBeDisposedOf: [d(...Q[0], 1200)], NetIncomeLoss: [d(...Q[0], -900)] });
  const e = buildStatements(cf).fq.series.ebitda[0];
  assert.equal(e.value, -877 + 390 + 1200); assert.equal(e.derived, 'operating_income + da + impairment');
});

test('net income: ProfitLoss less non-controlling interests when NetIncomeLoss is not tagged; broker revenue falls back; leased vehicles are capex', () => {
  const cf = cfOf({ ProfitLoss: [d(...Q[0], 3882)], NetIncomeLossAttributableToNoncontrollingInterest: [d(...Q[0], 4)], RevenueFromContractWithCustomerExcludingAssessedTax: [d(...Q[0], 8000)],
    WeightedAverageNumberOfDilutedSharesOutstanding: sh([d(...Q[0], 900)]), NetCashProvidedByUsedInOperatingActivities: [d(...Q[0], 5000)],
    PaymentsToAcquirePropertyPlantAndEquipment: [d(...Q[0], 2000)], PaymentsToAcquireLeasesHeldForInvestment: [d(...Q[0], 3900)] });
  const s = buildStatements(cf, { sic: '6211' }), q = (f) => s.fq.series[f][0];
  assert.equal(q('net_income').value, 3878); assert.equal(q('net_income').derived, 'ProfitLoss - NetIncomeLossAttributableToNoncontrollingInterest');
  assert.equal(q('net_income_common').value, 3878); assert.ok(Math.abs(q('eps').value - 3878 / 900) < 1e-12);
  assert.equal(q('revenue').value, 8000); // a broker with no net revenue tag: its ordinary revenue
  const g = buildStatements(cf).fq.series; // the same company as an ordinary one: GM Financial's leased vehicles are capex
  assert.equal(g.capex[0].value, 5900); assert.equal(g.fcf[0].value, -900);
});

test('fiscal years before the first 10-K are left out; a successor issuer keeps them', () => {
  const sub = { filings: { recent: { form: ['10-K', '10-Q', '10-K', 'S-1'], filingDate: ['2024-02-20', '2023-11-10', '2023-03-01', '2022-05-01'], reportDate: ['2023-12-31', '2023-09-30', '2022-12-31', ''], accessionNumber: ['a', 'b', 'c', 'd'] }, files: [] } };
  assert.deepEqual(firstTenK(sub, () => null), { filed: '2023-03-01', period: '2022-12-31', accn: 'c' });
  sub.filings.recent.form[1] = '8-K12B';
  assert.equal(firstTenK(sub, () => null), null);
  const cf = cfOf({ NetIncomeLoss: [d('2020-01-01', '2020-12-31', 1, '2023-03-01', K), d('2021-01-01', '2021-12-31', 2, '2023-03-01', K), d('2022-01-01', '2022-12-31', 3, '2023-03-01', K)] });
  const s = buildStatements(cf, { listed: '2022-12-31' });
  assert.deepEqual(s.fin.labels, ['2022']); assert.match(s.notes.join(' '), /2 fiscal year\(s\) ending before its first 10-K/);
});

// ---- the filings' own XBRL
const INSTANCE = `<xbrli:xbrl>
<xbrli:context id="d"><xbrli:entity><xbrli:identifier>1</xbrli:identifier></xbrli:entity><xbrli:period><xbrli:startDate>2025-01-01</xbrli:startDate><xbrli:endDate>2025-12-31</xbrli:endDate></xbrli:period></xbrli:context>
<xbrli:context id="i"><xbrli:entity><xbrli:identifier>1</xbrli:identifier></xbrli:entity><xbrli:period><xbrli:instant>2025-12-31</xbrli:instant></xbrli:period></xbrli:context>
<xbrli:context id="a"><xbrli:entity><xbrli:identifier>1</xbrli:identifier><xbrli:segment><xbrldi:explicitMember dimension="us-gaap:StatementClassOfStockAxis">us-gaap:CommonClassAMember</xbrldi:explicitMember></xbrli:segment></xbrli:entity><xbrli:period><xbrli:startDate>2025-01-01</xbrli:startDate><xbrli:endDate>2025-12-31</xbrli:endDate></xbrli:period></xbrli:context>
<xbrli:context id="b"><xbrli:entity><xbrli:identifier>1</xbrli:identifier><xbrli:segment><xbrldi:explicitMember dimension="us-gaap:StatementClassOfStockAxis">us-gaap:CommonClassBMember</xbrldi:explicitMember></xbrli:segment></xbrli:entity><xbrli:period><xbrli:startDate>2025-01-01</xbrli:startDate><xbrli:endDate>2025-12-31</xbrli:endDate></xbrli:period></xbrli:context>
<xbrli:context id="eb"><xbrli:entity><xbrli:identifier>1</xbrli:identifier><xbrli:segment><xbrldi:explicitMember dimension="us-gaap:StatementClassOfStockAxis">brk:EquivalentClassBMember</xbrldi:explicitMember></xbrli:segment></xbrli:entity><xbrli:period><xbrli:startDate>2025-01-01</xbrli:startDate><xbrli:endDate>2025-12-31</xbrli:endDate></xbrli:period></xbrli:context>
<xbrli:unit id="usd"><xbrli:measure>iso4217:USD</xbrli:measure></xbrli:unit>
<xbrli:unit id="shares"><xbrli:measure>xbrli:shares</xbrli:measure></xbrli:unit>
<xbrli:unit id="ps"><xbrli:divide><xbrli:unitNumerator><xbrli:measure>iso4217:USD</xbrli:measure></xbrli:unitNumerator><xbrli:unitDenominator><xbrli:measure>xbrli:shares</xbrli:measure></xbrli:unitDenominator></xbrli:divide></xbrli:unit>
<dei:TradingSymbol contextRef="a">BRK.A</dei:TradingSymbol>
<dei:TradingSymbol contextRef="b">BRK.B</dei:TradingSymbol>
<dei:DocumentFiscalYearFocus contextRef="d">2025</dei:DocumentFiscalYearFocus>
<brk:TotalRevenues contextRef="d" unitRef="usd" decimals="-6">371433000000</brk:TotalRevenues>
<brk:ServiceRevenue contextRef="d" unitRef="usd" decimals="-6">50000000000</brk:ServiceRevenue>
<brk:CapitalExpendituresAll contextRef="d" unitRef="usd" decimals="-6">19000000000</brk:CapitalExpendituresAll>
<brk:ProceedsFromSaleOfEquipment contextRef="d" unitRef="usd" decimals="-6">500000000</brk:ProceedsFromSaleOfEquipment>
<brk:NotesPayableNoncurrent contextRef="i" unitRef="usd" decimals="-6">40000000000</brk:NotesPayableNoncurrent>
<brk:TermLoanNoncurrent contextRef="i" unitRef="usd" decimals="-6">5000000000</brk:TermLoanNoncurrent>
<brk:OperatingLeaseObligations contextRef="i" unitRef="usd" decimals="-6">3000000000</brk:OperatingLeaseObligations>
<us-gaap:EarningsPerShareBasic contextRef="eb" unitRef="ps" decimals="2">31.04</us-gaap:EarningsPerShareBasic>
<us-gaap:WeightedAverageNumberOfSharesOutstandingBasic contextRef="eb" unitRef="shares" decimals="0">2157335139</us-gaap:WeightedAverageNumberOfSharesOutstandingBasic>
</xbrli:xbrl>`;
const CAL = `<link:linkbase><link:calculationLink xlink:role="http://www.example.com/role/ConsolidatedStatementsOfEarnings">
<link:loc xlink:type="locator" xlink:href="brk-20251231.xsd#brk_TotalRevenues" xlink:label="rev"/><link:loc xlink:type="locator" xlink:href="brk-20251231.xsd#brk_ServiceRevenue" xlink:label="svc"/>
<link:calculationArc xlink:from="rev" xlink:to="svc" weight="1.0"/></link:calculationLink>
<link:calculationLink xlink:role="http://www.example.com/role/ConsolidatedStatementsOfCashFlows">
<link:loc xlink:href="brk-20251231.xsd#brk_NetCashInvesting" xlink:label="inv"/><link:loc xlink:href="brk-20251231.xsd#brk_CapitalExpendituresAll" xlink:label="cap"/><link:loc xlink:href="brk-20251231.xsd#brk_ProceedsFromSaleOfEquipment" xlink:label="pro"/>
<link:calculationArc xlink:from="inv" xlink:to="cap" weight="-1"/><link:calculationArc xlink:from="inv" xlink:to="pro" weight="1"/></link:calculationLink>
<link:calculationLink xlink:role="http://www.example.com/role/ConsolidatedBalanceSheets">
<link:loc xlink:href="http://xbrl.fasb.org/us-gaap/2025/elts/us-gaap-2025.xsd#us-gaap_LiabilitiesNoncurrent" xlink:label="lnc"/><link:loc xlink:href="brk-20251231.xsd#brk_NotesPayableNoncurrent" xlink:label="np"/>
<link:loc xlink:href="brk-20251231.xsd#brk_TermLoanNoncurrent" xlink:label="tl"/><link:loc xlink:href="brk-20251231.xsd#brk_OperatingLeaseObligations" xlink:label="ol"/>
<link:calculationArc xlink:from="lnc" xlink:to="np" weight="1"/><link:calculationArc xlink:from="lnc" xlink:to="tl" weight="1"/><link:calculationArc xlink:from="lnc" xlink:to="ol" weight="1"/></link:calculationLink>
<link:calculationLink xlink:role="http://www.example.com/role/RevenueDetails"><link:loc xlink:href="brk-20251231.xsd#brk_ServiceRevenue" xlink:label="s"/></link:calculationLink></link:linkbase>`;
const LAB = `<link:linkbase><link:labelLink>
<link:loc xlink:href="brk-20251231.xsd#brk_TotalRevenues" xlink:label="l1"/><link:label xlink:label="t1" xlink:role="http://www.xbrl.org/2003/role/label">Total Revenues</link:label><link:labelArc xlink:from="l1" xlink:to="t1"/>
<link:loc xlink:href="brk-20251231.xsd#brk_ServiceRevenue" xlink:label="l2"/><link:label xlink:label="t2" xlink:role="http://www.xbrl.org/2003/role/label">Service Revenue</link:label><link:labelArc xlink:from="l2" xlink:to="t2"/>
<link:loc xlink:href="brk-20251231.xsd#brk_CapitalExpendituresAll" xlink:label="l3"/><link:label xlink:label="t3" xlink:role="http://www.xbrl.org/2003/role/label">Capital Expenditures All</link:label><link:label xlink:label="t3" xlink:role="http://www.xbrl.org/2003/role/terseLabel">Capital expenditures</link:label><link:labelArc xlink:from="l3" xlink:to="t3"/>
<link:loc xlink:href="brk-20251231.xsd#brk_ProceedsFromSaleOfEquipment" xlink:label="l4"/><link:label xlink:label="t4" xlink:role="http://www.xbrl.org/2003/role/label">Proceeds from sales of property and equipment</link:label><link:labelArc xlink:from="l4" xlink:to="t4"/>
<link:loc xlink:href="brk-20251231.xsd#brk_NotesPayableNoncurrent" xlink:label="l5"/><link:label xlink:label="t5" xlink:role="http://www.xbrl.org/2003/role/label">Notes payable</link:label><link:labelArc xlink:from="l5" xlink:to="t5"/>
<link:loc xlink:href="brk-20251231.xsd#brk_TermLoanNoncurrent" xlink:label="l6"/><link:label xlink:label="t6" xlink:role="http://www.xbrl.org/2003/role/label">Term loan, net of current portion</link:label><link:labelArc xlink:from="l6" xlink:to="t6"/>
<link:loc xlink:href="brk-20251231.xsd#brk_OperatingLeaseObligations" xlink:label="l7"/><link:label xlink:label="t7" xlink:role="http://www.xbrl.org/2003/role/label">Operating lease liabilities</link:label><link:labelArc xlink:from="l7" xlink:to="t7"/>
</link:labelLink></link:linkbase>`;

test('xbrl: instance, calculation and labels parsed; roles by kind', () => {
  const inst = parseInstance(INSTANCE);
  assert.equal(inst.contexts.get('a').dims.StatementClassOfStockAxis, 'CommonClassAMember');
  assert.equal(inst.units.get('ps'), 'USD/shares');
  assert.deepEqual(inst.facts.find((f) => f.el === 'ext:TotalRevenues'), { el: 'ext:TotalRevenues', ctx: 'd', unit: 'USD', val: 371433e6, decimals: '-6' });
  assert.equal(parseCalc(CAL).find((a) => a.to === 'ext:CapitalExpendituresAll').weight, -1);
  assert.deepEqual(parseLabels(LAB).get('ext:CapitalExpendituresAll'), ['Capital expenditures', 'Capital Expenditures All']);
  assert.equal(roleKind('http://x/role/ConsolidatedStatementsOfEarnings'), 'income');
  assert.equal(roleKind('http://x/role/CONDENSEDCONSOLIDATEDSTATEMENTSOFCASHFLOWS'), 'cashflow');
  assert.equal(roleKind('http://x/role/RevenueDetails'), null);
  assert.equal(classOf(inst, 'BRK.B'), 'CommonClassBMember'); assert.equal(classOf(inst, 'XYZ'), null);
});

test('xbrl: extension elements mapped by label and calculation role; the listed class\'s EPS; added only where nothing is held', () => {
  const inst = parseInstance(INSTANCE), arcs = parseCalc(CAL), labels = parseLabels(LAB);
  const maps = mapElements({ arcs, labels, facts: inst.facts.filter((f) => !Object.keys(inst.contexts.get(f.ctx).dims).length) });
  const by = Object.fromEntries(maps.map((m) => [m.element, m]));
  assert.equal(by['ext:TotalRevenues'].line, 'revenue'); assert.equal(by['ext:ServiceRevenue'].line, 'revenue_part'); // a component: not used beside a total (below)
  assert.equal(by['ext:CapitalExpendituresAll'].target, 'PaymentsToAcquirePropertyPlantAndEquipment'); assert.equal(by['ext:CapitalExpendituresAll'].label, 'Capital expenditures');
  assert.equal(by['ext:ProceedsFromSaleOfEquipment'], undefined);
  assert.equal(by['ext:NotesPayableNoncurrent'].target, 'LongTermDebtNoncurrent'); assert.equal(by['ext:TermLoanNoncurrent'].target, 'LongTermDebtNoncurrent');
  assert.equal(by['ext:OperatingLeaseObligations'], undefined);
  const x = extract(inst, arcs, labels, 'BRK.B', { accn: '0001067983-26-000001', form: '10-K', filed: '2026-03-02' });
  assert.equal(x.class, 'CommonClassBMember');
  assert.ok(!x.facts.some((f) => f.element === 'ext:ServiceRevenue'));
  const eps = x.facts.find((f) => f.tag === 'EarningsPerShareDiluted');
  assert.equal(eps.val, 31.04); assert.equal(eps.element, 'us-gaap:EarningsPerShareBasic [EquivalentClassBMember]'); assert.match(eps.how, /basic EPS of the listed class/);
  assert.equal(x.facts.find((f) => f.tag === 'WeightedAverageNumberOfDilutedSharesOutstanding').val, 2157335139);
  // inject: revenue already held for the year is left alone; capex and borrowings are added with their element and accession
  const cf = cfOf({ Revenues: [d(...Y, 1, '2026-03-02', K)], NetIncomeLoss: [d(...Y, 66968e6, '2026-03-02', K)], Assets: [i('2025-12-31', 1e12, '2026-03-02', K)] });
  const { cf: cf2, added } = inject(cf, [x], holdsFor(cf));
  assert.ok(!added.some((a) => a.tag === 'Revenues'));
  const capex = cf2.facts['us-gaap'].PaymentsToAcquirePropertyPlantAndEquipment.units.USD[0];
  assert.equal(capex.val, 19e9); assert.equal(capex.element, 'ext:CapitalExpendituresAll'); assert.equal(capex.accn, '0001067983-26-000001');
  const s = buildStatements(cf2);
  assert.equal(s.fin.series.total_debt[0].value, 45e9); // both non-current borrowings, the lease left out
  assert.equal(s.fin.series.eps[0].value, 31.04); assert.ok(Math.abs(s.fin.series.eps[0].unrounded - 66968e6 / 2157335139) < 1e-9);
  assert.equal(s.fin.series.capex[0].element, 'ext:CapitalExpendituresAll');
});

test('gaps in the window, and the filings that cover them, newest first with comparatives', () => {
  const s = buildStatements(cfOf({ NetIncomeLoss: [d(...Q[0], 1), d(...Q[1], 1), d(...Q[2], 1), d('2024-07-01', '2024-09-30', 1), d(...Y, 4, '2026-02-20', K)],
    Revenues: [d(...Q[0], 9)], WeightedAverageNumberOfDilutedSharesOutstanding: sh([d(...Q[0], 10)]) }));
  const gaps = gapsOf(s);
  assert.deepEqual(gaps.filter((g) => g.field === 'revenue').map((g) => `${g.kind} ${g.end}`), ['q 2024-09-30', 'q 2025-06-30', 'q 2025-09-30', 'q 2025-12-31', 'y 2025-12-31']);
  const sub = { filings: { recent: { form: ['10-K', '10-Q', '10-Q', '10-Q', '10-K'], reportDate: ['2025-12-31', '2025-09-30', '2025-06-30', '2025-03-31', '2024-12-31'], filingDate: ['2026-02-20', '2025-11-05', '2025-08-05', '2025-05-05', '2025-02-20'],
    accessionNumber: ['k25', 'q3', 'q2', 'q1', 'k24'], primaryDocument: ['', '', '', '', ''], isXBRL: [1, 1, 1, 1, 1] } } };
  // the Q3 2025 10-Q also holds Q3 2024 (its comparative); Q4 2025 needs the 10-K and the Q3 10-Q (nine months)
  assert.deepEqual(filingsFor(gaps, s, sub).map((f) => f.accn).sort(), ['k25', 'q2', 'q3']);
});

test('shadow: the engine gets the unrounded EPS when it rounds to the filed cents; a 10-K with borrowings of 0 is debt-free', () => {
  assert.equal(epsValue({ value: 0.01, unrounded: 0.0132 }), 0.0132); // a small EPS: the cents alone moved the share history by a third
  assert.equal(epsValue({ value: 1.92, unrounded: 0.92 }), 1.92); // a tag error: the filed figure stays
  assert.equal(epsValue({ value: 3.03, unrounded: 3.0312, release: true }), 3.0312);
  assert.equal(epsValue({ value: 2.5, unrounded: 2.5, derived: 'x' }), 2.5);
  const sec = { at: '2026-12-01T00:00:00Z', fin: { labels: ['2025'], ends: ['2025-12-31'], series: { eps: [{ value: 0.01, unrounded: 0.0132 }], total_debt: [{ value: 0 }] } },
    fq: { labels: ['Q4 2025'], ends: ['2025-12-31'], series: { eps: [{ value: 0.01, unrounded: 0.0049 }] } } };
  assert.equal(debtFree(sec), true);
  const { cache } = secDocs('NASDAQ:AAPL', null, null, sec);
  assert.equal(cache.fin.series.eps[0].value, 0.0132);
});

test('xbrl: revenue lines with no labelled total are added up (a miner\'s "Bitcoin mining revenue, net" + hosting)', async () => {
  const { mapCandidates } = await import('../scripts/sec/xbrl.js');
  const c = { v: 2, accn: 'a', form: '10-Q', filed: '2026-05-10', facts: [{ el: 'ext:MiningRevenue', start: '2026-01-01', end: '2026-03-31', val: 90, unit: 'USD' }, { el: 'ext:HostingRevenue', start: '2026-01-01', end: '2026-03-31', val: 10, unit: 'USD' }],
    labels: { 'ext:MiningRevenue': ['Bitcoin mining revenue, net'], 'ext:HostingRevenue': ['Hosting revenue'] },
    arcs: [{ role: 'Ops', kind: 'income', from: 'us-gaap:OperatingIncomeLoss', to: 'ext:MiningRevenue', weight: 1 }, { role: 'Ops', kind: 'income', from: 'us-gaap:OperatingIncomeLoss', to: 'ext:HostingRevenue', weight: 1 }] };
  const r = mapCandidates(c).facts.find((f) => f.tag === 'Revenues');
  assert.equal(r.val, 100); assert.equal(r.element, 'ext:MiningRevenue + ext:HostingRevenue');
  // beside a revenue the loader reads, nothing is added
  c.facts.push({ el: 'us-gaap:Revenues', start: '2026-01-01', end: '2026-03-31', val: 100, unit: 'USD' });
  assert.equal(mapCandidates(c).facts.length, 0);
});

test('revenue sanity: a lumpy year whose four quarters add up to it keeps its big quarter (a cruise line\'s 2020)', () => {
  const q = (a, b, v) => [b, { value: v, start: a, end: b, accn: 'q' }];
  const p = { q: new Map([q('2020-01-01', '2020-03-31', 2033), q('2020-04-01', '2020-06-30', 2), q('2020-07-01', '2020-09-30', 34), q('2020-10-01', '2020-12-31', 140)]),
    y: new Map([['2020-12-31', { value: 2209, start: '2020-01-01', end: '2020-12-31', accn: 'k' }]]) };
  refuseQuarters(p, 'Revenues');
  assert.equal(p.q.get('2020-03-31').value, 2033);
});

test('xbrl: the loader\'s own us-gaap element is read from the instance when company facts lack the period', async () => {
  const { mapCandidates } = await import('../scripts/sec/xbrl.js');
  const c = { v: 3, accn: 'a', form: '10-Q', filed: '2026-08-01', facts: [{ el: 'us-gaap:Revenues', start: '2026-04-01', end: '2026-06-30', val: 2400e6, unit: 'USD' }], labels: {}, arcs: [] };
  const own = new Set(['us-gaap:Revenues']);
  assert.deepEqual(mapCandidates(c, own, null, own).facts.map((f) => [f.tag, f.element, f.val]), [['Revenues', 'us-gaap:Revenues', 2400e6]]);
  const cf = cfOf({ NetIncomeLoss: [d('2026-04-01', '2026-06-30', 1)] });
  const { cf: cf2 } = inject(cf, [mapCandidates(c, own, null, own)], holdsFor(cf));
  assert.equal(buildStatements(cf2).fq.series.revenue[0].value, 2400e6);
});

test('a lender outside the bank SIC codes that files revenue net of interest expense has that as its revenue', () => {
  const cf = cfOf({ RevenueFromContractWithCustomerExcludingAssessedTax: [d(...Q[0], 11232)], RevenuesNetOfInterestExpense: [d(...Q[0], 18400)], NetIncomeLoss: [d(...Q[0], 2900)] });
  const r = buildStatements(cf, { sic: '6199' }).fq.series.revenue[0];
  assert.equal(r.value, 18400); assert.equal(r.tag, 'RevenuesNetOfInterestExpense');
});
