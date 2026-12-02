// The foreign filers' reader, third round of POST-HOC fixes (2026-12-02), after the run that put 42 of the 105 on the
// site: each test is built from lines quoted from the filings named (public companies' SEC filings) or synthetic data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { concept, extract } from '../scripts/sec/foreign.js';
import { groupAsParent, q4Checks } from '../scripts/sec/foreign-statements.js';

const tbl = (pre, rows) => `<p>${pre}</p><table>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
const one = (facts, c, m, end) => facts.filter((x) => x.concept === c && x.months === m && x.end === end).map((x) => x.value);

test('the diluted count under its IFRS name and a note\'s denominator; "Basic and diluted" under an EPS heading', () => {
  // SKM 6-K of 2026-03-11 (0001193125-26-101145, d25304d6k.htm), note 32 (2) 1): 'Adjusted weighted average number of common
  // shares outstanding (in shares) | 212,975,220 | 213,428,916', 'Diluted earnings per share (in won) | W | 1,825 | 5,765'
  assert.equal(concept('', 'Adjusted weighted average number of common shares outstanding (in shares)'), 'shares_diluted');
  assert.equal(concept('', 'Adjusted EBITDA'), null); // (the non-GAAP 'adjusted' still reads as nothing)
  // STNE 6-K 0002070979-26-000291 (stoneco_09x2026.htm), the EPS note
  assert.equal(concept('', 'Denominator of diluted EPS from continuing'), 'shares_diluted'); // 244,008,720 | 277,560,724 | 233,993,832 | 272,000,407
  assert.equal(concept('', 'Denominator of diluted EPS from continuing and discontinued operations'), 'shares_diluted'); // its 2025 annual note: 273,485,784
  assert.equal(concept('', 'Denominator of diluted EPS from discontinued operations'), null);
  // HMC 6-K 0001193125-26-456637 (d178380d6k.htm), condensed statements of income: 'Earnings per share attributable to owners
  // of the parent' / 'Basic and diluted | 11 | ¥ | 76.30 | ¥ | 132.75'
  assert.equal(concept('Earnings per share attributable to owners of the parent', 'Basic and diluted'), 'eps_diluted');
  assert.equal(concept('Weighted average number of shares', 'Basic and diluted'), 'shares_diluted'); // (a count heading stays a count)
  const skm = tbl('1) Diluted earnings per share for the years ended December 31, 2025 and 2024 are calculated as follows:', [['(In millions of won, except for share data and diluted earnings per share)', '2025', '2024'],
    ['Adjusted weighted average number of common shares outstanding (in shares)', '212,975,220', '213,428,916'], ['Diluted earnings per share (in won)', '1,825', '5,765']]); // (the won sign 'W' sits in a column of its own there)
  const { facts } = extract(skm, { ccy: 'KRW' });
  assert.deepEqual([one(facts, 'shares_diluted', 12, '2025-12-31'), one(facts, 'eps_diluted', 12, '2025-12-31')], [[212975220], [1825]]);
});

test('groupAsParent: the group line is net income where the annual report shows no minority shareholders (ZENA)', () => {
  // its 20-F/A for 2025 (0001376474-26-000330) tags NetIncomeLoss -45,218,074 CAD and no non-controlling interest; its Q3 2025
  // 6-K prints 'Net loss for the period | (23,003,754)' for the nine months, and no parent line
  const m = [{ concept: 'net_income', months: 9, end: '2025-09-30', value: -23003754, label: 'Net loss for the period' }];
  const ni = { end: '2025-12-31', val: -45218074 };
  assert.deepEqual(groupAsParent(m, ni, null, null).map((x) => x.concept), ['net_income', 'net_income_parent']);
  assert.equal(groupAsParent(m, ni, { end: '2025-12-31', val: -2500000 }, null).length, 1); // minority shareholders: not the parent's
  assert.equal(groupAsParent(m, ni, null, { end: '2025-12-31', val: -40000000 }).length, 1); // ProfitLoss differs: there are some
  const both = [...m, { concept: 'net_income_parent', months: 9, end: '2025-09-30', value: -23e6 }];
  assert.equal(groupAsParent(both, ni, null, null).length, 2); // (a printed parent line is kept)
});

// a year and its quarters in buildStatements' shape (local currency)
const year = (q, y) => ({
  fq: { ends: q.map((r) => r[0]), labels: q.map((r) => r[0]), series: { eps: q.map((r) => r[1]), diluted_shares: q.map((r) => r[2]), net_income_common: q.map((r) => ({ value: r[3] })) } },
  fin: { ends: [y[0]], labels: ['2025'], series: { eps: [y[1]], diluted_shares: [y[2]], net_income_common: [{ value: y[3] }] } } });
const cf = (rows) => ({ facts: { 'us-gaap': Object.fromEntries(Object.entries(rows).map(([t, xs]) => [t, { units: { [t.startsWith('Earnings') ? 'USD/shares' : 'shares']: xs.map((x) => ({ form: '10-Q', filed: '2025-11-01', ...x })) } }])) } });

test('q4Checks: a numerator that is not net income takes the year\'s EPS less the nine months\', on a steady count (SKM 2025)', () => {
  // SKM: 'Diluted earnings per share (in won) 1,825' and 'Adjusted weighted average ... 212,975,220' (2025 annual note); its Q3
  // 2025 6-K (0001193125-25-316772): 'Diluted Earnings Per Share (Won) 1,318' for the nine months; net income to the owners of
  // the parent for 2025 408,410 million won (1,825 x 212,975,220 = 388,680 million: the hybrid bonds' interest is deducted)
  const st = year([
    ['2025-03-31', { value: 1684 }, { value: 213455085, start: '2025-01-01', end: '2025-03-31' }, 364422e6],
    ['2025-06-30', { value: 397 }, { value: 213297609, start: '2025-04-01', end: '2025-06-30' }, 89638e6],
    ['2025-09-30', { value: -766 }, { value: 212982275, start: '2025-07-01', end: '2025-09-30' }, -158198e6],
    ['2025-12-31', { value: 530.47, derived: 'net_income_common / diluted_shares' }, { value: 212165911, derived: 'FY - 9M' }, 112548e6]],
  ['2025-12-31', { value: 1825 }, { value: 212975220, start: '2025-01-01' }, 408410e6]);
  const local = cf({ EarningsPerShareDiluted: [{ start: '2025-01-01', end: '2025-09-30', val: 1318 }] });
  const q4 = q4Checks(st, local).fq.series.eps[3];
  assert.equal(q4.value, 507); assert.equal(q4.derived, 'FY EPS - 9M EPS'); assert.match(q4.numerator, /not its net income/);
  // a count that moved over the year (buybacks): no subtraction, the reason kept
  const moved = year(st.fq.ends.map((e, k) => [e, k === 3 ? { value: 530.47, derived: 'x' } : st.fq.series.eps[k], k === 0 ? { value: 230e6, start: '2025-01-01', end: '2025-03-31' } : st.fq.series.diluted_shares[k], st.fq.series.net_income_common[k].value]),
    ['2025-12-31', { value: 1825 }, { value: 212975220, start: '2025-01-01' }, 408410e6]);
  const r = q4Checks(moved, local).fq.series.eps[3];
  assert.equal(r.value, null); assert.match(r.refused, /share count moved over the year/);
  // a numerator equal to net income: statements.js's net income / shares stands
  const plain = year(st.fq.ends.map((e, k) => [e, st.fq.series.eps[k], st.fq.series.diluted_shares[k], st.fq.series.net_income_common[k].value]), ['2025-12-31', { value: 1825 }, { value: 212975220, start: '2025-01-01' }, 1825 * 212975220]);
  plain.fq.series.eps[3] = { value: 530.47, derived: 'net_income_common / diluted_shares' };
  assert.equal(q4Checks(plain, local).fq.series.eps[3].value, 530.47);
});

test('q4Checks: the Q4 count from the nine months and from the three quarters must agree (ZENA 2025)', () => {
  // ZENA: 20-F/A 2025 'Weighted average ... diluted 34,183,348'; Q3 2025 6-K (0001376474-25-000910): nine months 'Diluted |
  // 31,234,677', quarters 18,426,467 / 31,637,388 / 36,562,646 (Q1, Q2 and Q3 2025 6-Ks)
  const st = year([
    ['2025-03-31', { value: -0.25 }, { value: 18426467, start: '2025-01-01', end: '2025-03-31' }, -4612436],
    ['2025-06-30', { value: -0.19 }, { value: 31637388, start: '2025-04-01', end: '2025-06-30' }, -6121511],
    ['2025-09-30', { value: -0.34 }, { value: 36562646, start: '2025-07-01', end: '2025-09-30' }, -12271924],
    ['2025-12-31', { value: -0.443, derived: 'net_income_common / diluted_shares' }, { value: 50106891, derived: '4 x FY - Q1 - Q2 - Q3' }, -22214320]],
  ['2025-12-31', { value: -1.32 }, { value: 34183348, start: '2025-01-01' }, -45218074]);
  const local = cf({ WeightedAverageNumberOfDilutedSharesOutstanding: [{ start: '2025-01-01', end: '2025-09-30', val: 31234677 }] });
  const q4 = q4Checks(st, local).fq.series.eps[3];
  assert.equal(q4.value, null); assert.match(q4.refused, /not consistent .* 42933209 .* 49736677/);
});

// ---- headers, periods and units (foreign.js), each from the quoted rows of the filing named ----
import { period, scaleOf, currencyOnly, unitCurrency, merge } from '../scripts/sec/foreign.js';
const facts = (html, o = {}) => extract(html, { ccy: 'USD', ...o }).facts;
const cells = (pre, rows) => `<p>${pre}</p><table>${rows.map((r) => `<tr>${r.map((c) => (/^@\d:/.test(c) ? `<td colspan="${c[1]}">${c.slice(3)}</td>` : `<td>${c}</td>`)).join('')}</tr>`).join('')}</table>`;

test('periods: spans of quarters and of dated months, month-only columns, "from ... through"', () => {
  assert.deepEqual(period("Q1-Q3'25"), { months: 9, end: '2025-09-30', ccy: null }); // NOK Q3 2026 report, 'Q3\'26 Q3\'25 Q1-Q3\'26 Q1-Q3\'25'
  assert.deepEqual(period("Recast Q1-Q4'25"), { months: 12, end: '2025-12-31', ccy: null });
  assert.deepEqual(period('Jan 1 - Jun, 30 2025'), { months: 6, end: '2025-06-30', ccy: null }); // SHMD 6-K 0001104659-25-121844 ex99-2
  assert.deepEqual(period('Period from April 1, through June 30, 2026'), { months: 3, end: '2026-06-30', ccy: null }); // VIST Q2 2026 6-K
  assert.deepEqual(period('Period from January 1, through September 30, 2025'), { months: 9, end: '2025-09-30', ccy: null });
  assert.deepEqual(period('Consolidated March 2026'), { months: 3, end: '2026-03-31', ccy: null }); // TIMB 1Q26 ITR, 'Parent Company | Consolidated' / 'March 2026'
  assert.deepEqual(period('09/2026'), { months: null, end: '2026-09-30', ccy: null }); // TIMB 3Q26: a quarter or the nine months: not said
  assert.deepEqual(period('12/2025'), { months: 12, end: '2025-12-31', ccy: null });
});

test('units: an except clause names the share counts\' unit, not the amounts\'; the row above that is a table\'s, not a title', () => {
  // GRAB 6-K 0001855612-26-000012: '($ in millions, except for share amounts which are reflected in thousands and per share data)'
  assert.equal(scaleOf('($ in millions, except for share amounts which are reflected in thousands and per share data)'), 1e6);
  assert.equal(scaleOf('statement, except as required under applicable law. (US dollars in thousands, except ADS and per ADS data)'), 1e3); // DQ
  // NIO 6-K 0001104659-26-064847: the previous table's last row just above a reconciliation in thousands
  assert.equal(currencyOnly('GAAP Result RMB', 'per share/ADS attributable to ordinary shareholders, basic and diluted (USD) (0.03 ) 0.02 0.01 0.00'), null);
  assert.equal(currencyOnly('', 'Condensed consolidated statements of operations (In US$, except for number of shares data)'), 1);
  // PBR 6-K 0001292814-26-000708 (pbrfs4q25rs): 'millions of reais' 140 times; VALE's BR GAAP statements 'R$ million'
  assert.equal(unitCurrency('(in millions of reais) '.repeat(6) + 'US$ million'), 'BRL');
  assert.equal(unitCurrency('(Expressed in millions of US Dollars) '.repeat(5)), 'USD');
  assert.equal(unitCurrency('R$ million US$ million'), null);
});

test('tables: one duration in the header over shifted columns; a pro forma column; dotted thousands', () => {
  // PAAS Q1 2026 statements (paas03-31x2026financialsex.htm): 'Three months ended March 31,' over '2026' only, the '$' cells
  const paas = cells('Condensed Interim Consolidated Statements of Earnings (unaudited, in millions of U.S. dollars and thousands of shares)',
    [['', '@2:Three months ended March 31,', '', ''], ['', '', '2026', '', '2025'], ['Revenue (Note 16)', '$', '1,154', '$', '773']]);
  assert.deepEqual(facts(paas).filter((x) => x.concept === 'revenue').map((x) => [x.months, x.end, x.value]), [[3, '2026-03-31', 1154e6], [3, '2025-03-31', 773e6]]);
  // VIST 6-K 0001193125-26-032639: 'Year ended December 31, 2024 Pro forma' 2,924,137 beside Vista's own 1,647,768
  const vist = cells('Pro forma consolidated statement of profit or loss for the year ended December 31, 2024 (Amounts expressed in thousands of US Dollars)',
    [['', 'Year ended December 31, 2024', 'Year ended December 31, 2024 Pro forma'], ['Revenue from contracts with customers', '1,647,768', '2,924,137']]);
  assert.deepEqual(facts(vist).map((x) => x.value), []);
  // SHMD: 'Revenue | 16.892 | 29.700' under 'Statements of Profit or Loss for the half years ended June 30, 2025 and 2024', EUR thousands
  const shmd = cells('Statements of Profit or Loss for the half years ended June 30, 2025 and 2024 (in EUR thousands)', [['', 'Jan 1 - Jun, 30 2025', 'Jan 1 - Jun, 30 2024'], ['Revenue', '16.892', '29.700']]);
  assert.deepEqual(facts(shmd, { ccy: 'EUR' }).map((x) => [x.months, x.end, x.value]), [[6, '2025-06-30', 16892e3], [6, '2024-06-30', 29700e3]]);
});

test('tables: a statement cut in two; the corrected column of a correction of errors; Basic | Diluted count columns', () => {
  // GRAB Q4 2025 release: the attributable lines sit in a table of their own right below the income statement
  const grab = cells('Condensed consolidated statement of profit or loss', [['', 'Three months ended December 31,', 'For the year ended December 31,'], ['', '2025', '2025'],
    ['($ in millions, except for share amounts which are reflected in thousands and per share data)', '$', '$'], ['Revenue', '906', '3,370'], ['Items that will not be reclassified to profit or loss:', '', '']])
    + cells('Items that will not be reclassified to profit or loss:', [['Profit/ (loss) attributable to:', '', ''], ['Owners of the Company', '171', '268'], ['Weighted-average ordinary shares outstanding:', '', ''], ['Diluted', '4,428,567', '4,206,085']]);
  const g = facts(grab);
  assert.deepEqual(g.filter((x) => x.concept === 'net_income_parent').map((x) => [x.months, x.value]), [[3, 171e6], [12, 268e6]]);
  assert.deepEqual(g.filter((x) => x.concept === 'shares_diluted').map((x) => x.value), [4428567e3, 4206085e3]);
  // EH 6-K/A 0001193125-26-226594: 'As Previously Reported | Correction | As corrected', 2025 revenue 509,504 / 417,981
  const eh = cells('(Amounts in thousands of Renminbi ("RMB"))', [['', 'Year ended December 31, 2025 As Previously Reported', 'Year ended December 31, 2025 Correction', 'Year ended December 31, 2025 As corrected'], ['Total revenues', '509,504', '(91,523)', '417,981']]);
  const e = facts(eh, { ccy: 'CNY' });
  assert.deepEqual(e.map((x) => [x.value, !!x.corrected]), [[417981e3, true]]);
  const m = merge([{ doc: 'old', filed: '2026-03-12', facts: [{ ...e[0], value: 509504e3, corrected: undefined, raw: '509,504' }] }, { doc: 'old2', filed: '2026-04-01', facts: [{ ...e[0], value: 509504e3, corrected: undefined, raw: '509,504' }] }, { doc: 'fix', filed: '2026-05-15', facts: e }]);
  assert.equal(m[0].value, 417981e3); // (the corrected print wins over two earlier ones)
  // B Q3 2026 MD&A (d141003dex992.htm) EPS note: 'Basic | Diluted' pairs over 'Weighted average shares outstanding | 1,641 | 1,641'
  const b = cells('Earnings Per Share', [['', '@2:For the three months ended September 30'], ['', '2026', '2026'], ['($ millions)', 'Basic', 'Diluted'], ['Weighted average shares outstanding', '1,641', '1,642']]);
  assert.deepEqual(facts(b).map((x) => [x.concept, x.value]), [['shares_basic', 1641e6], ['shares_diluted', 1642e6]]);
});

test('tables: a count split by share class reads the total; a note headed by years the statements printed; quarter summaries', () => {
  // PBR Q4 2025 statements (pbrfs4q25usd_6k.htm), note 32.6: '2025 | 2024' over 'Common | Preferred | Total'
  const pbr = cells('Consolidated Statements of Income (Expressed in millions of US Dollars) For the years ended December 31', [['', '2025'], ['Sales revenues', '91,416']])
    + cells('NOTES TO THE FINANCIAL STATEMENTS (Expressed in millions of US Dollars, unless otherwise indicated) 32.6. Earnings per share', [['', '@3:2025'], ['', 'Common', 'Preferred', 'Total'],
      ['Weighted average number of outstanding shares', '7,442,231,382', '5,446,501,379', '12,888,732,761']]);
  assert.deepEqual(facts(pbr).filter((x) => /^shares/.test(x.concept)).map((x) => [x.months, x.end, x.value]), [[12, '2025-12-31', 12888732761]]);
  // EQX 2025 MD&A: a summary of quarters under 'twelve months ended' text, columns 'December 31, 2025 | September 30, 2025 | June 30, 2025'
  const eqx = cells('Summarized quarterly results for the twelve months ended December 31, 2025 (in millions of US dollars)', [['', 'December 31, 2025', 'September 30, 2025', 'June 30, 2025'], ['Revenue', '681.4', '584.3', '285.8']]);
  assert.deepEqual(facts(eqx).map((x) => [x.months, x.end]), [[3, '2025-12-31'], [3, '2025-09-30'], [3, '2025-06-30']]);
  // VALE 1Q26 statements: 'Three-month period ended March 31 | Notes | 2026 | 2025' in one row
  const vale = cells('(in millions of US dollars)', [['Three-month period ended March 31', 'Notes', '2026', '2025'], ['Net operating revenue', '3(b)', '9,258', '8,119']]);
  assert.deepEqual(facts(vale).map((x) => [x.end, x.value]), [['2026-03-31', 9258e6], ['2025-03-31', 8119e6]]);
});

test('tables: figures a column off a "Notes" header map in order; parent-company columns beside consolidated ones', () => {
  // DLO Q3 2026 (dlo-20260930.htm): 'Nine months ended | Three months ended' / 'Notes | September 30, 2026 | September 30, 2025 | ...'
  const dlo = '<p>(All amounts in thousands of U.S. Dollars except share data)</p><table><tr><td></td><td></td><td colspan="2">Nine months ended</td><td colspan="2">Three months ended</td></tr>'
    + '<tr><td></td><td>Notes</td><td>September 30, 2026</td><td>September 30, 2025</td><td>September 30, 2026</td><td>September 30, 2025</td></tr>'
    + '<tr><td>Revenues</td><td></td><td>6</td><td>1,133,575</td><td>755,700</td><td>398,049</td><td>282,483</td></tr>'
    + '<tr><td>Diluted Earnings per share</td><td></td><td>14</td><td>0.56</td><td>0.47</td><td>0.23</td><td>0.17</td></tr></table>';
  const d = facts(dlo);
  assert.deepEqual(d.filter((x) => x.concept === 'eps_diluted').map((x) => [x.months, x.end, x.value]), [[9, '2026-09-30', 0.56], [9, '2025-09-30', 0.47], [3, '2026-09-30', 0.23], [3, '2025-09-30', 0.17]]);
  // TIMB 1Q26 ITR: 'Parent Company | Consolidated' / 'Note | March 2026 | March 2025 | March 2026'
  const timb = cells('Statements of profit and loss (In thousands of reais, unless otherwise indicated)', [['', '', '@2:Parent Company', 'Consolidated'], ['', 'Note', 'March 2026', 'March 2025', 'March 2026'], ['Net revenue', '27', '6,766,305', '6,393,641', '6,806,150']]);
  assert.deepEqual(facts(timb, { ccy: 'BRL' }).map((x) => [x.end, x.value]), [['2026-03-31', 6806150e3]]);
});

test('row names: weighted ADS counts, continuing operations under a heading, net operating revenue, profit for the year / period', () => {
  assert.equal(concept('', 'Diluted Weighted Average Outstanding ADS'), 'shares_diluted_ads'); // HIMX Q3 2026 release
  assert.equal(concept('Net income / (loss) per share from continuing operations attributable to ordinary shareholders:', 'Diluted'), 'eps_cont_diluted'); // NBIS 1Q26
  assert.equal(concept('Net loss per share from discontinued operations attributable to ordinary shareholders:', 'Diluted'), null);
  assert.equal(concept('Net income / (loss) per share attributable to ordinary shareholders:', 'Diluted'), 'eps_diluted');
  assert.equal(concept('', 'Net operating revenue'), 'revenue'); // VALE statements
  assert.equal(concept('', 'Total revenue and income from continuing operations'), 'revenue'); // STNE Q3 2026 statement of profit or loss, 3,686,056
  assert.equal(concept('', 'Profit for the year / period, net'), 'net_income'); // VIST Q4 2025 statements
  assert.equal(concept('', 'Weighted number of shares with dilutive effects'), null); // ONON: the shares added
  assert.equal(concept('', 'Weighted number of outstanding shares (diluted and undiluted)'), 'shares_diluted');
});

// ---- the company's figures across documents (foreign-statements.js) ----
import { useStatementRevenue, checkForeign, represented, anchorUnits, fiscalYearsOnly, epsCorroborated, htmlExtracts, htmlDocs } from '../scripts/sec/foreign-statements.js';

test('useStatementRevenue: the income statement\'s own revenue line over a sub-line tagged Revenues (JKS 2024)', () => {
  // JKS 20-F for 2025 (0001104659-26-050737), R2 'CONSOLIDATED STATEMENTS OF OPERATIONS': 'Total revenues | ¥ 92,256,302' on
  // us-gaap_RevenueFromContractWithCustomerIncludingAssessedTax; its 2025 20-F tagged 'Revenues' 405,220 for 2024 (a sub-line)
  const r = (val, filed) => ({ start: '2024-01-01', end: '2024-12-31', val, form: '10-K', filed, accn: 'a' });
  const local = { facts: { 'us-gaap': { Revenues: { units: { USD: [r(405220e3, '2025-04-29')] } }, RevenueFromContractWithCustomerIncludingAssessedTax: { units: { USD: [r(92256302e3, '2026-04-29')] } } } } };
  const { local: out, changed } = useStatementRevenue(local, { element: 'RevenueFromContractWithCustomerIncludingAssessedTax', as: 'us-gaap_RevenueFromContractWithCustomerIncludingAssessedTax', label: 'Total revenues', page: 'R2.htm' });
  assert.equal(out.facts['us-gaap'].Revenues.units.USD[0].val, 92256302e3);
  assert.deepEqual(changed.map((c) => [c.was, c.now]), [[405220e3, 92256302e3]]);
  assert.equal(useStatementRevenue(local, null).local, local);
});

test('checkForeign: a year re-presented in a later annual report is a restatement, not a misread (NBIS, EQX)', () => {
  const ann = (val, filed) => ({ start: '2024-01-01', end: '2024-12-31', val, form: '10-K', filed, accn: filed });
  const local = { facts: { 'us-gaap': { Revenues: { units: { USD: [ann(117.5e6, '2025-04-30'), ann(91.5e6, '2026-04-30')] } } } } };
  const q = (vals) => ({ ends: ['2024-03-31', '2024-06-30', '2024-09-30', '2024-12-31'], series: { revenue: vals.map((v, i) => ({ value: v, start: ['2024-01-01', '2024-04-01', '2024-07-01', '2024-10-01'][i], end: ['2024-03-31', '2024-06-30', '2024-09-30', '2024-12-31'][i] })), eps: [{ value: 1 }, { value: 1 }, { value: 1 }, { value: 2, derived: 'x' }] } });
  const fin = { ends: ['2024-12-31'], series: { revenue: [{ value: 91.5e6, start: '2024-01-01', end: '2024-12-31' }], net_income: [{ value: null }] } };
  // NBIS: its 2024 quarters as printed in 2025 add up to 93.2 million, its 2025 20-F says 117.5, its 2026 one 91.5
  const near = { fq: q([12e6, 15e6, 32.1e6, 34.1e6]), fin };
  const r1 = checkForeign(near, [], local);
  assert.equal(r1.refuse, null); assert.match(r1.checks[0].restated, /re-presents the year as 91500000/);
  // EQX-like: the quarters far off a year re-presented: left empty, the company not refused
  const far = { fq: q([241e6, 269e6, 428e6, 360e6]), fin };
  const r2 = checkForeign(far, [], local);
  assert.equal(r2.refuse, null); assert.equal(far.fq.series.revenue[0].value, null); assert.match(far.fq.series.revenue[0].refused, /more than one basis/);
  // a year never re-presented: refused as before
  const one = { facts: { 'us-gaap': { Revenues: { units: { USD: [ann(91.5e6, '2026-04-30')] } } } } };
  assert.match(checkForeign({ fq: q([241e6, 269e6, 428e6, 360e6]), fin }, [], one).refuse, /add up to/);
});

test('represented: a later year\'s re-presentation seen twice wins; one later print that differs does not (NVO 2025 cash flows)', () => {
  // NVO: 'Net cash flows from operating activities' Q1 2025 24,591 in its 2025 reports, 24,730 in its Q1 2026 report (filed
  // 2026-05-06); Q2 2025 40,785, then 41,774 in its Q2 2026 report (2026-08-04)
  const f = (end, v, later, filed) => ({ concept: 'ocf', months: 3, end, value: v, scale: 1e6, filed: '2025-11-05', doc: 'old', agree: 3, disagree: [{ value: later, filed, doc: 'new' }] });
  const m = represented([f('2025-03-31', 24591e6, 24730e6, '2026-05-06'), f('2025-06-30', 40785e6, 41774e6, '2026-08-04')]);
  assert.deepEqual(m.map((x) => x.value), [24730e6, 41774e6]); assert.match(m[0].restated, /a later year's report that re-presents the year/);
  const rounded = represented([{ ...f('2025-03-31', 30753457e3, 30754e6, '2026-05-06'), concept: 'net_income', scale: 1e3 }, { ...f('2025-06-30', 30753457e3, 30754e6, '2026-08-06'), concept: 'net_income', scale: 1e3 }].map((x) => ({ ...x, disagree: x.disagree.map((d) => ({ ...d, scale: 1e6 })) })));
  assert.deepEqual(rounded.map((x) => x.value), [30753457e3, 30753457e3]); // (the same figures in millions)
  const typo = represented([{ ...f('2024-12-31', 425713e6, 452713e6, '2026-01-15'), concept: 'operating_income' }]);
  assert.equal(typo[0].value, 425713e6);
});

test('anchorUnits: a statement with no unit takes the factor at which its figures equal other 6-Ks\' (VALE 2026)', () => {
  // VALE Q3 2026 statements (valedfifrs3q26_6k.htm) state no unit; 'Net operating revenue | 10,599 | 10,420 | 30,355 | 27,343';
  // its Q3 2025 statements print 10,420 and 27,343 (in millions of US dollars)
  const nu = (c, m, end, v) => ({ concept: c, months: m, end, value: v, label: c, raw: String(v) });
  const docs = [{ doc: 'q3-26', filed: '2026-10-30', facts: [], noUnit: [nu('revenue', 3, '2026-09-30', 10599), nu('revenue', 3, '2025-09-30', 10420), nu('revenue', 9, '2025-09-30', 27343)] },
    { doc: 'q3-25', filed: '2025-10-31', facts: [{ concept: 'revenue', months: 3, end: '2025-09-30', value: 10420e6, scale: 1e6, raw: '10,420' }, { concept: 'revenue', months: 9, end: '2025-09-30', value: 27343e6, scale: 1e6, raw: '27,343' }] }];
  anchorUnits(docs);
  assert.deepEqual(docs[0].facts.map((x) => x.value), [10599e6]); // (the two other 6-Ks print with a unit already)
  const reais = [{ ...docs[0], facts: [], noUnit: [nu('revenue', 3, '2025-09-30', 56701), nu('revenue', 9, '2025-09-30', 150000)] }, docs[1]]; // (BR GAAP, in reais: no factor fits)
  anchorUnits(reais);
  assert.deepEqual(reais[0].facts, []);
});

test('fiscalYearsOnly: a twelve-month column not ending in the fiscal year\'s last month is dropped (JKS "For the year ended Jun 30, 2024")', () => {
  const m = [{ concept: 'revenue', months: 12, end: '2024-06-30', value: 47097329e3 }, { concept: 'revenue', months: 12, end: '2024-12-31', value: 92256302e3 }, { concept: 'revenue', months: 6, end: '2024-06-30', value: 47097329e3 }];
  assert.deepEqual(fiscalYearsOnly(m, 12).map((x) => x.end + x.months), ['2024-12-3112', '2024-06-306']);
});

test('epsCorroborated: a fourth quarter confirmed by the year less the nine months; a near-zero diluted loss printed twice (ONON, GRAB)', () => {
  // ONON Q4 2025 release: 'Diluted EPS Class A (CHF) 0.21' (quarter), '0.61' (year); its Q3 release '0.40' (nine months)
  const on = [{ concept: 'eps_diluted', months: 3, end: '2025-12-31', value: 0.21, agree: 0, doc: 'q4' }, { concept: 'eps_diluted', months: 12, end: '2025-12-31', value: 0.61, doc: 'q4' }, { concept: 'eps_diluted', months: 9, end: '2025-09-30', value: 0.4, doc: 'q3' }];
  assert.match(epsCorroborated({ value: 0.21, end: '2025-12-31' }, 0.2306, on, 1), /year's printed EPS \(0.61\) less the nine months' \(0.4\)/);
  // GRAB Q1 2026 release (and its copy for its F-3): 'Basic | $ | 0.03', 'Diluted | $ | (0.01)', profit for the owners $136 million on 4,441,368 thousand diluted shares
  const gr = [{ concept: 'eps_diluted', months: 3, end: '2026-03-31', value: -0.01, agree: 1, doc: 'a' }];
  assert.match(epsCorroborated({ value: -0.01, end: '2026-03-31' }, 0.0306, gr, 1), /printed alike in 2 documents/);
  assert.equal(epsCorroborated({ value: -0.01, end: '2026-03-31' }, 0.0306, [{ ...gr[0], agree: 0 }], 1), null);
});

test('htmlExtracts: a share count printed in millions is put back by net income / EPS (EQX "506")', () => {
  const f = (concept, value) => ({ concept, months: 3, end: '2025-06-30', value, label: concept, header: 'h', table: 1, doc: 'https://www.sec.gov/Archives/edgar/data/1/000000000126000001/a.htm', filed: '2026-08-01', disagree: [] });
  const ex = htmlExtracts([f('net_income_parent', 23.8e6), f('eps_diluted', 0.05), f('shares_diluted', 506.1)]).flatMap((e) => e.facts);
  assert.equal(ex.find((x) => x.tag === 'WeightedAverageNumberOfDilutedSharesOutstanding').val, 506.1e6);
});

test('htmlDocs: a prospectus, a business acquisition report and a document in the other currency are not read (B, EQX, PBR)', () => {
  const base = 'https://www.sec.gov/Archives/edgar/data/1/000000000126000001/';
  const stmt = '<p>Condensed consolidated statements of income (in millions of US dollars)</p><table><tr><td></td><td>Three months ended September 30, 2026</td></tr><tr><td>Revenue</td><td>5,073</td></tr></table>';
  const pages = { 'a.htm': stmt, 'b.htm': '<p>BARRICK Notice to Readers. this prospectus </p>'.repeat(12) + stmt.replace('5,073', '11,403'),
    'c.htm': '<p>FORM 51-102F4 BUSINESS ACQUISITION REPORT</p>' + stmt.replace('5,073', '140'), 'd.htm': '<p>(in millions of reais)</p>'.repeat(6) + stmt.replace('5,073', '9,000') };
  const sub = { filings: { recent: { form: ['6-K'], filingDate: ['2026-11-09'], size: [900e3], accessionNumber: ['0000000001-26-000001'] } } };
  const get = (u) => (u.endsWith('index.json') ? { directory: { item: Object.keys(pages).map((name) => ({ name, size: 1000 })) } } : pages[u.slice(base.length)] ?? null);
  const docs = htmlDocs('1', sub, get, { ccy: 'USD', since: '2026-01-01' });
  assert.deepEqual(docs.map((d) => [d.doc.slice(base.length), d.facts.map((x) => x.value)]), [['a.htm', [5073e6]]]);
});

test('q4Checks: a quarter of loss takes the loss / its basic count where the diluted counts are not consistent (NBIS Q4 2025)', () => {
  // NBIS 20-F for 2025: weighted shares basic 242,531,291, diluted 247,679,946 (us-gaap tags); its Q3 2025 6-K: nine months basic
  // 239,180,717, diluted 252,957,095; quarters' diluted counts 237,916,047 / 247,266,034 / 241,071,190 (loss, profit, loss)
  const st = year([
    ['2025-03-31', { value: -0.48 }, { value: 237916047, start: '2025-01-01', end: '2025-03-31' }, -113.5e6],
    ['2025-06-30', { value: 2.38 }, { value: 247266034, start: '2025-04-01', end: '2025-06-30' }, 584.4e6],
    ['2025-09-30', { value: -0.5 }, { value: 241071190, start: '2025-07-01', end: '2025-09-30' }, -119.6e6],
    ['2025-12-31', { value: -0.94, derived: 'x' }, { value: 264466513, derived: 'x' }, -249.6e6]],
  ['2025-12-31', { value: -0.43 }, { value: 247679946, start: '2025-01-01' }, -104.4e6]);
  const local = cf({ WeightedAverageNumberOfDilutedSharesOutstanding: [{ start: '2025-01-01', end: '2025-09-30', val: 252957095 }],
    WeightedAverageNumberOfSharesOutstandingBasic: [{ start: '2025-01-01', end: '2025-09-30', val: 239180717 }, { start: '2025-01-01', end: '2025-12-31', val: 242531291 }] });
  const q4 = q4Checks(st, local).fq.series.eps[3];
  assert.equal(+q4.value.toFixed(4), -0.9886); assert.equal(q4.derived, 'net loss / Q4 basic shares');
});
