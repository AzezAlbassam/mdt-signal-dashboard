import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { num, period, scaleOf, concept, extract, merge, quarterly, snap, adsRatio, fq } from '../scripts/sec/foreign.js';

const fx = (f) => readFileSync(new URL(`./fixtures/sec-foreign/${f}`, import.meta.url), 'utf8');
const pick = (facts, c, months, end) => facts.find((x) => x.concept === c && x.months === months && x.end === end);

test('num: thousands separators, parentheses, a split closing parenthesis, dashes, currency marks', () => {
  assert.equal(num('1,494,243,284'), 1494243284);
  assert.equal(num('(4,962.2)'), -4962.2);
  assert.equal(num('(11,555'), -11555); // PDD: ')' sits in the next cell
  assert.equal(num('$ 763,064,422'), 763064422);
  assert.equal(num('—'), 0);
  assert.equal(num('29.43 b'), null); // a footnote mark: not a clean figure
  assert.equal(num('Note'), null);
});

test('period: the header forms of the prototypes', () => {
  assert.deepEqual(period('For the Three Months Ended September 30 2026 Amount'), { months: 3, end: '2026-09-30', ccy: null });
  assert.deepEqual(period('For the nine months ended September 30, 2026 RMB (Unaudited)'), { months: 9, end: '2026-09-30', ccy: 'CNY' });
  assert.equal(period('For the three months ended September 30, 2026 US$ (Unaudited)').ccy, 'USD');
  assert.deepEqual(period('Three months ended Sep 30/26'), { months: 3, end: '2026-09-30', ccy: null }); // Cameco
  assert.deepEqual(period('3Q26 Amount a'), { months: 3, end: '2026-09-30', ccy: null }); // TSMC release
  assert.deepEqual(period('2026 Q3'), { months: 3, end: '2026-09-30', ccy: null }); // Cameco MD&A eight-quarter table
  assert.equal(period('Q1 FY27', 3).end, '2026-06-30'); // fiscal year ending in March
  assert.equal(period('Three months ended Sep 27, 2026 (Unaudited, €, in millions)').ccy, 'EUR');
  assert.equal(period('Note').months, null);
});

test('scaleOf: the unit phrases, and none when the text gives none', () => {
  assert.equal(scaleOf('(In Thousands of New Taiwan Dollars, Except Earnings Per Share)'), 1e3);
  assert.equal(scaleOf('(Unit: NT$ million, except for EPS)'), 1e6);
  assert.equal(scaleOf('($Cdn thousands, except per share amounts)'), 1e3);
  assert.equal(scaleOf('(in € millions, except share and per share data)'), 1e6);
  assert.equal(scaleOf('Interim Condensed Consolidated Financial Statements (Expressed in Canadian dollars)'), 1);
  assert.equal(scaleOf('revenue grew strongly this quarter'), null);
});

test('concept: statement lines, and the look-alikes that are not', () => {
  assert.equal(concept('', 'NET REVENUE (Notes 20, 31 and 37)'), 'revenue');
  assert.equal(concept('NET INCOME ATTRIBUTABLE TO:', 'Shareholders of the parent'), 'net_income_parent');
  assert.equal(concept('TOTAL COMPREHENSIVE INCOME ATTRIBUTABLE TO:', 'Shareholders of the parent'), null);
  assert.equal(concept('Earnings per ADS (4 ordinary shares equals 1 ADS):', '-Diluted'), 'eps_diluted_ads');
  assert.equal(concept('Weighted average number of ordinary shares (in millions) used in computing per share amounts:', 'Diluted'), 'shares_diluted');
  assert.equal(concept('Diluted earnings per share', 'Net earnings used in the computation of diluted earnings per share'), 'net_income_diluted'); // (POST-HOC 2026-12-01: the diluted numerator, its own line)
  assert.equal(concept('Acquisitions of:', 'Property, plant and equipment'), 'capex');
  assert.equal(concept('', 'Capital expenditures'), 'capex_other'); // an MD&A line, kept apart from the statement's
  assert.equal(concept('', 'Non-GAAP operating profit'), null);
  assert.equal(concept('', 'Cash generated from operations'), null); // TSMC's pre-tax subtotal, not operating cash flow
});

test('TSMC Q3 2026 statements (TIFRS, NT$ thousands): every line of the quarter, with its source', () => {
  const { facts } = extract(fx('tsm-2026q3-statements.htm'), { ccy: 'TWD' });
  const q = (c, m = 3) => pick(facts, c, m, '2026-09-30')?.value;
  assert.equal(q('revenue'), 1494243284e3);
  assert.equal(q('gross_profit'), 992378650e3);
  assert.equal(q('operating_income'), 876445164e3);
  assert.equal(q('net_income_parent'), 763064422e3);
  assert.equal(q('net_income'), 763340827e3);
  assert.equal(q('eps_diluted'), 29.43);
  assert.equal(q('shares_diluted'), 25931952e3); // its row says '(in thousands)'
  assert.equal(q('ocf', 9), 2402116725e3); // the cash flow statement is year-to-date only
  assert.equal(q('capex', 9), -1289970777e3); // 'Acquisitions of:' / 'Property, plant and equipment', not the note's 'Additions'
  const r = pick(facts, 'revenue', 3, '2026-09-30');
  assert.equal(r.ccy, 'TWD'); assert.equal(r.scale, 1e3); assert.match(r.label, /NET REVENUE/); assert.match(r.header, /Three Months Ended September 30 2026/);
  // EPS = net income to the parent / diluted shares, to the cent
  assert.ok(Math.abs(q('net_income_parent') / q('shares_diluted') - q('eps_diluted')) < 0.005);
});

test('TSMC 3Q26 release (NT$ million): columns by quarter name, % columns skipped, agrees with the statements', () => {
  const rel = extract(fx('tsm-3q26-release.htm'), { ccy: 'TWD' }).facts;
  assert.equal(pick(rel, 'revenue', 3, '2026-06-30').value, 1270381e6);
  assert.equal(pick(rel, 'operating_income', 3, '2025-09-30').value, 500685e6);
  assert.ok(!rel.some((x) => x.value === 50.9e6 || x.value === 50.9)); // the YoY % column
  assert.ok(!rel.some((x) => x.concept.startsWith('eps'))); // 'EPS (NT$)' with footnote marks: not taken as diluted
  const st = extract(fx('tsm-2026q3-statements.htm'), { ccy: 'TWD' }).facts;
  const m = merge([{ doc: 'release', filed: '2026-10-15', facts: rel }, { doc: 'statements', filed: '2026-11-13', facts: st }]);
  const rev = m.find((x) => x.concept === 'revenue' && x.months === 3 && x.end === '2026-09-30');
  assert.equal(rev.doc, 'statements'); // thousands beat a release's millions
  assert.equal(rev.agree, 1); assert.deepEqual(rev.disagree, []);
});

test('ASML Q3 2026: figures read from the slides\' hidden text layer, five quarters with Q4 reported', () => {
  const { facts } = extract(fx('asml-q3-2026-statements.htm'), { ccy: 'EUR' });
  assert.equal(pick(facts, 'revenue', 3, '2025-12-31').value, 9718.1e6);
  assert.equal(pick(facts, 'revenue', 3, '2026-09-27').value, 11662e6);
  assert.equal(pick(facts, 'eps_diluted', 3, '2026-09-27').value, 12.93);
  assert.equal(pick(facts, 'shares_diluted', 3, '2026-09-27').value, 383.5e6);
  assert.equal(pick(facts, 'ocf', 3, '2026-09-27').value, 11797.6e6); // the slide prints its header mid-page
  assert.equal(pick(facts, 'capex', 3, '2026-09-27').value, -413.3e6);
  // Q1 + Q2 + Q3 2026 = the nine months on the summary slide
  const sum = ['2026-03-29', '2026-06-28', '2026-09-27'].reduce((s, e) => s + pick(facts, 'revenue', 3, e).value, 0);
  assert.ok(Math.abs(sum - pick(facts, 'revenue', 9, '2026-09-27').value) < 0.15e6);
});

// A Chinese ADR's layout (RMB with a US$ convenience translation, per-ADS lines) and a Canadian 40-F's (rowspan header,
// 'Sep 30/26', '$' cells, an EPS note without units), built small here.
const ADR = `<p>(Amounts in millions of RMB and US$)</p><table>
<tr><td></td><td colspan="3">For the three months ended September 30,</td></tr>
<tr><td></td><td>2025</td><td colspan="2">2026</td></tr>
<tr><td></td><td>RMB</td><td>RMB</td><td>US$</td></tr>
<tr><td>Revenues</td><td>108,277</td><td>108,341</td><td>16,159</td></tr>
<tr><td>Costs of revenues</td><td>(46,841</td><td>(45,243</td><td>(6,748</td></tr>
<tr><td>Net income attributable to ordinary shareholders</td><td>29,327</td><td>29,541</td><td>4,405</td></tr>
<tr><td>Earnings per ADS (4 ordinary shares equals 1 ADS):</td></tr>
<tr><td>-Diluted</td><td>19.70</td><td>20.04</td><td>2.99</td></tr></table>`;
test('ADR layout: the US$ column is a convenience translation kept apart; per-ADS EPS; ADS ratio from the text', () => {
  const { facts, conv } = extract(ADR, { ccy: 'CNY' });
  assert.equal(pick(facts, 'revenue', 3, '2026-09-30').value, 108341e6);
  assert.equal(pick(facts, 'revenue', 3, '2026-09-30').ccy, 'CNY');
  assert.equal(pick(conv, 'revenue', 3, '2026-09-30').value, 16159e6);
  assert.equal(pick(facts, 'cost_of_revenue', 3, '2025-09-30').value, -46841e6);
  assert.equal(pick(facts, 'eps_diluted_ads', 3, '2026-09-30').value, 20.04);
  assert.equal(adsRatio('Earnings per ADS (4 ordinary shares equals 1 ADS)'), 4);
  assert.equal(adsRatio('American Depositary Shares, each representing five common shares'), 5);
});

const CDN = `<p>($Cdn thousands, except per share amounts)</p><table>
<tr><td rowspan="2">(Unaudited)</td><td rowspan="2">Note</td><td colspan="4">Three months ended</td></tr>
<tr><td colspan="2">Sep 30/26</td><td colspan="2">Sep 30/25</td></tr>
<tr><td>Revenue from products and services</td><td>12</td><td>$</td><td>619,064</td><td>$</td><td>614,555</td></tr>
<tr><td>Net earnings (loss) attributable to:</td></tr>
<tr><td>Equity holders</td><td></td><td>$</td><td>42,717</td><td>$</td><td>(141</td><td>)</td></tr></table>
<p>${'Notes to the statements. '.repeat(300)}</p><p>Earnings per share</p><table>
<tr><td></td><td colspan="4">Three months ended</td></tr>
<tr><td></td><td colspan="2">Sep 30/26</td><td colspan="2">Sep 30/25</td></tr>
<tr><td>Net earnings (loss) attributable to equity holders</td><td>$</td><td>42,717</td><td>$</td><td>(141</td></tr>
<tr><td>Weighted average common shares outstanding, assuming dilution</td><td></td><td>435,568</td><td></td><td>435,390</td></tr></table>
<p>${'Notes to the statements. '.repeat(300)}</p><p>Quarterly highlights</p><table><tr><td></td><td>Q3 2026</td></tr><tr><td>Revenue</td><td>619</td></tr></table>`;
test('Canadian layout: rowspan header, note column skipped, unit found from an earlier statement, unitless amounts dropped', () => {
  const { facts, noUnit } = extract(CDN, { ccy: 'CAD' });
  assert.equal(pick(facts, 'revenue', 3, '2026-09-30').value, 619064e3); // not the note number 12
  assert.equal(pick(facts, 'net_income_parent', 3, '2025-09-30').value, -141e3);
  // the EPS note gives no unit: its net earnings equal the statement's in thousands, so its shares are thousands too
  assert.equal(pick(facts, 'shares_diluted', 3, '2026-09-30').value, 435568e3);
  // 'Revenue 619' with no unit anywhere near it and no figure to anchor one: set aside, never used
  assert.deepEqual(noUnit.map((x) => [x.concept, x.raw]), [['revenue', '619']]);
});

test('merge: the value most documents print wins (a later release misprinting a comparative is outvoted)', () => {
  const f = (v) => [{ concept: 'operating_income', months: 3, end: '2024-12-31', value: v * 1e6, raw: String(v), scale: 1e6 }];
  const m = merge([{ doc: 'a', filed: '2025-01-16', facts: f(425713) }, { doc: 'b', filed: '2025-04-17', facts: f(425713) }, { doc: 'c', filed: '2026-01-15', facts: f(452713) }]);
  assert.equal(m[0].value, 425713e6); assert.equal(m[0].agree, 1); assert.equal(m[0].disagree[0].doc, 'c');
});

test('merge + quarterly: 52/53-week ends snap to the month end; Q2 = 6M - 3M and Q4 = 12M - 9M marked derived; EPS never derived', () => {
  assert.equal(snap('2026-09-27'), '2026-09-30'); assert.equal(snap('2026-01-04'), '2025-12-31'); assert.equal(snap('2026-06-15'), '2026-06-15');
  const x = (concept, months, end, value) => ({ concept, months, end, value, raw: String(value), scale: 1 });
  const m = merge([{ doc: 'd', filed: '2026-01-01', facts: [
    x('ocf', 3, '2025-03-30', 10), x('ocf', 6, '2025-06-29', 25), x('ocf', 9, '2025-09-28', 45), x('ocf', 12, '2025-12-31', 70),
    x('eps_diluted', 9, '2025-09-28', 3), x('eps_diluted', 12, '2025-12-31', 4)] }]);
  const q = quarterly(m).filter((y) => y.concept === 'ocf');
  assert.deepEqual(q.map((y) => [y.end, y.value, y.derived]), [['2025-03-31', 10, false], ['2025-06-30', 15, '6M - 3M'], ['2025-09-30', 20, '9M - 6M'], ['2025-12-31', 25, '12M - 9M']]);
  assert.ok(!quarterly(m).some((y) => y.concept === 'eps_diluted'));
});

test('fq: TradingView-shaped quarters in the reporting currency, EPS per ADS, sources kept', () => {
  const qs = [
    { concept: 'revenue', end: '2026-09-30', value: 100, doc: 'u', table: 1, label: 'Revenues', header: 'Q3', derived: false },
    { concept: 'eps_diluted', end: '2026-09-30', value: 5.01, doc: 'u', table: 1, label: 'Diluted', header: 'Q3', derived: false },
    { concept: 'ocf', end: '2026-09-30', value: 40, derived: '9M - 6M', from: ['a', 'b'] },
    { concept: 'capex', end: '2026-09-30', value: -15, doc: 'u', table: 2, label: 'Capex', header: 'Q3', derived: false }];
  const o = fq(qs, { ccy: 'CNY', ads: 4 });
  assert.deepEqual(o.labels, ['Q3 2026']);
  assert.equal(o.ccy, 'CNY');
  assert.equal(o.series.eps[0].value, 20.04);
  assert.equal(o.series.fcf[0].value, 25);
  assert.match(o.series.revenue[0].source, /^u \| table 1 \| Revenues/);
  assert.equal(fq(qs, { fyeMonth: 3 }).labels[0], 'Q2 2027'); // a March year: Jul-Sep is the second quarter of FY2027
});

test('POST-HOC (2026-12-01, all foreign filers): "9M 2026" headers, "DKK million" units, a depreciation line, ADRs of a share class', () => {
  assert.deepEqual(period('9M 2026'), { months: 9, end: '2026-09-30', ccy: null }); // Novo Nordisk
  assert.equal(period('9M 2026', 3).end, '2025-12-31'); // nine months of a fiscal year ending in March
  assert.deepEqual(period('Three-Month Periods ended 3/31/2025'), { months: 3, end: '2025-03-31', ccy: null });
  assert.equal(scaleOf('DKK million Q3 2026 Q3 2025'), 1e6);
  assert.equal(scaleOf('Net sales grew by DKK 8.7 billion'), null); // an amount, not a unit
  assert.equal(concept('', 'Depreciation and amortization'), 'da');
  assert.equal(concept('Revenue', 'Metal sales'), 'revenue'); // a gold miner's only revenue line
  assert.equal(concept('', 'Net profit (loss) per share attributable to ordinary shareholders, basic'), null);
  assert.equal(concept('', 'Net income attributable to ordinary shareholders'), 'net_income_common');
  assert.equal(concept('', 'Net income (loss) attributable to Canadian Solar Inc.'), 'net_income_parent');
  assert.equal(concept('', 'Diluted net income/(loss) from continuing operations per share/ADS attributable to Sohu.com Limited'), 'eps_cont_diluted_ads'); // (POST-HOC 2026-12-01: read as its own line, not as EPS)
  assert.equal(concept('', 'Depreciation, amortisation and impairment losses'), null); // holds impairment
  assert.equal(adsRatio('American Depositary Receipts, each representing one B Share'), 1);
  assert.equal(adsRatio('ADSs, each representing five ordinary shares'), 5);
});

test('extract: a column dated "3/31/2025" under a title naming 2026 and 2025 keeps its own date', () => {
  const html = `<p>Consolidated Statements of Income For the Three-Month Periods ended March 31 2026 and 2025 (Expressed in thousands of United States dollars)</p>
<table><tr><td></td><td>Notes</td><td>3/31/2026</td><td>3/31/2025</td></tr><tr><td>Net sales revenue</td><td>22</td><td>42,342</td><td>47,673</td></tr></table>`;
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(facts.filter((f) => f.concept === 'revenue').map((f) => [f.end, f.value]), [['2026-03-31', 42342000], ['2025-03-31', 47673000]]);
});
