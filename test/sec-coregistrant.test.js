// POST-HOC 2026-12-02 (Job B, after the switch to a fresh extract cache misread four companies): the borrowing lines of a
// filing's own XBRL (scripts/sec/xbrl.js). Synthetic filings modelled on the filings' quoted lines:
//   a utility's combined 10-K: "Total long-term debt | 44,075" (the parent) beside "Long-term debt | 20,651" (its
//     co-registrant subsidiary, filed under dei:LegalEntityAxis), read as the parent's;
//   a data-centre REIT: "Secured and other debt, net | 1,591,118" on its June balance sheet, while its September 10-Q's
//     note files 726,000 of secured debt for an acquisition at 30 June (a date that balance sheet does not show); and its
//     us-gaap borrowing lines read twice, under their own tags and again as one mapped non-current total;
//   a geothermal company: its 10-Qs file the non-current lines "Limited and non-recourse" and "Full recourse (less
//     deferred financing costs …)" per debt-type member only, or under company elements whose labels name no debt, and
//     one line twice at two roundings (807,353 and 807,400 thousand).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInstance, parseCalc, candidates, mapCandidates, mapElements, needsMembers, DEBT_LINES } from '../scripts/sec/xbrl.js';

const OWN = new Set([...DEBT_LINES].map((t) => `us-gaap:${t}`));
const ctx = (id, date, dims = {}) => `<context id="${id}"><entity/>${Object.keys(dims).length ? `<segment>${Object.entries(dims).map(([a, m]) => `<xbrldi:explicitMember dimension="${a}">x:${m}</xbrldi:explicitMember>`).join('')}</segment>` : ''}<period><instant>${date}</instant></period></context>`;
const fact = (el, c, v) => `<${el} contextRef="${c}" unitRef="usd">${v}</${el}>`;
const xbrl = (...parts) => `<xbrl><unit id="usd"><measure>iso4217:USD</measure></unit>${parts.join('\n')}</xbrl>`;
const calc = (role, arcs) => `<link:calculationLink xlink:role="http://x/role/${role}">${[...new Set(arcs.flat())].map((e) => `<link:loc xlink:label="${e}" xlink:href="s.xsd#${e.replace(':', '_')}"/>`).join('')}${arcs.map(([f, t]) => `<link:calculationArc xlink:from="${f}" xlink:to="${t}" weight="1"/>`).join('')}</link:calculationLink>`;
const meta = { accn: '0000000001-26-000001', form: '10-Q', filed: '2026-11-05' };

test('a co-registrant\'s line in a combined filing is never read as the parent\'s', () => {
  const inst = parseInstance(xbrl(ctx('p', '2025-12-31'), ctx('v', '2025-12-31', { 'dei:LegalEntityAxis': 'VirginiaPowerMember' }), ctx('o', '2025-12-31', { 'x:CoRegistrantAxis': 'GasCoMember' }),
    '<dei:EntityCentralIndexKey contextRef="o">0000000002</dei:EntityCentralIndexKey>',
    fact('us-gaap:Liabilities', 'p', 90000), fact('us-gaap:Liabilities', 'v', 40000), fact('us-gaap:LongTermDebtAndCapitalLeaseObligations', 'p', 44075),
    fact('us-gaap:LongTermDebtNoncurrent', 'v', 20651), fact('us-gaap:LongTermNotesPayable', 'o', 3000)));
  const arcs = parseCalc(calc('ConsolidatedBalanceSheets', [['us-gaap:Liabilities', 'us-gaap:LongTermDebtAndCapitalLeaseObligations']])
    + calc('VirginiaPowerConsolidatedBalanceSheets', [['us-gaap:Liabilities', 'us-gaap:LongTermDebtNoncurrent']]) + calc('GasCoBalanceSheets', [['us-gaap:Liabilities', 'us-gaap:LongTermNotesPayable']]));
  const c = candidates(inst, arcs, new Map(), meta);
  assert.deepEqual(c.facts.filter((f) => /Debt|Notes/.test(f.el)).map((f) => [f.el, f.val]), [['us-gaap:LongTermDebtAndCapitalLeaseObligations', 44075]]);
  // an extract cached before this rule (format 4) carries the subsidiary's sum: it is not mapped
  const old = { ...c, v: 4, facts: [...c.facts, { el: 'us-gaap:LongTermDebtNoncurrent', start: null, end: '2025-12-31', val: 20651, unit: 'USD', members: 'LegalEntityAxis: VirginiaPowerMember' }] };
  assert.ok(!mapCandidates(old, new Set(), null, OWN).facts.some((f) => f.val === 20651));
});

test('a line filed per member is added up only at a date its balance sheet shows', () => {
  const inst = parseInstance(xbrl(ctx('s', '2026-09-30'), ctx('d', '2025-12-31'), ctx('j', '2026-06-30', { 'us-gaap:AssetAcquisitionAxis': 'CarverJvMember' }),
    ctx('m', '2026-09-30', { 'srt:ProductOrServiceAxis': 'AMember' }), ctx('n', '2026-09-30', { 'srt:ProductOrServiceAxis': 'BMember' }),
    fact('us-gaap:Liabilities', 's', 25000000), fact('us-gaap:Liabilities', 'd', 24000000), fact('us-gaap:SecuredDebt', 's', 1620303), fact('us-gaap:SecuredDebt', 'd', 869068),
    fact('us-gaap:SecuredDebt', 'j', 726000), fact('us-gaap:LineOfCredit', 'm', 1000), fact('us-gaap:LineOfCredit', 'n', 640)));
  const arcs = parseCalc(calc('ConsolidatedBalanceSheets', [['us-gaap:Liabilities', 'us-gaap:SecuredDebt'], ['us-gaap:Liabilities', 'us-gaap:LineOfCredit']]));
  const c = candidates(inst, arcs, new Map(), meta);
  assert.ok(!c.facts.some((f) => f.end === '2026-06-30'));                                   // the acquisition note's 726,000
  assert.deepEqual(c.facts.filter((f) => f.members).map((f) => [f.el, f.end, f.val]), [['us-gaap:LineOfCredit', '2026-09-30', 1640]]);
  const old = { ...c, v: 4, facts: [...c.facts, { el: 'us-gaap:SecuredDebt', start: null, end: '2026-06-30', val: 726000, unit: 'USD', members: 'AssetAcquisitionAxis: CarverJvMember' }] };
  assert.ok(!mapCandidates(old, new Set(), null, OWN).facts.some((f) => f.end === '2026-06-30'));
});

test('a borrowing line read under its own tag and inside a mapped total counts once', async () => {
  const { inject } = await import('../scripts/sec/xbrl.js'), { holdsFor } = await import('../scripts/sec/load-statements.js'), { balanceAt } = await import('../scripts/site/debt.js');
  const inst = parseInstance(xbrl(ctx('s', '2026-09-30'), fact('us-gaap:Liabilities', 's', 25000000), fact('us-gaap:SecuredDebt', 's', 1620303), fact('us-gaap:SeniorNotes', 's', 15809482)));
  const arcs = parseCalc(calc('ConsolidatedBalanceSheets', [['us-gaap:Liabilities', 'us-gaap:SecuredDebt'], ['us-gaap:Liabilities', 'us-gaap:SeniorNotes']]));
  const labels = new Map([['us-gaap:SecuredDebt', ['Secured and other debt, net']], ['us-gaap:SeniorNotes', ['Unsecured senior notes, net']]]);
  const x = mapCandidates(candidates(inst, arcs, labels, meta), new Set(), null, OWN);
  // both readings stay (a 10-Q line its latest 10-K does not show is read through the mapped total only) …
  assert.deepEqual(x.facts.map((f) => [f.tag, f.val]).sort(), [['LongTermDebtNoncurrent', 17429785], ['SecuredDebt', 1620303], ['SeniorNotes', 15809482]]);
  const cf = { cik: 1, facts: { 'us-gaap': { Liabilities: { units: { USD: [{ end: '2026-09-30', val: 25000000, accn: 'x', form: '10-Q', filed: '2026-10-30' }] } } } } };
  const r = inject(cf, [x], holdsFor(cf));
  // … and the balance sheet's own lines are not added beside the total that names them (38.99B for 19.49B before)
  assert.equal(balanceAt(r.cf, '2026-09-30', { accn: 'k', lines: ['SecuredDebt', 'SeniorNotes'], ext: false }).debt.v, 17429785);
});

test('debt lines named by their recourse, net of financing costs, are borrowings; each filed per member only is added up; one line counts once', () => {
  const labels = new Map([['ext:LimitedAndNonRecourse', ['Limited and non-recourse (primarily related to VIEs and less deferred financing costs of $14,887 and $13,488, respectively)', 'Limited And Non-Recourse']],
    ['ext:FullRecourseLessDeferredFinancingCosts', ['Full recourse (less deferred financing costs of $3,395 and $4,248, respectively)', 'Full Recourse, Less Deferred Financing Costs']],
    ['ext:LongTermDebtWithFullRecourseNoncurrent', ['Full recourse (less deferred financing costs of $5,002 and $3,056, respectively)', 'Long Term Debt With Full Recourse Noncurrent']],
    ['ext:LiabilitiesOfVieWithoutRecourse', ['Liabilities of consolidated VIEs for which creditors do not have recourse']]]);
  const m = mapElements({ arcs: parseCalc(calc('ConsolidatedBalanceSheets', [...labels.keys()].map((e) => ['us-gaap:Liabilities', e]))), labels,
    facts: [...labels.keys()].map((el) => ({ el, unit: 'USD' })) });
  assert.deepEqual(m.map((x) => [x.element, x.target]), [['ext:LimitedAndNonRecourse', 'LongTermDebtNoncurrent'], ['ext:FullRecourseLessDeferredFinancingCosts', 'LongTermDebtNoncurrent'],
    ['ext:LongTermDebtWithFullRecourseNoncurrent', 'LongTermDebtNoncurrent']]);
  // a 10-Q that files its non-current lines per debt-type member only: each is added up, then the lines are added
  const inst = parseInstance(xbrl(ctx('i', '2023-06-30'), ctx('a', '2023-06-30', { 'us-gaap:LongtermDebtTypeAxis': 'SeniorUnsecuredBondsMember' }),
    ctx('b', '2023-06-30', { 'us-gaap:LongtermDebtTypeAxis': 'SeniorSecuredNotesMember' }), ctx('r', '2023-06-30', { 'us-gaap:LongtermDebtTypeAxis': 'ConvertibleSeniorNotesMember' }),
    fact('us-gaap:Liabilities', 'i', 2593594), fact('ext:LongTermDebtWithFullRecourseNoncurrent', 'a', 691934), fact('ext:LimitedAndNonRecourse', 'b', 484078),
    fact('us-gaap:ConvertibleLongTermNotesPayable', 'r', 421957), fact('ext:FullRecourseLessDeferredFinancingCosts', 'i', 841210), fact('ext:FullRecourseLessDeferredFinancingCosts', 'i', 841200)));
  const arcs = parseCalc(calc('ConsolidatedBalanceSheets', [['us-gaap:Liabilities', 'ext:LongTermDebtWithFullRecourseNoncurrent'], ['us-gaap:Liabilities', 'ext:LimitedAndNonRecourse'],
    ['us-gaap:Liabilities', 'us-gaap:ConvertibleLongTermNotesPayable'], ['us-gaap:Liabilities', 'ext:FullRecourseLessDeferredFinancingCosts']]));
  const c = candidates(inst, arcs, labels, meta), x = mapCandidates(c, new Set(), null, OWN);
  assert.equal(c.v, 6); // (format 6, POST-HOC 2026-12-06: share counts kept)
  assert.deepEqual(x.facts.map((f) => [f.tag, f.val]).sort(), [['ConvertibleLongTermNotesPayable', 421957], ['LongTermDebtNoncurrent', 691934 + 484078 + 841210]]);
  // a cached format-4 extract whose balance sheet shows a company borrowing line with no plain fact is read again
  const v4 = { ...c, v: 4, facts: c.facts.filter((f) => !f.members) };
  assert.ok(needsMembers(v4));
  assert.ok(!needsMembers({ ...v4, arcs: v4.arcs.filter((a) => a.to !== 'ext:LongTermDebtWithFullRecourseNoncurrent' && a.to !== 'ext:LimitedAndNonRecourse') }));
  assert.ok(!needsMembers(c));
});

// ---- Job C: a later 10-K's tag error is not a restatement (a solar-inverter maker's FY2024 10-K tags its 2022 "Segments
// operating profit | 441,725" as NetIncomeLoss, while the same filing prints "Net income (loss) | … | 93,779" and tags
// net income to common stockholders 93,779 for 2022)
import { buildStatements, addDays } from '../scripts/sec/statements.js';
test('statements: a net income "restated" by a filing that tags its own net income to common at the old figure keeps the old figure', () => {
  const row = (val, accn, filed) => ({ start: '2022-01-01', end: '2022-12-31', val, accn, form: '10-K', filed, fy: 2022, fp: 'FY' });
  const cf = (nic2025) => ({ cik: 1, entityName: 'Synthetic Co', facts: { 'us-gaap': {
    NetIncomeLoss: { units: { USD: [row(93779e3, 'a-23', '2023-02-22'), row(93779e3, 'a-24', '2024-02-26'), row(441725e3, 'a-25', '2025-02-25')] } },
    NetIncomeLossAvailableToCommonStockholdersBasic: { units: { USD: [row(93779e3, 'a-23', '2023-02-22'), row(nic2025, 'a-25', '2025-02-25')] } },
    Revenues: { units: { USD: [row(3110279e3, 'a-23', '2023-02-22')] } } } } });
  const ni = (c) => { const s = buildStatements(c); return s.fin.series.net_income[s.fin.ends.indexOf('2022-12-31')]; };
  const x = ni(cf(93779e3));
  assert.equal(x.value, 93779e3);
  assert.match(x.tagError, /441725000/);
  // a real restatement restates net income to common too: the latest figure stands
  const y = ni(cf(441725e3));
  assert.equal(y.value, 441725e3); assert.equal(y.tagError, undefined);
  assert.equal(addDays('2022-12-31', 1), '2023-01-01');
});

test('debt: a current total the loader mapped from a filing\'s own lines is one line beside the others, not the whole', async () => {
  const { balanceAt } = await import('../scripts/site/debt.js');
  const E = '2026-09-30', row = (val, element) => ({ end: E, val, accn: 'q', form: '10-Q', filed: '2026-10-30', ...(element ? { element } : {}) });
  const cf = (tags) => ({ cik: 1, facts: { 'us-gaap': Object.fromEntries(Object.entries(tags).map(([t, r]) => [t, { units: { USD: [r] } }])) } });
  // a utility's 10-Q: "Total long-term debt | 48,939", "Securities due within one year | 2,399", "Short-term debt | 3,308", a line of credit of 0
  assert.equal(balanceAt(cf({ LongTermDebtAndCapitalLeaseObligations: row(48939), LongTermDebtAndCapitalLeaseObligationsCurrent: row(2399), ShortTermBorrowings: row(3308),
    DebtCurrent: row(0, 'us-gaap:LinesOfCreditCurrent') }), E).debt.v, 54646);
  // a geothermal company: its current lines mapped, its commercial paper beside them
  assert.equal(balanceAt(cf({ LongTermDebtNoncurrent: row(2316788, 'ext:LimitedAndNonRecourse + ext:FullRecourseLessDeferredFinancingCosts + us-gaap:ConvertibleLongTermNotesPayable'),
    DebtCurrent: row(669291, 'us-gaap:ConvertibleNotesPayableCurrent + ext:CurrentPortionOfLongTermDebtWithLimitedAndNonrecourse'), CommercialPaper: row(99987), OtherShortTermBorrowings: row(0) }), E).debt.v, 3086066);
  // a filed DebtCurrent (company facts, or the filing's own element) is still the whole of the current debt
  assert.equal(balanceAt(cf({ LongTermDebtNoncurrent: row(100), DebtCurrent: row(50), ShortTermBorrowings: row(20) }), E).debt.v, 150);
  assert.equal(balanceAt(cf({ LongTermDebtNoncurrent: row(100), DebtCurrent: row(50, 'us-gaap:DebtCurrent'), ShortTermBorrowings: row(20) }), E).debt.v, 150);
  // a line the mapped total names is not added again
  assert.equal(balanceAt(cf({ LongTermDebtNoncurrent: row(100), DebtCurrent: row(70, 'us-gaap:ShortTermBorrowings + ext:Notes'), ShortTermBorrowings: row(20) }), E).debt.v, 170);
});

test('debt: lines shown apart are not added beside a tagged figure that is exactly their total', async () => {
  const { balanceAt } = await import('../scripts/site/debt.js');
  const E = '2026-09-30', row = (val, element) => ({ end: E, val, accn: 'q', form: '10-Q', filed: '2026-11-10', ...(element ? { element } : {}) });
  const cf = (tags) => ({ cik: 1, facts: { 'us-gaap': Object.fromEntries(Object.entries(tags).map(([t, r]) => [t, { units: { USD: [r] } }])) } });
  // a solar maker's 10-Q: "Convertible notes | 495,140", "Long-term debt | 101,116", "Long-term debt - related party | 55,531",
  // "Current portion of long-term debt | 51,698"; company facts tag LongTermDebtNoncurrent 651,787, the three together
  const tags = { LongTermDebtNoncurrent: row(651787), LongTermDebtCurrent: row(51698), OtherLongTermDebtNoncurrent: row(156647, 'us-gaap:OtherLongTermDebtNoncurrent'),
    ConvertibleLongTermNotesPayable: row(495140, 'us-gaap:ConvertibleLongTermNotesPayable') };
  const face = { accn: 'k', lines: ['LongTermDebtCurrent', 'OtherLongTermDebtNoncurrent', 'ConvertibleLongTermNotesPayable'], ext: false };
  assert.equal(balanceAt(cf(tags), E, face).debt.v, 703485);
  // a line that is apart from the total is still added (the total is not their sum)
  assert.equal(balanceAt(cf({ ...tags, LongTermDebtNoncurrent: row(156647) }), E, { ...face, lines: ['ConvertibleLongTermNotesPayable'] }).debt.v, 156647 + 51698 + 495140);
});
