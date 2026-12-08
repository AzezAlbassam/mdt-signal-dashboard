// POST-HOC fixes of 2026-12-01 to the foreign filers' reader (scripts/sec/foreign.js, foreign-statements.js,
// foreign-shariah.js), after an independent check of the first run against the filings. One block per fix, each written
// before the fix; the figures are the filings' own (fixtures slimmed from them, sources at their top) or synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { concept, extract, merge } from '../scripts/sec/foreign.js';
import { buildStatements } from '../scripts/sec/statements.js';
import { inject } from '../scripts/sec/xbrl.js';
import { htmlExtracts, htmlDocs, epsChecks, inUsd } from '../scripts/sec/foreign-statements.js';
import { readBalance, balanceSheets, foreignInputs } from '../scripts/sec/foreign-shariah.js';
import { screenStock } from '../engine/shariah.js';
import { epsValue } from '../scripts/site/shadow.js';

const fx = (f) => readFileSync(new URL(`./fixtures/sec-foreign/${f}`, import.meta.url), 'utf8');
const at = (facts, c, months, end) => facts.find((x) => x.concept === c && x.months === months && x.end === end)?.value;
const doc = (accn, f) => `https://www.sec.gov/Archives/edgar/data/0/${accn.replace(/-/g, '')}/${f}`;
const statements = (docs, ccy, fye = 12) => buildStatements(inject({ facts: { 'us-gaap': {} } }, htmlExtracts(merge(docs.map(([html, filed, accn, f]) => ({ doc: doc(accn, f), filed, facts: extract(html, { ccy, fyeMonth: fye }).facts }))), { ads: 1 }), () => false).cf);
const q = (st, f, end) => st.fq.series[f][st.fq.ends.indexOf(end)];

// ---- 1. Diluted EPS where the company prints a diluted numerator (Spotify's exchangeable notes) ----
test('fix 1: "Net income used in the computation of diluted earnings per share" is the diluted numerator, not EPS or net income', () => {
  for (const l of ['Net income used in the computation of diluted earnings per share', 'Net earnings used in the computation of diluted earnings per share'])
    assert.equal(concept('Diluted earnings per share', l), 'net_income_diluted', l);
  assert.equal(concept('', 'Diluted earnings per share attributable to owners of the parent'), 'eps_diluted');
});

test('fix 1: the Q4 2025 deck\'s text layer (dates interleaved with the first row) gives Q4 diluted EPS 4.43 and the numerator 942', () => {
  const { facts } = extract(fx('spot-2025q4-release.htm'), { ccy: 'EUR' });
  assert.equal(at(facts, 'revenue', 3, '2025-12-31'), 4531e6);
  assert.equal(at(facts, 'revenue', 12, '2025-12-31'), 17186e6);
  assert.equal(at(facts, 'net_income_parent', 3, '2025-12-31'), 1174e6);
  assert.equal(at(facts, 'eps_diluted', 3, '2025-12-31'), 4.43);
  assert.equal(at(facts, 'eps_diluted', 3, '2025-09-30'), 3.28);
  assert.equal(at(facts, 'eps_diluted', 12, '2025-12-31'), 10.51);
  assert.equal(at(facts, 'shares_diluted', 3, '2025-12-31'), 212493318);
  assert.equal(at(facts, 'shares_basic', 3, '2025-12-31'), 205771982);
  assert.equal(at(facts, 'net_income_diluted', 3, '2025-12-31'), 942e6);
  assert.equal(at(facts, 'net_income_diluted', 3, '2025-09-30'), 702e6);
});

test('fix 1: Q4 2025 EPS is the printed 4.43 (never 1,174 / 212.6M = 5.52) and Q3 2025\'s printed 3.28 passes the 5% check', () => {
  const st = statements([[fx('spot-2025q4-release.htm'), '2026-02-10', '0001140361-26-004482', 'ef20065075_ex99-1.htm']], 'EUR');
  epsChecks(st, [{ concept: 'net_income_diluted' }]);
  assert.equal(q(st, 'eps', '2025-12-31').value, 4.43);
  assert.ok(Math.abs(q(st, 'eps', '2025-12-31').unrounded - 942 / 212.493318) < 1e-9); // the printed numerator / diluted shares
  assert.equal(q(st, 'eps', '2025-09-30').value, 3.28);
  assert.equal(q(st, 'eps', '2025-09-30').refused, undefined);
});

test('fix 1: a company that prints a diluted numerator gets no EPS derived as net income / diluted shares', () => {
  const p = (value, extra = {}) => ({ value, end: '2025-12-31', start: '2025-10-01', ...extra });
  const mk = (nic) => ({ fq: { ends: ['2025-12-31'], series: { eps: [p(5.52, { derived: 'net_income_common / diluted_shares', unrounded: 5.52 })], net_income_common: [nic], diluted_shares: [p(212.6e6)] } },
    fin: { ends: [], series: { eps: [], net_income_common: [], diluted_shares: [] } } });
  const a = epsChecks(mk(p(1174e6, { tag: 'NetIncomeLoss', derived: '12M - 9M' })), [{ concept: 'net_income_diluted' }]);
  assert.equal(a.fq.series.eps[0].value, null);
  assert.match(a.fq.series.eps[0].refused, /prints a diluted numerator/);
  // the numerator printed for the quarter itself: numerator / diluted shares stands
  const b = epsChecks(mk(p(942e6, { tag: 'NetIncomeLossAvailableToCommonStockholdersDiluted', form: '6-K' })), [{ concept: 'net_income_diluted' }]);
  assert.equal(b.fq.series.eps[0].value, 5.52);
  // a company that prints none: as before
  assert.equal(epsChecks(mk(p(1174e6, { tag: 'NetIncomeLoss', derived: '12M - 9M' })), []).fq.series.eps[0].value, 5.52);
});

test('fix 1: htmlDocs reads each quarter\'s own results release, past the point where enough quarter ends are collected', () => {
  const rel = (end, prev, v) => `<p>(in thousands of U.S. dollars)</p><table><tr><td></td><td>Three months ended ${end}</td><td>Three months ended ${prev}</td></tr><tr><td>Total revenue</td><td>${v}</td><td>${v - 1}</td></tr><tr><td>Net income</td><td>5</td><td>4</td></tr></table>`;
  const filings = [['2026-11-05', 'September 30, 2026', 'September 30, 2025', 300], ['2026-08-05', 'June 30, 2026', 'June 30, 2025', 200], ['2026-05-05', 'March 31, 2026', 'March 31, 2025', 100], ['2026-02-10', 'December 31, 2025', 'December 31, 2024', 400]];
  const files = {}, base = 'https://www.sec.gov/Archives/edgar/data/1/';
  const recent = { form: [], filingDate: [], accessionNumber: [], size: [] };
  filings.forEach(([filed, end, prev, v], i) => {
    const accn = `0000000001-26-00000${i + 1}`, dir = `${base}${accn.replace(/-/g, '')}/`;
    Object.assign(recent, { form: [...recent.form, '6-K'], filingDate: [...recent.filingDate, filed], accessionNumber: [...recent.accessionNumber, accn], size: [...recent.size, 90000] });
    files[`${dir}index.json`] = { directory: { item: [{ name: 'ex99.htm', size: 90000 }] } };
    files[`${dir}ex99.htm`] = rel(end, prev, v);
  });
  const get = (u) => files[u] ?? null;
  const docs = htmlDocs('1', { filings: { recent } }, get, { ccy: 'USD', since: '2024-01-01', want: 6 });
  assert.equal(docs.length, 4); // the old rule stopped after three (six quarter ends) and never read the Q4 release
  assert.ok(docs.some((d) => d.facts.some((f) => f.concept === 'revenue' && f.months === 3 && f.end === '2025-12-31')));
});

// ---- 2. A lender's interest the reader cannot separate (Sea's Monee: $12.6B of loans) ----
const SE_LIKE = `<p>CONDENSED CONSOLIDATED STATEMENT OF OPERATIONS Amounts expressed in thousands of US dollars ("$") except for number of shares &amp; per share data</p>
<table><tr><td></td><td>Three Months ended September 30, 2025</td><td>Three Months ended September 30, 2026</td></tr>
<tr><td>Total revenue</td><td>5,986,024</td><td>8,582,284</td></tr><tr><td>Interest income</td><td>70,100</td><td>62,200</td></tr><tr><td>Net income</td><td>375,000</td><td>400,000</td></tr></table>
<p>CONDENSED CONSOLIDATED BALANCE SHEETS Amounts expressed in thousands of US dollars ("$")</p>
<table><tr><td></td><td>As of December 31, 2025</td><td>As of September 30, 2026</td></tr>
<tr><td>Current assets</td></tr><tr><td>Cash and cash equivalents</td><td>4,158,920</td><td>2,905,303</td></tr>
<tr><td>Loans receivable, net of allowance for credit losses</td><td>7,405,741</td><td>9,813,986</td></tr>
<tr><td>Total current assets</td><td>23,249,495</td><td>23,985,429</td></tr>
<tr><td>Loans receivable, net of allowance for credit losses</td><td>558,336</td><td>789,662</td></tr>
<tr><td>Total assets</td><td>29,370,979</td><td>33,201,286</td></tr>
<tr><td>Borrowings</td><td>283,181</td><td>454,233</td></tr><tr><td>Accounts payable</td><td>467,807</td><td>645,203</td></tr>
<tr><td>Total current liabilities</td><td>14,680,550</td><td>16,828,128</td></tr>
<tr><td>Borrowings</td><td>510,396</td><td>762,263</td></tr>
<tr><td>Total non-current liabilities</td><td>2,042,101</td><td>2,919,007</td></tr>
<tr><td>Total liabilities</td><td>16,722,651</td><td>19,747,135</td></tr>
<tr><td>Total shareholders' equity</td><td>12,648,328</td><td>13,454,151</td></tr>
<tr><td>Total liabilities and shareholders' equity</td><td>29,370,979</td><td>33,201,286</td></tr></table>`;
function fakeSec(html) {
  const base = 'https://www.sec.gov/Archives/edgar/data/1/';
  const sub = { sic: '7372', fiscalYearEnd: '1231', name: 'Test Ltd', filings: { recent: { form: ['6-K', '20-F'], filingDate: ['2026-11-11', '2026-03-01'], reportDate: ['', '2025-12-31'],
    accessionNumber: ['0000000001-26-000001', '0000000001-26-000002'], size: [900000, 900000], primaryDocument: ['a.htm', 'b.htm'] } } };
  const files = { [`${base}000000000126000001/index.json`]: JSON.stringify({ directory: { item: [{ name: 'ex99.htm', size: 1000 }] } }), [`${base}000000000126000001/ex99.htm`]: html,
    [`${base}000000000126000002/R1.htm`]: '<p>Title of 12(b) Security Class A ordinary shares Trading Symbol X</p>',
    [`${base}000000000126000002/b.htm`]: '<p>Annual report</p>' }; // (C1, POST-HOC 2026-12-08: a listed document that does not load is an error now)
  return { sub, get: (u, json = true) => (files[u] == null ? null : json ? JSON.parse(files[u]) : files[u]) };
}
const usdOnly = { close: (c) => (c === 'USD' ? 1 : null), avg: (c) => (c === 'USD' ? 1 : null), rate: () => null };

test('fix 2: loans receivable on the balance sheet are a lending book (readBalance.loans), loans to related parties are not', () => {
  const b = readBalance(balanceSheets(SE_LIKE)['2026-09-30']);
  assert.equal(b.loans, (9813986 + 789662) * 1e3);
  assert.equal(b.ta, 33201286e3);
  const r = readBalance(balanceSheets(SE_LIKE.replace(/Loans receivable, net of allowance for credit losses/g, 'Loans receivable from related parties'))['2026-09-30']);
  assert.equal(r.loans, 0);
});

test('fix 2: a lender whose lending interest the reader cannot separate: the interest test is open (ما ينحكم), never passed', () => {
  const { sub, get } = fakeSec(SE_LIKE);
  const r = foreignInputs('0000000001', sub, null, { get, fx: usdOnly, avgYield: () => 4, today: '2026-12-01' });
  assert.equal(r.illicit, 62.2e6); // the non-operating line, 0.7% of revenue: it alone would pass
  assert.equal(r.illicitOpen, true);
  assert.match(r.foreign.lending, /loans receivable .*10,603,648,000/i);
  const v = screenStock({ ...r, sic: '7372' }, 100e9, { fail: [], review: [], companies: {} });
  assert.equal(v.state, 'ما ينحكم');
  assert.deepEqual(v.missing, ['illicitRange']);
  // the same company without the loans passes as before
  const plain = fakeSec(SE_LIKE.replace(/<tr><td>Loans receivable[^\n]*?<\/tr>/g, ''));
  const p = foreignInputs('0000000001', plain.sub, null, { get: plain.get, fx: usdOnly, avgYield: () => 4, today: '2026-12-01' });
  assert.equal(p.illicitOpen, false); assert.equal(p.foreign.lending, undefined);
});

test('fix 2: a credit business named beside the revenue opens the test too, without a loans row', () => {
  const html = SE_LIKE.replace(/<tr><td>Loans receivable[^\n]*?<\/tr>/g, '') + '<p>Monee revenue and operating income are primarily attributed to the consumer and SME credit business.</p>';
  const { sub, get } = fakeSec(html);
  const r = foreignInputs('0000000001', sub, null, { get, fx: usdOnly, avgYield: () => 4, today: '2026-12-01' });
  assert.equal(r.illicitOpen, true);
  assert.match(r.foreign.lending, /credit business/);
});

// ---- 3. D&A printed in more than one line; "Capital expenditures" (Globant) ----
test('fix 3: D&A of one reconciliation summed across its lines (12,675 + 25,192), capital expenditures read', () => {
  const { facts } = extract(fx('glob-2026q3-release.htm'), { ccy: 'USD' });
  assert.equal(at(facts, 'da', 3, '2026-09-30'), 37867e3);
  assert.equal(at(facts, 'da', 9, '2026-09-30'), 114174e3); // 36,409 + 77,765
  assert.equal(at(facts, 'da', 3, '2025-09-30'), 40080e3); // 11,215 + 28,865
  assert.equal(at(facts, 'capex_other', 3, '2026-09-30'), -17302e3);
  const st = statements([[fx('glob-2026q3-release.htm'), '2026-11-19', '0001104659-26-130143', 'tm2630201d1_ex99-1.htm']], 'USD');
  assert.equal(q(st, 'capex', '2026-09-30').value, 17302e3);
  assert.equal(q(st, 'fcf', '2026-09-30').value, (94455 - 17302) * 1e3);
  // the same D&A printed twice in one table (an EBITDA and an adjusted EBITDA bridge) counts once; a total row wins
  const t = (rows) => extract(`<p>(in thousands of U.S. dollars)</p><table><tr><td></td><td>Three months ended September 30, 2026</td></tr>${rows.map(([l, v]) => `<tr><td>${l}</td><td>${v}</td></tr>`).join('')}</table>`, { ccy: 'USD' }).facts;
  assert.equal(at(t([['Net income', 5], ['Depreciation and amortization', 30], ['EBITDA', 50], ['Adjusted EBITDA reconciliation'], ['Depreciation and amortization', 30]]), 'da', 3, '2026-09-30'), 30e3);
  assert.equal(at(t([['Depreciation and amortization', 10], ['Depreciation and amortization', 20], ['Total depreciation and amortization', 31]]), 'da', 3, '2026-09-30'), 31e3);
  // other lines under an "adjusted" reconciliation are still not read
  assert.equal(concept('Reconciliation of adjusted gross profit', 'Gross profit'), null);
  assert.equal(concept('Reconciliation of adjusted gross profit', 'Depreciation and amortization expense'), 'da');
});

// ---- 4. Wheaton's depletion ----
test('fix 4: "Depletion" and "Depreciation and depletion" are D&A; mineral stream purchases are not capex', () => {
  assert.equal(concept('Cost of sales', 'Depletion'), 'da');
  assert.equal(concept('Operating activities', 'Depreciation and depletion'), 'da');
  // (POST-HOC 2026-12-06: they are now, the owner having left it to us: 'capex_stream', test/sec-streams.test.js)
  assert.equal(concept('Investing activities', 'Mineral stream interests'), 'capex_stream');
});

// ---- 5. Nu's "Managerial P&L" ----
test('fix 5: a table titled "Managerial" or non-GAAP gives no revenue; the condensed statement does', () => {
  const html = `<p>Condensed consolidated statement of profit or loss (In thousands of U.S. dollars)</p><table><tr><td></td><td>Three-month period ended 09/30/2026</td></tr><tr><td>Total revenue</td><td>5,820,364</td></tr></table>
<p>KPMG Auditores Independentes Ltda. CRC 2SP-014428/O-6 3 Managerial P&amp;L Managerial P&amp;L | Q3'2026 (In Million of U.S. Dollars)</p><table><tr><td></td><td>Three-month period ended 09/30/2026</td></tr><tr><td>Total Revenue</td><td>6,258.5</td></tr></table>
<p>Reconciliation of Non-GAAP measures (in millions of U.S. dollars)</p><table><tr><td></td><td>Three months ended September 30, 2026</td></tr><tr><td>Total revenue</td><td>6,300</td></tr></table>`;
  const { facts } = extract(html, { ccy: 'USD' });
  assert.deepEqual(facts.filter((f) => f.concept === 'revenue').map((f) => f.value), [5820364e3]);
  // the Managerial table printed first, alone in its document: still no revenue (no vote for it in merge)
  assert.deepEqual(extract(html.slice(html.indexOf('<p>KPMG')), { ccy: 'USD' }).facts.filter((f) => f.concept === 'revenue'), []);
});

// ---- 6. Currency: flows at the period's average rate, the balance sheet at the closing rate (IAS 21.39-40) ----
test('fix 6: inUsd converts flows and EPS at the period\'s average rate, balance-sheet items at the closing rate', () => {
  const h = { ends: ['2026-09-30'], series: {
    revenue: [{ value: 1000, start: '2026-07-01', end: '2026-09-30' }], eps: [{ value: 2, unrounded: 2.004, start: '2026-07-01', end: '2026-09-30' }],
    total_debt: [{ value: 400, end: '2026-09-30' }], cash_sti: [{ value: 100, end: '2026-09-30' }], diluted_shares: [{ value: 500 }],
  } };
  const fxr = { avg: (c, a, b) => (a === '2026-07-01' && b === '2026-09-30' ? 1.1 : null), close: (c, e) => (e === '2026-09-30' ? 1.2 : null) };
  const u = inUsd(h, { ccy: 'EUR', fx: fxr, ads: 2 });
  assert.equal(u.series.revenue[0].value, 1100); assert.equal(u.series.revenue[0].usdPer, 1.1); assert.equal(u.series.revenue[0].rate, 'average');
  assert.equal(u.series.eps[0].value, 2 * 1.1 * 2); assert.equal(u.series.eps[0].unrounded, 2.004 * 1.1 * 2);
  assert.equal(u.series.total_debt[0].value, 480); assert.equal(u.series.total_debt[0].rate, 'closing');
  assert.ok(Math.abs(u.series.cash_sti[0].value - 120) < 1e-9);
  assert.equal(u.series.diluted_shares[0].value, 250);
  // a flow without a start: the quarter (fq) or the year (fin) back from its end
  const y = inUsd({ ends: ['2025-12-31'], series: { revenue: [{ value: 10, end: '2025-12-31' }] } }, { ccy: 'EUR', fx: { avg: (c, a, b) => (a === '2025-01-01' && b === '2025-12-31' ? 1.05 : null), close: () => 9 }, months: 12 });
  assert.ok(Math.abs(y.series.revenue[0].value - 10.5) < 1e-9);
  assert.match(inUsd(h, { ccy: 'EUR', fx: { avg: () => null, close: () => null } }).series.revenue[0].missing, /no EUR average rate on FRED for 2026-07-01 to 2026-09-30/);
});

// ---- 7. Share counts and EPS of small 6-K quarters (Sigma Lithium); discontinued operations per quarter (Sohu) ----
test('fix 7: a 6-K quarter\'s EPS carries net income / the printed weighted shares, and the engine reads it (not NI / rounded cents)', () => {
  const html = `<p>(in thousands of U.S. dollars, except share and per share amounts)</p><table><tr><td></td><td>Three Months Ended 6/30/2026</td></tr>
<tr><td>Net income (loss) for the period</td><td>(2,644)</td></tr><tr><td>Basic and diluted net income (loss) per common share</td><td>(0.02)</td></tr>
<tr><td>Weighted average number of common shares outstanding - basic and diluted</td><td>111,803,455</td></tr></table>`;
  const st = statements([[html, '2026-08-14', '0001292814-26-004250', 'ex99-2.htm']], 'USD');
  const e = q(st, 'eps', '2026-06-30');
  assert.equal(e.value, -0.02);
  assert.ok(Math.abs(e.unrounded - -2644e3 / 111803455) < 1e-12);
  assert.ok(Math.abs(epsValue(e) - -0.023649) < 1e-6); // the engine's share count: 2,644k / 0.023649 = 111.8M, not 132M
});

test('fix 7: a 6-K share count a thousand times off net income / EPS is put back (Sigma Lithium\'s 2024 quarters)', () => {
  const m = (concept, value, extra = {}) => ({ concept, months: 3, end: '2024-09-30', value, doc: doc('0001292814-25-003982', 'ex99-2.htm'), filed: '2025-11-14', table: 7, label: concept, header: 'h', scale: 1, raw: '1', disagree: [], ...extra });
  const ex = htmlExtracts([m('net_income', -25098e3), m('eps_diluted', -0.23), m('shares_diluted', 110821505000)]);
  const sh = ex[0].facts.find((f) => f.tag === 'WeightedAverageNumberOfDilutedSharesOutstanding');
  assert.equal(sh.val, 110821505);
  assert.match(sh.element, /rescaled x0\.001 to net income \/ EPS/);
  // a count that fits is left as printed
  assert.equal(htmlExtracts([m('net_income', -25098e3), m('eps_diluted', -0.23), m('shares_diluted', 110821505)])[0].facts.find((f) => f.tag === 'WeightedAverageNumberOfDilutedSharesOutstanding').val, 110821505);
});

test('fix 7: discontinued operations and continuing-operations EPS read from a quarterly 6-K (Sohu\'s Q2 2026)', () => {
  assert.equal(concept('', 'Net income from discontinued operations attributable to Sohu.com Limited'), 'disc_ops');
  assert.equal(concept('', 'Net income from discontinued operations 7'), 'disc_ops');
  assert.equal(concept('', 'Diluted net income/(loss) from continuing operations per share/ADS attributable to Sohu.com Limited'), 'eps_cont_diluted_ads');
  assert.equal(concept('', 'Diluted net income from discontinued operations per share/ADS attributable to Sohu.com Limited'), null);
  const html = `<p>CONDENSED CONSOLIDATED STATEMENTS OF OPERATIONS (UNAUDITED, IN THOUSANDS EXCEPT PER SHARE AMOUNTS)</p><table><tr><td></td><td>Three Months Ended Jun. 30, 2026</td></tr>
<tr><td>Net income from continuing operations</td><td>235</td></tr><tr><td>Net income from discontinued operations 7</td><td>734</td></tr><tr><td>Net income/(loss)</td><td>969</td></tr>
<tr><td>Net income/(loss) attributable to Sohu.com Limited</td><td>969</td></tr>
<tr><td>Diluted net income/(loss) from continuing operations per share/ADS attributable to Sohu.com Limited</td><td>$ 0.01</td></tr>
<tr><td>Diluted net income from discontinued operations per share/ADS attributable to Sohu.com Limited</td><td>$ 0.03</td></tr>
<tr><td>Diluted net income/(loss) per share/ADS attributable to Sohu.com Limited</td><td>$ 0.04</td></tr>
<tr><td>Shares/ADSs used in computing diluted net income/(loss) per share/ADS attributable to Sohu.com Limited</td><td>25,451</td></tr></table>`;
  const st = statements([[html, '2026-08-20', '0001193125-26-300000', 'ex99.htm']], 'USD');
  assert.equal(q(st, 'discontinued', '2026-06-30').value, 734e3);
  assert.equal(q(st, 'eps', '2026-06-30').value, 0.04);
  assert.equal(q(st, 'eps_continuing', '2026-06-30').value, 0.01);
});

test('fix 3: D&A in several columns of one row (segments beside the consolidated figure) is not summed', () => {
  const html = `<p>Amounts are expressed in thousands of US dollars</p><table><tr><td></td><td colspan="3">For the Three Months ended September 30, 2026</td></tr><tr><td></td><td>Shopee</td><td>Monee</td><td>Consolidated</td></tr>
<tr><td>Operating income</td><td>155,421</td><td>288,487</td><td>664,171</td></tr><tr><td>Depreciation and Amortization</td><td>113,750</td><td>9,769</td><td>134,970</td></tr></table>`;
  // POST-HOC 2026-12-06: the Consolidated column, not the first segment's (a segment column is never the company's figure)
  assert.equal(at(extract(html, { ccy: 'USD' }).facts, 'da', 3, '2026-09-30'), 134970e3); // 113,750 (Shopee's) before
  // nor a second block of the table headed by another period (Sea prints its 2025 rows under their own title row)
  const two = html.replace('</table>', '<tr><td>For the Three Months ended September 30, 2025</td></tr><tr><td>Depreciation and Amortization</td><td>75,938</td><td>10,135</td><td>92,211</td></tr></table>');
  assert.equal(at(extract(two, { ccy: 'USD' }).facts, 'da', 3, '2026-09-30'), 134970e3);
});

test('a revenue note cut into product sections gives no revenue from one product\'s "Sales" line (a copper miner\'s Q1 2025 revenue note)', () => {
  const html = `<p>(Unaudited, Tabular amounts in thousands of US Dollars, except share and per share amounts) 14. Revenue</p><table><tr><td></td><td colspan="2">Three months ended March 31,</td></tr><tr><td></td><td>2025</td><td>2024</td></tr>
<tr><td>Copper</td></tr><tr><td>Export sales</td><td>108,639</td><td>73,652</td></tr><tr><td>Gold</td></tr><tr><td>Sales</td><td>13,340</td><td>26,014</td></tr><tr><td></td><td>$ 125,088</td><td>$ 105,793</td></tr></table>`;
  assert.deepEqual(extract(html, { ccy: 'USD' }).facts.filter((f) => f.concept === 'revenue'), []);
  assert.equal(concept('Revenue', 'Metal sales'), 'revenue'); // (a section that is the revenue itself still reads)
  // a highlights table whose sections are 'Operating metrics:' and 'Financial measures:' still gives the group's revenue (a ride-hailing company's release)
  const hl = `<p>Group Third Quarter 2026 Key Operational and Financial Highlights</p><table><tr><td>($ in millions, unless otherwise stated)</td><td>Q3 2026</td><td>Q3 2025</td></tr>
<tr><td>Operating metrics:</td></tr><tr><td>On-Demand GMV</td><td>6,835</td><td>5,774</td></tr><tr><td>Financial measures:</td></tr><tr><td>Revenue</td><td>1,112</td><td>873</td></tr></table>`;
  assert.equal(at(extract(hl, { ccy: 'USD' }).facts, 'revenue', 3, '2026-09-30'), 1112e6);
});
