// POST-HOC 2026-12-07, seventh round (scripts/sec/foreign-statements.js header items 55-): the forms that kept companies off their SEC
// statements, each test built from the rows of a real filing as filed (trimmed), each failing on the code before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extract, period, concept } from '../scripts/sec/foreign.js';

const get = (facts, c, months, end) => facts.filter((f) => f.concept === c && f.months === months && f.end === end).map((f) => f.value);
const tr = (...cells) => `<tr>${cells.map((x) => `<td>${x}</td>`).join('')}</tr>`;

test('AU: a duration over a month and year with no day ("Quarter / ended / Sep / 2026", "Six months / ended / June / 2026")', () => {
  // AngloGold Ashanti's releases and interim report head their columns with the month alone: the month's last day is the end, and
  // the duration in words wins over the month (the nine and six months had none, the quarter no end under its 'Unaudited' row)
  assert.deepEqual(period('Quarter ended Sep 2026 Unaudited'), { months: 3, end: '2026-09-30', ccy: null });
  assert.deepEqual(period('Quarter ended Sep 2026'), { months: 3, end: '2026-09-30', ccy: null });
  assert.deepEqual(period('Nine months ended Sep 2026'), { months: 9, end: '2026-09-30', ccy: null });
  assert.deepEqual(period('Six months ended June 2026'), { months: 6, end: '2026-06-30', ccy: null });
  // unchanged: a month alone (a Brazilian telecom's 'March 2026' is its first quarter; 'September 2025' has no duration of its own)
  assert.equal(period('March 2026').months, 3);
  assert.equal(period('September 2025').months, null);
});

test('AU: the Group Income Statement of a quarterly release, read', () => {
  // 6-K 0001973832-26-000171 (agaq3sep2026earningsrelease.htm), 'Group Income Statement', page 17, rows as filed
  const html = '<p>Q3 2026 EARNINGS RELEASE AngloGold Ashanti plc 2026 | Quarter 3 Group Financial Results Income Statement</p><table>'
    + tr('Group Income Statement', 'Quarter', 'Quarter', 'Nine months', 'Nine months') + tr('', 'ended', 'ended', 'ended', 'ended')
    + tr('', 'Sep', 'Sep', 'Sep', 'Sep') + tr('', '2026', '2025', '2026', '2025')
    + tr('US Dollar millions, except as otherwise noted', 'Unaudited', 'Unaudited', 'Unaudited', 'Unaudited')
    + tr('Revenue from product sales', '2,619', '2,417', '8,959', '6,825')
    + tr('Cost of sales', '(1,316)', '(1,225)', '(4,010)', '(3,597)')
    + tr('Gross profit', '1,303', '1,192', '4,949', '3,228')
    + tr('Profit for the period', '927', '815', '3,581', '2,163')
    + tr('Attributable to:', '', '', '', '')
    + tr('Equity shareholders', '787', '669', '3,070', '1,781')
    + tr('Non-controlling interests', '140', '146', '511', '382')
    + tr('', '927', '815', '3,581', '2,163')
    + tr('Basic earnings per ordinary share (US cents) (2)', '154', '132', '603', '350')
    + tr('Diluted earnings per ordinary share (US cents) (3)', '154', '131', '601', '350')
    + '</table>';
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(get(facts, 'revenue', 3, '2026-09-30'), [2619e6]);
  assert.deepEqual(get(facts, 'revenue', 9, '2025-09-30'), [6825e6]);
  assert.deepEqual(get(facts, 'net_income_parent', 3, '2026-09-30'), [787e6]);
  assert.deepEqual(get(facts, 'net_income', 3, '2026-09-30'), [927e6]);
  assert.deepEqual(get(facts, 'eps_diluted', 3, '2026-09-30'), [1.54]);
  assert.deepEqual(get(facts, 'eps_diluted', 9, '2026-09-30'), [6.01]);
});

test('AU: the Obligor Group\'s figures are not the group\'s', () => {
  // 6-K 0001628280-25-037113 (au-20250630.htm): its key statistics print no profit line, so the summarised figures of the issuer and
  // guarantors of its notes (Regulation S-X 13-01), 'Loss for the period (95)', were read as the group's six months (profit 1,348)
  const html = '<p>2025 I Form 6-K Income statement information</p><table>'
    + tr('', 'Obligor Group (1)', '') + tr('', 'Six months', 'Year') + tr('', 'ended', 'ended') + tr('', 'Jun', 'Dec')
    + tr('US Dollar million', '2025', '2024')
    + tr('Net intergroup dividends, interest, royalties and fees with Non-Obligor Subsidiaries', '2', '12')
    + tr('Loss for the period', '(95)', '(194)') + '</table>';
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(get(facts, 'net_income', 6, '2025-06-30'), []);
  assert.deepEqual(get(facts, 'net_income', 12, '2024-12-31'), []);
});

test('AU: a plain weighted count is the basic one where the table prints its own diluted count', () => {
  // 6-K 0001973832-26-000123 (au-20260630.htm), note 6 'Headline earnings': the count rows follow 'Diluted headline earnings per
  // ordinary share', so the basic count was taken for the diluted one
  const html = '<p>June 2026 Interim Report AngloGold Ashanti plc 6 Headline earnings (1)</p><table>'
    + tr('', '', 'Six months', 'Six months') + tr('', '', 'ended', 'ended') + tr('', '', 'June', 'June') + tr('', '', '2026', '2025')
    + tr('US Dollar millions', '', 'Unaudited', 'Unaudited')
    + tr('Profit attributable to equity shareholders', '', '2,283', '1,112')
    + tr('Headline earnings per ordinary share (US cents) (2)', '', '451', '214')
    + tr('Diluted headline earnings per ordinary share (US cents) (3)', '', '450', '214')
    + tr('(2) Calculated on the weighted average number of ordinary shares.', '', '', '')
    + tr('Number of shares', '', '', '')
    + tr('Weighted average number of ordinary shares', '', '509,353,643', '507,010,181')
    + tr('Dilutive potential of share options', '', '1,093,134', '1,030,346')
    + tr('Dilutive weighted average number of ordinary shares', '', '510,446,777', '508,040,527') + '</table>';
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(get(facts, 'shares_diluted', 6, '2026-06-30'), [510446777]);
  assert.deepEqual(get(facts, 'shares_basic', 6, '2026-06-30'), [509353643]);
});

test('AU: "Capital expenditure on tangible and intangible assets" is PP&E and intangibles in one line', () => {
  // the same release's Group Statement of Cash Flows: '(497) (342) (1,412) (995)'
  assert.equal(concept('Cash flows from investing activities', 'Capital expenditure on tangible and intangible assets'), 'capex_all');
  assert.equal(concept('', 'Capital expenditure'), 'capex_other'); // (a bare MD&A line stays apart)
});
