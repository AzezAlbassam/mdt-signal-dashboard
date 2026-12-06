// The SEC loader's fixes after the accuracy study of 2026-12-01 (POST-HOC, fifth round; statements.js header): debt lines
// left out or counted twice, cash without its securities, a depreciation-only D&A, a quarter of two vintages, no diluted
// share count. Synthetic companies; household names only in the comments.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, buildStatements, daField, sameVintage, basicAsDiluted, flowField, epsField, yearStarts } from '../scripts/sec/statements.js';
import { balanceAt } from '../scripts/site/debt.js';
import { SEC_CUR } from '../engine/sec-facts.js';
import { parseInstance, parseCalc, candidates, mapCandidates, debtFace, needsMembers, inject, DEBT_LINES } from '../scripts/sec/xbrl.js';
import { holdsFor } from '../scripts/sec/load-statements.js';
import { cell, debtFree } from '../scripts/site/shadow.js';

let n = 0;
const acc = () => `0000000000-26-${String(++n).padStart(6, '0')}`;
const at = (end, val, o = {}) => ({ end, val, accn: o.accn ?? acc(), form: o.form ?? '10-K', filed: o.filed ?? addDays(end, 40), fy: +end.slice(0, 4), fp: 'FY' });
const dur = (start, end, val, o = {}) => ({ start, ...at(end, val, o), form: o.form ?? '10-Q' });
const cfOf = (tags) => ({ cik: 1, entityName: 'Synthetic Co', facts: { 'us-gaap': Object.fromEntries(Object.entries(tags).map(([t, v]) => [t, { units: { [v.unit ?? 'USD']: v.rows ?? v } }])) } });
const E = '2025-12-31', B = (tags, face) => balanceAt(cfOf(Object.fromEntries(Object.entries(tags).map(([t, v]) => [t, [at(E, v)]]))), E, face);

test('debt: a combined tag that holds the long-term debt only does not hide the short-term borrowings', () => {
  // a retailer's year end: combined 38,166 = 34,624 + 3,542; short-term borrowings 6,596 beside it (WMT FY2026: 44,762)
  const d = B({ DebtLongtermAndShorttermCombinedAmount: 38166, LongTermDebtNoncurrent: 34624, LongTermDebtCurrent: 3542, ShortTermBorrowings: 6596 }).debt;
  assert.equal(d.v, 44762); assert.deepEqual(d.parts.map((p) => p.tag), ['LongTermDebtNoncurrent', 'LongTermDebtCurrent', 'ShortTermBorrowings']);
  // a combined tag that is the whole (larger than the lines) still stands
  assert.equal(B({ DebtLongtermAndShorttermCombinedAmount: 900, LongTermDebtNoncurrent: 800, LongTermDebtCurrent: 50 }).debt.v, 900);
});

test('debt: the latest 10-K\'s balance-sheet lines (face) add what the tag rule never reads, once', () => {
  const face = (lines, ext = false) => ({ accn: 'k', lines, ext });
  // a server maker: bank borrowings under the combined tag, convertible notes beside them on its balance sheet (SMCI Dec-24)
  const smci = B({ DebtLongtermAndShorttermCombinedAmount: 208.397, ConvertibleLongTermNotesPayable: 1700.638 }, face(['ConvertibleLongTermNotesPayable'], true)).debt;
  assert.ok(Math.abs(smci.v - 1909.035) < 1e-9); assert.match(smci.how, /plus the borrowing lines its balance sheet shows apart/);
  // without the face the convertible tag is not read (a note's component could be inside the other tags)
  assert.equal(B({ DebtLongtermAndShorttermCombinedAmount: 208.397, ConvertibleLongTermNotesPayable: 1700.638 }).debt.v, 208.397);
  // a software company: its term loan only under SecuredLongTermDebt, on its balance sheet (ASAN Apr-24: 42.38)
  assert.equal(B({ SecuredLongTermDebt: 42.38 }, face(['SecuredLongTermDebt'])).debt.v, 42.38);
  // a tester maker whose only borrowing is short-term debt (TER FY2025: 200): with a face of us-gaap lines only it is the
  // whole debt; without a face (or with an extension debt line on it) it stays unread, as before
  assert.equal(B({ ShortTermBorrowings: 200 }, face(['ShortTermBorrowings', 'ConvertibleDebtNoncurrent'])).debt.v, 200);
  assert.equal(B({ ShortTermBorrowings: 200 }).debt, null);
  assert.equal(B({ ShortTermBorrowings: 200 }, face(['ShortTermBorrowings'], true)).debt, null);
  // a line equal to a part is that part under a second tag (a segment-filer's noncurrent debt, 30,696, under two tags)
  assert.equal(B({ LongTermDebtNoncurrent: 30696, LongTermDebtAndCapitalLeaseObligations: 30696, ShortTermBorrowings: 5514 }, face(['LongTermDebtAndCapitalLeaseObligations', 'ShortTermBorrowings'])).debt.v, 36210);
  // a line the rule reads but skipped (short-term paper beside DebtCurrent) is added only when the parts used are face lines too
  assert.equal(B({ LongTermDebtNoncurrent: 1000, DebtCurrent: 100, CommercialPaper: 40 }, face(['LongTermDebtNoncurrent', 'DebtCurrent', 'CommercialPaper'])).debt.v, 1140);
  assert.equal(B({ LongTermDebtNoncurrent: 1000, DebtCurrent: 100, CommercialPaper: 40 }, face(['CommercialPaper'])).debt.v, 1100);
  // extras that would exceed the total liabilities are not added
  assert.equal(B({ LongTermDebtNoncurrent: 1000, ConvertibleDebtNoncurrent: 900, Liabilities: 1500 }, face(['ConvertibleDebtNoncurrent'])).debt.v, 1000);
});

test('cash: the largest current-securities tag of the Shariah screen\'s list is added to the cash', () => {
  assert.ok(SEC_CUR.includes('DebtSecuritiesCurrent'));
  // a chip maker: 10,605 of cash and 39,065 of current debt securities (NVDA FY2026: 49,670); tags that nest count once
  assert.equal(B({ CashAndCashEquivalentsAtCarryingValue: 10605, DebtSecuritiesCurrent: 39065 }).cash.v, 49670);
  assert.equal(B({ CashAndCashEquivalentsAtCarryingValue: 100, AvailableForSaleSecuritiesDebtSecuritiesCurrent: 30, MarketableSecuritiesCurrent: 45 }).cash.v, 145);
  // the company's own total stays the figure
  assert.equal(B({ CashCashEquivalentsAndShortTermInvestments: 500, CashAndCashEquivalentsAtCarryingValue: 300, ShortTermInvestments: 200 }).cash.v, 500);
});

test('leases: finance leases inside a borrowing tag that includes capital leases are not added again', () => {
  // a retailer: 1,636 + 14,304 under the capital-lease tags (finance leases of 2,161 inside), operating leases 3,935 (TGT FY2024: 19,875)
  const y = ['2024-02-04', '2025-02-01'], e = y[1];
  const cf = cfOf({ NetIncomeLoss: [{ ...dur(...y, 100, { form: '10-K' }) }], LongTermDebtAndCapitalLeaseObligations: [at(e, 14304)], LongTermDebtAndCapitalLeaseObligationsCurrent: [at(e, 1636)],
    FinanceLeaseLiability: [at(e, 2161)], OperatingLeaseLiability: [at(e, 3935)], Assets: [at(e, 60000)] });
  const s = buildStatements(cf), i = s.fin.ends.indexOf(e);
  assert.equal(s.fin.series.total_debt[i].leaseIn, true);
  assert.deepEqual([s.fin.series.leases[i].value, s.fin.series.leases[i].financeInDebt], [3935, 2161]);
  assert.equal(cell('total_debt', s.fin.series, i, debtFree(s)).value, 19875);
});

// a synthetic segment filer: its balance sheet shows current maturities per segment only, no total
const INST = `<xbrl>
<context id="i"><entity/><period><instant>2025-12-31</instant></period></context>
<context id="m"><entity/><segment><xbrldi:explicitMember dimension="srt:ProductOrServiceAxis">x:MachineryMember</xbrldi:explicitMember></segment><period><instant>2025-12-31</instant></period></context>
<context id="f"><entity/><segment><xbrldi:explicitMember dimension="srt:ProductOrServiceAxis">x:FinanceMember</xbrldi:explicitMember></segment><period><instant>2025-12-31</instant></period></context>
<context id="c"><entity/><segment><xbrldi:explicitMember dimension="srt:ConsolidationItemsAxis">x:ConsolidatedMember</xbrldi:explicitMember></segment><period><instant>2025-12-31</instant></period></context>
<unit id="usd"><measure>iso4217:USD</measure></unit>
<context id="s"><entity/><segment><xbrldi:explicitMember dimension="srt:ProductOrServiceAxis">x:FinanceSegmentMember</xbrldi:explicitMember></segment><period><instant>2025-12-31</instant></period></context>
<us-gaap:LiabilitiesCurrent contextRef="i" unitRef="usd">20000</us-gaap:LiabilitiesCurrent>
<us-gaap:LiabilitiesCurrent contextRef="m" unitRef="usd">8000</us-gaap:LiabilitiesCurrent>
<us-gaap:LiabilitiesCurrent contextRef="f" unitRef="usd">12000</us-gaap:LiabilitiesCurrent>
<us-gaap:LongTermDebtAndCapitalLeaseObligationsCurrent contextRef="s" unitRef="usd">7085</us-gaap:LongTermDebtAndCapitalLeaseObligationsCurrent>
<us-gaap:LongTermDebtAndCapitalLeaseObligationsCurrent contextRef="m" unitRef="usd">35</us-gaap:LongTermDebtAndCapitalLeaseObligationsCurrent>
<us-gaap:LongTermDebtAndCapitalLeaseObligationsCurrent contextRef="f" unitRef="usd">7085</us-gaap:LongTermDebtAndCapitalLeaseObligationsCurrent>
<us-gaap:LongTermDebtAndCapitalLeaseObligationsCurrent contextRef="f" unitRef="usd">7085</us-gaap:LongTermDebtAndCapitalLeaseObligationsCurrent>
<us-gaap:ShortTermBorrowings contextRef="i" unitRef="usd">5514</us-gaap:ShortTermBorrowings>
<us-gaap:CommercialPaper contextRef="c" unitRef="usd">999</us-gaap:CommercialPaper>
</xbrl>`;
const CAL = `<link:calculationLink xlink:role="http://x/role/ConsolidatedBalanceSheet">
<link:loc xlink:label="a" xlink:href="s.xsd#us-gaap_LiabilitiesCurrent"/><link:loc xlink:label="b" xlink:href="s.xsd#us-gaap_LongTermDebtAndCapitalLeaseObligationsCurrent"/>
<link:loc xlink:label="c" xlink:href="s.xsd#us-gaap_ShortTermBorrowings"/><link:loc xlink:label="d" xlink:href="s.xsd#us-gaap_CommercialPaper"/>
<link:calculationArc xlink:from="a" xlink:to="b" weight="1"/><link:calculationArc xlink:from="a" xlink:to="c" weight="1"/><link:calculationArc xlink:from="a" xlink:to="d" weight="1"/>
</link:calculationLink>`;

test('xbrl: a balance-sheet debt line filed per column only (members of the axis its liabilities total is split on) is added up; its face is read; old extracts are read again', () => {
  const c = candidates(parseInstance(INST), parseCalc(CAL), new Map(), { accn: '0000000001-26-000001', form: '10-K', filed: '2026-02-13' });
  assert.equal(c.v, 6); // (format 5 since 2026-12-02, Job B; 6 since 2026-12-06, POST-HOC: share counts kept)
  const sum = c.facts.find((f) => f.el === 'us-gaap:LongTermDebtAndCapitalLeaseObligationsCurrent');
  assert.deepEqual([sum.val, sum.start, sum.members], [7120, null, 'ProductOrServiceAxis: MachineryMember + FinanceMember']); // 35 + 7,085, the repeated fact once; a note's segment member is no column
  assert.ok(!c.facts.some((f) => f.el === 'us-gaap:CommercialPaper')); // no column, and a consolidated member is no row to add
  // with no total split into columns, the line's members are its rows; one of exactly another's value counts once
  const rows = candidates(parseInstance(INST.replace(/<us-gaap:LiabilitiesCurrent contextRef="[mf]"[^\n]*\n/g, '')), parseCalc(CAL), new Map(), { accn: 'x' });
  assert.equal(rows.facts.find((f) => f.el === 'us-gaap:LongTermDebtAndCapitalLeaseObligationsCurrent').val, 7120);
  assert.deepEqual(debtFace(c), { accn: '0000000001-26-000001', lines: ['LongTermDebtAndCapitalLeaseObligationsCurrent', 'ShortTermBorrowings', 'CommercialPaper'], ext: false });
  const noCp = { ...c, v: 3, arcs: c.arcs.filter((x) => x.to !== 'us-gaap:CommercialPaper') };
  assert.ok(needsMembers({ ...noCp, facts: c.facts.filter((f) => !f.members) })); assert.ok(!needsMembers(noCp));
  // the sum goes in under its own tag where company facts lack that tag at that date (tag by tag, not "any debt held")
  const cf = cfOf({ LongTermDebtNoncurrent: [at('2025-12-31', 30696)], ShortTermBorrowings: [at('2025-12-31', 5514)] });
  const own = new Set([...DEBT_LINES].map((t) => `us-gaap:${t}`)), x = mapCandidates(c, new Set(), null, own);
  const r = inject(cf, [{ ...x, facts: x.facts.filter((f) => f.members) }], holdsFor(cf));
  assert.deepEqual(r.added.map((a) => [a.tag, a.val]), [['LongTermDebtAndCapitalLeaseObligationsCurrent', 7120]]);
  assert.equal(balanceAt(r.cf, '2025-12-31').debt.v, 43330); // 30,696 + 7,120 + 5,514 (CAT FY2025)
});

test('D&A: the largest of the D&A tags and of depreciation + amortisation, never a depreciation-only figure beside a fuller one', () => {
  const y = ['2024-04-01', '2025-03-31'], k = { form: '10-K' }, q9 = ['2024-04-01', '2024-12-31'], q4 = ['2025-01-01', '2025-03-31'];
  // a superconductor maker: 3.7 under the DDA tag beside 5.352 of D&A (AMSC FY Mar-21)
  const a = cfOf({ DepreciationDepletionAndAmortization: [dur(...y, 3.7, k)], DepreciationAndAmortization: [dur(...y, 5.352, k)], Depreciation: [dur(...y, 3.7, k)] });
  assert.equal(daField(a, [], yearStarts(a)).y.get(y[1]).value, 5.352);
  // a ratings agency's Q4: the DDA tag filed for the year only, so its quarter is depreciation 15 + amortisation 260 (SPGI Q4-22)
  const b = cfOf({ DepreciationDepletionAndAmortization: [dur(...y, 1013, k)], Depreciation: [dur(...q9, 93), dur(...y, 108, k)], AmortizationOfIntangibleAssets: [dur(...q9, 645), dur(...y, 905, k)] });
  const q = daField(b, [], yearStarts(b)).q.get(q4[1]);
  assert.deepEqual([q.value, q.derived], [275, 'Depreciation + AmortizationOfIntangibleAssets']);
});

test('vintage: a quarter only from two figures of one vintage, else refused with the reason', () => {
  // a nerve-repair company: FY2022 114,437 (its 10-K), recast to 108,809 in a 10-K of 2025; the nine months 84,414 never re-filed after it
  const nine = dur('2022-01-01', '2022-09-30', 84414, { filed: '2022-11-08', accn: 'q3' });
  const fy = [dur('2022-01-01', '2022-12-31', 114437, { form: '10-K', filed: '2023-03-14', accn: 'k23' }), dur('2022-01-01', '2022-12-31', 108809, { form: '10-K', filed: '2025-02-26', accn: 'k25' })];
  const cf = cfOf({ GrossProfit: [nine, ...fy] });
  const g = flowField(cf, ['GrossProfit'], 'USD', [], yearStarts(cf)).q.get('2022-12-31');
  assert.equal(g.value, 30023); assert.match(g.vintage, /as first reported .*2025-02-26 re-based/);
  // the year keeps its latest (recast) figure
  assert.equal(flowField(cf, ['GrossProfit'], 'USD', [], yearStarts(cf)).y.get('2022-12-31').value, 108809);
  // a conglomerate that spun off two businesses: its 10-K (2026-02-17) filed 2025 once; its nine months of 2025, first filed
  // 2025-10-23, were re-based in 2026-10-22: the year less the nine months as first filed (the 10-K re-based only 2024)
  const y24 = ['2024-01-01', '2024-12-31'], k = { form: '10-K' };
  const hon = cfOf({ OperatingIncomeLoss: [dur(...y24, 7000, { ...k, filed: '2025-02-14' }), dur(...y24, 6000, { ...k, filed: '2026-02-17' }), dur('2025-01-01', '2025-12-31', 8127, { ...k, filed: '2026-02-17' }),
    dur('2025-01-01', '2025-09-30', 7031, { filed: '2025-10-23' }), dur('2025-01-01', '2025-09-30', 2563, { filed: '2026-10-22' })] });
  assert.equal(flowField(hon, ['OperatingIncomeLoss'], 'USD', [], yearStarts(hon)).q.get('2025-12-31').value, 1096);
  // had a filing between the first nine months and the 10-K re-based the half year of 2025 too: no two of one vintage, refused
  const h1 = [dur('2025-01-01', '2025-06-30', 4000, { filed: '2025-07-25' }), dur('2025-01-01', '2025-06-30', 3000, { ...k, filed: '2025-12-01', form: '8-K' })];
  const hon2 = cfOf({ OperatingIncomeLoss: [...hon.facts['us-gaap'].OperatingIncomeLoss.units.USD, ...h1.map((x) => ({ ...x, form: '10-Q' }))] });
  const q4 = flowField(hon2, ['OperatingIncomeLoss'], 'USD', [], yearStarts(hon2)).q.get('2025-12-31');
  assert.equal(q4.value, null); assert.match(q4.refused, /no two of the same vintage/);
  // the same nine months never re-filed: the ordinary FY - 9M, as before (nothing restated among the two)
  const plain = cfOf({ OperatingIncomeLoss: [dur(...y24, 7000, { ...k, filed: '2025-02-14' }), dur(...y24, 6000, { ...k, filed: '2026-02-17' }), dur('2025-01-01', '2025-12-31', 8127, { ...k, filed: '2026-02-17' }), dur('2025-01-01', '2025-09-30', 7031, { filed: '2025-10-23' })] });
  assert.equal(flowField(plain, ['OperatingIncomeLoss'], 'USD', [], yearStarts(plain)).q.get('2025-12-31').value, 1096);
  // a 1,000-times scale error put right in a later filing is not a new basis: latest - latest, as before
  const fixedScale = cfOf({ GrossProfit: [{ ...fy[0], val: 114437e3 }, { ...fy[0], accn: 'k25', filed: '2025-02-26' }, nine] });
  assert.equal(flowField(fixedScale, ['GrossProfit'], 'USD', [], yearStarts(fixedScale)).q.get('2022-12-31').value, 30023);
  // nothing restated: as before
  const [a, b, note, why] = sameVintage({ value: 1, start: '2022-01-01', end: '2022-09-30', filed: '2022-11-08' }, { value: 3, start: '2022-01-01', end: '2022-12-31', filed: '2023-03-14' }, [{ filed: '2023-01-01', start: '2022-01-01', end: '2022-06-30' }]);
  assert.deepEqual([a.value, b.value, note, why], [1, 3, null, null]);
});

test('shares: with no diluted count tagged, the basic count when diluted EPS equals basic EPS wherever both are filed', () => {
  // an oil major's new holding company tags one weighted count (XOM 2025: 4,305M; Q3 2026: 4,140M)
  const y = ['2025-01-01', '2025-12-31'], q = ['2026-07-01', '2026-09-30'], k = { form: '10-K' };
  const base = { NetIncomeLoss: [dur(...y, 28844e6, k), dur(...q, 15413e6)], WeightedAverageNumberOfSharesOutstandingBasic: { unit: 'shares', rows: [dur(...y, 4305e6, k), dur(...q, 4140e6)] },
    EarningsPerShareBasic: { unit: 'USD/shares', rows: [dur(...y, 6.70, k), dur(...q, 3.72)] } };
  const s = buildStatements(cfOf({ ...base, EarningsPerShareDiluted: { unit: 'USD/shares', rows: [dur(...y, 6.70, k), dur(...q, 3.72)] } }));
  assert.equal(s.fin.series.diluted_shares.at(-1).value, 4305e6); assert.equal(s.fq.series.diluted_shares.at(-1).value, 4140e6);
  assert.match(s.fq.series.diluted_shares.at(-1).asDiluted, /no dilution/); assert.ok(s.notes.some((x) => /basic weighted shares/.test(x)));
  // a diluted EPS below the basic one: there is dilution, so no basic count stands in for the diluted one
  const t = buildStatements(cfOf({ ...base, EarningsPerShareDiluted: { unit: 'USD/shares', rows: [dur(...y, 6.65, k), dur(...q, 3.72)] } }));
  assert.equal(t.fin.series.diluted_shares.at(-1).value, null);
  assert.equal(basicAsDiluted(cfOf({}), [], new Set(), { diluted_shares: { q: new Map(), y: new Map() }, eps: epsField(cfOf({})) }), null);
});

test('debt: a notes total at least as large as the balance sheet\'s own lines holds them; they are not added to it', () => {
  // a software maker: combined 129,541 = notes payable current 7,199 + long-term notes and loans 122,342 (ORCL FY2026)
  const face = { accn: 'k', lines: ['NotesPayableCurrent', 'LongTermNotesAndLoans'], ext: false };
  assert.equal(B({ DebtLongtermAndShorttermCombinedAmount: 129541, NotesPayableCurrent: 7199, LongTermNotesAndLoans: 122342 }, face).debt.v, 129541);
  // its 10-Q tags no total: the two lines are the debt (ORCL Aug-26: 7,625 + 117,712)
  assert.equal(B({ NotesPayableCurrent: 7625, LongTermNotesAndLoans: 117712 }, face).debt.v, 125337);
});
