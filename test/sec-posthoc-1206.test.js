// POST-HOC 2026-12-06: five faults the site build of 6 December found in the SEC statement readers. Synthetic filings
// modelled on the filings' quoted lines (public SEC filings):
//   1. a solar maker's results 6-K (0001104659-24-034200, exhibit 99.1): its "Recurrent Energy Segment Financial Results"
//      table, "Net revenues | 53,750 | 63,806 | 73,650 | 497,653 | 821,525", printed before the company's own figures,
//      "Total net revenues | $ | 1,702,037 | $ | 1,846,285 | $ | 1,971,596"; and (0001104659-26-031701) a "Select Financial
//      Data" table by segment, "Net revenues | $ | 5,612,124 | $ | 403,620 | $ | (420,637) | $ | 5,595,107" under
//      "Manufacturing | Recurrent Energy | Elimination and unallocated items | Total": a segment's figure was read as the
//      company's (the segment table came first; in the second, a segment column larger than the total won).
//   2. an Up-C company's 10-Qs of 2023-2024 (0001697500-24-000031, -000042) tag "Current portion of payables related to Tax
//      Receivable Agreement | 2,684" as us-gaap:NotesPayableCurrent and "Payables related to Tax Receivable Agreement" as
//      us-gaap:LongTermNotesPayable: counted as borrowings. A Tax Receivable Agreement payable is not borrowing.
//   3. a medical-device maker's 10-Q for September 2026 (0001213900-26-119647): "Convertible and promissory notes payable
//      to related parties | 3,743 | 4,560" (ext:ConvertibleAndPromissoryNotesPayable) and "Convertible loans payable at
//      fair value | 7,877" (ext:LoansPayableRelatedPartyAtFairValue, non-current) were never borrowings: their label and
//      name say "related parties" (who lent) and "at fair value" (how carried), not what the line is.
//   4. a flash-memory maker's 8-K of 19 November 2026 (0001628280-26-075127, item 5.03): "to effect the previously
//      announced 8-for-1 forward stock split"; no 10-Q on the new basis yet, so no pair of filings dated the split.
//   5. a utility's 10-Qs of June and September 2026 (0000753308-26-000060, -000081), missing from its company facts: their
//      diluted weighted shares were not kept in the filing's extract (only calculation lines and per-share figures were).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extract } from '../scripts/sec/foreign.js';
import { parseInstance, parseCalc, candidates, mapCandidates, DEBT_LINES } from '../scripts/sec/xbrl.js';
import { loadOne, splitEightKs } from '../scripts/sec/load-statements.js';
import { buildStatements, announcedSplit } from '../scripts/sec/statements.js';
import { balanceAt } from '../scripts/site/debt.js';

const td = (c) => `<td>${c}</td>`;
const tbl = (pre, rows) => `<p>${pre}</p><table>${rows.map((r) => `<tr>${r.map(td).join('')}</tr>`).join('')}</table>`;

test('1. a segment\'s results table and a segment\'s column are never the company\'s revenue', () => {
  const hdr = ['', 'Three Months Ended December 31, 2023', 'Three Months Ended September 30, 2023', 'Three Months Ended December 31, 2022', 'Twelve Months Ended December 31, 2023'];
  const html = [
    tbl('Operating Results The following table presents select unaudited results of operations data of the Recurrent Energy segment for the periods indicated.', [
      ['Recurrent Energy Segment Financial Results (In Thousands of U.S. Dollars, Except Percentages)'], hdr,
      ['Net revenues', '53,750', '63,806', '73,650', '497,653'], ['Gross profit', '21,755', '17,699', '15,964', '204,727']]),
    tbl('The following tables provide unaudited select financial data for the Company\'s Manufacturing and Recurrent Energy businesses.', [
      ['Select Financial Data – Manufacturing and Recurrent Energy'], ['Twelve Months Ended December 31, 2023 (In Thousands of U.S. Dollars)'],
      ['', 'Manufacturing', 'Recurrent Energy', 'Elimination and unallocated items', 'Total'],
      ['Net revenues', '7,700,000', '497,653', '(584,027)', '7,613,626'], ['Gross profit', '1,100,000', '204,727', '(20,000)', '1,284,727']]),
    tbl('A Solar Maker Inc. Unaudited Condensed Consolidated Statements of Operations (In Thousands of U.S. Dollars, Except Share and Per Share Data)', [
      hdr, ['Net revenues', '1,702,037', '1,846,285', '1,971,596', '7,613,626'], ['Gross profit', '213,404', '290,000', '350,000', '1,284,727']]),
  ].join('\n');
  const { facts } = extract(html, { ccy: 'USD' }), rev = (m, e) => facts.find((f) => f.concept === 'revenue' && f.months === m && f.end === e)?.value;
  assert.equal(rev(3, '2023-12-31'), 1702037e3);                                    // 53,750 before (the segment's)
  assert.equal(rev(3, '2022-12-31'), 1971596e3);                                    // 73,650 before
  assert.equal(rev(12, '2023-12-31'), 7613626e3);                                   // the Total column, not Manufacturing's 7,700,000
  assert.equal(facts.find((f) => f.concept === 'gross_profit' && f.months === 12)?.value, 1284727e3);
  // not a segment: dated columns beside a total (a gold miner's summarized quarterly data), a segment named in passing above a
  // group table (a ride-hailing company's EBITDA bridge, under '... positions in the Financial Services segment.')
  const q = tbl('A GOLD MINER SUMMARIZED QUARTERLY DATA (thousands of United States dollars, except where noted)', [['', 'Three Months Ended'],
    ['', 'March 31,', 'June 30,', 'September 30,', 'December 31,', 'Total'], ['', '2025', '2025', '2025', '2025', '2025'], ['Net income for the period', '814,731', '1,068,711', '1,054,958', '1,523,061', '4,461,461']]);
  assert.equal(extract(q, { ccy: 'USD' }).facts.filter((f) => f.concept === 'net_income' && f.months === 3).length, 4);
  const g = tbl('Loans and advances reflect positions in the Financial Services segment. ● Net cash liquidity includes gross cash liquidity less loans and borrowings.', [
    ['($ in millions, unless otherwise stated)', 'Three months ended September 30, 2026', 'Three months ended September 30, 2025'], ['Depreciation and amortization', '66', '46']]);
  assert.equal(extract(g.replace('positions in the Financial Services segment', 'positions'), { ccy: 'USD' }).facts.find((f) => f.concept === 'da' && f.end === '2026-09-30')?.value, 66e6);
  assert.equal(extract(g, { ccy: 'USD' }).facts.find((f) => f.concept === 'da' && f.end === '2026-09-30')?.value, 66e6);
});

const ctx = (id, date) => `<context id="${id}"><entity/><period><instant>${date}</instant></period></context>`;
const dur = (id, s, e) => `<context id="${id}"><entity/><period><startDate>${s}</startDate><endDate>${e}</endDate></period></context>`;
const fact = (el, c, v, u = 'usd') => `<${el} contextRef="${c}" unitRef="${u}">${v}</${el}>`;
const xbrl = (...parts) => `<xbrl><unit id="usd"><measure>iso4217:USD</measure></unit><unit id="sh"><measure>xbrli:shares</measure></unit><unit id="usdps"><divide><unitNumerator><measure>iso4217:USD</measure></unitNumerator><unitDenominator><measure>xbrli:shares</measure></unitDenominator></divide></unit>${parts.join('\n')}</xbrl>`;
const calc = (role, arcs) => `<link:calculationLink xlink:role="http://x/role/${role}">${[...new Set(arcs.flat())].map((e) => `<link:loc xlink:label="${e}" xlink:href="s.xsd#${e.replace(':', '_')}"/>`).join('')}${arcs.map(([f, t]) => `<link:calculationArc xlink:from="${f}" xlink:to="${t}" weight="1"/>`).join('')}</link:calculationLink>`;

test('3. notes and loans payable to related parties, carried at fair value, are borrowings; amounts due to related parties are not', () => {
  const L = 'us-gaap:Liabilities', LC = 'us-gaap:LiabilitiesCurrent';
  const cur = ['us-gaap:ConvertibleDebtCurrent', 'ext:ConvertibleAndPromissoryNotesPayable', 'ext:DueToRelatedPartiesCurrent', 'ext:AccountsPayableRelatedParties'], non = ['ext:LoansPayableRelatedPartyAtFairValue'];
  const inst = parseInstance(xbrl(ctx('s', '2025-12-31'), fact(L, 's', 30433000), fact(LC, 's', 22258000), fact(cur[0], 's', 42000), fact(cur[1], 's', 4560000),
    fact(cur[2], 's', 100000), fact(cur[3], 's', 200000), fact(non[0], 's', 7877000)));
  const arcs = parseCalc(calc('ConsolidatedBalanceSheets', [[L, LC], ...cur.map((x) => [LC, x]), ...non.map((x) => [L, x])]));
  const labels = new Map([[L, ['Total liabilities']], [LC, ['Total current liabilities']], [cur[0], ['Convertible senior notes and loans payable at fair value']],
    [cur[1], ['Convertible and promissory notes payable to related parties', 'Convertible And Promissory Notes Payable']], [cur[2], ['Due to related parties']],
    [cur[3], ['Accounts payable - related parties']], [non[0], ['Convertible loans payable at fair value', 'Loans Payable Related Party At Fair Value', 'Beginning balance', 'Ending balance']]]);
  const x = mapCandidates(candidates(inst, arcs, labels, { accn: '0001213900-26-119647', form: '10-Q', filed: '2026-11-14' }), new Set(), null, new Set([...DEBT_LINES].map((t) => `us-gaap:${t}`)));
  const at = (tag) => x.facts.filter((f) => f.tag === tag && f.end === '2025-12-31' && !f.start);
  assert.equal(at('DebtCurrent').reduce((a, f) => a + f.val, 0), 42000 + 4560000);   // 42,000 before: the related-party notes left out
  assert.equal(at('LongTermDebtNoncurrent')[0]?.val, 7877000);                       // nothing before
  assert.ok(!x.maps.some((m) => /DueToRelated|AccountsPayable/.test(m.element)));
});

test('5. a filing read whole keeps its diluted weighted shares', () => {
  const inst = parseInstance(xbrl(dur('q', '2026-07-01', '2026-09-30'), fact('us-gaap:NetIncomeLoss', 'q', 4775e6), fact('us-gaap:EarningsPerShareDiluted', 'q', 2.28, 'usdps'),
    fact('us-gaap:WeightedAverageNumberOfDilutedSharesOutstanding', 'q', 2094e6, 'sh'), fact('us-gaap:WeightedAverageNumberOfSharesOutstandingBasic', 'q', 2086e6, 'sh')));
  const c = candidates(inst, parseCalc(calc('ConsolidatedStatementsOfIncome', [['us-gaap:ProfitLoss', 'us-gaap:NetIncomeLoss']])), new Map(), { accn: '0000753308-26-000081', form: '10-Q', filed: '2026-10-30' });
  assert.equal(c.facts.find((f) => f.el === 'us-gaap:WeightedAverageNumberOfDilutedSharesOutstanding')?.val, 2094e6);   // dropped before
  assert.ok(c.v >= 6);
});

test('2. payables under a Tax Receivable Agreement tagged as notes payable are not borrowings', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tra-')), cik = '0000000002';
  try {
    const K = '0000000002-25-000013', Q = '0000000002-24-000031';
    const row = (accn, end, val, o = {}) => ({ end, val, accn, fy: +end.slice(0, 4), fp: o.fp ?? 'Q1', form: o.form ?? '10-Q', filed: o.filed ?? '2024-04-26', ...(o.start ? { start: o.start } : {}) });
    const cfo = [2022, 2023, 2024].map((y) => row(K, `${y}-12-31`, 90e6, { start: `${y}-01-01`, form: '10-K', fp: 'FY', filed: '2025-03-01' }));
    const cf = { cik: 2, entityName: 'Test Up-C', facts: { 'us-gaap': {
      NetIncomeLoss: { units: { USD: [row(Q, '2024-03-31', 5e6, { start: '2024-01-01' })] } },
      NotesPayableCurrent: { units: { USD: [row(Q, '2024-03-31', 2684e3)] } }, LongTermNotesPayable: { units: { USD: [row(Q, '2024-03-31', 68846e3)] } },
      LongTermDebtNoncurrent: { units: { USD: [row(K, '2024-12-31', 307605e3, { form: '10-K', fp: 'FY', filed: '2025-03-01' })] } },
      Assets: { units: { USD: [row(Q, '2024-03-31', 500e6), row(K, '2024-12-31', 900e6, { form: '10-K', fp: 'FY', filed: '2025-03-01' })] } },
      NetCashProvidedByUsedInOperatingActivities: { units: { USD: cfo } } } } };
    const sub = { cik, name: 'Test Up-C', filings: { recent: { form: ['10-K', '10-Q'], accessionNumber: [K, Q], filingDate: ['2025-03-01', '2024-04-26'], reportDate: ['2024-12-31', '2024-03-31'], isXBRL: [1, 1], primaryDocument: ['k.htm', 'q.htm'] } } };
    const x = (accn, form, report, labels) => writeFileSync(join(dir, `xbrlx_2_${accn.replace(/-/g, '')}.json`), JSON.stringify({ v: 6, accn, form, filed: '2025-03-01', report, fy: 2024, fp: 'FY', labels, arcs: [], facts: [] }));
    x(K, '10-K', '2024-12-31', { 'ext:LiabilityRelatedToTaxReceivableAgreementCurrent': ['Payables related to Tax Receivable Agreement, current portion'] });
    x(Q, '10-Q', '2024-03-31', { 'us-gaap:NotesPayableCurrent': ['Current portion of payables related to Tax Receivable Agreement', 'Notes Payable, Current'],
      'us-gaap:LongTermNotesPayable': ['Notes Payable, Noncurrent', 'Payables related to Tax Receivable Agreement'] });
    const get = (url) => (/submissions/.test(url) ? sub : /companyfacts/.test(url) ? cf : null);
    const { s } = loadOne('TST', cik, get, 0, dir);
    const debt = (p, end) => p.series.total_debt[p.ends.indexOf(end)]?.value ?? null;
    assert.ok(s.fq.ends.includes('2024-03-31'));
    assert.equal(debt(s.fq, '2024-03-31'), null);                                    // 71,530,000 before
    assert.equal(debt(s.fin, '2024-12-31'), 307605e3);
    assert.ok(s.notes.some((n) => /Tax Receivable Agreement/.test(n)));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('4. a split an 8-K effects after the latest 10-Q is applied; the next 10-Q on the new basis does not apply it twice', () => {
  assert.equal(announcedSplit('the Company filed a Certificate of Amendment ... to effect the previously announced 8-for-1 forward stock split of the Company\'s common stock'), 8);
  assert.equal(announcedSplit('to effect a 1-for-20 reverse stock split of its outstanding common stock'), 1 / 20);
  assert.equal(announcedSplit('a two-for-one stock split effected in the form of a stock dividend'), 2);
  assert.equal(announcedSplit('amended its bylaws to permit stockholders to call a special meeting'), null);
  const f = (start, end, val, filed, form = '10-Q') => ({ start, end, val, accn: `0000000003-26-${filed.replace(/-/g, '').slice(2)}`, fy: 2026, fp: 'Q1', form, filed });
  const gaap = (rows) => ({ facts: { 'us-gaap': {
    WeightedAverageNumberOfDilutedSharesOutstanding: { units: { shares: rows.map(([s, e, v, d]) => f(s, e, v, d)) } },
    EarningsPerShareDiluted: { units: { 'USD/shares': [f('2026-07-04', '2026-10-02', 52.6, '2026-10-30')] } },
    NetIncomeLoss: { units: { USD: [f('2026-07-04', '2026-10-02', 8100e6, '2026-10-30')] } } } } });
  const ann = [{ ratio: 8, date: '2026-11-19', accn: '0001628280-26-075127', quote: '8-for-1 forward stock split' }];
  const s = buildStatements(gaap([['2026-07-04', '2026-10-02', 154e6, '2026-10-30']]), { announced: ann });
  const i = s.fq.ends.indexOf('2026-10-02');
  assert.equal(s.fq.series.eps[i].value, 52.6 / 8);                                 // 52.6 before
  assert.equal(s.fq.series.diluted_shares[i].value, 154e6 * 8);
  assert.equal(s.splits.length, 1);
  // the next 10-Q files the same quarter again on the new basis: one split of 8, not 64
  const s2 = buildStatements(gaap([['2026-07-04', '2026-10-02', 154e6, '2026-10-30'], ['2026-07-04', '2026-10-02', 1232e6, '2027-02-05']]), { announced: ann });
  assert.deepEqual(s2.splits.map((x) => x.ratio), [8]);
  assert.equal(s2.fq.series.eps[s2.fq.ends.indexOf('2026-10-02')].value, 52.6 / 8);
  // a 10-Q filed before the 8-K already on the new basis (the pair dates the split on its filing day): not applied twice
  const s3 = buildStatements(gaap([['2026-07-04', '2026-10-02', 154e6, '2026-10-30'], ['2026-07-04', '2026-10-02', 1232e6, '2026-11-13']]), { announced: ann });
  assert.deepEqual(s3.splits.map((x) => x.ratio), [8]);
  // the loader reads the item 5.03 8-Ks filed after the latest 10-Q or 10-K only
  const sub = { filings: { recent: { form: ['8-K', '8-K', '10-Q', '8-K'], items: ['5.03,9.01', '5.07', '', '5.03'], accessionNumber: ['0001628280-26-075127', 'a2', 'a3', 'a4'],
    filingDate: ['2026-11-19', '2026-11-18', '2026-10-30', '2026-09-01'], primaryDocument: ['fm-20261119.htm', 'x.htm', 'q.htm', 'old.htm'] } } };
  const html = '<p>Item 5.03 ... to effect the previously announced 8-for-1 forward stock split of the Company\'s common stock ...</p>';
  const got = splitEightKs(2023554, sub, (url) => (/fm-20261119/.test(url) ? html : null));
  assert.deepEqual(got.map(({ ratio, date, accn }) => ({ ratio, date, accn })), [{ ratio: 8, date: '2026-11-19', accn: '0001628280-26-075127' }]);
});

test('3b. a non-current line mapped from a filing\'s own lines is one line beside a us-gaap one it does not name', () => {
  // a mining company's 10-Q for March 2025 (0001877939-25-000050): "Notes payable, net of current portion | 6,500,000" beside a
  // related-party note payable of 0 (us-gaap:ConvertibleNotesPayable, read since its label's "related party" is left out)
  const r = (val, element) => ({ end: '2025-03-31', val, accn: '0001877939-25-000050', form: '10-Q', fy: 2025, fp: 'Q1', filed: '2025-05-15', ...(element ? { element } : {}) });
  const cf = { facts: { 'us-gaap': { LongTermDebtNoncurrent: { units: { USD: [r(0, 'us-gaap:ConvertibleNotesPayable')] } }, LongTermNotesPayable: { units: { USD: [r(6500000, 'us-gaap:LongTermNotesPayable')] } },
    NotesPayableCurrent: { units: { USD: [r(1600000, 'us-gaap:NotesPayableCurrent')] } }, DebtCurrent: { units: { USD: [r(0, 'us-gaap:LinesOfCreditCurrent')] } } } } };
  assert.equal(balanceAt(cf, '2025-03-31').debt.v, 8100000);                         // 1,600,000 without the sibling rule
});
