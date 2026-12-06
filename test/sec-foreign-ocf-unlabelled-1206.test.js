// POST-HOC 2026-12-06 (the 6-K capex round's leftovers): two miners print their operating cash flow total as a row with no label, the
// last row of the operating section, right above the investing heading; it was not read, so they had capex but no free cash flow.
// Rows as filed (trimmed), from their 6-K statements of cash flows for the quarter to 30 September 2026, in thousands of US dollars.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extract } from '../scripts/sec/foreign.js';

const get = (facts, c, months, end) => facts.filter((f) => f.concept === c && f.months === months && f.end === end).map((f) => f.value);
const row = (label, ...v) => `<tr><td>${label}</td>${v.map((x) => `<td>${x}</td>`).join('')}</tr>`;
const head = '<tr><td></td><td>Three months ended September 30,</td><td></td><td>Nine months ended September 30,</td><td></td></tr><tr><td></td><td>2026</td><td>2025</td><td>2026</td><td>2025</td></tr>';
const table = (title, rows) => `<p>${title}</p><table>${head}${rows.join('')}</table>`;

test('EQX: the unlabelled total under "Operating activities", above "Investing activities", is the operating cash flow', () => {
  // Equinox Gold 6-K 0001756607-26-000013 (eqx-20260930financialstate.htm), condensed consolidated statements of cash flows
  const html = table('EQUINOX GOLD CORP. CONDENSED CONSOLIDATED INTERIM STATEMENTS OF CASH FLOWS (Expressed in thousands of United States dollars)', [
    row('Operating activities'),
    row('Net income for the period', '62,479', '75,617', '603,206', '23,983'),
    row('Adjustments for:'),
    row('Depreciation and depletion', '177,384', '184,368', '423,765', '377,563'),
    row('Operating cash flow before changes in non-cash working capital', '291,659', '319,885', '904,703', '519,140'),
    row('Changes in non-cash working capital', '(13,381)', '(79,064)', '(186,134)', '(90,945)'),
    row('', '278,278', '240,821', '718,569', '428,195'),
    row('Investing activities'),
    row('Expenditures on mineral properties, plant and equipment', '(230,118)', '(235,476)', '(619,753)', '(425,266)'),
  ]);
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(get(facts, 'ocf', 3, '2026-09-30'), [278278e3]);
  assert.deepEqual(get(facts, 'ocf', 9, '2025-09-30'), [428195e3]);
  assert.deepEqual(get(facts, 'capex', 3, '2026-09-30'), [-230118e3]);
});

test('ERO: the subtotal above more operating lines is not it; the last unlabelled row above the investing heading is', () => {
  // Ero Copper 6-K 0001628280-26-068971 (erocopper-fsx2026q3.htm), condensed consolidated interim statements of cash flows
  const html = table('ERO COPPER CORP. CONDENSED CONSOLIDATED INTERIM STATEMENTS OF CASH FLOWS (Amounts in thousands of US Dollars)', [
    row('Cash Flows from Operating Activities'),
    row('Net income for the period', '117,954', '36,513', '318,014', '188,168'),
    row('Adjustments for:'),
    row('Changes in non-cash working capital items', '3,261', '30,828', '(27,556)', '(1,447)'),
    row('', '188,761', '111,387', '431,353', '220,761'),
    row('Advances from customers', '—', '—', '—', '50,000'),
    row('Income taxes paid', '(7,039)', '(1,149)', '(21,154)', '(1,628)'),
    row('', '191,233', '110,313', '421,852', '266,009'),
    row('Cash Flows used in Investing Activities'),
    row('Additions to mineral properties, plant and equipment', '(66,775)', '(69,880)', '(203,080)', '(192,400)'),
  ]);
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(get(facts, 'ocf', 3, '2026-09-30'), [191233e3]);
  assert.deepEqual(get(facts, 'ocf', 9, '2026-09-30'), [421852e3]);
});

test('a labelled operating total wins; an unlabelled row elsewhere is not read', () => {
  const html = table('CONDENSED CONSOLIDATED STATEMENTS OF CASH FLOWS (In thousands)', [
    row('Operating activities'),
    row('Net income', '10', '20', '30', '40'),
    row('Net cash provided by operating activities', '100', '200', '300', '400'),
    row('', '1', '2', '3', '4'),
    row('Investing activities'),
    row('', '5', '6', '7', '8'),
    row('Financing activities'),
  ]);
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(get(facts, 'ocf', 3, '2026-09-30'), [100e3]);
});
