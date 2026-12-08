// Debt and cash: for a stock that carries the "heavy debt" signal (scripts/site/signals.js), what it earns in cash, what
// it spends and what it owes, read from the company's OWN filings at the SEC (the XBRL "company facts" of its 10-K and
// 10-Q). The owner approved the panel on a preview for Oracle (2026-11-30) and asked for accuracy: every number a filed
// one, nothing from memory, and a reason wherever a number is missing.
//   node scripts/site/debt.js <computed.json> <export dir> [cache dir]   writes <export dir>/azdebt/b00.json … b31.json
// The result names stocks of the private list: it is saved as the artifact documents azdebt/bNN, never committed.
//
// The rules, all fixed before the first run on the real list (anything changed after it is marked POST-HOC):
//   which stocks   the US stocks whose heavy-debt signal applies, taken from the snapshot itself (buildSnapshot), not
//                  from a second copy of the rule.
//   a fact         a US-dollar us-gaap fact with no segment (company facts carries only those). When the same period is
//                  filed more than once (a restated year), the latest filing wins. Each number keeps its period end,
//                  form, filing date, accession number and tag.
//   a fiscal year  a period of 350 to 380 days reported in an annual form (10-K, 20-F, 40-F or its amendment, fiscal
//                  period FY) that has cash from operations. The last 8 are kept; a year end less than 300 days before
//                  the next one (a changed year end) is dropped. The latest year is named as the company's own annual
//                  report names it (its fiscal-year focus, when that is the calendar year of the year end or the one
//                  before; else the calendar year of the year end); earlier years count back from it.
//   flows, by year cash from operations: NetCashProvidedByUsedInOperatingActivities, else its ContinuingOperations form.
//                  capital expenditures: PaymentsToAcquirePropertyPlantAndEquipment, else
//                  PaymentsToAcquireProductiveAssets (the panel says so when the second was used); a negative payment
//                  is not read. interest expense: InterestExpense, else InterestExpenseNonoperating, else
//                  InterestExpenseDebt. operating income: OperatingIncomeLoss. Always the first that exists for the year.
//   balance sheet  one date for all its parts: the latest date, not before the latest fiscal year end, in a 10-K, 10-Q,
//                  20-F or 40-F at which BOTH cash and borrowings can be read. Lease liabilities are read at the latest
//                  such date that also has them; when that is an earlier date, net debt with leases carries that date.
//   borrowings     the first of these that can be read at the date (the row says which, and its tags):
//                  1. DebtLongtermAndShorttermCombinedAmount: the company's own total of long- and short-term debt.
//                  2. debt due after a year + debt due within a year. After a year: LongTermDebtNoncurrent, else
//                     LongTermDebtAndCapitalLeaseObligations, else LongTermNotesPayable. Within a year: DebtCurrent
//                     (which already holds both parts); else current maturities (LongTermDebtCurrent, else
//                     LongTermDebtAndCapitalLeaseObligationsCurrent, else NotesPayableCurrent) plus short-term
//                     borrowings (ShortTermBorrowings, else CommercialPaper). When no within-a-year tag exists but
//                     LongTermDebt does and is the larger, LongTermDebt replaces the after-a-year figure.
//                  3. LongTermDebt (by its definition all long-term debt, current maturities included; else
//                     LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities) plus short-term borrowings.
//                  Nothing is added twice: one tag per part. Known limits, said on the page's source line: a company
//                  that shows part of its debt under a tag not listed here (convertible notes or a credit line shown
//                  apart, its own extension tag) is understated, and so is one that tags only its non-current debt as
//                  LongTermDebt. A debt tag that includes capital leases already holds the finance leases: they are
//                  not added again.
//   cash           CashCashEquivalentsAndShortTermInvestments; else CashAndCashEquivalentsAtCarryingValue plus the
//                  first of ShortTermInvestments, MarketableSecuritiesCurrent,
//                  AvailableForSaleSecuritiesDebtSecuritiesCurrent, AvailableForSaleSecuritiesCurrent.
//   leases         operating: OperatingLeaseLiability, else its Noncurrent part plus its Current part. finance: the same
//                  with FinanceLeaseLiability; none tagged counts as none.
//   orders         RevenueRemainingPerformanceObligation at its latest date not before the latest fiscal year end.
//   no numbers     no SEC company number for the ticker; no XBRL facts; an IFRS filer (ifrs-full tags; not read yet); a
//                  filer in another currency; fewer than 3 fiscal years with both cash from operations and capital
//                  expenditures: each is a row with only its reason.
// The panel (debtPanel) adds: no panel numbers when the latest fiscal year has no capital expenditures tagged, or ended
// more than 20 months before the day the facts were read (a company that stopped filing). Capital expenditures per 1 of
// operating cash = capital expenditures / cash from operations, for the latest year and the one two years before it;
// not read when operating cash is zero or negative. Interest cover = operating income / interest expense of the latest
// year, read only when both are positive. Net debt = borrowings - cash; with leases = + operating + finance leases.
//
// POST-HOC, after the first run on the real list (128 stocks, 2026-11-30). Each change answers something that run showed:
//   leases         were read only at a date that also had cash and borrowings; when the latest balance sheet did not tag
//                  them, net debt with leases fell back to an OLDER date for all three (one company: net cash of $0.9bn
//                  at its year end beside net debt of $3.4bn nine months later). Now the leases are read at the latest
//                  date not before the fiscal year end that tags them, and added to the net debt of the balance-sheet
//                  date; when the two dates differ the page says both.
//   an older date  when the date read is not the company's latest balance sheet (its newest report tags its borrowings
//                  in a way this rule does not read: Oracle's 10-Q of 31 Aug 2026), the row keeps that later date and
//                  the tile says so.
//   the same debt  current maturities and short-term borrowings of exactly the same amount at the same date are one
//   twice          debt under two tags (one company): counted once.
//   short-term     when ShortTermBorrowings is not tagged: CommercialPaper plus OtherShortTermBorrowings (one company
//                  had 9% of its debt under the second).
//   cash           after CashAndCashEquivalentsAtCarryingValue: Cash, then
//                  CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents (the page then says restricted cash is
//                  inside). Five companies had no cash read without these two.
//   cross-check    the borrowings rule cannot tell when a company shows part of its debt under another tag: of the 87
//                  totals read, 17 stand more than 10% from the data source's total debt (convertible notes or loans
//                  shown apart: one reads as $73m where the company also tags $445m of convertible debt; an older
//                  balance sheet; a vendor figure not yet updated). So a total is shown only when it agrees with the
//                  data source's own total debt (the quote's total_debt_fq) within 10%, with the leases or without
//                  them (the source leaves leases out when the quarter does not tag them). Otherwise the tile says the
//                  two disagree, gives both figures, and shows no net debt. No vendor number is ever shown as the
//                  company's: it only decides whether the filed sum is trusted. With no vendor total, no check.
//   a lease error  one filing tags its operating lease liability a thousand times too large. A lease liability larger
//                  than the company's total liabilities at that date is not read, and the tile says so.
//   interest cover an operating loss is said first, with the interest expense when it is tagged.
// POST-HOC, 2026-12-01 (sixth round), the panel only:
//   notes & loans  debt due after a year adds LongTermNotesAndLoans after LongTermNotesPayable. Oracle tags its
//                  non-current debt so in every 10-Q since at least Aug 2022 (LongTermNotesPayable only in its 10-Ks),
//                  so its panel fell back to the 10-K's year end ($129,541m at 31 May 2026) instead of its latest 10-Q
//                  ($125,337m at 31 Aug 2026). Read only by extract (balanceAt `notes`): the statements (with `face`,
//                  where the tag is already a balance-sheet line added beside the rule's parts), the loader's
//                  holdsFor, sector.js and change.js read balanceAt as before, so nothing there is counted twice.
// NOT changed, left to the owner: capital expenditures under other tags (PaymentsToAcquireOtherProductiveAssets,
// PaymentsForProceedsFromProductiveAssets, PaymentsToAcquireMachineryAndEquipment, PaymentsForCapitalImprovements…) and
// interest tagged only net of interest income (InterestIncomeExpenseNonoperatingNet) or as InterestAndDebtExpense,
// InterestExpenseBorrowings, InterestExpenseOperating: those companies get a reason, not a number.
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { SEC_CUR } from '../../engine/sec-facts.js'

const ANNUAL = /^(10-K|20-F|40-F)(\/A)?$/, PERIODIC = /^(10-K|10-Q|20-F|40-F)(\/A)?$/
const CFO = ['NetCashProvidedByUsedInOperatingActivities', 'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations']
const CAPEX = ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets']
const INTEREST = ['InterestExpense', 'InterestExpenseNonoperating', 'InterestExpenseDebt']
const CASH = ['CashCashEquivalentsAndShortTermInvestments', 'CashAndCashEquivalentsAtCarryingValue', 'Cash', 'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents']
const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5
const units = (cf, tag) => cf.facts?.['us-gaap']?.[tag]?.units ?? {}
const newest = (rows) => rows.reduce((b, x) => (!b || x.filed > b.filed || (x.filed === b.filed && x.accn > b.accn) ? x : b), null)
const fact = (x, tag) => x && { v: x.val, end: x.end, form: x.form, filed: x.filed, tag, accn: x.accn, ...(x.element ? { element: x.element } : {}) }
const yearLong = (x) => x.start && ANNUAL.test(x.form) && x.fp === 'FY' && days(x.start, x.end) >= 350 && days(x.start, x.end) <= 380
const flow = (cf, tag, end) => fact(newest((units(cf, tag).USD ?? []).filter((x) => x.end === end && yearLong(x))), tag)
const instant = (cf, tag, end) => fact(newest((units(cf, tag).USD ?? []).filter((x) => x.end === end && !x.start && PERIODIC.test(x.form))), tag)
const firstOf = (read, cf, tags, end, ok = () => true) => { for (const t of tags) { const x = read(cf, t, end); if (x && ok(x)) return x } return null }
const sum = (parts) => parts.reduce((a, p) => a + p.v, 0)

// the borrowing tags the rule above reads (POST-HOC 2026-12-01, fifth round: a balance-sheet line under any other tag is
// one the rule never reads, so it can be added beside them; balanceAt `face`)
const CHAIN = new Set(['DebtLongtermAndShorttermCombinedAmount', 'LongTermDebtNoncurrent', 'LongTermDebtAndCapitalLeaseObligations', 'LongTermNotesPayable', 'DebtCurrent',
  'LongTermDebtCurrent', 'LongTermDebtAndCapitalLeaseObligationsCurrent', 'NotesPayableCurrent', 'ShortTermBorrowings', 'CommercialPaper', 'OtherShortTermBorrowings',
  'LongTermDebt', 'LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities'])
const TOTALS = new Set(['DebtLongtermAndShorttermCombinedAmount', 'LongTermDebt', 'LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities'])

/** Borrowings, cash and lease liabilities at one balance-sheet date; a part that cannot be read is null.
 *  POST-HOC (2026-12-01, fifth round, after the SEC accuracy study: every SEC debt miss was a line left out or counted twice):
 *   - the combined tag stands only when the lines tagged at the date do not add up to more (a retailer tags its long-term
 *     debt, current part included, as DebtLongtermAndShorttermCombinedAmount and its $6.6B of short-term borrowings apart);
 *   - cash adds the LARGEST of the current securities tags the Shariah screen reads (engine/sec-facts.js SEC_CUR: they
 *     can nest), so a chip maker's $39B of current debt securities (DebtSecuritiesCurrent) count;
 *   - `face` ({ lines: us-gaap debt elements of the latest 10-K's balance sheet, ext: whether it shows an extension debt
 *     line too }, from the statements loader): a balance-sheet line under a tag the rule does not read (convertible notes,
 *     a secured term loan) is added beside the rule's parts, and a line the rule reads but skipped is added when every
 *     part it used is a balance-sheet line too (they are siblings); a line equal to a part (to 0.1%) is that part. With a
 *     face of us-gaap lines only, debt due within a year alone, or such lines alone, is the company's whole debt (a
 *     tester maker's $200M of short-term debt, its only borrowing). Extras that would take the borrowings above the
 *     total liabilities are not added. */
export function balanceAt(cf, end, face = null, notes = false) {
  const I = (tag) => instant(cf, tag, end), F = (...tags) => firstOf(instant, cf, tags, end), all = (...p) => p.filter(Boolean)
  const whole = I(CASH[0]), plain = F(...CASH.slice(1))
  const sec = [...SEC_CUR, 'AvailableForSaleSecuritiesCurrent'].map(I).filter(Boolean).sort((a, b) => b.v - a.v)[0]
  const cash = whole ? [whole] : plain ? all(plain, sec) : null
  const comb = I('DebtLongtermAndShorttermCombinedAmount'), after = F('LongTermDebtNoncurrent', 'LongTermDebtAndCapitalLeaseObligations', 'LongTermNotesPayable', ...(notes ? ['LongTermNotesAndLoans'] : []))
  const within = I('DebtCurrent'), maturing = F('LongTermDebtCurrent', 'LongTermDebtAndCapitalLeaseObligationsCurrent', 'NotesPayableCurrent')
  const stb = I('ShortTermBorrowings'), short = stb ? (stb.v === maturing?.v ? [] : [stb]) : all(I('CommercialPaper'), I('OtherShortTermBorrowings'))
  const total = F('LongTermDebt', 'LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities')
  // (POST-HOC 2026-12-02, Job B) a DebtCurrent the loader mapped from a filing's own current borrowing lines (its element
  // names them, not us-gaap:DebtCurrent) is one line of the balance sheet, not its whole current debt: a utility's 10-Q
  // line of credit of 0, mapped so, dropped "Securities due within one year | 2,399" and "Short-term debt | 3,308"
  // (and a line company facts tag at the mapped line's own figure is that line, tagged twice: a company's
  // OtherNotesPayableCurrent 125,341 mapped, beside NotesPayableCurrent 125,341)
  const lineOnly = !!within?.element && within.element !== 'us-gaap:DebtCurrent', inWithin = (x) => lineOnly && x !== within && (String(within.element).split(' + ').includes(`us-gaap:${x.tag}`) || Math.abs(x.v - within.v) <= 0.001 * Math.max(Math.abs(within.v), 1))
  // (POST-HOC 2026-12-06) likewise a LongTermDebtNoncurrent mapped from a filing's own lines (its element names them) is
  // those lines, not the whole: a us-gaap non-current line of the chain it does not name is added beside it (a mining
  // company's related-party note of 0, read once "related party" no longer kept its label out, had taken the place of
  // "Notes payable, net of current portion | 6,500,000" at 31 March 2025)
  const afterOnly = !!after?.element && after.element !== `us-gaap:${after.tag}`
  const nextTo = afterOnly ? ['LongTermDebtAndCapitalLeaseObligations', 'LongTermNotesPayable', ...(notes ? ['LongTermNotesAndLoans'] : [])].map(I)
    .filter((x) => x && !String(after.element).split(' + ').includes(`us-gaap:${x.tag}`) && Math.abs(x.v - after.v) > 0.001 * Math.max(Math.abs(after.v), 1)) : []
  const lines = after ? (within && !lineOnly ? [after, ...nextTo, within] : [...all(after, ...nextTo, within, maturing), ...short].filter((x) => !inWithin(x))) : null, whole1 = face && !face.ext
  let debt = null
  if (comb && !(lines && sum(lines) > comb.v)) debt = { how: 'its own total of long- and short-term debt', parts: [comb] }
  else if (after && !within && !maturing && total && total.v > after.v) debt = { how: 'all long-term debt plus short-term borrowings', parts: [total, ...short] }
  else if (after) debt = { how: 'debt due after a year plus debt due within a year', parts: lines }
  else if (total) debt = { how: 'all long-term debt plus short-term borrowings', parts: [total, ...short] }
  // (POST-HOC 2026-12-02: a DebtCurrent mapped from one current line is one line here too: a medical-device maker's
  // "Convertible senior notes and loans payable at fair value | 2,627" beside "Promissory notes and other | 399")
  else if (whole1 && (within || maturing || short.length)) debt = { how: 'debt due within a year (its balance sheet shows no other borrowing line)', parts: within && !lineOnly ? [within] : [...all(within, maturing), ...short].filter((x) => !inWithin(x)) }
  if (face?.lines?.length) {
    const used = debt?.parts ?? [], same = (x) => used.some((p) => Math.abs(p.v - x.v) <= 0.001 * Math.max(Math.abs(p.v), 1))
    const siblings = used.every((p) => face.lines.includes(p.tag))
    // (POST-HOC 2026-12-02, Job B) nor a line that a used total of a filing's own lines already names (its element
    // "us-gaap:SecuredDebt + us-gaap:SeniorNotes …": a REIT's four lines counted twice, 38.99B for 19.49B)
    const named = (t) => used.some((p) => String(p.element ?? '').split(' + ').includes(`us-gaap:${t}`))
    const extra = face.lines.filter((t) => !used.some((p) => p.tag === t) && !named(t) && (!CHAIN.has(t) || siblings)).map(I).filter((x) => x && x.v > 0 && !same(x))
    // a total tag of the notes (not a balance-sheet line itself) at least as large as the balance sheet's own lines holds
    // them (a software maker's combined 129,541 = 7,199 + 122,342 of its two lines); a smaller one cannot (a server
    // maker's combined 208 beside 1,701 of convertible notes)
    const tot = used.filter((p) => TOTALS.has(p.tag) && !face.lines.includes(p.tag)), shown = sum(face.lines.map(I).filter(Boolean))
    const cap = I('Liabilities'), withExtra = sum(used) + sum(extra)
    // (POST-HOC 2026-12-02, Job B) nor beside a used figure that is not a balance-sheet line and equals their sum: their
    // total, tagged apart (a solar maker's LongTermDebtNoncurrent 651,787 = 495,140 + 101,116 + 55,531, its three lines)
    const holds = used.some((p) => !face.lines.includes(p.tag) && Math.abs(p.v - sum(extra)) <= 0.001 * Math.abs(p.v))
    if (extra.length && !holds && !(tot.length && sum(tot) >= shown) && !(cap && withExtra > cap.v) && (debt || whole1)) debt = { how: `${debt ? `${debt.how}, ` : ''}${debt ? 'plus ' : ''}the borrowing lines its balance sheet shows apart`, parts: [...used, ...extra] }
  }
  const pair = (name) => { const t = I(name); if (t) return [t]; const n = I(`${name}Noncurrent`); return n ? all(n, I(`${name}Current`)) : null }
  const val = (parts, more = {}) => (parts ? { v: sum(parts), ...more, parts } : null)
  const cap = F('Liabilities', 'LiabilitiesAndStockholdersEquity'), opl = val(pair('OperatingLeaseLiability'))
  return { end, cash: val(cash, plain?.tag === CASH[3] && !whole ? { restricted: true } : {}), debt: debt && val(debt.parts, { how: debt.how, ...(debt.parts.some((p) => /CapitalLease/.test(p.tag)) ? { leaseIn: true } : {}) }), opl: cap && opl?.v > cap.v ? null : opl, finl: val(pair('FinanceLeaseLiability')), ...(cap && opl?.v > cap.v ? { oplBad: true } : {}) }
}

/** The filed figures of one company, from its SEC company facts (data.sec.gov/api/xbrl/companyfacts): a row for the
 *  private document azdebt/bNN. `at` is the day the facts were read, YYYY-MM-DD. */
export function extract(cf, at) {
  if (!cf?.facts) return { at, none: 'The SEC has no XBRL facts for this company' }
  const base = { cik: cf.cik == null ? null : String(cf.cik).padStart(10, '0'), name: cf.entityName ?? null, at }
  const cfoUnits = CFO.flatMap((t) => Object.entries(units(cf, t))), annual = cfoUnits.filter(([u]) => u === 'USD').flatMap(([, rows]) => rows).filter(yearLong)
  if (!annual.length) {
    const other = cfoUnits.find(([u, rows]) => u !== 'USD' && rows.some(yearLong))?.[0]
    return { ...base, none: other ? `It files in ${other}, not US dollars; its figures are not read yet` : cf.facts['ifrs-full'] ? 'It files under IFRS; these tags are not read yet' : 'No annual cash from operations is tagged in its SEC filings' }
  }
  const ends = []
  for (const e of [...new Set(annual.map((x) => x.end))].sort().reverse()) if (!ends.length || days(e, ends.at(-1)) >= 300) ends.push(e)
  const last = ends[0], endYear = +last.slice(0, 4), own = annual.filter((x) => x.end === last).reduce((b, x) => (!b || x.filed < b.filed ? x : b), null).fy
  const lastY = own === endYear || own === endYear - 1 ? own : endYear
  const fy = ends.slice(0, 8).reverse().map((end) => {
    const r = { y: lastY - Math.round(days(end, last) / 365.25), end, cfo: firstOf(flow, cf, CFO, end), capex: firstOf(flow, cf, CAPEX, end, (x) => x.v >= 0), int: firstOf(flow, cf, INTEREST, end), oi: flow(cf, 'OperatingIncomeLoss', end) }
    return Object.fromEntries(Object.entries(r).filter(([, v]) => v != null))
  })
  const both = fy.filter((r) => r.cfo && r.capex).length
  if (both < 3) return { ...base, none: both ? `Only ${both} of its fiscal years ${both === 1 ? 'has' : 'have'} both cash from operations and capital expenditures under the tags this panel reads: 3 are needed`
    : 'Its annual filings do not tag capital expenditures under either of the two names this panel reads (payments to acquire property, plant and equipment; payments to acquire productive assets)' }
  // the balance sheet: the latest date since the year end with cash and borrowings; the leases at the latest date that tags them
  const dates = [...new Set(CASH.flatMap((t) => units(cf, t).USD ?? []).filter((x) => !x.start && PERIODIC.test(x.form) && x.end >= last).map((x) => x.end))].sort().reverse().map((d) => balanceAt(cf, d, null, true))
  const bal = dates.find((b) => b.cash && b.debt), leased = dates.find((b) => b.opl)
  const rpoEnd = (units(cf, 'RevenueRemainingPerformanceObligation').USD ?? []).filter((x) => !x.start && PERIODIC.test(x.form) && x.end >= last).map((x) => x.end).sort().pop()
  const rpo = rpoEnd ? instant(cf, 'RevenueRemainingPerformanceObligation', rpoEnd) : null
  return { ...base, fy, bal: bal ? { ...bal, ...(bal.end < dates[0].end ? { later: dates[0].end } : {}) } : { why: !dates.length ? `Its cash is not tagged at or after ${last}, its latest fiscal year end` : `Its borrowings are not tagged in a way this panel reads at or after ${last}, its latest fiscal year end` },
    ...(bal && !bal.opl && leased ? { lease: { end: leased.end, opl: leased.opl, finl: leased.finl } } : {}), ...(bal && !bal.opl && !leased && dates.some((b) => b.oplBad) ? { leaseBad: dates.find((b) => b.oplBad).end } : {}), ...(rpo ? { rpo } : {}) }
}

/** What the page draws for a heavy-debt stock: { none: reason }, or the yearly bars, the claim's numbers, the three
 *  tiles' numbers (each a value or its reason) and the filings they came from. s.debtFacts is the row extract() made. */
export function debtPanel(s) {
  const f = s.debtFacts
  if (!f) return { none: 'Its SEC filings have not been read for this panel yet' }
  if (f.none) return { none: f.none }
  const L = f.fy.at(-1), v = (x) => x?.v ?? null
  if (!L.capex) return { none: `Its capital expenditures are not tagged for fiscal ${L.y}, its latest year at the SEC` }
  if (days(L.end, f.at) > 610) return { none: `Its latest annual figures at the SEC are for the year ended ${L.end}: too old to show as where it stands` }
  const point = (r) => ({ y: r.y, capex: r.capex.v, cfo: r.cfo.v, r: r.cfo.v > 0 ? +(r.capex.v / r.cfo.v).toFixed(4) : null })
  const E = f.fy.find((r) => r.y === L.y - 2 && r.cfo && r.capex)
  const loss = L.oi && !(L.oi.v > 0)
  const cover = loss ? { why: `It had no operating income in fiscal ${L.y} to set against its interest expense`, oi: L.oi.v, int: v(L.int) }
    : !L.oi ? { why: `Its operating income is not tagged for fiscal ${L.y}` } : !L.int ? { why: `Its interest expense is not tagged on its own for fiscal ${L.y}` }
      : !(L.int.v > 0) ? { why: `Its tagged interest expense for fiscal ${L.y} is not a positive number` } : { v: +(L.oi.v / L.int.v).toFixed(2), oi: L.oi.v, int: L.int.v }
  // net debt at the balance-sheet date; the leases from the latest date that tags them; shown only when the filed total
  // agrees with the data source's own total debt (see "cross-check" in the header)
  const b = f.bal, ls = b.opl ? b : f.lease ?? null, lease = ls && b.debt ? ls.opl.v + (b.debt.leaseIn ? 0 : v(ls.finl) ?? 0) : null
  const vendor = s.q?.total_debt_fq, near = (x) => Math.abs(x / vendor - 1) <= 0.1
  const off = b.debt && vendor > 0 && !near(b.debt.v) && !near(b.debt.v + (lease ?? 0))
    ? { why: 'The debt tags read here do not add up to the total debt the data source reports for it, so part of its debt is probably under tags this panel does not read; no net debt is shown', read: b.debt.v + (lease ?? 0), vendor, end: b.end } : null
  const nd = b.why ? { why: b.why } : off ?? { v: b.debt.v - b.cash.v, end: b.end, debt: b.debt.v, cash: b.cash.v, ...(b.cash.restricted ? { restricted: true } : {}), ...(b.later ? { later: b.later } : {}) }
  const ndl = nd.why ? nd : lease == null ? { why: f.leaseBad ? `The operating lease liability tagged in its filing for ${f.leaseBad} is larger than its total liabilities, an error in the filing, so no leases are added` : `No operating lease liability is tagged in its filings since ${L.end}, so no leases are added` }
    : { ...nd, v: nd.v + lease, lease, ...(ls.end !== b.end ? { leaseEnd: ls.end } : {}), ...(b.debt.leaseIn ? { leaseIn: true } : {}) }
  const of = (x) => ({ form: x.form, end: x.end, filed: x.filed })
  return { name: f.name, at: f.at, end: L.end, years: f.fy.map((r) => [r.y, v(r.capex), v(r.cfo)]), last: point(L), prev: E ? point(E) : null, fcf: L.cfo.v - L.capex.v,
    ...(f.fy.some((r) => r.capex?.tag === CAPEX[1]) ? { productive: true } : {}), cover, nd, ndl, rpo: f.rpo ? { v: f.rpo.v, end: f.rpo.end } : null, ...(!nd.why ? { how: b.debt.how } : {}),
    src: [{ k: 'year', ...of(L.cfo) }, ...(!nd.why ? [{ k: 'bal', ...of(b.debt.parts[0]) }] : []), ...(!nd.why && ls && ls !== b ? [{ k: 'lease', ...of(ls.opl.parts[0]) }] : []), ...(f.rpo ? [{ k: 'rpo', ...of(f.rpo) }] : [])] }
}

// (a function, not a top-level await: snapshot.js imports this file, so this file must finish loading before it asks for snapshot.js)
async function main() {
  const [file, dir, cache = `${dir}/../sec-facts`] = process.argv.slice(2)
  if (!file || !dir) { console.error('usage: node scripts/site/debt.js <computed.json> <export dir> [cache dir]'); process.exit(1) }
  const { getter } = await import('../shariah/sec-lib.js'), { buildSnapshot, bucketOf, dbBucketOf } = await import('./snapshot.js')
  const computed = JSON.parse(readFileSync(file, 'utf8')), snap = buildSnapshot(computed)
  const heavy = computed.stocks.filter((s) => s.market === 'us' && snap.details[bucketOf(s.sym)]?.[s.sym]?.sig?.debt?.on === true)
  const get = getter(), cik = Object.fromEntries(Object.values(get('https://www.sec.gov/files/company_tickers.json')).map((x) => [x.ticker, String(x.cik_str).padStart(10, '0')]))
  mkdirSync(cache, { recursive: true })
  const buckets = Object.fromEntries(Array.from({ length: 32 }, (_, i) => [`b${String(i).padStart(2, '0')}`, {}])), today = new Date().toISOString().slice(0, 10), why = {}
  let full = 0
  for (const s of heavy) {
    const c = cik[s.sym.split(':')[1].replace('.', '-')]
    let row = { at: today, none: 'The SEC lists no company number for its ticker' }
    if (c) {
      const f = `${cache}/CIK${c}.json`
      if (!existsSync(f)) writeFileSync(f, JSON.stringify(get(`https://data.sec.gov/api/xbrl/companyfacts/CIK${c}.json`) ?? {}))
      row = { ...extract(JSON.parse(readFileSync(f, 'utf8')), statSync(f).mtime.toISOString().slice(0, 10)), cik: c } // read on the day the file was fetched
    }
    buckets[dbBucketOf(s.sym)][s.sym] = row
    const p = debtPanel({ debtFacts: row }), reason = p.none?.replace(/\d{4}-\d\d-\d\d/g, 'DATE').replace(/\d+/g, 'N')
    if (reason) why[reason] = (why[reason] ?? 0) + 1; else full += 1
  }
  mkdirSync(`${dir}/azdebt`, { recursive: true })
  for (const [b, rows] of Object.entries(buckets)) writeFileSync(`${dir}/azdebt/${b}.json`, JSON.stringify({ at: Date.now(), rows }))
  console.log(`${heavy.length} heavy-debt US stocks: ${full} with a full panel, ${heavy.length - full} with a reason`)
  for (const [k, n] of Object.entries(why).sort((a, b) => b[1] - a[1])) console.log(`  ${n}  ${k}`)
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main()
