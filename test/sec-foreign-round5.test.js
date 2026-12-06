// The foreign filers' reader, fifth round of POST-HOC fixes (2026-12-06): the release formats that kept companies off their SEC
// statements. Each test is built from lines quoted from the filings named (public companies' SEC filings).
import test from 'node:test';
import assert from 'node:assert/strict';
import { concept, extract, period } from '../scripts/sec/foreign.js';
import { fiscalYearsOnly } from '../scripts/sec/foreign-statements.js';

const td = (c) => (Array.isArray(c) ? `<td colspan="${c[1]}">${c[0]}</td>` : `<td>${c}</td>`);
const tbl = (pre, rows) => `<p>${pre}</p><table>${rows.map((r) => `<tr>${r.map(td).join('')}</tr>`).join('')}</table>`;
const get = (facts, c, months, end) => facts.filter((f) => f.concept === c && f.months === months && f.end === end).map((f) => f.value);

test('DNN: a period that does not end on the fiscal quarters is not the company\'s (an investee\'s three months to 28 February)', () => {
  // 6-K 0001104659-26-060401 (tm2613837d1_ex99-1.htm), note 7, its joint venture JCU 'recorded one month in arrears':
  // 'Three Months Ended February 28 2026 (2) | Revenue $ - | Net loss (1,140 )' (thousands); Denison's year ends 31 December
  const m = [{ concept: 'net_income', months: 3, end: '2026-02-28', value: -1140e3 }, { concept: 'net_income', months: 3, end: '2026-03-31', value: -114879e3 },
    { concept: 'net_income', months: 12, end: '2025-12-31', value: 1 }, { concept: 'net_income', months: 6, end: '2026-06-30', value: 2 }];
  assert.deepEqual(fiscalYearsOnly(m, 12).map((x) => x.end), ['2026-03-31', '2025-12-31', '2026-06-30']);
  // a March year (a carmaker): June, September, December and March are its quarter ends
  assert.deepEqual(fiscalYearsOnly([{ months: 3, end: '2025-06-30' }, { months: 9, end: '2025-12-31' }, { months: 3, end: '2025-05-31' }, { months: 12, end: '2026-03-31' }], 3).map((x) => x.end), ['2025-06-30', '2025-12-31', '2026-03-31']);
});

// TIMB 6-K 0001292814-25-001859 (timbitr1q25_6k.htm): the balance sheet's equity prints 'Profit for the period 597,622 -' under
// 'March 2025 | December 2024'; the statement of income 'Net profit for the period 797,622 519,423' under 'March 2025 | March 2024'
const timbQ1 = tbl('Notes are an integral part of the quarterly information. 3', [['TIM S.A.'], ['BALANCE SHEETS'], ['March 31, 2025 and December 31, 2024'], ['(In thousands of reais)'],
  ['', 'Notes', 'March 2025', 'December 2024'], ['Share capital', '', '13,477,891', '13,477,891'], ['Profit for the period', '', '597,622', '-'], ['Total equity', '', '24,455,547', '26,404,636']])
  + tbl('See the accompanying notes to the quarterly information. 4', [['TIM S.A.'], ['STATEMENTS OF INCOME'], ['Periods ended March 31, 2025 and 2024'], ['(In thousands of reais, unless otherwise indicated)'],
    ['', 'Notes', 'March 2025', 'March 2024'], ['Net revenue', '27', '6,393,641', '6,095,523'], ['Net profit for the period', '', '797,622', '519,423'],
    ['Diluted earnings per share', '33', '0.33', '0.21']])
  // note 33 (b): 'Weighted average number of shares issued (thousands) 2,420,843 2,421,012', under the diluted EPS's own table
  + tbl('Diluted earnings per share are calculated by adjusting the weighted average amount of shares outstanding, excluding treasury shares, to assume the conversion of all potential dilutive shares.',
    [['', 'March 2025', 'March 2024'], ["Income attributable to Company's shareholders", '797,622', '519,423'], ['Weighted average number of shares issued (thousands)', '2,420,843', '2,421,012'], ['Diluted earnings per share (in R$)', '0.33', '0.21']]);

test('TIMB: a balance sheet gives no flows: its equity line \'Profit for the period\' is not the quarter\'s net income', () => {
  const { facts } = extract(timbQ1, { ccy: 'BRL' });
  assert.deepEqual(get(facts, 'net_income', 3, '2025-03-31'), [797622e3]); // (was 597,622 thousand, the balance sheet's)
  assert.deepEqual(get(facts, 'net_income', 12, '2024-12-31'), []); // (its December 2024 column, '-', is no year)
});

test('TIMB: a weighted count in a table whose only EPS line is the diluted one is the diluted count (\'shares issued\')', () => {
  const { facts } = extract(timbQ1, { ccy: 'BRL' });
  assert.deepEqual(get(facts, 'shares_diluted', 3, '2025-03-31'), [2420843e3]);
  assert.deepEqual(get(facts, 'shares_basic', 3, '2025-03-31'), []);
});

test('TIMB: a month-only column beside the quarter ending the same month is the year to date, in that table and the rest of the document', () => {
  // 6-K 0001292814-25-003770 (timbitr3q25_6k.htm), statement of income: 'Notes | 3Q25 | September 2025 | 3Q24 | September 2024',
  // 'Net profit for the period | 1,207,705 | 2,980,714 | 805,026 | 2,105,669'; note 34 (b) under 'September 2025 | September 2024':
  // 'Weighted average number of shares outstanding (thousands) | 2,419,921 | 2,420,281', 'Diluted earnings per share (in R$) | 1.23 | 0.87'
  const html = tbl('Notes are an integral part of the quarterly information. 4', [['TIM S.A.'], ['STATEMENTS OF INCOME'], ['Periods ended September 30, 2025 and 2024'], ['(In thousands of reais, unless otherwise indicated)'],
    ['', 'Notes', '3Q25', 'September 2025', '3Q24', 'September 2024'], ['Net revenue', '28', '6,710,987', '19,704,561', '6,418,943', '18,817,012'],
    ['Net profit for the period', '', '1,207,705', '2,980,714', '805,026', '2,105,669'], ['Diluted earnings per share', '34', '0.50', '1.23', '0.32', '0.87']])
    + tbl('Diluted earnings per share are calculated by adjusting the weighted average amount of shares outstanding, excluding treasury shares, to assume the conversion of all potential dilutive shares.',
      [['', 'September 2025', 'September 2024'], ['Income attributable to the Company’s shareholders', '2,980,714', '2,105,669'], ['Weighted average number of shares outstanding (thousands)', '2,419,921', '2,420,281'], ['Diluted earnings per share (in R$)', '1.23', '0.87']]);
  const { facts } = extract(html, { ccy: 'BRL' });
  assert.deepEqual(get(facts, 'net_income', 3, '2025-09-30'), [1207705e3]);
  assert.deepEqual(get(facts, 'net_income', 9, '2025-09-30'), [2980714e3]);
  assert.deepEqual(get(facts, 'eps_diluted', 9, '2024-09-30'), [0.87]);
  assert.deepEqual(get(facts, 'shares_diluted', 9, '2025-09-30'), [2419921e3]);
  // a month-only column of a later month with no quarter beside it, in a document that never pairs them, stays unread
  const alone = extract(tbl('(In thousands of reais)', [['', 'September 2025', 'September 2024'], ['Net revenue', '19,704,561', '18,817,012']]), { ccy: 'BRL' });
  assert.equal(alone.facts.length, 0);
});

test('FUFU: EPS lines named by share class under an EPS heading, and \'Net (loss)/income and total comprehensive (loss)/income\'', () => {
  // 6-K 0001213900-26-098773 (ea030480801ex99-1.htm), unaudited interim statements of comprehensive income (thousands of dollars,
  // except share and per share data): 'Net (loss)/income and total comprehensive (loss)/income ( 55,493 ) 30,327'; 'Weighted average
  // shares outstanding used in calculating basic and diluted earnings per share:' / 'Ordinary shares –diluted* 166,916,728 168,569,206';
  // '(Loss)/ Earnings per share:' / 'Ordinary shares –diluted* $ ( 0.33 ) $ 0.18'
  const html = tbl('UNAUDITED INTERIM CONDENSED CONSOLIDATED STATEMENTS OF COMPREHENSIVE INCOME (Dollar amounts in thousands, except share and per share data)', [
    ['', 'For The Six Months Ended June 30,', ''], ['', '2026', '2025'], ['Total revenues', '115,420', '193,439'],
    ['Net (loss)/income and total comprehensive (loss)/income', '( 55,493 )', '30,327'],
    ['Weighted average shares outstanding used in calculating basic and diluted earnings per share:', '', ''], ['Ordinary shares – basic*', '166,916,728', '163,186,914'], ['Ordinary shares –diluted*', '166,916,728', '168,569,206'],
    ['(Loss)/ Earnings per share:', '', ''], ['Ordinary shares – basic*', '$ ( 0.33 )', '$ 0.19'], ['Ordinary shares –diluted*', '$ ( 0.33 )', '$ 0.18']]);
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(get(facts, 'net_income', 6, '2026-06-30'), [-55493e3]);
  assert.deepEqual(get(facts, 'shares_diluted', 6, '2025-06-30'), [168569206]);
  assert.deepEqual(get(facts, 'eps_diluted', 6, '2026-06-30'), [-0.33]);
  assert.deepEqual(get(facts, 'eps_diluted', 6, '2025-06-30'), [0.18]);
  // its quarterly releases: 'Ordinary shares –diluted ($)' under the EPS heading (6-K 0001213900-26-122400, Q3 2026: 0.14)
  assert.equal(concept('Net income/(loss) per share:', 'Ordinary shares – diluted ($)'), 'eps_diluted');
  assert.equal(concept('Weighted average number of shares outstanding:', 'Ordinary shares – diluted'), 'shares_diluted');
});

test('KLAR: dot leaders and note references after a label; a lone \'$\' between the figures of a text layer', () => {
  // 6-K 0001628280-26-074554 (exhibitno991klarnagroupp.htm), Q3 interim report, statement of profit or loss as a text layer:
  // 'Total revenue ...................................... 3, 7 1,009 903 3,063 2,427', 'Net profit (loss) ............ (65) (95) (55) (246)',
  // 'Whereof attributable to: Shareholders of Klarna Group plc ... (71) (95) (72) (247)', 'Diluted ...... 18 $ (0.19) $ (0.25) $ (0.19) $ (0.67)'
  assert.equal(concept('', 'Total revenue ...................................... 3, 7'), 'revenue');
  assert.equal(concept('', 'Net profit (loss) ...................................'), 'net_income');
  const html = '<p>Interim condensed consolidated statement of profit or loss (Unaudited) Three Months Ended Nine Months Ended USD millions, except per share amounts Note September 30, 2026 September 30, 2025 September 30, 2026 September 30, 2025 '
    + 'Transaction and service revenue ... 683 634 2,061 1,757 Total revenue ...................................... 3, 7 1,009 903 3,063 2,427 '
    + 'Net profit (loss) ................................... (65) (95) (55) (246) Whereof attributable to: Shareholders of Klarna Group plc ... (71) (95) (72) (247) Non-controlling interests .................. 6 — 17 1 '
    + 'Net profit (loss) per share attributable to shareholders of Klarna Group plc Basic ...................................................... 18 $ (0.19) $ (0.25) $ (0.19) $ (0.67) Diluted ................................................... 18 $ (0.19) $ (0.25) $ (0.19) $ (0.67) The accompanying notes</p>';
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(get(facts, 'revenue', 3, '2026-09-30'), [1009e6]);
  assert.deepEqual(get(facts, 'revenue', 9, '2025-09-30'), [2427e6]);
  assert.deepEqual(get(facts, 'net_income_parent', 3, '2026-09-30'), [-71e6]);
  assert.deepEqual(get(facts, 'eps_diluted', 9, '2026-09-30'), [-0.19]);
});

test('BP: \'Third quarter 2026\' and \'Nine months 2026\' column headers', () => {
  // 6-K 0001654954-26-009265 (a0767b.htm), group income statement: 'Third | Second | Third | Nine | Nine' / 'quarter | quarter | quarter |
  // months | months' / '$ million | 2026 | 2026 | 2025 | 2026 | 2025'; 'Profit (loss) for the period attributable to bp shareholders 4,696 3,911 1,161 12,449 3,477'
  assert.deepEqual(period('Third quarter 2026'), { months: 3, end: '2026-09-30', ccy: null });
  assert.deepEqual(period('Fourth quarter 2025'), { months: 3, end: '2025-12-31', ccy: null });
  assert.deepEqual(period('Nine months 2026'), { months: 9, end: '2026-09-30', ccy: null });
  assert.deepEqual(period('Second quarter 2026', 3), { months: 3, end: '2025-09-30', ccy: null }); // (a March year: its second quarter of fiscal 2026)
  const html = tbl('Financial statements Group income statement', [['', 'Third', 'Second', 'Third', 'Nine', 'Nine'], ['', 'quarter', 'quarter', 'quarter', 'months', 'months'],
    ['$ million', '2026', '2026', '2025', '2026', '2025'], ['Profit (loss) for the period attributable to bp shareholders', '4,696', '3,911', '1,161', '12,449', '3,477']]);
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(get(facts, 'net_income_parent', 3, '2026-06-30'), [3911e6]);
  assert.deepEqual(get(facts, 'net_income_parent', 9, '2025-09-30'), [3477e6]);
});

test('BP: EPS printed in cents per ordinary share is read in dollars; the per-ADS dollars stay per ADS', () => {
  // the same group income statement: 'Earnings per share (Note 7)' / 'Profit (loss) for the period attributable to bp shareholders' /
  // 'Per ordinary share (cents)' / 'Diluted 29.89 24.54 7.38 78.79 21.77' / 'Per ADS (dollars)' / 'Diluted 1.79 1.47 0.44 4.73 1.31'
  const html = tbl('Financial statements Group income statement', [['', 'Third', 'Second', 'Third', 'Nine', 'Nine'], ['', 'quarter', 'quarter', 'quarter', 'months', 'months'],
    ['$ million', '2026', '2026', '2025', '2026', '2025'], ['Earnings per share (Note 7)'], ['Profit (loss) for the period attributable to bp shareholders'],
    ['Per ordinary share (cents)'], ['Basic', '30.19', '24.77', '7.48', '79.81', '22.22'], ['Diluted', '29.89', '24.54', '7.38', '78.79', '21.77'],
    ['Per ADS (dollars)'], ['Basic', '1.81', '1.49', '0.45', '4.79', '1.33'], ['Diluted', '1.79', '1.47', '0.44', '4.73', '1.31']]);
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(get(facts, 'eps_diluted', 3, '2026-09-30'), [0.2989]);
  assert.deepEqual(get(facts, 'eps_diluted', 9, '2025-09-30'), [0.2177]);
  assert.deepEqual(get(facts, 'eps_diluted_ads', 3, '2026-09-30'), [1.79]);
});

test('DNN: a second header inside a table (the year before\'s quarters) heads the rows below it', () => {
  // 6-K 0001063259-26-000032 (a2026-09dmcmdafilingfinal.htm), 'SELECTED QUARTERLY FINANCIAL INFORMATION': '2026 | 2026 | 2026 | 2025' /
  // 'Q3 | Q2 | Q1 | Q4' / 'Total revenues $ 1,046 $ 720 $ 1,106 $ 1,222', then in the same table '2025 | 2025 | 2025 | 2024' / 'Q3 | Q2 | Q1 | Q4' /
  // 'Total revenues $ 1,045 $ 1,276 $ 1,375 $ 1,170' (thousands): its 2025 Q1 revenue was read as 2026's, the larger 'total' winning
  const html = tbl('MANAGEMENT’S DISCUSSION & ANALYSIS SELECTED QUARTERLY FINANCIAL INFORMATION', [['', '2026', '2026', '2026', '2025'], ['(in thousands, except for per share amounts)', 'Q3', 'Q2', 'Q1', 'Q4'],
    ['Total revenues', '1,046', '720', '1,106', '1,222'], ['Net (loss) earnings', '81,768', '25,563', '(114,879)', '(51,287)'],
    ['', '2025', '2025', '2025', '2024'], ['(in thousands, except for per share amounts)', 'Q3', 'Q2', 'Q1', 'Q4'],
    ['Total revenues', '1,045', '1,276', '1,375', '1,170'], ['Net (loss) earnings', '(134,965)', '12,498', '(43,534)', '(29,502)']]);
  const { facts } = extract(html, { ccy: 'CAD' });
  assert.deepEqual(get(facts, 'revenue', 3, '2026-03-31'), [1106e3]);
  assert.deepEqual(get(facts, 'revenue', 3, '2025-03-31'), [1375e3]);
  assert.deepEqual(get(facts, 'net_income', 3, '2024-12-31'), [-29502e3]);
});

test('TIMB: the parent company\'s own statement of profit or loss, printed before the consolidated one, gives no figures', () => {
  // 6-K 0001292814-26-005211 (timbitr3q26_6k.htm): 'TIM S.A. and TIM S.A. and SUBSIDIARIES / STATEMENT OF PROFIT OR LOSS' twice, headed
  // 'Parent Company' ('Net revenue 27 7,007,333 20,676,398 6,710,987 19,704,561') and then 'Consolidated' ('Net revenue 27 7,069,367 20,840,980')
  const head = (g) => [['TIM S.A. and TIM S.A. and SUBSIDIARIES'], ['STATEMENT OF PROFIT OR LOSS'], ['Periods ended September 30, 2026 and 2025'], ['(In thousands of reais, unless otherwise indicated)'], ['', '', g]];
  const html = tbl('See the accompanying notes. 3', [...head('Parent Company'), ['', 'Note', '3Q26', '09/2026', '3Q25', '09/2025'], ['Net revenue', '27', '7,007,333', '20,676,398', '6,710,987', '19,704,561']])
    + tbl('See the accompanying notes. 4', [...head('Consolidated'), ['', 'Notes', '3Q26', '09/2026'], ['Net revenue', '27', '7,069,367', '20,840,980']]);
  const { facts } = extract(html, { ccy: 'BRL' });
  assert.deepEqual(get(facts, 'revenue', 3, '2026-09-30'), [7069367e3]);
  assert.deepEqual(get(facts, 'revenue', 9, '2026-09-30'), [20840980e3]);
  assert.deepEqual(get(facts, 'revenue', 3, '2025-09-30'), []);
});

test('PAAS: the rows of a second header just above its years go with it (the duration over the years)', () => {
  // 6-K 0000771992-25-000033 (paasq12025newsreleaseex995.htm), 'CONSOLIDATED RESULTS': share counts under 'Three months ended March 31,
  // 2025 | Three months ended March 31, 2024', then in the same table 'Three months ended March 31,' / '2025 | 2024' / 'Cost of Sales (1)
  // $ 522.4 $ 530.4', 'Net cash generated from operating activities $ 174.8 $ 61.1' (millions)
  const html = tbl('(in millions of U.S. dollars, unless otherwise noted) CONSOLIDATED RESULTS', [['', 'Three months ended March 31, 2025', 'Three months ended March 31, 2024'],
    ['Weighted average shares during period', '362,408', '364,486'], ['', ['Three months ended March 31,', 2]], ['', '2025', '2024'], ['FINANCIAL', '', ''],
    ['Revenue', '773.2', '601.4'], ['Cost of Sales (1)', '522.4', '530.4'], ['Net cash generated from operating activities', '174.8', '61.1']]);
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(get(facts, 'cost_of_revenue', 3, '2024-03-31'), [530.4e6]);
  assert.deepEqual(get(facts, 'ocf', 3, '2025-03-31'), [174.8e6]);
});

test('PAAS: a block of \'ATTRIBUTABLE FINANCIAL\' figures (its share of a joint venture added) is not the statements\' revenue', () => {
  // 6-K 0000771992-26-000020 (paasq42025newsrelease.htm), 'CONSOLIDATED RESULTS': 'Three months ended December 31, | Year ended December 31,'
  // / '2025 | 2024 | 2025 | 2024', 'Revenue $ 1,179 $ 815 $ 3,619 $ 2,819', then 'ATTRIBUTABLE FINANCIAL (3)' / 'Revenue $ 1,309 $ 814 $ 3,776 $ 2,814'
  // (millions); its 20-F's 2025 revenue is 3,619
  const html = tbl('Unaudited tabular amounts are in millions of U.S. dollars. CONSOLIDATED RESULTS', [['', 'December 31, 2025', 'December 31, 2024', '', ''],
    ['Weighted average shares during period (thousands)', '381,479', '363,361', '', ''], ['', ['Three months ended December 31,', 2], ['Year ended December 31,', 2]],
    ['', '2025', '2024', '2025', '2024'], ['FINANCIAL', '', '', '', ''], ['Revenue', '1,179', '815', '3,619', '2,819'], ['Net earnings', '452', '108', '980', '113'],
    ['ATTRIBUTABLE FINANCIAL (3)', '', '', '', ''], ['Revenue', '1,309', '814', '3,776', '2,814']]);
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(get(facts, 'revenue', 12, '2025-12-31'), [3619e6]);
  assert.deepEqual(get(facts, 'revenue', 3, '2025-12-31'), [1179e6]);
  assert.equal(concept('ATTRIBUTABLE FINANCIAL (3)', 'Revenue'), null);
  assert.equal(concept('Net income attributable to:', 'Owners of the parent'), 'net_income_parent');
});
