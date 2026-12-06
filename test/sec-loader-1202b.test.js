// POST-HOC 2026-12-02 (the loader items left after Job B; scripts/sec/xbrl.js and load-statements.js headers). Synthetic
// filings modelled on the filings' quoted lines:
//   a lithium developer's 10-Q for September 2026 (0001193125-26-456750), balance sheet: "Convertible debt and conversion
//     feature (Note 8) | 112,608", "Convertible debt measured at fair value (Note 9) | 98,859", "DOE Loan (Note 4) |
//     1,196,267"; the middle line (us-gaap:ConvertibleDebtNoncurrent, also labelled "Ending Balance, Fair Value" by its
//     note's roll-forward) was never a borrowing: its labels say "fair value";
//   a utility's 10-Qs for June and September 2026 (0000753308-26-000060 and -000081), missing from its company facts read on
//     2 December 2026: "NET INCOME ATTRIBUTABLE TO NEE | $ | 4,775 | $ | 2,438 | $ | 10,102 | $ | 5,300" and "Assuming
//     dilution | $ | 2.28 | $ | 1.18 | $ | 4.82 | $ | 2.57"; its EPS came from the filings' own XBRL, its net income stayed empty.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseInstance, parseCalc, candidates, mapCandidates, DEBT_LINES } from '../scripts/sec/xbrl.js';
import { loadOne, filingsNotInFacts } from '../scripts/sec/load-statements.js';

const OWN = new Set([...DEBT_LINES].map((t) => `us-gaap:${t}`));
const ctx = (id, date) => `<context id="${id}"><entity/><period><instant>${date}</instant></period></context>`;
const fact = (el, c, v) => `<${el} contextRef="${c}" unitRef="usd">${v}</${el}>`;
const xbrl = (...parts) => `<xbrl><unit id="usd"><measure>iso4217:USD</measure></unit>${parts.join('\n')}</xbrl>`;
const calc = (role, arcs) => `<link:calculationLink xlink:role="http://x/role/${role}">${[...new Set(arcs.flat())].map((e) => `<link:loc xlink:label="${e}" xlink:href="s.xsd#${e.replace(':', '_')}"/>`).join('')}${arcs.map(([f, t]) => `<link:calculationArc xlink:from="${f}" xlink:to="${t}" weight="1"/>`).join('')}</link:calculationLink>`;

test('a borrowing line labelled with its fair-value basis is a borrowing; an element named as a fair value is not', () => {
  const L = 'us-gaap:Liabilities', lines = ['ext:ConvertibleDebtAndConversionFeatureNoncurrent', 'us-gaap:ConvertibleDebtNoncurrent', 'us-gaap:LongTermNotesAndLoans', 'us-gaap:LongTermDebtFairValue', 'us-gaap:DerivativeLiabilitiesNoncurrent'];
  const inst = parseInstance(xbrl(ctx('s', '2026-09-30'), fact(L, 's', 1853214), fact(lines[0], 's', 112608), fact(lines[1], 's', 98859), fact(lines[2], 's', 1196267),
    fact(lines[3], 's', 1400000), fact(lines[4], 's', 5000)));
  const arcs = parseCalc(calc('ConsolidatedBalanceSheets', lines.map((x) => [L, x])));
  const labels = new Map([[L, ['Total liabilities']], [lines[0], ['Convertible debt and conversion feature (Note 8)']],
    [lines[1], ['Convertible debt measured at fair value (Note 9)', 'Convertible Debt, Noncurrent', 'Ending Balance, Fair Value', 'Beginning Balance, Fair Value']],
    [lines[2], ['DOE Loan (Note 4)', 'Notes and Loans, Noncurrent, Total']], [lines[3], ['Long-term debt, fair value']], [lines[4], ['Derivative liabilities, at fair value']]]);
  const meta = { accn: '0001193125-26-456750', form: '10-Q', filed: '2026-11-12' };
  const x = mapCandidates(candidates(inst, arcs, labels, meta), new Set(), null, OWN);
  const total = x.facts.find((f) => f.tag === 'LongTermDebtNoncurrent' && f.end === '2026-09-30');
  assert.equal(total.val, 112608 + 98859 + 1196267);                                     // 1,407,734 (1,308,875 before)
  assert.deepEqual(total.element.split(' + ').sort(), lines.slice(0, 3).sort());
});

test('a 10-Q of the window that company facts do not hold is read whole from its own XBRL', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nif-')), cik = '0000000001';
  try {
    const q = (accn, start, end, val, eps, o = {}) => ({ start, end, val, accn, fy: +end.slice(0, 4), fp: o.fp ?? 'Q1', form: o.form ?? '10-Q', filed: o.filed ?? '2026-04-23', ...(o.frame ? { frame: o.frame } : {}) });
    const Q1 = '0000000001-26-000031', Q2 = '0000000001-26-000060', K = (y) => `0000000001-${y}-000015`;
    const cfo = [2023, 2024, 2025].map((y) => q(K(String(y + 1).slice(2)), `${y}-01-01`, `${y}-12-31`, 9000e6, null, { form: '10-K', fp: 'FY', filed: `${y + 1}-02-13` }));
    const cf = { cik: 1, entityName: 'Test Utility', facts: { 'us-gaap': {
      NetIncomeLoss: { units: { USD: [q(Q1, '2026-01-01', '2026-03-31', 2182e6)] } },
      EarningsPerShareDiluted: { units: { 'USD/shares': [q(Q1, '2026-01-01', '2026-03-31', 1.04)] } },
      NetCashProvidedByUsedInOperatingActivities: { units: { USD: cfo } } } } };
    const sub = { cik, name: 'Test Utility', filings: { recent: { form: ['10-Q', '10-Q'], accessionNumber: [Q2, Q1], filingDate: ['2026-07-24', '2026-04-23'], reportDate: ['2026-06-30', '2026-03-31'], isXBRL: [1, 1], primaryDocument: ['q2.htm', 'q1.htm'] } } };
    assert.deepEqual(filingsNotInFacts(sub, cf, '2025-01-01').map((f) => f.accn), [Q2]);
    // the June 10-Q's extract (as cached): its income statement's net income and its diluted EPS, quarter and six months
    const f = (el, start, end, val, unit = 'USD') => ({ el, start, end, val, unit });
    writeFileSync(join(dir, `xbrlx_1_${Q2.replace(/-/g, '')}.json`), JSON.stringify({ v: 5, accn: Q2, form: '10-Q', filed: '2026-07-24', report: '2026-06-30', fy: 2026, fp: 'Q2', labels: {}, arcs: [],
      facts: [f('us-gaap:NetIncomeLoss', '2026-04-01', '2026-06-30', 3144e6), f('us-gaap:NetIncomeLoss', '2026-01-01', '2026-06-30', 5326e6),
        f('us-gaap:EarningsPerShareDiluted', '2026-04-01', '2026-06-30', 1.5, 'USD/shares')] }));
    const get = (url) => (/submissions/.test(url) ? sub : /companyfacts/.test(url) ? cf : null);
    const { s } = loadOne('TST', cik, get, 0, dir);
    const i = s.fq.ends.indexOf('2026-06-30');
    assert.ok(i >= 0);
    assert.equal(s.fq.series.net_income[i].value, 3144e6);                               // empty before: only EPS was read
    assert.equal(s.fq.series.eps[i].value, 1.5);
    assert.deepEqual(s.ext.notInFacts, [Q2]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// A Chinese carmaker (6-K results releases): its Q3 2024 release prints "Total revenues | 18,673,528 | 19,066,551" for the
// quarters to 30 September 2024 and 2023; its Q3 2025 release prints the 2024 quarter again as its year-earlier column. Once
// its Q3 2026 release was read, the eight-quarter stop left the 2024 releases unread. A Dutch AI-cloud company's 2024 releases
// print a quarter its later releases re-present (and its 2023 ones are in roubles): never read.
test('htmlDocs reads the four quarters before the eight as extra documents; verifyExtra keeps one only to fill, when a newer release agrees', async () => {
  const { htmlDocs, verifyExtra, overlayBalances } = await import('../scripts/sec/foreign-statements.js');
  const M = ['March 31', 'June 30', 'September 30', 'December 31'], q = [];
  for (let y = 2023, k = 2; q.length < 13; k = (k + 1) % 4, y += k === 0 ? 1 : 0) q.push([y, k]);   // Q3 2023 … Q3 2026
  const rev = (y, k) => 1000 * y + 10 * k, restated = new Set(['2024|0']);                          // one older print re-presented
  const rel = (y, k) => `<p>(in thousands of U.S. dollars)</p><table><tr><td></td><td>Three months ended ${M[k]}, ${y}</td><td>Three months ended ${M[k]}, ${y - 1}</td></tr><tr><td>Total revenue</td><td>${rev(y, k) + (restated.has(`${y}|${k}`) && y === 2024 ? 7 : 0)}</td><td>${rev(y - 1, k)}</td></tr><tr><td>Net income</td><td>${y + k}</td><td>${y - 1 + k}</td></tr></table>`
    + `<p>(in thousands of U.S. dollars)</p><table><tr><td></td><td>Nine months ended ${M[k]}, ${y}</td></tr><tr><td>Total revenue</td><td>${3 * rev(y, k)}</td></tr></table>`;
  const files = {}, base = 'https://www.sec.gov/Archives/edgar/data/1/', recent = { form: [], filingDate: [], accessionNumber: [], size: [] };
  [...q].reverse().forEach(([y, k], i) => {
    const accn = `0000000001-26-${String(i + 1).padStart(6, '0')}`, dir = `${base}${accn.replace(/-/g, '')}/`;
    const end = new Date(Date.UTC(y, 3 * k + 3, 0)), filed = new Date(+end + 40 * 864e5).toISOString().slice(0, 10);
    recent.form.push('6-K'); recent.filingDate.push(filed); recent.accessionNumber.push(accn); recent.size.push(90000);
    files[`${dir}index.json`] = { directory: { item: [{ name: 'ex99.htm', size: 90000 }] } };
    files[`${dir}ex99.htm`] = rel(y, k);
  });
  // the newer release re-presents Q1 2024 (the year-earlier column of Q1 2025 differs from Q1 2024's own print)
  const raw = htmlDocs('1', { filings: { recent } }, (u) => files[u] ?? null, { ccy: 'USD', since: '2023-06-01' });
  assert.equal(raw.filter((d) => !d.extra).length, 8);
  assert.equal(raw.filter((d) => d.extra).length, 4);                                     // Q4 2023 … Q3 2024
  const docs = verifyExtra(raw), facts = docs.flatMap((d) => d.facts.map((f) => ({ ...f, extra: !!d.extra })));
  const has = (end, months = 3) => facts.filter((f) => f.concept === 'revenue' && f.months === months && f.end === end);
  assert.deepEqual(has('2023-09-30').map((f) => [f.value, f.extra]), [[rev(2023, 2) * 1000, true]]);     // filled from the Q3 2024 release
  assert.ok(has('2024-09-30').every((f) => !f.extra));                                   // printed by a newer release: not filled
  assert.equal(has('2023-03-31').length, 0);                                             // its release (Q1 2024) disagreed: not read
  assert.deepEqual(docs.rejected.map((r) => r.doc.split('/').at(-2)), ['000000000126000011']);
  assert.ok(!facts.some((f) => f.extra && f.months !== 3));                              // no cumulative period from an older release
  // an older release's balance sheet goes in only where the statements hold neither cash nor borrowings at its date
  const cell = (v) => ({ value: v }), st = { fq: { ends: ['2024-03-31', '2024-06-30'], series: { total_debt: [cell(null), cell(9)], leases: [cell(null), cell(null)], cash_sti: [cell(null), cell(7)] } }, fin: { ends: [], series: { total_debt: [], leases: [], cash_sti: [] } } };
  const b = (extra) => ({ b: { debt: 100, leases: 0, cash: 50, rows: { debt: [], lease: [] } }, doc: 'd', extra });
  overlayBalances(st, { '2024-03-31': b(true), '2024-06-30': b(true) });
  assert.deepEqual(st.fq.series.total_debt.map((x) => x.value), [100, 9]);
  assert.deepEqual(st.fq.series.cash_sti.map((x) => x.value), [50, 7]);
});

test('debt: with no other borrowing line, a current total mapped from one of the lines keeps the others beside it', async () => {
  // a medical-device maker's 10-Q for September 2026 (0001213900-26-119647): "Convertible senior notes and loans payable at
  // fair value | 2,627" (now mapped as DebtCurrent) and "Promissory notes and other | 399" (us-gaap:NotesPayableCurrent)
  const { balanceAt } = await import('../scripts/site/debt.js');
  const row = (tag, v, element) => ({ [tag]: { units: { USD: [{ end: '2026-09-30', val: v, accn: 'q', form: '10-Q', filed: '2026-11-13', ...(element ? { element } : {}) }] } } });
  const cf = { facts: { 'us-gaap': { ...row('DebtCurrent', 2627000, 'us-gaap:ConvertibleDebtCurrent'), ...row('NotesPayableCurrent', 399000), ...row('Liabilities', 21095000) } } };
  assert.equal(balanceAt(cf, '2026-09-30', { accn: 'k', lines: ['NotesPayableCurrent'], ext: false }).debt.v, 3026000);
  // the same line tagged twice (a mapped OtherNotesPayableCurrent and NotesPayableCurrent, both 125,341) counts once
  const twice = { facts: { 'us-gaap': { ...row('DebtCurrent', 125341, 'us-gaap:OtherNotesPayableCurrent'), ...row('NotesPayableCurrent', 125341), ...row('Liabilities', 900000) } } };
  assert.equal(balanceAt(twice, '2026-09-30', { accn: 'k', lines: ['NotesPayableCurrent'], ext: false }).debt.v, 125341);
});
