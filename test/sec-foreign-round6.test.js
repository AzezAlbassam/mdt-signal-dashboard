// The foreign filers' reader, sixth round of POST-HOC fixes (2026-12-06): the release formats that kept companies off their SEC
// statements after the fifth round. Each test is built from a trimmed real filing (rows quoted from the filings named; public
// companies' SEC filings).
import test from 'node:test';
import assert from 'node:assert/strict';
import { concept, extract, tables } from '../scripts/sec/foreign.js';
import { halfYears, parentFollowsGroup } from '../scripts/sec/foreign-statements.js';

const get = (facts, c, months, end) => facts.filter((f) => f.concept === c && f.months === months && f.end === end).map((f) => f.value);

test('RIO: an empty cell written <td /> (inline XBRL) is a cell: the figures stay under their own column', () => {
  // 6-K 0001628280-26-050377 (rio-20260630_d2.htm), consolidated income statement, rows as filed (trimmed): the Note column of a
  // row with no note is '<td />'. Before, '<td />' opened a cell that swallowed the next one, so 6,664 (2026) sat under the Note
  // column and 4,528 (2025) under '2026 US$m': H1 2026 net earnings read 4,528, the year before's
  const html = '<p>Rio Tinto 2026 Form 6-K Consolidated income statement</p><table>'
    + '<tr ><td >Six months ended 30 June</td><td >Note</td><td >2026 US$m</td><td >2025 US$m</td></tr>'
    + '<tr ><td >Consolidated sales revenue</td><td >3,4</td><td ><ix:nonFraction name="ifrs-full:Revenue" scale="6">31,028</ix:nonFraction></td><td ><ix:nonFraction name="ifrs-full:Revenue" scale="6">26,873</ix:nonFraction></td></tr>'
    + '<tr ><td >Profit after tax for the period</td><td /><td >7,194</td><td >4,536</td></tr>'
    + '<tr ><td >&#8211; attributable to owners of Rio Tinto (net earnings)</td><td /><td ><ix:nonFraction name="ifrs-full:ProfitLossAttributableToOwnersOfParent" scale="6">6,664</ix:nonFraction></td><td ><ix:nonFraction name="ifrs-full:ProfitLossAttributableToOwnersOfParent" scale="6">4,528</ix:nonFraction></td></tr>'
    + '<tr ><td >&#8211; attributable to non-controlling interests</td><td /><td >530</td><td >8</td></tr>'
    + '<tr ><td >Diluted earnings per share</td><td /><td ><ix:nonFraction name="ifrs-full:DilutedEarningsLossPerShare" scale="-2">406.3</ix:nonFraction>c</td><td ><ix:nonFraction scale="-2">276.5</ix:nonFraction>c</td></tr>'
    + '</table>';
  assert.deepEqual(tables(html)[0].rows[3].map((c) => [c.t, c.c0]), [['– attributable to owners of Rio Tinto (net earnings)', 0], ['', 1], ['6,664', 2], ['4,528', 3]]);
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(get(facts, 'net_income_parent', 6, '2026-06-30'), [6664e6]);
  assert.deepEqual(get(facts, 'net_income_parent', 6, '2025-06-30'), [4528e6]);
  assert.deepEqual(get(facts, 'revenue', 6, '2026-06-30'), [31028e6]);
  assert.deepEqual(get(facts, 'eps_diluted', 6, '2026-06-30'), [4.063]);
});

test('RIO: a half whose report prints net income and diluted EPS but no diluted count: count = net income / EPS, H2 EPS = H2 net income / its day-weighted count', () => {
  // 20-F 0001628280-26-009531 FY2025: net earnings 9,966, diluted EPS 608.4 c, diluted weighted shares 1,638.0 million; 6-K
  // 0001628280-25-036552 H1 2025: net earnings 4,528, 'Diluted earnings per share 276.5 c', its EPS note prints the basic count only
  // ('Weighted average number of shares (millions) 1,623.8')
  const row = (x) => ({ accn: 'a', fy: 2025, fp: 'FY', filed: '2026-02-19', ...x });
  const cf = { facts: { 'us-gaap': {
    NetIncomeLoss: { units: { USD: [row({ start: '2025-01-01', end: '2025-06-30', val: 4528e6, form: '10-Q' }), row({ start: '2025-01-01', end: '2025-12-31', val: 9966e6, form: '10-K' })] } },
    EarningsPerShareDiluted: { units: { 'USD/shares': [row({ start: '2025-01-01', end: '2025-06-30', val: 2.765, form: '10-Q' }), row({ start: '2025-01-01', end: '2025-12-31', val: 6.084, form: '10-K' })] } },
    WeightedAverageNumberOfDilutedSharesOutstanding: { units: { shares: [row({ start: '2025-01-01', end: '2025-12-31', val: 1638.0e6, form: '10-K' })] } },
  } } };
  const h = halfYears(cf);
  assert.deepEqual(h.labels, ['H1 2025', 'H2 2025']);
  assert.ok(Math.abs(h.series.diluted_shares[0].value - 4528e6 / 2.765) < 1);
  assert.equal(h.series.eps[0].value, 2.765);
  assert.equal(h.series.net_income[1].value, 5438e6);
  assert.ok(Math.abs(h.series.eps[1].value - 3.319) < 0.001); // (6.084 - 2.765 = 3.319: the same, not subtracted)
  // an EPS too coarse for its count (0.05 printed to the cent moves net income / EPS by 10%) gives no count
  const coarse = structuredClone(cf); coarse.facts['us-gaap'].EarningsPerShareDiluted.units['USD/shares'][0].val = 0.05;
  assert.equal(halfYears(coarse).series.diluted_shares[0].value, null);
});

test('GFS: \'<td colspan="3" />\' keeps its three columns: the nine months stay under their header', () => {
  // 6-K 0001709048-26-000261 (gfs-20260930_d2.htm), consolidated statements of operations (in millions), rows as filed (trimmed):
  // 'Shareholders of GLOBALFOUNDRIES Inc. | (271) | 248 | (2) | 686'. Before, the nine months 2026 read (271), the quarter's
  const head = '<tr><td colspan="6" /><td colspan="9">Three Months Ended September 30</td><td colspan="3" /><td colspan="9">Nine Months Ended September 30</td></tr>'
    + '<tr><td colspan="6" /><td colspan="3">2026</td><td colspan="3" /><td colspan="3">2025</td><td colspan="3" /><td colspan="3">2026</td><td colspan="3" /><td colspan="3">2025</td></tr>';
  const cells = (v) => v.map((x) => `<td colspan="3" /><td colspan="2" >${x}</td><td ></td>`).join('');
  const html = '<p>CONSOLIDATED STATEMENTS OF OPERATIONS for the Three and Nine Months Ended September 30, 2026 and 2025 (Unaudited, in millions, except per share amounts)</p><table>' + head
    + `<tr><td colspan="3" >Net income (loss) attributable to:</td></tr><tr><td colspan="3" >Shareholders of GLOBALFOUNDRIES Inc.</td>${cells(['(<ix:nonFraction sign="-" scale="6">271</ix:nonFraction>)', '248', '(2)', '686'])}</tr></table>`;
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(get(facts, 'net_income_parent', 3, '2026-09-30'), [-271e6]);
  assert.deepEqual(get(facts, 'net_income_parent', 9, '2026-09-30'), [-2e6]);
  assert.deepEqual(get(facts, 'net_income_parent', 9, '2025-09-30'), [686e6]);
});

const td = (c) => (Array.isArray(c) ? `<td colspan="${c[1]}">${c[0]}</td>` : `<td>${c}</td>`);
const tbl = (pre, rows) => `<p>${pre}</p><table>${rows.map((r) => `<tr>${r.map(td).join('')}</tr>`).join('')}</table>`;

test('EQX: a \'Unit\' column gives each row its unit (M$, M, $/share)', () => {
  // 6-K 0001171843-26-000908 (exh_991.htm), 'CONSOLIDATED OPERATIONAL AND FINANCIAL HIGHLIGHTS – Financial Data': 'Financial data | Unit |
  // December 31, 2025 | September 30, 2025 | ...', 'Revenue | M$ | 681.4 | 584.3', 'Diluted weighted average shares outstanding | M | 794.7 | 781.9'.
  // Before, the counts were read as 794.7 and 781.9 shares
  const html = tbl('CONSOLIDATED OPERATIONAL AND FINANCIAL HIGHLIGHTS – Financial Data', [['', '', ['Three months ended', 2], 'Year ended'],
    ['Financial data', 'Unit', 'December 31, 2025', 'September 30, 2025', 'December 31, 2025'], ['Revenue', 'M$', '681.4', '584.3', '1,817.2'],
    ['Basic weighted average shares outstanding', 'M', '786.1', '771.3', '630.3'], ['Diluted weighted average shares outstanding', 'M', '794.7', '781.9', '630.3']]);
  const { facts, noUnit } = extract(html, { ccy: 'USD' });
  assert.deepEqual(get(facts, 'shares_diluted', 3, '2025-09-30'), [781.9e6]);
  assert.deepEqual(get(facts, 'shares_diluted', 12, '2025-12-31'), [630.3e6]);
  assert.deepEqual(get(facts, 'revenue', 3, '2025-12-31'), [681.4e6]);
  assert.equal(noUnit.length, 0);
});

test('EQX: profit lines of the continuing or the discontinued operations alone are not the net income', () => {
  // 6-K 0001171843-26-007282 (exh_991.htm), the adjusted-EPS bridge: 'Net income (loss) attributable to Equinox Gold shareholders - continuing
  // operations | 68.7 | 218.6 | 5.8' ($'s in millions); 6-K 0001171843-26-005267, the discontinued operations' EBITDA bridge: 'Discontinued
  // Operations:' / 'Net income | 12.0'; its Q3 2026 MD&A: 'Net income attributable to Equinox Gold shareholders - Discontinued Operations | 12.0'
  assert.equal(concept('', 'Net income (loss) attributable to Equinox Gold shareholders - continuing operations'), null);
  assert.equal(concept('', 'Net income attributable to Equinox Gold shareholders - Discontinued Operations'), null);
  assert.equal(concept('Discontinued Operations:', 'Net income'), null);
  assert.equal(concept('', 'Net income from discontinued operations'), 'disc_ops'); // (unchanged: Sohu's line)
  assert.equal(concept('', 'Net income (loss) attributable to Equinox Gold shareholders'), 'net_income_parent');
  assert.equal(concept('', 'Net income'), 'net_income');
});

test('GDS: the discontinued section ends at its total, the group\'s net income below it is read again', () => {
  // 6-K 0001104659-25-113900 (tm2531693d1_ex99-1.htm), statement of operations (RMB thousands, trimmed): the 'Discontinued
  // operations' heading has no colon and no new heading follows its 'Loss from discontinued operations' total, so the guard
  // against the EQX bridge's 'Discontinued Operations:' / 'Net income' had dropped the group's net income and its owners' line
  const html = '<p>CONSOLIDATED STATEMENTS OF OPERATIONS (Amount in thousands of Renminbi (“RMB”))</p><table>'
    + '<tr><td></td><td>Three months ended</td></tr>'
    + '<tr><td></td><td>September 30, 2025</td></tr>'
    + '<tr><td></td><td>RMB</td></tr>'
    + '<tr><td>Net (loss) income from continuing operations</td><td>728,632</td></tr>'
    + '<tr><td>Discontinued operations</td><td></td></tr>'
    + '<tr><td>Loss from operations of discontinued operations, net of income taxes</td><td>0</td></tr>'
    + '<tr><td>Loss from discontinued operations</td><td>0</td></tr>'
    + '<tr><td>Net (loss) income</td><td>728,632</td></tr>'
    + '<tr><td>Net (loss) income attributable to GDS Holdings Limited shareholders</td><td>725,975</td></tr>'
    + '</table>';
  const { facts } = extract(html, { ccy: 'CNY' });
  assert.deepEqual(get(facts, 'net_income', 3, '2025-09-30'), [728632e3]);
  assert.deepEqual(get(facts, 'net_income_parent', 3, '2025-09-30'), [725975e3]);
});

test('EQX: the shareholders\' line printed only in earlier reports follows the group line a later report re-presents', () => {
  // its 2025 releases: Q3 2025 'Net income 85,575' and '... attributable to Equinox Gold shareholders 85.6', nine months 33,941 / 33.9; its Q3 2026
  // statements (6-K 0001756607-26-000013, eqx-20260930financialstate.htm): Q3 2025 'Net income 75,617', nine months 23,983, no shareholders' line
  const m = [
    { concept: 'net_income', months: 3, end: '2025-09-30', value: 75617e3, scale: 1e3, filed: '2026-11-09', doc: 'q3-2026', disagree: [{ value: 85575e3, scale: 1e3, filed: '2025-11-06' }] },
    { concept: 'net_income_parent', months: 3, end: '2025-09-30', value: 85.6e6, scale: 1e6, filed: '2025-11-06', doc: 'q3-2025', disagree: [{ value: 85.6e6, scale: 1e6, filed: '2025-11-06' }] },
    { concept: 'net_income', months: 3, end: '2025-06-30', value: 23845e3, scale: 1e3, filed: '2026-08-05', disagree: [] },
    { concept: 'net_income_parent', months: 3, end: '2025-06-30', value: 23.8e6, scale: 1e6, filed: '2025-11-06', disagree: [] },
  ];
  const out = parentFollowsGroup(m);
  assert.equal(out[1].value, 75617e3);
  assert.match(out[1].restated, /re-presents/);
  assert.equal(out[3].value, 23.8e6); // (no re-presentation: unchanged)
  // a minority share (the shareholders' line off the group's earlier print) keeps its own figure
  const nci = parentFollowsGroup([m[0], { ...m[1], value: 80e6, disagree: [] }]);
  assert.equal(nci[1].value, 80e6);
});

test('VNET: \'Net loss attributable to the Company’s ordinary shareholders\' is the EPS numerator (after the redeemable minority\'s accretion)', () => {
  // 6-K 0001104659-26-098054 (tm2623481d1_ex99-1.htm), Q2 2026 statements of operations (RMB thousands): 'Net loss attributable to the VNET
  // Group,Inc. | (11,914) | (531,841) | (135,597)', 'Accretion to redemption amount of redeemable non-controlling interests | (67) | (1,697,626) | (9,082)',
  // 'Net loss attributable to the Company’s ordinary shareholders | (11,981) | (2,229,467) | (144,679)', 'Diluted | (0.01) | (1.36) | (0.09)'
  assert.equal(concept('', 'Net loss attributable to the Company’s ordinary shareholders'), 'net_income_common');
  assert.equal(concept('', 'Net (loss) profit attributable to the Company’s ordinary shareholders'), 'net_income_common'); // (its Q4 2025 release)
  assert.equal(concept('', 'Net loss attributable to the VNET Group,Inc.'), 'net_income_parent');
});

test('ALM: a bracket opened with the currency in a cell of its own, \'($ | 0.50 | )\', is a negative figure', () => {
  // 6-K 0001493152-26-051508 (ex99-3.htm), MD&A 'Summary of Quarterly Results' (thousands of Canadian dollars except per common share amounts):
  // 'Net income (loss) | 50,235 | 181,797 | (5,264) | (102,273)', 'Diluted gain (loss) per common share | $ 0.17 | $ 0.62 | ($ 0.02) | ($ 0.50)', the
  // '($' and ')' each in a cell of its own. Before, Q1 2026 read +0.02 and Q4 2025 +0.50 (refused against its loss of 102,273)
  const q = (a, b, c) => [a, b, c, ''];
  const html = tbl('(in thousands of Canadian dollars except for per common share amounts and unless otherwise noted) Summary of Quarterly Results', [
    ['', ['3 rd Quarter (2026) (“Q3-2026”)', 4], ['2 nd Quarter (2026) (“Q2-2026”)', 4], ['1 st Quarter (2026) (“Q1-2026”)', 4], ['4 th Quarter (2025) (“Q4-2025”)', 4]],
    ['Period Ended', ['September 30, 2026', 4], ['June 30, 2026', 4], ['March 31, 2026', 4], ['December 31, 2025', 4]],
    ['Net income (loss)', ...q('', '50,235', ''), ...q('', '181,797', ''), ...q('', '(5,264', ')'), ...q('', '(102,273', ')')],
    ['Diluted gain (loss) per common share', ...q('$', '0.17', ''), ...q('$', '0.62', ''), ...q('($', '0.02', ')'), ...q('($', '0.50', ')')]]);
  const { facts } = extract(html, { ccy: 'CAD' });
  assert.deepEqual(get(facts, 'eps_diluted', 3, '2025-12-31'), [-0.5]);
  assert.deepEqual(get(facts, 'eps_diluted', 3, '2026-03-31'), [-0.02]);
  assert.deepEqual(get(facts, 'eps_diluted', 3, '2026-06-30'), [0.62]);
  assert.deepEqual(get(facts, 'net_income', 3, '2025-12-31'), [-102273e3]);
});

test('WIX: duration cells that do not sit over their years map to the figures in order', () => {
  // 6-K 0001628280-26-072477 (thirdquarter2026results.htm), 'CONSOLIDATED STATEMENTS OF OPERATIONS - GAAP (In thousands, except loss per share
  // data)', rows as filed (trimmed): 'Three Months Ended' (colspan 9) and 'Nine Months Ended' over grid columns 21-41, the years '2026 | 2025 |
  // 2026 | 2025' and the figures at 39-59. Before, the quarter's net loss (13,695) was read as the nine months' and the statement's other
  // columns were lost; its Q4 2025 release (durations over 33-53, years at 63-83) gave nothing at all
  const e = (n) => '<td colspan="3" ></td>'.repeat(n);
  const fig = (v) => `<td >$</td><td >${v}&#160;</td><td ></td>${e(1)}`;
  const html = '<p>Wix.com Ltd. CONSOLIDATED STATEMENTS OF OPERATIONS - GAAP (In thousands, except loss per share data)</p><table>'
    + `<tr>${e(7)}<td colspan="9" >Three Months Ended</td>${e(1)}<td colspan="9" >Nine Months Ended</td>${e(4)}</tr>`
    + `<tr>${e(7)}<td colspan="9" >September 30,</td>${e(1)}<td colspan="9" >September 30,</td>${e(4)}</tr>`
    + `<tr>${e(13)}<td colspan="3" >2026</td>${e(1)}<td colspan="3" >2025</td>${e(1)}<td colspan="3" >2026</td>${e(1)}<td colspan="3" >2025</td>${e(8)}</tr>`
    + `<tr>${e(7)}<td colspan="9" >(unaudited)</td>${e(1)}<td colspan="9" >(unaudited)</td>${e(4)}</tr>`
    + `<tr><td colspan="3" >Net income (loss)</td>${e(12)}${fig('(13,695)')}${fig('(589)')}${fig('(147,520)')}${fig('90,880')}${e(7)}</tr>`
    + `<tr><td colspan="3" >Diluted net income (loss) per share</td>${e(12)}${fig('(0.32)')}${fig('(0.01)')}${fig('(3.13)')}${fig('1.55')}${e(7)}</tr></table>`;
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(get(facts, 'net_income', 3, '2026-09-30'), [-13695e3]);
  assert.deepEqual(get(facts, 'net_income', 3, '2025-09-30'), [-589e3]);
  assert.deepEqual(get(facts, 'net_income', 9, '2026-09-30'), [-147520e3]);
  assert.deepEqual(get(facts, 'eps_diluted', 9, '2025-09-30'), [1.55]);
});
