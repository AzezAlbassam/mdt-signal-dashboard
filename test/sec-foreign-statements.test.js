import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extract, merge } from '../scripts/sec/foreign.js';
import { buildStatements } from '../scripts/sec/statements.js';
import { inject } from '../scripts/sec/xbrl.js';
import { localFacts, startOf, htmlExtracts, inUsd, halfYears, checkForeign, siteGap, checkGolden, overlayBalances } from '../scripts/sec/foreign-statements.js';

const fx = (f) => readFileSync(new URL(`./fixtures/sec-foreign/${f}`, import.meta.url), 'utf8');
const row = (o) => ({ accn: '0000000001-26-000001', filed: '2026-03-01', fy: 2025, fp: 'FY', ...o });

test('localFacts: IFRS elements under the US GAAP names, the reporting currency read, other currencies and forms dropped', () => {
  const cf = { cik: 1, facts: {
    'ifrs-full': {
      Revenue: { units: { EUR: [row({ start: '2025-01-01', end: '2025-12-31', val: 100, form: '20-F' })], USD: [row({ start: '2025-01-01', end: '2025-12-31', val: 117, form: '20-F' })] } },
      DilutedEarningsLossPerShare: { units: { 'EUR/shares': [row({ start: '2025-01-01', end: '2025-12-31', val: 1.5, form: '20-F' })] } },
      AdjustedWeightedAverageShares: { units: { shares: [row({ start: '2025-07-01', end: '2025-09-30', val: 50, form: '6-K' })] } },
      Borrowings: { units: { EUR: [row({ end: '2025-12-31', val: 40, form: 'S-8' })] } },
      SomethingElse: { units: { EUR: [row({ end: '2025-12-31', val: 1, form: '20-F' })] } },
    },
    'us-gaap': { Revenues: { units: { EUR: [row({ start: '2024-01-01', end: '2024-12-31', val: 90, form: '20-F' })] } } },
  } };
  const g = localFacts(cf, 'EUR').facts['us-gaap'];
  // US GAAP's own tag wins over the IFRS one mapped to the same name
  assert.deepEqual(g.Revenues.units.USD.map((x) => x.val), [90]);
  // (POST-HOC 2026-12-02, third round: for the periods it holds; the IFRS element fills the others, a company that left US
  // GAAP for IFRS, revenue excepted)
  const left = { facts: { 'ifrs-full': { DilutedEarningsLossPerShare: { units: { 'EUR/shares': [row({ start: '2025-01-01', end: '2025-12-31', val: 2.93, form: '20-F' }), row({ start: '2010-01-01', end: '2010-12-31', val: 9, form: '20-F' })] } } },
    'us-gaap': { EarningsPerShareDiluted: { units: { 'EUR/shares': [row({ start: '2010-01-01', end: '2010-12-31', val: 1.28, form: '20-F' })] } } } } };
  assert.deepEqual(localFacts(left, 'EUR').facts['us-gaap'].EarningsPerShareDiluted.units['USD/shares'].map((x) => x.val), [1.28, 2.93]);
  assert.equal(g.EarningsPerShareDiluted.units['USD/shares'][0].element, 'ifrs-full:DilutedEarningsLossPerShare');
  assert.equal(g.EarningsPerShareDiluted.units['USD/shares'][0].form, '10-K');
  assert.equal(g.WeightedAverageNumberOfDilutedSharesOutstanding.units.shares[0].form, '10-Q');
  assert.equal(g.DebtLongtermAndShorttermCombinedAmount, undefined); // an S-8's fact is not a statement
  assert.equal(g.SomethingElse, undefined);
  // a dollar reporter keeps its dollars
  assert.deepEqual(localFacts({ facts: { 'ifrs-full': cf.facts['ifrs-full'] } }, 'USD').facts['us-gaap'].Revenues.units.USD.map((x) => x.val), [117]);
});

test('startOf: the same period always gets the same start', () => {
  assert.equal(startOf('2026-09-30', 3), '2026-07-01');
  assert.equal(startOf('2026-09-30', 9), '2026-01-01');
  assert.equal(startOf('2026-06-30', 6), '2026-01-01');
  // a 52/53-week year: the fiscal-year start, and the day after the previous quarter's end
  assert.equal(startOf('2026-09-27', 9, ['2025-12-29', '2025-01-01']), '2025-12-29');
  assert.equal(startOf('2026-09-27', 3, [], ['2026-06-28', '2026-03-29']), '2026-06-29');
  assert.equal(startOf('2026-09-27', 3), '2026-06-29'); // (no other end known: 91 days back)
});

test('inUsd: flows at the average rate of each period (POST-HOC 2026-12-01: was its end\'s), EPS per ADS, shares in ADSs, the local value kept', () => {
  const h = { labels: ['Q2 2026', 'Q3 2026'], ends: ['2026-06-30', '2026-09-30'], series: {
    revenue: [{ value: 1000, end: '2026-06-30' }, { value: 2000, end: '2026-09-30' }],
    eps: [{ value: 2, unrounded: 2.004, end: '2026-06-30' }, { value: null }],
    diluted_shares: [{ value: 500 }, { value: 500 }],
  } };
  const rate = { '2026-06-30': 0.5, '2026-09-30': 0.25 }; // (averages of the quarter ending then)
  const u = inUsd(h, { ccy: 'XXX', fx: { avg: (c, a, e) => (a === `${e.slice(0, 5)}${String(+e.slice(5, 7) - 2).padStart(2, '0')}-01` ? rate[e] ?? null : null), close: () => null }, ads: 5 });
  assert.deepEqual(u.series.revenue.map((x) => x.value), [500, 500]);
  assert.deepEqual(u.series.revenue.map((x) => x.local), [1000, 2000]);
  assert.equal(u.series.eps[0].value, 5); // 2 x 0.5 x 5 shares an ADS
  assert.equal(u.series.eps[0].unrounded, 2.004 * 0.5 * 5);
  assert.equal(u.series.diluted_shares[0].value, 100);
  const none = inUsd(h, { ccy: 'XXX', fx: { avg: () => null, close: () => null }, ads: 1 });
  assert.equal(none.series.revenue[0].value, null);
  assert.match(none.series.revenue[0].missing, /no XXX average rate on FRED/);
  assert.equal(inUsd(h, { ccy: 'USD', ads: 1 }).series.revenue[1].value, 2000);
});

test('halfYears: H1 as filed, H2 = the year less H1, EPS never subtracted', () => {
  const cf = { facts: { 'us-gaap': {
    Revenues: { units: { USD: [row({ start: '2025-01-01', end: '2025-06-30', val: 40, form: '10-Q' }), row({ start: '2025-01-01', end: '2025-12-31', val: 100, form: '10-K' })] } },
    NetIncomeLoss: { units: { USD: [row({ start: '2025-01-01', end: '2025-06-30', val: 10, form: '10-Q' }), row({ start: '2025-01-01', end: '2025-12-31', val: 30, form: '10-K' })] } },
    EarningsPerShareDiluted: { units: { 'USD/shares': [row({ start: '2025-01-01', end: '2025-06-30', val: 1, form: '10-Q' }), row({ start: '2025-01-01', end: '2025-12-31', val: 3.1, form: '10-K' })] } },
    WeightedAverageNumberOfDilutedSharesOutstanding: { units: { shares: [row({ start: '2025-01-01', end: '2025-06-30', val: 10, form: '10-Q' }), row({ start: '2025-01-01', end: '2025-12-31', val: 10, form: '10-K' })] } },
  } } };
  const h = halfYears(cf);
  assert.deepEqual(h.labels, ['H1 2025', 'H2 2025']);
  assert.deepEqual(h.series.revenue.map((x) => x.value), [40, 60]);
  assert.equal(h.series.revenue[1].derived, 'FY - H1');
  assert.equal(h.series.eps[0].value, 1);
  assert.ok(Math.abs(h.series.eps[1].value - 2) < 1e-9); // 20 / 10 shares, not 3.1 - 1
});

test('checkForeign: a year printed in the 6-K off the annual report, or quarters that do not add up, refuse the company', () => {
  const st = (fyRev, qs) => ({
    fin: { ends: ['2025-12-31'], series: { revenue: [{ value: fyRev, start: '2025-01-01', end: '2025-12-31' }], net_income: [{ value: 10, end: '2025-12-31' }] } },
    fq: { ends: ['2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31'], series: { revenue: qs.map((v, i) => ({ value: v, start: ['2025-01-01', '2025-04-01', '2025-07-01', '2025-10-01'][i] })) } },
  });
  const six = [{ concept: 'revenue', months: 12, end: '2025-12-31', value: 100000, doc: 'x' }];
  assert.equal(checkForeign(st(100, [25, 25, 25, 25]), [{ ...six[0], value: 100 }]).refuse, null);
  assert.match(checkForeign(st(100, [25, 25, 25, 25]), six).refuse, /1000\.0000 times the annual report/); // thousands read as units
  assert.match(checkForeign(st(100, [25, 25, 25, 30]), []).refuse, /add up to 105, the year to 100/);
  assert.equal(checkForeign(st(100, [25, 25, 25, 25.5]), []).refuse, null); // within 1%
});

test('siteGap: four consecutive recent quarters with net income and EPS (and revenue when it has any)', () => {
  const q = (labels, ends, f) => ({ labels, ends, series: Object.fromEntries(['revenue', 'net_income', 'eps'].map((k) => [k, labels.map((_, i) => ({ value: f(k, i) }))])) });
  const L = ['Q4 2025', 'Q1 2026', 'Q2 2026', 'Q3 2026'], E = ['2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30'], fin = { series: { revenue: [{ value: 9 }] } };
  assert.equal(siteGap(q(L, E, () => 1), fin, '2026-12-01'), null);
  assert.match(siteGap(q(L, E, (k, i) => (k === 'eps' && i === 1 ? null : 1)), fin, '2026-12-01'), /eps Q1 2026/);
  assert.match(siteGap(q(L, E, () => 1), fin, '2027-06-01'), /over 200 days/);
  assert.match(siteGap(q(['Q3 2025', 'Q1 2026', 'Q2 2026', 'Q3 2026'], E, () => 1), fin, '2026-12-01'), /no four consecutive/);
  assert.equal(siteGap(q(L, E, (k) => (k === 'revenue' ? null : 1)), { series: { revenue: [{ value: null }] } }, '2026-12-01'), null); // no revenue at all
});

test('overlayBalances: the 6-K balance sheet replaces the XBRL borrowings; XBRL that misses them is not used elsewhere', () => {
  const h = (ends, debt) => ({ ends, series: { total_debt: debt.map((v, i) => ({ value: v, end: ends[i], tag: 'DebtLongtermAndShorttermCombinedAmount' })), leases: ends.map(() => ({ value: null })), cash_sti: ends.map(() => ({ value: null })) } });
  const b = (debt) => ({ b: { debt, leases: 5, cash: 50, investCur: 10, rows: { debt: [{ table: 1, label: 'Bonds payable', header: 'x', raw: '1' }], lease: [] } }, doc: 'doc' });
  const st = overlayBalances({ fq: h(['2026-09-30'], [10]), fin: h(['2024-12-31', '2025-12-31'], [8, 9]) }, { '2026-09-30': b(100), '2025-12-31': b(90) });
  assert.equal(st.fq.series.total_debt[0].value, 100);
  assert.equal(st.fq.series.cash_sti[0].value, 60);
  assert.equal(st.fin.series.total_debt[1].value, 90);
  assert.equal(st.fin.series.total_debt[0].value, null); // 8 from XBRL, which gave 9 where the 6-K printed 90
  assert.match(st.fin.series.total_debt[0].refused, /differ from the borrowing rows/);
});

// The golden figures, read by hand from the filings (test/fixtures/sec-foreign/golden-statements.json), against the
// reader on slimmed copies of the same documents: extract, merge, the 6-K facts injected, buildStatements.
const golden = JSON.parse(fx('golden-statements.json')).companies;
const DOCS = {
  TSM: { fye: 12, ccy: 'TWD', docs: [['tsm-2026q3-statements.htm', '2026-11-13', '0001046179-26-000801'], ['tsm-2026h1-cashflow.htm', '2026-08-14', '0001046179-26-000541']] },
  ASML: { fye: 12, ccy: 'EUR', docs: [['asml-q3-2026-statements.htm', '2026-10-14', '0001628280-26-065813']] },
  BABA: { fye: 3, ccy: 'CNY', docs: [['baba-2026q3-release.htm', '2026-11-13', '0001104659-26-130115']] },
  NVO: { fye: 12, ccy: 'DKK', docs: [['nvo-2026q3-report.htm', '2026-11-04', '0001628280-26-069805']] },
  SPOT: { fye: 12, ccy: 'EUR', docs: [['spot-2026q3-statements.htm', '2026-10-22', '0001628280-26-066889'], ['spot-2026h1-cashflow.htm', '2026-08-04', '0001628280-26-052543'], ['spot-2025q4-release.htm', '2026-02-10', '0001140361-26-004482']] },
  GLOB: { fye: 12, ccy: 'USD', docs: [['glob-2026q3-release.htm', '2026-11-19', '0001104659-26-130143']] },
  // (POST-HOC 2026-12-02, second round)
  DQ: { fye: 12, ccy: 'USD', docs: [['dq-2026q3-release.htm', '2026-10-29', '0001104659-26-119887']] },
  HIMX: { fye: 12, ccy: 'USD', docs: [['himx-2026q3-release.htm', '2026-11-05', '0001171843-26-007146']] },
  SKM: { fye: 12, ccy: 'KRW', docs: [['skm-2026q2-statements.htm', '2026-09-16', '0001193125-26-392477']] },
  // (POST-HOC 2026-12-02, third round)
  PBR: { fye: 12, ccy: 'USD', docs: [['pbr-2026q3-statements.htm', '2026-11-05', '0001292814-26-005248']] },
  B: { fye: 12, ccy: 'USD', docs: [['b-2026q3-statements.htm', '2026-11-09', '0001193125-26-453391']] },
};
// (POST-HOC 2026-12-02, fourth round) three companies whose golden figures need the annual XBRL and the 6-K balance sheets: checked by
// the run itself (foreign-statements.js writes golden-foreign.json) and on their quoted rows by test/sec-foreign-round4.test.js
const RUN_ONLY = ['GRAB', 'DLO', 'ONON', 'DNN', 'TIMB', 'FUFU', 'BP', 'VIST', 'RIO', 'GFS', 'EQX', 'ALM', 'WIX', 'BIDU', 'AEM', 'AGI', 'CSIQ', 'NBIS', 'NXE', 'VNET', 'GDS', 'STNE', 'AU']; // (POST-HOC 2026-12-06, fifth round: DNN to VIST, read by hand; their rows in test/sec-foreign-round5.test.js; sixth round: RIO to WIX, their rows in test/sec-foreign-round6.test.js; the 6-K capex round: BIDU to STNE, their rows in test/sec-foreign-capex.test.js; seventh round, 2026-12-07: AU, its rows in test/sec-foreign-round7.test.js)
test('golden fixture: thirty-four companies, every value with its document and line', () => {
  assert.deepEqual(Object.keys(golden).sort(), [...Object.keys(DOCS), ...RUN_ONLY].sort());
  for (const [t, g] of Object.entries(golden)) for (const v of g.values) assert.match(v.where, /\S/, `${t} ${v.field}`);
});
for (const [t, d] of Object.entries(DOCS)) {
  test(`golden ${t}: the reader gives the hand-read figures of its 6-K`, () => {
    const docs = d.docs.map(([f, filed, accn]) => ({ doc: `https://www.sec.gov/Archives/edgar/data/0/${accn.replace(/-/g, '')}/${f}`, filed, facts: extract(fx(f), { ccy: d.ccy, fyeMonth: d.fye }).facts }));
    const local = inject({ facts: { 'us-gaap': {} } }, htmlExtracts(merge(docs), { ads: golden[t].ads }), () => false).cf;
    const st = buildStatements(local);
    const s = { fq: inUsd(st.fq, { ccy: 'USD', ads: 1 }), fin: inUsd(st.fin, { ccy: 'USD', ads: 1 }), foreign: { ads: golden[t].ads } };
    const bad = checkGolden(s, golden[t]).filter((r) => !r.ok).map((r) => `${r.period} ${r.field}: read ${r.got}, printed ${r.want}`);
    assert.deepEqual(bad, []);
  });
}

test('epsPairRatio: shares per ADS from EPS printed per share and per ADS, only when every pair agrees', async () => {
  const { epsPairRatio } = await import('../scripts/sec/foreign-statements.js');
  const e = (concept, end, value) => ({ concept, months: 3, end, value });
  assert.equal(epsPairRatio([e('eps_diluted', '2026-09-30', 3.24), e('eps_diluted_ads', '2026-09-30', 25.94), e('eps_diluted', '2025-09-30', 1.09), e('eps_diluted_ads', '2025-09-30', 8.69)]), 8);
  assert.equal(epsPairRatio([e('eps_diluted', '2026-09-30', 0.04), e('eps_diluted_ads', '2026-09-30', 0.31)]), null); // too small to tell
  assert.equal(epsPairRatio([e('eps_diluted', '2026-09-30', 1), e('eps_diluted_ads', '2026-09-30', 2), e('eps_diluted', '2025-09-30', 1), e('eps_diluted_ads', '2025-09-30', 3)]), null);
  assert.equal(epsPairRatio([e('eps_diluted', '2026-09-30', 1), e('eps_diluted_ads', '2026-09-30', 2.5)]), null); // not a whole number
});
