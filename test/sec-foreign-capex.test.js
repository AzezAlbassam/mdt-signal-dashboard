// The foreign filers' reader, the 6-K capex round (POST-HOC 2026-12-06): capital expenditure and operating cash flow from the 6-K
// cash-flow statements (42 of the 67 foreign filers on the site had no 12-month free cash flow), the checks on quarters worked out by
// subtraction, rule A (a printed diluted EPS that removes a fair-value gain) and rule B (Q1 = H1 - Q2 before the first annual
// report), decided by the main session; and two more faults found the same day (an EPS numerator read as an EPS, a US filer's
// weighted count worked out across two share bases). Each test is built from a trimmed real filing (rows as filed; public companies'
// SEC filings) and fails on the code before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { concept, extract } from '../scripts/sec/foreign.js';
import { capexChecks, epsCorroborated, h1LessQ2, HTML_TAGS, IFRS_TAGS } from '../scripts/sec/foreign-statements.js';
import { countBounds } from '../scripts/sec/statements.js';

const get = (facts, c, months, end) => facts.filter((f) => f.concept === c && f.months === months && f.end === end).map((f) => f.value);
const row = (label, ...v) => `<tr><td>${label}</td>${v.map((x) => `<td>${x}</td>`).join('')}</tr>`;
const cashFlow = (title, rows, head = '<tr><td></td><td>Three Months Ended September 30,</td><td></td><td>Nine Months Ended September 30,</td><td></td></tr><tr><td></td><td>2026</td><td>2025</td><td>2026</td><td>2025</td></tr>') =>
  `<p>${title}</p><table>${head}${rows.join('')}</table>`;

test('WIX: the PP&E line with a lease prepayment, and capitalised software, are capex (each its own line)', () => {
  // 6-K 0001628280-26-072477 (thirdquarter2026results.htm), condensed consolidated statements of cash flows, in thousands
  const html = cashFlow('Wix.com Ltd. CONDENSED CONSOLIDATED STATEMENTS OF CASH FLOWS (In thousands)', [
    row('Net cash provided by operating activities', '78,282', '128,699', '212,372', '424,525'),
    row('INVESTING ACTIVITIES:'),
    row('Purchase of property and equipment and lease prepayment', '(3,560)', '(1,144)', '(9,509)', '(6,038)'),
    row('Capitalization of internal use of software', '(251)', '(273)', '(777)', '(1,099)'),
    row('Payment for Businesses acquired, net of acquired cash', '—', '—', '—', '(18,545)'),
  ]);
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(get(facts, 'ocf', 3, '2026-09-30'), [78282e3]);
  assert.deepEqual(get(facts, 'capex', 3, '2026-09-30'), [-3560e3]);
  assert.deepEqual(get(facts, 'capex_software', 9, '2026-09-30'), [-777e3]);
  assert.equal(HTML_TAGS.capex_software, 'PaymentsToDevelopSoftware');
});

test('GFS, RIO, BP: PP&E and intangibles in one line are the US GAAP aggregate, PaymentsToAcquireProductiveAssets', () => {
  // GlobalFoundries 6-K Q3 2026: 'Purchases of property, plant and equipment and intangible assets $ (301) $ (189)'; Rio Tinto's H1 2026
  // cash flow statement: '... intangible assets (b)'; BP's group cash flow: 'Expenditure on property, plant and equipment, intangible and
  // other assets'; Petrobras: 'Acquisition of PP&E and intangibles assets'
  for (const l of ['Purchases of property, plant and equipment and intangible assets', 'Purchases of property, plant and equipment and intangible assets (b)',
    'Expenditure on property, plant and equipment, intangible and other assets', 'Acquisition of property, plant and equipment and intangible assets',
    'Purchase of property, plant and equipment and intangibles', 'Acquisition of PP&E and intangibles assets']) assert.equal(concept('', l), 'capex_all', l);
  assert.equal(HTML_TAGS.capex_all, 'PaymentsToAcquireProductiveAssets');
  // its 20-F tags the same line under IFRS's aggregate element (Rio Tinto 2025: 12,335 million)
  assert.equal(IFRS_TAGS.PurchaseOfPropertyPlantAndEquipmentIntangibleAssetsOtherThanGoodwillInvestmentPropertyAndOtherNoncurrentAssets, 'PaymentsToAcquireProductiveAssets');
});

test('miners, shippers, makers: their names for PP&E purchases; more intangible forms; the lines not read', () => {
  const capex = ['Expenditures on mineral properties, plant and equipment', 'Additions to mining assets', 'Additions to property, plant and mine development (Note 8)',
    'Payments for mineral properties, plant and equipment', 'Additions to mineral properties, plant and equipment', 'Additions to newbuildings, vessels and equipment',
    'Investments in property, plant and equipment', 'Payments for acquisitions of property, plant and equipment and biological assets', 'Purchase of equipment',
    'Expenditures on mining interests'];
  for (const l of capex) assert.equal(concept('', l), 'capex', l);
  for (const l of ['Purchases and development of intangible assets', 'Investments in intangible assets', 'Payments for acquisitions of other intangible assets',
    'Development expenditure', 'Purchase of patents and licenses (Note 7)']) assert.equal(concept('', l), 'capex_intangible', l);
  assert.equal(concept('', 'Capitalized software development costs'), 'capex_software');
  assert.equal(concept('', 'Less: Capital expenditures'), 'capex_other');
  // (operating cash flow: a silver miner's and a copper miner's statements, 'Cash from (used in) operating activities'; not the non-GAAP
  // bridge's '... per financial statements')
  for (const l of ['Cash from operating activities', 'Cash from (used in) operating activities']) assert.equal(concept('', l), 'ocf', l);
  assert.notEqual(concept('', 'Cash from operating activities per financial statements'), 'ocf'); // (a search engine's cash-flow statement, its free-cash-flow rows)
  for (const l of ['Less: Capital expenditures, net of related sales proceeds', 'Investments in property and equipment, net',
    'Acquisition and capitalized expenditures of tangible assets, intangible assets and interest in investees',
    'Less: Purchase of property and equipment (excluding land use rights and construction in progress relating to office campuses)',
    'Additions to exploration and evaluation assets', 'Purchase of exploration properties', 'Purchase of solar power and battery energy storage systems',
    'Deposits (paid) for acquisition of non-current assets', 'Purchase of property and equipment financed through accounts payable'])
    assert.equal(concept('', l), null, l);
});

test('AGI: a bare "Mineral property, plant and equipment" under the investing heading is capex', () => {
  // Alamos Gold 6-K (ex99309302026quarterlyfs.htm), statements of cash flows, millions of US dollars
  const html = cashFlow('Condensed Interim Consolidated Statements of Cash Flows (Unaudited - stated in millions of United States dollars)', [
    row('Cash provided by operating activities', '216.3', '250.0', '690.6', '700.0'),
    row('INVESTING ACTIVITIES'),
    row('Mineral property, plant and equipment', '(226.9)', '(135.0)', '(591.0)', '(349.6)'),
    row('Interest capitalized to mineral property, plant and equipment (Note 5)', '(3.0)', '(4.3)', '(9.2)', '(13.2)'),
  ]);
  assert.deepEqual(get(extract(html, { ccy: 'USD' }).facts, 'capex', 3, '2026-09-30'), [-226.9e6]);
});

test('AG: two PP&E lines of one statement are added; AEM: the same line printed twice in a bridge is one line', () => {
  // First Majestic 6-K (ag-2026q3fsxex991.htm), table 11: 'Cash generated in operating activities' (not read before), two capex lines
  const ag = cashFlow('Condensed Interim Consolidated Statements of Cash Flows (In thousands of US dollars)', [
    row('Cash generated in operating activities', '101,774', '112,520', '547,190', '258,118'),
    row('Investing Activities'),
    row('Expenditures on mining interests', '(47,208)', '(40,196)', '(126,839)', '(117,587)'),
    row('Acquisition of property, plant and equipment', '(42,185)', '(17,142)', '(69,521)', '(45,631)'),
  ]);
  const f = extract(ag, { ccy: 'USD' }).facts;
  assert.deepEqual(get(f, 'ocf', 3, '2026-09-30'), [101774e3]);
  assert.deepEqual(get(f, 'capex', 3, '2026-09-30'), [-89393e3]);
  // Agnico Eagle 6-K (tm2628539d1_ex99-1.htm), table 124, a free-cash-flow bridge (thousands): the line out, then back in
  const aem = cashFlow('free cash flow before changes in non-cash components of working capital (thousands, except where noted)', [
    row('Cash provided by operating activities', '1,755,015', '1,815,875', '5,245,003', '4,705,609'),
    row('Additions to property, plant and mine development', '(902,801)', '(626,330)', '(2,325,805)', '(1,616,930)'),
    row('Free cash flow', '852,214', '1,189,545', '2,919,198', '3,088,679'),
    row('Additions to property, plant and mine development', '902,801', '626,330', '2,325,805', '1,616,930'),
  ]);
  assert.deepEqual(get(extract(aem, { ccy: 'USD' }).facts, 'capex', 3, '2026-09-30'), [-902801e3]);
});

test('capexChecks: a quarter worked out from an annual figure of another line is refused, with its capex and free cash flow', () => {
  // the same silver miner: its 40-F tags only 'Acquisition of property, plant and equipment' for 2025 (62,096 thousand), its 6-K's nine
  // months add 'Expenditures on mining interests' (163,218): Q4 2025 = -101,122
  const from = [{ value: 62096000, tag: 'PaymentsToAcquirePropertyPlantAndEquipment', start: '2025-01-01', end: '2025-12-31' },
    { value: 163218000, tag: 'PaymentsToAcquirePropertyPlantAndEquipment', start: '2025-01-01', end: '2025-09-30', element: '6-K https://example | table 11' }];
  const cell = { value: -101122000, tag: 'PaymentsToAcquirePropertyPlantAndEquipment', start: '2025-10-01', end: '2025-12-31', derived: 'FY - 9M', from };
  const st = { fq: { ends: ['2025-12-31'], series: { capex_ppe: [cell], capex: [{ ...cell }], fcf: [{ value: 5e6 }] } } };
  capexChecks(st, []);
  assert.equal(st.fq.series.capex[0].value, null);
  assert.equal(st.fq.series.fcf[0].value, null);
  assert.match(st.fq.series.capex[0].refused, /not positive/);
  // a positive quarter whose year the 6-K prints differently from the annual report: refused too
  const c2 = { ...cell, value: 20e6, from: [{ ...from[0], value: 200e6 }, { ...from[1], value: 180e6 }] };
  const st2 = { fq: { ends: ['2025-12-31'], series: { capex_ppe: [c2], capex: [{ ...c2 }], fcf: [{ value: 1 }] } } };
  capexChecks(st2, [{ concept: 'capex', months: 12, end: '2025-12-31', value: -260e6, scale: 1e3, label: 'Acquisition of property, plant and equipment', doc: 'x' }]);
  assert.equal(st2.fq.series.capex[0].value, null);
  // and one that agrees stands
  const st3 = { fq: { ends: ['2025-12-31'], series: { capex_ppe: [c2], capex: [{ ...c2 }], fcf: [{ value: 1 }] } } };
  capexChecks(st3, [{ concept: 'capex', months: 12, end: '2025-12-31', value: -200e6, scale: 1e3, label: 'x', doc: 'x' }]);
  assert.equal(st3.fq.series.capex[0].value, 20e6);
  // a release's bare 'Capital expenditures' total (PP&E and intangibles: a car maker's 2025, 943 million against its 20-F's PP&E 485) is not
  // compared with the PP&E part
  const st4 = { fq: { ends: ['2025-12-31'], series: { capex_ppe: [c2], capex: [{ ...c2 }], fcf: [{ value: 1 }] } } };
  capexChecks(st4, [{ concept: 'capex_other', months: 12, end: '2025-12-31', value: -943e6, scale: 1e6, label: 'Capital expenditures (7)', doc: 'x' }]);
  assert.equal(st4.fq.series.capex[0].value, 20e6);
});

test('STNE: "Numerator of diluted EPS" is an amount, not a diluted EPS', () => {
  // StoneCo 6-K 0001628280-25-023773 (stoneco_03x2025.htm), table 95 (thousands of reais): its Q1 2023 EPS was read as 372,981
  const html = '<p>Notes to Unaudited interim condensed consolidated financial statements (In thousands of Brazilian Reais)</p><table>'
    + '<tr><td></td><td>Three months ended March 31,</td><td></td></tr><tr><td></td><td>2024</td><td>2023</td></tr>'
    + row('Net income attributable to controlling shareholders', '514,458', '372,981') + row('Numerator of diluted EPS', '514,458', '372,981') + '</table>';
  assert.deepEqual(get(extract(html, { ccy: 'BRL' }).facts, 'eps_diluted', 3, '2023-03-31'), []);
  assert.equal(concept('', 'Numerator of diluted EPS'), null);
});

test('GDS: net income available to the ordinary shareholders after preferred dividends; the lines diluted EPS takes out', () => {
  assert.equal(concept('', 'Net income (loss) available to GDS Holdings Limited ordinary shareholders'), 'net_income_common');
  assert.equal(concept('', 'Cumulative dividend on redeemable preferred shares'), 'pref_div');
  assert.equal(concept('', 'Mark-to-market gain (loss) on convertible debentures'), 'fv_gain');
  assert.equal(concept('', 'Changes in the fair value of financial instruments'), 'fv_gain');
  assert.equal(concept('Items that may not be reclassified subsequently to profit or loss:', 'Change in fair value of convertible debenture attributable to the change in credit risk'), null);
});

test('rule A: a printed diluted EPS printed alike twice stands when the quarter\'s fair-value gain explains the gap (NXE Q2 2026)', () => {
  // NexGen 6-K 0001062993-26-004014 (exhibit99-1.htm): 'Net income (loss) 74,545', 'Mark-to-market gain (loss) on convertible debentures
  // 96,465', 'Diluted loss per share (0.02)', diluted shares 705,270,006; its Q3 2026 6-K prints Jun 30 2026's (0.02) again
  const e = '2026-06-30', doc = 'q2';
  const merged = [{ concept: 'eps_diluted', months: 3, end: e, value: -0.02, agree: 1, doc }, { concept: 'shares_diluted', months: 3, end: e, value: 705270006, doc },
    { concept: 'fv_gain', months: 3, end: e, value: 96465e3, label: 'Mark-to-market gain (loss) on convertible debentures', doc }];
  const x = { value: -0.02, end: e }, u = 74545e3 / 705270006;
  assert.match(epsCorroborated(x, u, merged), /explain/);
  assert.equal(epsCorroborated(x, u, merged.slice(0, 2)), null); // (no gain printed: refused as before)
  assert.equal(epsCorroborated(x, u, [{ ...merged[0], agree: 0 }, ...merged.slice(1)]), null); // (printed once)
});

test('rule B: Q1 = H1 - Q2 before the first annual report (SK hynix 2026), the count day-weighted, no EPS subtracted', () => {
  // SK hynix 6-K 0001193125-26-354777 (d147827d6k.htm), millions of won: revenue H1 131,895,033 and Q2 79,318,746; diluted counts H1
  // 711,615,569 and Q2 711,647,617
  const m = [{ concept: 'revenue', months: 6, end: '2026-06-30', value: 131895033e6, ccy: 'KRW', label: 'Revenue' }, { concept: 'revenue', months: 3, end: '2026-06-30', value: 79318746e6, ccy: 'KRW' },
    { concept: 'shares_diluted', months: 6, end: '2026-06-30', value: 711615569, ccy: 'KRW', label: 'x' }, { concept: 'shares_diluted', months: 3, end: '2026-06-30', value: 711647617, ccy: 'KRW' },
    { concept: 'eps_diluted', months: 6, end: '2026-06-30', value: 188193, ccy: 'KRW' }, { concept: 'eps_diluted', months: 3, end: '2026-06-30', value: 131478, ccy: 'KRW' }];
  const out = h1LessQ2(m);
  assert.deepEqual(get(out, 'revenue', 3, '2026-03-31'), [52576287e6]);
  assert.equal(Math.round(get(out, 'shares_diluted', 3, '2026-03-31')[0]), Math.round((711615569 * 181 - 711647617 * 91) / 90));
  assert.deepEqual(get(out, 'eps_diluted', 3, '2026-03-31'), []);
});

test('countBounds (US filers): a weighted count worked out across two share bases is refused (ORBS Q4 2023 and Q4 2022)', () => {
  // Eightco's 10-K of 2025-04-15 re-filed 2023's count 2,891,144 unadjusted for its 1-for-5 reverse split; its 10-Q of 2024-11-14 put
  // the nine months at 483,146: Q4 2023 = 10.0 million between the 696,852 and 1,369,177 filed around it
  const q = new Map([
    ['2023-09-30', { value: 696852, start: '2023-07-01', end: '2023-09-30' }],
    ['2023-12-31', { value: 10036616, start: '2023-10-01', end: '2023-12-31', derived: 'FY - 9M' }],
    ['2024-03-31', { value: 1369177, start: '2024-01-01', end: '2024-03-31' }],
    ['2025-09-30', { value: 44729967, start: '2025-07-01', end: '2025-09-30' }],
    ['2025-12-31', { value: 200719047, start: '2025-10-01', end: '2025-12-31', derived: 'FY - 9M' }],
    ['2026-03-31', { value: 240575350, start: '2026-01-01', end: '2026-03-31' }],
    ['2022-12-31', { value: -5834418, start: '2022-10-01', end: '2022-12-31', derived: 'FY - 9M' }],
  ]);
  countBounds(q);
  assert.equal(q.get('2023-12-31').value, null);
  assert.equal(q.get('2022-12-31').value, null);
  assert.equal(q.get('2025-12-31').value, 200719047); // (a real placement: between its neighbours)
});

test('BIDU: beside "X excl. Y" and "Y" columns, the third is the company total (cash flows read from it)', () => {
  // 6-K 0001193125-26-462286 (ex. 99.1), condensed consolidated statements of cash flows, RMB millions: the operating cash flow and capital
  // expenditures had been read from the 'Baidu excl. iQIYI' column (1,523 and 3,378 instead of 1,256 and 3,401)
  const html = cashFlow('Baidu, Inc. Condensed Consolidated Statements of Cash Flows (In millions, unaudited)', [
    row('Net cash provided by (used in) operating activities', '1,523', '(267)', '1,256', '2,613', '165', '2,778'),
    row('Less: Capital expenditures', '(3,378)', '(23)', '(3,401)', '(7,307)', '(42)', '(7,349)'),
  ], '<tr><td></td><td colspan="3">Three months ended September 30, 2025 (RMB)</td><td colspan="3">Three months ended September 30, 2026 (RMB)</td></tr>'
    + '<tr><td></td><td>Baidu excl. iQIYI</td><td>iQIYI</td><td>Baidu, Inc.</td><td>Baidu excl. iQIYI</td><td>iQIYI</td><td>Baidu, Inc.</td></tr>');
  const { facts } = extract(html, { ccy: 'CNY' });
  assert.deepEqual(get(facts, 'ocf', 3, '2026-09-30'), [2778e6]);
  assert.deepEqual(get(facts, 'ocf', 3, '2025-09-30'), [1256e6]);
  assert.deepEqual(get(facts, 'capex_other', 3, '2026-09-30'), [-7349e6]);
});

test('STNE: a note headed by the wrong years is not read as the earlier year (the same figure at another period end)', () => {
  // 6-K 0001628280-25-023773 (Q1 2025 interim statements): the statement prints Q1 2024's net income 372,981; note 'Three months ended
  // March 31, 2024 | 2023' prints 514,458 | 372,981 (Q1 2025 and Q1 2024, mislabelled); Q1 2023's own figure was 226,639
  const head = (a, b) => `<tr><td></td><td>Three months ended March 31,</td><td></td></tr><tr><td></td><td>${a}</td><td>${b}</td></tr>`;
  const html = cashFlow('Unaudited interim condensed consolidated statement of profit or loss (In thousands of Brazilian Reais)', [
    row('Total revenue and income', '3,245,100', '3,084,910'), row('Net income for the period', '515,000', '373,595'),
    row('Net income (loss) attributable to:'), row('Controlling shareholders', '514,458', '372,981')], head(2025, 2024))
    + cashFlow('Notes to Unaudited interim condensed consolidated financial statements March 31, 2025 (In thousands of Brazilian Reais)', [
      row('Net income attributable to controlling shareholders', '514,458', '372,981')], head(2024, 2023));
  const { facts } = extract(html, { ccy: 'BRL' });
  assert.deepEqual(get(facts, 'net_income_parent', 3, '2024-03-31'), [372981e3]);
  assert.deepEqual(get(facts, 'net_income_parent', 3, '2023-03-31'), []);
});
