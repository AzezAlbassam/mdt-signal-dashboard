// The foreign filers' reader, fourth round of POST-HOC fixes (2026-12-02), after an independent check of the third round's run
// against the filings: each test is built from lines quoted from the filings named (public companies' SEC filings).
import test from 'node:test';
import assert from 'node:assert/strict';
import { concept, extract, merge, unitCurrency } from '../scripts/sec/foreign.js';
import { balanceSheets, readBalance } from '../scripts/sec/foreign-shariah.js';
import { htmlExtracts, localFacts, otherCurrencyFilings, twoClass } from '../scripts/sec/foreign-statements.js';
import { buildStatements, epsAgrees, fixShareScale } from '../scripts/sec/statements.js';
import { parseFundamentals } from '../engine/fairvalue.js';

const td = (c) => (Array.isArray(c) ? `<td colspan="${c[1]}">${c[0]}</td>` : `<td>${c}</td>`);
const tbl = (pre, rows) => `<p>${pre}</p><table>${rows.map((r) => `<tr>${r.map(td).join('')}</tr>`).join('')}</table>`;
const fact = (o) => ({ accn: '0000000001-26-000001', filed: '2026-03-01', ...o });
const cfOf = (gaap, ifrs = {}) => ({ facts: { 'us-gaap': gaap, 'ifrs-full': ifrs } });
const fy = (cf, field, end) => { const s = buildStatements(cf, { intangibles: true }); return s.fin.series[field][s.fin.ends.indexOf(end)]?.value; };

test('GRAB: a cost printed in brackets is an expense: gross profit = revenue - cost, TTM margin 44.4%', () => {
  // 6-Ks 0001855612-26-000012 / -000078 / -000125 / -000150, 'Cost of revenue (509)', '(541)', '(562)', '(595)' against
  // revenue 906, 955, 997, 1,112 (USD millions)
  const q = [['2025-12-31', 906, '(509)'], ['2026-03-31', 955, '(541)'], ['2026-06-30', 997, '(562)'], ['2026-09-30', 1112, '(595)']];
  const html = tbl('($ in millions, unless otherwise stated)', [['', ...q.map(([e]) => `Three months ended ${new Date(e).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}`)],
    ['Revenue', ...q.map((x) => x[1])], ['Cost of revenue', ...q.map((x) => x[2])]]);
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(facts.filter((f) => f.concept === 'cost_of_revenue').map((f) => f.value), [-509e6, -541e6, -562e6, -595e6]); // (as printed)
  const ex = htmlExtracts(merge([{ doc: 'https://www.sec.gov/Archives/edgar/data/1855612/000185561226000150/x.htm', filed: '2026-11-10', facts }]));
  const cost = ex.flatMap((e) => e.facts).filter((f) => f.tag === 'CostOfRevenue').map((f) => f.val);
  assert.deepEqual(cost, [509e6, 541e6, 562e6, 595e6]);
  const rev = 906 + 955 + 997 + 1112, gp = rev - (509 + 541 + 562 + 595);
  assert.equal(+((100 * gp) / rev).toFixed(1), 44.4); // (was 155.6% with the brackets read as negative cost)
});

test('GRAB: ifrs-full:CostOfSales wins over a stray us-gaap CostOfRevenue in an IFRS annual report (FY2022 gross profit 77)', () => {
  // 20-F 0000950170-23-014551: us-gaap:CostOfRevenue 68,000,000 (its only US GAAP fact) beside ifrs-full:CostOfSales 1,356,000,000
  // and ifrs-full:Revenue 1,433,000,000 for 2022
  const accn = '0000950170-23-014551', y = { start: '2022-01-01', end: '2022-12-31', form: '20-F', accn, filed: '2023-04-26' };
  const filler = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`Other${i}`, { units: { USD: [{ ...y, val: i }] } }])); // (the rest of an IFRS filing)
  const cf = cfOf({ CostOfRevenue: { units: { USD: [{ ...y, val: 68e6 }] } } }, { CostOfSales: { units: { USD: [{ ...y, val: 1356e6 }] } }, Revenue: { units: { USD: [{ ...y, val: 1433e6 }] } }, ...filler });
  const local = localFacts(cf, 'USD');
  assert.deepEqual(local.facts['us-gaap'].CostOfRevenue.units.USD.map((x) => x.val), [1356e6]);
  assert.equal(fy(local, 'gross_profit', '2022-12-31'), 77e6); // (was 1,365)
});

// GRAB 6-K 0001855612-26-000150 (a2026q3-earningspressrelea.htm), 'Condensed consolidated statement of financial position', cut in two
// tables after 'Current liabilities'
const r2 = (l, a, b) => [[l, 3], [a, 3], [b, 2], ''];
const grab = tbl('Condensed consolidated statement of financial position', [
  [['', 3], ['September 30, 2026', 3], ['December 31, 2025', 3]], [['($ in millions, unless otherwise stated)', 3], ['$', 3], ['$', 3]], [['Non-current assets', 3], ['', 3], ['', 3]],
  r2('Property, plant, and equipment', '968', '831'), r2('Intangible assets and goodwill', '2,208', '1,057'), r2('Associates and joint venture', '57', '309'),
  r2('Deferred tax assets', '182', '85'), r2('Other investments', '1,793', '1,023'), r2('Loan receivables in the financial services segment', '822', '420'),
  r2('Deposits, prepayments and other assets', '233', '178'), r2('', '6,263', '3,903'), [['Current assets', 3], ['', 3], ['', 3]],
  r2('Inventories', '92', '87'), r2('Trade and other receivables', '244', '240'), r2('Loan receivables in the financial services segment', '1,712', '760'),
  r2('Deposits, prepayments and other assets', '239', '189'), r2('Other investments', '2,810', '3,371'), r2('Cash and cash equivalents', '2,848', '3,433'),
  r2('', '7,945', '8,080'), r2('Total assets', '14,208', '11,983'), [['Equity', 3], ['', 3], ['', 3]], r2('Share capital and share premium', '24,098', '23,861'),
  r2('Reserves', '174', '337'), r2('Accumulated losses', '(17,520)', '(17,470)'), r2('Equity attributable to owners of the Company', '6,752', '6,728'),
  r2('Non-controlling interests', '503', '29'), r2('Total equity', '7,255', '6,757'), [['Non-current liabilities', 3], ['', 3], ['', 3]],
  r2('Loans and borrowings', '452', '373'), r2('Provisions', '22', '22'), r2('Other liabilities', '684', '169'), r2('Deferred tax liabilities', '56', '35'),
  r2('', '1,214', '599'), [['Current liabilities', 3], ['', 3], ['', 3]]])
  + tbl('', [r2('Loans and borrowings', '1,618', '1,680'), r2('Provisions', '30', '25'), r2('Trade payables and other liabilities', '1,325', '1,256'),
    r2('Deposits from customers in the banking business', '2,703', '1,629'), r2('Current tax liabilities', '63', '37'), r2('', '5,739', '4,627'),
    r2('Total liabilities', '6,953', '5,226'), r2('Total equity and liabilities', '14,208', '11,983')]);

test('GRAB: a balance sheet continued in a second table; current investments only (debt 2,070, cash 5,658)', () => {
  const bs = balanceSheets(grab), q3 = readBalance(bs['2026-09-30']), q4 = readBalance(bs['2025-12-31']);
  assert.equal(q3.debt, 2070e6); // 452 non-current + 1,618 current (was 452)
  assert.equal(q4.debt, 2053e6); // 373 + 1,680 (was 373)
  assert.equal(q3.cash + q3.sti, 5658e6); // 2,848 + 2,810: not the non-current 1,793, not the deposits and prepayments (was 7,923)
  assert.equal(q4.cash + q4.sti, 6804e6); // 3,433 + 3,371 (was 8,194)
  assert.equal(bs['2026-09-30'].rows.find((x) => x.label === 'Other investments' && x.value === 1793e6).cur, false); // ('Non-current assets' heads the rows)
  assert.ok(Object.values(q3.checks).every((x) => x === 'ok'));
});

test('GRAB, DLO, ONON: purchases or additions of intangible assets are capex beside PP&E', () => {
  assert.equal(concept('', 'Purchase of intangible assets'), 'capex_intangible'); // GRAB Q3 2026 (22), ONON 9M 2026 (16.1)
  assert.equal(concept('', 'Additions of Intangible assets'), 'capex_intangible'); // DLO 9M 2026 (27,737)
  assert.equal(concept('', 'Purchase of tangible assets'), 'capex'); // ONON 9M 2026 (68.5)
  const q = { start: '2026-07-01', end: '2026-09-30', form: '10-Q' };
  const cf = cfOf({ PaymentsToAcquirePropertyPlantAndEquipment: { units: { USD: [fact({ ...q, val: 24e6 })] } }, PaymentsToAcquireIntangibleAssets: { units: { USD: [fact({ ...q, val: 22e6 })] } } });
  const capex = (o) => buildStatements(cf, o).fq.series.capex.at(-1).value;
  assert.equal(capex({ intangibles: true }), 46e6); // GRAB Q3 2026: 'Acquisition of property, plant and equipment' 24 + 'Purchase of intangible assets' 22
  assert.equal(capex({}), 46e6); // (POST-HOC 2026-12-06: the same rule for a US 10-K/10-Q filer, test/sec-capex-1206.test.js; it was 24)
  assert.equal(capex({ intangibles: false }), 24e6);
});

test('ONON: Class A-equivalent shares where Class B earns a tenth (FY2025 203.7 / 333.86M = 0.610, printed 0.61)', () => {
  // 6-K 0001858985-26-000010 (ex991pressreleasedatedmarc.htm), the reconciliation to adjusted EPS
  const recon = tbl('The table below provides a reconciliation between net income and adjusted net income, adjusted basic EPS and adjusted diluted EPS for the periods presented:', [
    ['', ['Fiscal year ended December 31,', 4]], ['(CHF in millions, except per share data)', '2025', '2025', '2024', '2024'], ['', 'Class A', 'Class B', 'Class A', 'Class B'],
    ['Net income', '182.7', '21.0', '216.3', '25.9'], ['Weighted number of outstanding shares(3)', '295,550,380', '339,541,070', '288,465,380', '345,437,500'],
    ['Weighted number of shares with dilutive effects(3)', '3,228,817', '11,251,482', '3,787,481', '12,822,456'],
    ['Weighted number of outstanding shares (diluted and undiluted)(3)', '298,779,197', '350,792,552', '292,252,861', '358,259,956']]);
  const x = extract(recon, { ccy: 'CHF' });
  assert.deepEqual(x.facts.filter((f) => f.concept === 'shares_diluted').map((f) => f.value), [298779197, 292252861]); // (Class A's columns only)
  assert.equal(x.classes.find((c) => c.cls === 'B' && c.concept === 'net_income' && c.end === '2025-12-31').value, 21e6);
  const docs = [{ doc: 'ex991.htm', filed: '2026-03-03', facts: x.facts, classes: x.classes }];
  const { merged, k } = twoClass(docs, merge(docs));
  assert.equal(k, 10);
  const sh = merged.find((f) => f.concept === 'shares_diluted' && f.end === '2025-12-31').value;
  assert.equal(Math.round(sh), Math.round(298779197 + 350792552 / 10));
  assert.equal(+(203.7e6 / sh).toFixed(3), 0.61); // its 'Diluted EPS Class A (CHF) 0.61'; on Class A alone 203.7 / 298.78 = 0.682 was refused
  assert.equal(+(242.3e6 / merged.find((f) => f.concept === 'shares_diluted' && f.end === '2024-12-31').value).toFixed(2), 0.74); // FY2024, printed 0.74
  assert.equal(twoClass([{ doc: 'x', classes: [] }], []).k, null); // (one class: nothing changes)
});

test('ONON: "Operating result", "Cash inflow from operating activities", a balance sheet with totals printed without "Total"', () => {
  // 6-K 0001858985-26-000025 (a26q3-ex991xpressrelease.htm): 'Operating result | 195.0', 'Cash inflow from operating activities | 413.3'
  assert.equal(concept('', 'Operating result'), 'operating_income');
  assert.equal(concept('', 'Cash inflow from operating activities'), 'ocf');
  assert.equal(concept('', 'Cash inflow / (outflow) from operating activities'), 'ocf'); // (its Q1 2026 6-K)
  const rows = [['Cash and cash equivalents', '1,339.0', '1,019.9'], ['Trade receivables', '432.8', '305.4'], ['Inventories', '495.7', '419.8'], ['Other current financial assets', '90.5', '59.2'],
    ['Other current operating assets', '173.5', '158.2'], ['Current assets', '2,531.5', '1,962.4'], ['Property, plant and equipment', '196.6', '148.8'], ['Right-of-use assets', '701.0', '494.1'],
    ['Intangible assets', '65.9', '54.2'], ['Deferred tax assets', '166.1', '175.9'], ['Non-current assets', '1,129.6', '873.0'], ['Assets', '3,661.1', '2,835.4'], ['Trade payables', '187.7', '154.8'],
    ['Current lease liabilities', '119.5', '81.2'], ['Other current financial liabilities', '47.4', '56.7'], ['Other current operating liabilities', '379.4', '355.4'], ['Current provisions', '10.8', '13.0'],
    ['Income tax liabilities', '68.6', '63.2'], ['Current liabilities', '813.4', '724.4'], ['Employee benefit obligations', '9.2', '5.5'], ['Non-current provisions', '27.6', '20.7'],
    ['Non-current lease liabilities', '613.1', '440.3'], ['Other non-current financial liabilities', '7.9', '2.8'], ['Deferred tax liabilities', '13.9', '9.3'], ['Non-current liabilities', '671.8', '478.6'],
    ['Share capital', '34.1', '34.1'], ['Treasury shares', '(26.5)', '(26.7)'], ['Capital reserves', '1,345.3', '1,289.0'], ['Other reserves', '69.3', '(46.6)'], ['Retained earnings', '753.7', '382.6'],
    ['Equity', '2,175.9', '1,632.4'], ['Equity and liabilities', '3,661.1', '2,835.4']];
  const b = readBalance(balanceSheets(tbl('Consolidated interim balance sheets (unaudited)', [['(CHF in millions)', '9/30/2026', '12/31/2025'], ...rows]))['2026-09-30']);
  assert.equal(b.cash, 1339e6);
  assert.equal(b.sti, 0); // ('Other current financial assets' are credit-card receivables and deposits, its 20-F note 4.2: no investment)
  assert.equal(Math.round(b.leases / 1e5), 7326); // 119.5 + 613.1
  assert.equal(b.debt, 0); // no borrowing row: its CHF 700 million credit facility undrawn (20-F 2025); 'other financial liabilities' are refund liabilities (note 4.3)
  assert.equal(Math.round(b.tl / 1e5), 14852); // equity and liabilities 3,661.1 - equity 2,175.9 = 813.4 + 671.8
});

test('DLO: figures a column off a "Notes" header; "Financial liabilities" its note 23 breaks into borrowings', () => {
  // 6-K 0001846832-26-000037 (dlo-20260930.htm), 'Statements of Financial Position', cells as filed: the note numbers sit under the first date
  const n = (l, note, a, b) => [[l, 3], [note, 3], [a, 3], b], t = (l, a, b) => [[l, 3], [a, 3], b];
  const bsHtml = tbl('Condensed Interim Statements of Financial Position As of September 30, 2026 and December 31, 2025 (All amounts in thousands of U.S. Dollars except share data or as otherwise indicated)', [
    [['Notes', 3], ['September 30, 2026', 3], ['December 31, 2025', 3]], [['ASSETS', 3]], [['Current assets', 3]],
    n('Cash and cash equivalents', '15', '1,033,887', '719,897'), n('Financial assets', '16', '80,100', '99,089'), n('Trade and other receivables', '17', '1,087,993', '572,024'),
    n('Derivative financial instruments', '22', '398', '140'), n('Other assets', '18', '19,826', '29,607'), t('Total current assets', '2,222,204', '1,420,757'), [['Non-current assets', 3]],
    n('Trade and other receivables', '17', '27,655', '25,982'), t('Deferred tax assets', '4,555', '7,666'), t('Property, plant and equipment', '3,641', '3,985'), t('Right-of-use assets', '3,175', '2,995'),
    n('Intangible assets', '19', '96,443', '73,965'), n('Goodwill', '27', '6,550', '—'), n('Other assets', '18', '6,086', '5,614'), t('Total non-current assets', '148,105', '120,207'),
    t('TOTAL ASSETS', '2,370,309', '1,540,964'), [['LIABILITIES', 3]], [['Current liabilities', 3]], n('Trade and other payables', '20', '1,580,615', '854,436'), t('Lease liabilities', '1,202', '1,076'),
    n('Tax liabilities', '21', '37,214', '21,500'), n('Derivative financial instruments', '22', '1,305', '1,567'), n('Financial liabilities', '23', '54,971', '86,898'), n('Provisions', '24', '839', '433'),
    t('Total current liabilities', '1,676,146', '965,910'), [['Non-current liabilities', 3]], n('Financial liabilities', '23', '108,489', '—'), t('Deferred tax liabilities', '5,892', '3,316'),
    t('Lease liabilities', '2,607', '2,309'), t('Total non-current liabilities', '116,988', '5,625'), t('TOTAL LIABILITIES', '1,793,134', '971,535'), [['EQUITY', 3]],
    t('Total equity attributable to owners of the Group', '576,711', '569,261'), t('Non-controlling interest', '464', '168'), t('TOTAL EQUITY', '577,175', '569,429'),
    t('TOTAL EQUITY AND LIABILITIES', '2,370,309', '1,540,964')]);
  const note = tbl('23. Financial liabilities The financial liabilities breakdown is as follows:', [[['September 30, 2026', 3], ['December 31, 2025', 3]],
    [['Borrowings (i)', 3], ['13,149', 2], '86,713'], [['Bank overdraft (ii)', 3], ['469', 2], '185'], [['Credit facility (iii)', 3], ['41,353', 2], '—'], [['Total current', 3], ['54,971', 2], '86,898'],
    [['Credit facility (iii)', 3], ['108,489', 2], '—'], [['Total non current', 3], ['108,489', 2], '—'], [['Total Financial liabilities (iii)', 3], ['163,460', 2], '86,898']]);
  const bs = balanceSheets(bsHtml + '<p>Notes to the statements.</p>' + note), q3 = readBalance(bs['2026-09-30']), q4 = readBalance(bs['2025-12-31']);
  assert.equal(q3.cash + q3.sti, 1113987e3); // 1,033,887 + 80,100 (was 31,000 dollars: the note numbers 15 and 16)
  assert.equal(q4.cash + q4.sti, 818986e3); // 719,897 + 99,089
  assert.equal(q3.debt, 163460e3); // 54,971 + 108,489 (was 0)
  assert.equal(q4.debt, 86898e3);
  assert.ok(Object.values(q3.checks).every((x) => x === 'ok'));
  assert.equal(readBalance(balanceSheets(bsHtml)['2026-09-30']).debt, 0); // (without the note, 'Financial liabilities' are not known to be borrowings)
});

test('DLO: D&A from the cash flow statement\'s amortisation and depreciation lines; intangible additions in capex', () => {
  // 6-K 0001846832-26-000037 (ex_991-dlocalxearningsxres.htm), 'Condensed Statements of Cash flows ... (All amounts in thousands of U.S. dollars)'
  const html = tbl('Condensed Statements of Cash flows for the three-month and nine-month periods ended September 30, 2026 and 2025 (All amounts in thousands of U.S. dollars)', [
    ['', ['Three months ended on September 30', 2], ['Nine months ended on September 30', 2]], ['', '2026', '2025', '2026', '2025'], ['Cash flows from operating activities', '', '', '', ''],
    ['Profit before income tax', '80,071', '61,178', '201,604', '164,103'], ['Amortization of Intangible assets', '7,257', '5,540', '21,647', '15,179'],
    ['Depreciation and disposals of PP&amp;E and right-of-use assets', '1,042', '1,244', '2,303', '2,432'], ['Acquisitions of Property, plant and equipment', '(219)', '(220)', '(980)', '(1,680)'],
    ['Additions of Intangible assets', '(8,849)', '(9,129)', '(27,737)', '(23,615)']]);
  const { facts } = extract(html, { ccy: 'USD' }), at = (c, m, e) => facts.find((f) => f.concept === c && f.months === m && f.end === e)?.value;
  assert.equal(at('da', 3, '2026-09-30'), 8299e3); // 7,257 + 1,042
  assert.equal(at('da', 9, '2026-09-30'), 23950e3); // 21,647 + 2,303
  const ex = htmlExtracts(merge([{ doc: 'https://www.sec.gov/Archives/edgar/data/1846832/000184683226000037/ex_991.htm', filed: '2026-11-12', facts }]));
  assert.equal(ex[0].facts.find((f) => f.tag === 'PaymentsToAcquireIntangibleAssets' && f.end === '2026-09-30' && f.start === '2026-07-01').val, 8849e3);
  // a document that prints a D&A line keeps it: its parts are not added again
  const both = tbl('(in thousands of U.S. dollars)', [['', 'Three months ended September 30, 2026'], ['Depreciation and amortization', '8,299'], ['Amortization of intangible assets', '7,257']]);
  assert.deepEqual(extract(both, { ccy: 'USD' }).facts.filter((f) => f.concept === 'da').map((f) => f.value), [8299e3]);
});

test('JKS: a diluted numerator tagged in thousands; a share count where net income / EPS gives none', () => {
  // 20-F 0001410578-23-000828 (company facts): FY2020 diluted EPS -1.36, its diluted numerator tagged -232,367 (RMB thousands),
  // weighted diluted shares 171,438,853; net income attributable to the company +230,385,000
  const p = { series: { eps: [{ value: -1.36, start: '2020-01-01', end: '2020-12-31', tag: 'EarningsPerShareDiluted' }], net_income_common: [{ value: -232367 }], diluted_shares: [{ value: 171438853 }] } };
  const e = epsAgrees(p).series.eps[0];
  assert.equal(e.value, -1.36); // (was refused: '-232367 / 171438853 = -0.00 ... a tag error')
  assert.equal(+e.unrounded.toFixed(4), -1.3554);
  // the history's share count (engine/fairvalue.js): net income +230.4M against EPS -1.36 gives none, so the filed count (in ADSs: / 4)
  const f = parseFundamentals({ labels: ['2020'], series: { revenue: [{ value: 5e9 }], net_income: [{ value: 230385000 }], eps: [{ value: -5.44 }], diluted_shares: [{ value: 42859713 }] } });
  assert.equal(f[0].shares, 42859713);
  const tv = parseFundamentals({ labels: ['2020'], series: { revenue: [{ value: 5e9 }], net_income: [{ value: 230385000 }], eps: [{ value: -5.44 }] } });
  assert.equal(tv[0].shares, null); // (TradingView's saves carry no count: unchanged)
  const noEps = parseFundamentals({ labels: ['2020'], series: { revenue: [{ value: 5e9 }], net_income: [{ value: 230385000 }], eps: [{ value: null }], diluted_shares: [{ value: 42859713 }] } });
  assert.equal(noEps[0].shares, null); // (an EPS left empty: its count is not taken)
});

test('SGML: a change of presentation currency, CAD to USD: nothing paired across the two (Q4 2024 net income -8,542 thousand USD)', () => {
  // its 2024 6-Ks: '(Expressed in thousands of Canadian dollars ...)'; its 2025-2026 ones '(Expressed in thousands of United States dollars ...)'
  assert.equal(unitCurrency('(Expressed in thousands of Canadian dollars) '.repeat(5)), 'CAD');
  assert.equal(unitCurrency('(Expressed in thousands of United States dollars, unless otherwise stated) '.repeat(5) + 'CAD$1.00 was equivalent to R$3.6442'), 'USD');
  // 40-F 0001171843-25-001837 (FY2024): its R3 header 'Dec. 31, 2024 CAD ($)'; 'Net loss for the year (69,981)' tagged under both CAD and USD
  const cad = '0001171843-25-001837', usd = '0001292814-26-001908';
  const y = (accn, filed, start, end, val, form = '40-F') => ({ accn, filed, start, end, val, form });
  const filler = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`Other${i}`, { units: { CAD: [y(cad, '2025-03-31', '2024-01-01', '2024-12-31', i)] } }]));
  const cf = cfOf({}, { ...filler, ProfitLoss: { units: {
    CAD: [y(cad, '2025-03-31', '2024-01-01', '2024-12-31', -69981e3)],
    USD: [y(cad, '2025-03-31', '2024-01-01', '2024-12-31', -69981e3), y(usd, '2026-03-31', '2024-01-01', '2024-12-31', -51396e3), y(usd, '2026-03-31', '2025-01-01', '2025-12-31', -50185e3),
      // the Q3 2025 6-K 0001292814-25-003982: 'Net loss for the period ... (42,854)' for the nine months of 2024, as restated in USD
      y('0001292814-25-003982', '2025-11-14', '2024-01-01', '2024-09-30', -42854e3, '6-K'), y('0001292814-25-003982', '2025-11-14', '2025-01-01', '2025-09-30', -25706e3, '6-K')] } } });
  const pages = {
    [`https://www.sec.gov/Archives/edgar/data/1848309/${cad.replace(/-/g, '')}/FilingSummary.xml`]: '<Report><ShortName>Consolidated Statements of Loss</ShortName><HtmlFileName>R3.htm</HtmlFileName></Report>',
    [`https://www.sec.gov/Archives/edgar/data/1848309/${cad.replace(/-/g, '')}/R3.htm`]: '<table><tr><th>Consolidated Statements of Loss</th><th>12 Months Ended</th></tr><tr><th>Dec. 31, 2024 CAD ($) $ / shares shares</th><th>Dec. 31, 2024 USD ($) shares</th></tr></table>',
  };
  const skip = otherCurrencyFilings('0001848309', cf, 'USD', (u) => pages[u] ?? null);
  assert.deepEqual([...skip.keys()], [cad]);
  assert.match(skip.get(cad), /in CAD \(its statement's header, and/);
  const local = localFacts(cf, 'USD', skip);
  const s = buildStatements(local, {});
  assert.equal(s.fq.series.net_income[s.fq.ends.indexOf('2024-12-31')].value, -8542e3); // -51,396 - -42,854 (was -27,127: CAD -69,981 less USD -42,854)
  assert.equal(s.fin.series.net_income[s.fin.ends.indexOf('2024-12-31')].value, -51396e3);
});

test('SGML: a quarter\'s share count printed in thousands beside its other quarters in units is put back', () => {
  // 6-K 0001171843-25-001824 (exh_991.htm): 'Weighted avg diluted shares outstanding | 111,124' (thousands) for Q4 2024; its Q3 2024 and
  // Q1 2025 statements print 110,821,505 and 111,271,321 with EPS (0.23) and 0.04
  const m = (c, end, value, extra = {}) => ({ concept: c, months: 3, end, value, scale: 1, raw: String(value), doc: 'https://www.sec.gov/Archives/edgar/data/1848309/000117184325001824/exh_991.htm', filed: '2025-03-31', label: c, header: end, table: 1, disagree: [], ...extra });
  const merged = [m('shares_diluted', '2024-09-30', 110821505), m('eps_diluted', '2024-09-30', -0.23), m('net_income', '2024-09-30', -25098e3),
    m('shares_diluted', '2025-03-31', 111271321), m('eps_diluted', '2025-03-31', 0.04), m('net_income', '2025-03-31', 4728e3),
    m('shares_diluted', '2024-06-30', 110528083), m('eps_diluted', '2024-06-30', -0.1), m('net_income', '2024-06-30', -10848e3),
    m('shares_diluted', '2024-12-31', 111124)];
  const got = htmlExtracts(merged).flatMap((e) => e.facts).find((f) => f.tag === 'WeightedAverageNumberOfDilutedSharesOutstanding' && f.end === '2024-12-31');
  assert.equal(got.val, 111124e3);
});

test('PBR and VALE: ifrs-full:BasicAndDilutedEarningsLossPerShare; WeightedAverageShares as the diluted count where nothing dilutes', () => {
  // PBR 20-F 0001193125-19-093231: BasicAndDilutedEarningsLossPerShare 0.55 for 2018 (per share; an ADS is two)
  const pbr = localFacts(cfOf({}, { BasicAndDilutedEarningsLossPerShare: { units: { 'USD/shares': [fact({ start: '2018-01-01', end: '2018-12-31', val: 0.55, form: '20-F' })] } } }), 'USD');
  assert.equal(pbr.facts['us-gaap'].EarningsPerShareBasicAndDiluted.units['USD/shares'][0].val, 0.55);
  // VALE: 'Basic and diluted earnings per share' (its 20-F note 6); ifrs-full:WeightedAverageShares 4,268,775 (thousands) for 2025 in its
  // 20-F 0001292814-26-001844; its 6-K/A 0001292814-25-003232 tags basic = diluted EPS 0.5 on 4,268,779 for Q2 2025
  const a = '0001292814-25-003232', f = '0001292814-26-001844';
  const vale = cfOf({ NetIncomeLoss: { units: { USD: [fact({ accn: a, start: '2025-04-01', end: '2025-06-30', val: 2134e6, form: '6-K/A' }), fact({ accn: f, start: '2025-01-01', end: '2025-12-31', val: 2352e6, form: '20-F' })] } } }, {
    WeightedAverageShares: { units: { shares: [fact({ accn: a, start: '2025-04-01', end: '2025-06-30', val: 4268779, form: '6-K/A' }), fact({ accn: f, start: '2025-01-01', end: '2025-12-31', val: 4268775, form: '20-F' })] } },
    BasicEarningsLossPerShare: { units: { 'USD/shares': [fact({ accn: a, start: '2025-04-01', end: '2025-06-30', val: 0.5, form: '6-K/A' })] } },
    DilutedEarningsLossPerShare: { units: { 'USD/shares': [fact({ accn: a, start: '2025-04-01', end: '2025-06-30', val: 0.5, form: '6-K/A' })] } } });
  const g = localFacts(vale, 'USD');
  assert.deepEqual(g.facts['us-gaap'].WeightedAverageNumberOfShareOutstandingBasicAndDiluted.units.shares.map((x) => x.val), [4268779, 4268775]);
  // and the 20-F's count, with no EPS of its own to check, takes the x1,000 its 6-K/A's net income / EPS gives
  const { cf: fixed } = fixShareScale(g);
  assert.deepEqual(fixed.facts['us-gaap'].WeightedAverageNumberOfShareOutstandingBasicAndDiluted.units.shares.map((x) => x.val), [4268779e3, 4268775e3]);
  assert.equal(+fy(g, 'eps', '2025-12-31').toFixed(2), 0.55); // 2,352 / 4,268.8 million
});
