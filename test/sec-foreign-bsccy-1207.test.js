// POST-HOC 2026-12-07 (plan N3): the currency a balance sheet states is read from its header and the text before it. An
// amount in a currency in that text ('redeem €2.5 billion of hybrid bonds', '£32 million ($42 million)') and an inline-XBRL
// unit declaration ('iso4217:CAD iso4217:EUR') say nothing of the table's currency (dollar balance sheets read as euros
// or pounds, a Canadian-dollar one as euros).
import test from 'node:test';
import assert from 'node:assert/strict';
import { balanceSheets } from '../scripts/sec/foreign-shariah.js';

const bs = (pre, hdr = '') => `<p>${pre}</p><table><tr><td>${hdr}</td><td>September 30, 2026</td><td>December 31, 2025</td></tr>
<tr><td>Cash and cash equivalents</td><td>100</td><td>90</td></tr><tr><td>Total assets</td><td>1,000</td><td>900</td></tr>
<tr><td>Borrowings</td><td>200</td><td>150</td></tr><tr><td>Total liabilities</td><td>400</td><td>350</td></tr>
<tr><td>Total equity</td><td>600</td><td>550</td></tr><tr><td>Total liabilities and equity</td><td>1,000</td><td>900</td></tr></table>`;
const ccy = (h) => balanceSheets(h)['2026-09-30']?.ccy ?? null;

test('an amount in a currency before the table is not the table\'s currency', () => {
  assert.equal(ccy(bs('A finance subsidiary redeemed €2.5 billion of hybrid bonds. Group balance sheet', '$ million')), null);
  assert.equal(ccy(bs('consideration of £30 million ($40 million). Summary of assets held for sale', '(MILLIONS)')), null);
});

test('an inline-XBRL unit declaration is not the table\'s currency; the stated one is', () => {
  assert.equal(ccy(bs('iso4217:CAD iso4217:EUR Condensed Consolidated Interim Statements of Financial Position (Expressed in Canadian Dollars)')), 'CAD');
});

test('a currency stated as the unit still counts', () => {
  assert.equal(ccy(bs('Consolidated balance sheet (in millions of euros)')), 'EUR');
  assert.equal(ccy(bs('Balance sheet', '€ million')), 'EUR');
  assert.equal(ccy(bs('Statement of financial position (£m)')), 'GBP');
});
