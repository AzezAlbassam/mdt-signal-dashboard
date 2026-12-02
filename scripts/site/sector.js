// Sectors the generic Aziz Value reads unfairly (the owner, 2026-12-01: are other sectors valued unfairly like the
// neoclouds were? fix the ones that are, after research, deciding from the evidence). The research, its pre-written test
// plan, the history check and a dry run are in the scratchpad (sectors/: test-plan.txt, backtest.cjs,
// backtest-output.txt, backtest-result.json, dryrun.cjs, dryrun.json); this file is the rules as decided.
//   node scripts/site/sector.js <computed.json> <export dir> <hand.json> [work dir]
// writes <export dir>/azsector/rows.json (`rows`, and `sic`: every US stock's SEC SIC for the Sectors page; it names stocks of the private list: saved as the artifact document
// azsector/rows of the stocks database, never committed) and <work dir>/report.json. The hand file (quotes of the
// companies' own descriptions) is the artifact document azsector/hand, never committed either.
//   node scripts/site/snapshot.js <computed.json> <export dir>/azsector/rows.json   then carries the rows to the site.
//   node scripts/site/sector.js --adopt <computed.json> <rows.json>   prints this month's reading for the adoption test
//   (rule 8 below), saved as the artifact document azsector/a<YYYY>_<MM>.
//
// PRE-REGISTRATION. These rules were written here before the first run on the owner's full list. A dry run of the
// proposed rules on today's saved data (scratchpad sectors/dryrun.cjs and dryrun.json, 2026-12-01, no repository code)
// had already been done, and the decisions below were taken after it; nothing was tuned on the full run. Anything
// changed after the full run is marked POST-HOC with the reason.
//
// Data. SIC: the SEC submissions record of the company (data.sec.gov/submissions). Yearly profit or loss: the saved
// yearly statements (computed.json `hist`, the stocks page's). Everything else from the company's SEC company facts
// where they are tagged (us-gaap), each figure with its form, period end and filing date; a company whose facts are not
// tagged (an IFRS or foreign filer) falls back to the saved quote's figures, labelled as the data source's.
//
// THE LOSS TEST (rules B, D, N, M): a net loss in each of the last 2 saved fiscal years AND a negative cash flow from
//   operations over the last 12 months (SEC NetCashProvidedByUsedInOperatingActivities, read by flow12 in change.js;
//   else the quote's cash_f_operating_activities_ttm). Exit after two profitable years. Read without a saved state (as
//   rule P2): a company is in when the test holds now, and also when exactly one profitable fiscal year follows two loss
//   years (one profitable year is not yet the two that the exit needs).
//   POST-HOC p1 (2026-12-01, the coordinator's decision after the full run): the rules are for companies BEFORE profits,
//   not mature companies in a bad patch: the first run let Boeing in (SIC 3721, losses in 2023 and 2024). The entry is now
//   no profitable fiscal year among its last 5 saved fiscal years (all its saved years when fewer: the saved statements
//   start near its first 10-K), plus the negative 12-month operating cash flow; the exit stays two profitable years
//   (read statelessly: in when the latest year is its only profitable one after up to 5 years without a profit).
//   Moderna leaves (profitable in 2021 and 2022), as does every other company with a profit in its last 5 years.
//   POST-HOC p2 (same day, after p1's run): Boeing stayed under p1, as a company in its first profitable year after five
//   without one (losses 2019-2024, a profit in 2025), so the stay is read as: its latest fiscal year is its ONLY profitable
//   one among ALL its saved years. A company with profitable years before its losses (Boeing: 2010-2018) is a mature
//   company in a bad patch, and its first profit back takes it out.
//
// RULE B: biotech and pharma before profits. Entry: SIC 2834, 2835, 2836 or 8731, and the loss test. No Aziz Value, not
//   ranked. The page says it is valued on its pipeline, which its filings do not price; every model shows that reason.
//   Shown instead, each with its filing and date: cash and short-term investments per share (debt.js balanceAt's cash
//   at the latest balance sheet), net cash per share (that cash less balanceAt's borrowings), months of runway (cash /
//   the operating cash burn of the last 12 months x 12), and research and development over the last 12 months
//   (ResearchAndDevelopmentExpense, or its form excluding acquired in-process R&D). Shares: the cover page's count
//   (dei:EntityCommonStockSharesOutstanding, the latest).
// RULE D: pre-profit deep tech. Entry: SIC 3721, 3728, 3760, 3812, 3663, 4899, 3443 or 4911, or a quantum-computing
//   company on the hand list (each kept with the quote from its own business description: the hand file's `quantum`;
//   one read and left out is kept with its reason in `quantumNo`), AND the loss test.
//   POST-HOC q1 (2026-12-01, the coordinator's decision after the full run): a company is on the quantum list only when
//   quantum computing is its main business in its own 10-K or 10-Q description; one company (quantum computing one of three
//   lines, post-quantum cryptography the others) moved to `quantumNo`. Treated as B ("valued on its
//   technology"), plus its backlog (RevenueRemainingPerformanceObligation) when tagged within 120 days of that balance
//   sheet (change.js's rule n1).
// RULE N: new-energy hardware before profits. Entry: SIC 3690, 3620, 3621, 3629, 3612, 3613, 3511 or 3585, or 3674 when
//   its own description says solar (hand file `solar`), AND the loss test. Treated as B ("valued on its technology").
// RULE E: oil and gas producers and refiners. Entry: SIC 1311 or 2911; 1381 (drilling) only when its 10-K tags the
//   standardized measure. Aziz Value = the plain mean (as the research's TC) of the three through-cycle models that have
//   a value, at least 2 of the 3 required, else no Aziz Value with that reason:
//     - P/E on 10-year average earnings (pen10): the engine's "P/E on average earnings" (pen) reads 5 years, so this one
//       is defined here as the research did (backtest.cjs st/values, dryrun.cjs tc): the mean of up to 10 saved fiscal
//       years' EPS (net income / shares, consecutive back from the latest, at least 5) on its own median multiple, the
//       median over the last 60 monthly closes of close / the 10-year average then known (in month m, the fiscal
//       year ending in m's calendar year from May on, else the year before, never past the latest saved year:
//       dryrun.cjs tc()), each multiple <= 100, at least 12 months (the month's year: POST-HOC r6 below);
//     - the 10-year average net margin x today's 12-month sales per share (the quote's total_revenue_ttm over its
//       shares outstanding; the latest fiscal year's when the quote has none), on its own median multiple of the same
//       figure built on each month's latest fiscal year, as the research did (nm);
//     - P/S against its own history: the engine's model `ps`, as on every stock's page (the research's yearly P/S is
//       the same idea; the page shows one P/S, not two).
//   Not counted, with the reason "it reads today's commodity price as permanent": spot P/E, forward P/E, PEG, Graham,
//   earnings power, DCF, P/FCF, gross profit, own-history EV/EBITDA and the industry multiples. The other models
//   (5-year average P/E, forward P/S, dividend discount, P/B by ROE, net cash, sales DCF) are shown, not counted:
//   rule E counts only its three. The stocks page's outlier rule is not applied to the three (the rule is their mean).
//   Shown, not counted: the reserve value per share = (the standardized measure of discounted future net cash flows -
//   net debt) / shares, and price / that, where tagged: us-gaap or srt
//   StandardizedMeasureOfDiscountedFutureNetCashFlowsRelatingToProvedOilAndGasReserves read from the latest 10-K's own
//   XBRL instance (company facts do not carry it), the fact without dimensions at the report date, else the
//   consolidated member (scratchpad sectors/sm.mjs); net debt = balanceAt's borrowings less cash at that date; shares =
//   the cover-page count of the first date on or after it.
// RULE M: metal and uranium miners. Entry: SIC 1000, 1040, 1090, 1094, 1220 or 1400. Developers (pre-revenue, the
//   engine's profile, or no sales in 12 months; or the loss test) are treated as B: "valued on its deposits; the
//   reserve tables are not tagged". Producers of base metals, battery metals and uranium use rule E's set (no reserve
//   value: the miners' reserve tables are not tagged). GOLD AND SILVER PRODUCERS (SIC 1040, or a gold or silver 10-K
//   description, hand file `gold`) stay on today's method: the history check did not support the through-cycle set
//   for them (median miss 51% against 40% for today's method, precious-metal miners, backtest-output.txt).
// RULE F: the engine's "Financial" profile by SEC SIC, not TradingView's sector: banks 6021-6036, insurers 6311-6411,
//   broker-dealers 6211, consumer lenders 6141, 6153, 6159 (engine/fairvalue.js financialSic, used by the stocks page
//   from each stock's SEC record; a stock with no SEC record keeps TradingView's sector). Payment networks, exchanges
//   and asset managers are no longer told their DCF "moves with deposits". Only the entry test changed.
//   POST-HOC f1 and f2 (2026-12-01, the coordinator's decisions after the full run): SIC 6199 (finance services: card
//   issuers and consumer lenders that own banks, e.g. American Express, SoFi) stays Financial; a property trust (the
//   page's REIT industry, as it has always found them) keeps exactly its handling of before, REIT weights and REIT
//   reasons. For both the entry stays TradingView's sector (the page: pages/stocks.app.js). Read as "stays", not "enters":
//   a first try that put 6199 in financialSic made ten bitcoin miners and eight crypto and fintech firms Financial,
//   because SEC files them under 6199 too. Health insurers (SIC 6324) entering is correct: insurers.
// NO CHANGE (7): software, semiconductors, solar makers that are profitable, crypto miners: the history check showed no
//   method better than today's (software: the cross-section regression missed by 65% against 49%; semiconductors: the
//   through-cycle set 40% against 37%; solar 94% against 65%). (Semiconductors: superseded by rule S below.)
// Precedence: rules P and T (change.js) first; then B, D, N, E, M in that order.
// RULE L (added 2026-12-01, plan D3; its rules are the header of scripts/site/young.js, committed before its first run):
//   a company with fewer than 2 fiscal years on record comes after P and T and before every rule here; inside it, a
//   company on B, D, N or M's lists that loses money on its quarters takes that rule (pipelineOf), marked `young`.
//
// RULE S (added 2026-12-01, after the pre-registered valuation backtest; approved by the owner the same day, «موافق
//   بدل»): semiconductors and electronic components are valued on "gross profit against its own history" (model `pgp`,
//   scripts/site/models.js) alone. Evidence: PROTOCOL-VALUATION-BACKTEST.md (committed in 8f660cc before any result) and
//   RESULTS-VALUATION-BACKTEST.md, group SEMI, decision "ADOPT WF_ERR -> pgp" under the protocol's accuracy rule (§8):
//   test-period median |ln(value / the close 12 months later)| 0.451 against 0.536 for today's method, difference
//   -0.085 [-0.119, -0.053], Holm p 0.002. It does not rank returns better: its IC -0.067 [-0.151, 0.022], today's
//   method's -0.135 [-0.240, -0.025]. It is still further from the later price than the price itself (0.328).
//   Entry: the protocol's SEMI group exactly (scripts/backtest/valuation-bt.js GROUPS): the SEC SIC code of the company
//   (its submissions record) from 3670 to 3679, read at run time as for the other rules. `ruleOf` is unchanged (the
//   backtest's harness calls it for today's method); S is applied by `semiOf` after it, so it is the last rule.
//   The Aziz Value is pgp's value; every other model is shown, not counted, with the reason SEMI_WHY; when pgp has no
//   value the stock has no Aziz Value and its note is pgp's own reason (no fall-back to the other models). No outlier
//   rule (one model).
//   Precedence (first wins): the history cut (change.js H3: pgp reads its own history, so a cut stock's pgp says the cut
//   sentence and it has no Aziz Value), P and T (change.js), then B, D, N, E, M (ruleOf: in 3670-3679 only rule N can
//   apply, a solar maker on SIC 3674 before profits, or D for a quantum company on the hand list), F (a stock the engine
//   reads as Financial keeps today's method; aziz.js), then S.
//
// ADOPTION TEST (8), for rules E and M's producers: every month the update saves, for each such stock, the price, the
//   through-cycle Aziz Value and today's method's (`--adopt`, document azsector/a<YYYY>_<MM>). After 12 months of saved
//   prices, the miss of each is |ln(value / the close 12 months later)| (the research's metric) and the medians are
//   compared on the same stock-months (`adoptionMiss`). If the through-cycle set misses by more than today's method,
//   rules E and M's producer arm are reverted, POST-HOC, with the numbers.
//
// POST-HOC, after the first run on the full list (2026-12-01): no rule changed. Wording only: the reasons a reserve value
//   is missing name the case (a 20-F or 40-F filer; a registrant with no 10-K yet), a drilling company left out says it
//   does not tag the measure, a through-cycle model with no month under 100 says so, and the profiles read "before
//   steady profits" (a company kept in by the exit rule had one profitable year).
//
// POST-HOC 2026-12-01, the independent code review of that day:
//   r1 (finding 1): rule E's "today's 12-month sales per share" and the cash panel's share count when its figures come from
//      the quote are over every share class, the market value over the close (models.js sharesOf), not TradingView's
//      total_shares_outstanding, which is one listed class only (GOOGL: 5.868B Class A against 12.16B in all).
//   r7 (finding 7): a missing figure is no longer read as 0. The reserve value's net debt needs both the borrowings and
//      the cash at the 10-K date, else no reserve value and the reason; the cash panel's net cash a share needs the
//      borrowings (a quote without total_debt_fq gave cash less 0), else none (the page says its borrowings are not read).
//   r6 (finding 6), POST-HOC 2026-12-01, fixed the same day: rule E's pen10 and nm (also rule M's producers, and the
//      backtest's `nm` through valuation-bt.js) read, in month m, the fiscal year labelled with m's calendar year from
//      May on (`ufy`, the research's dryrun.cjs tc()), by the year's label, not its end date. For a company whose fiscal
//      year ends after April and whose data source labels the year by its start (ORCL's "2025" ends 31 May 2026), that
//      year was read before it ended; a December year was read from the May of its own year. Now each month reads the
//      latest fiscal year usable then, from 3 months after its own end (models.js yearAt, the rule of ownMedian since
//      adb1795); today's month reads every saved year, as before. Test first: changing a fiscal year changes no month's
//      multiple before its end plus 3 months (test/site-sector.test.js). This changes rules E and Mp's values on the site
//      and the backtests' `nm` (each RESULTS file's second POST-HOC section of 2026-12-01). Rules E and Mp's original
//      evidence, the history check in the scratchpad (sectors/: backtest.cjs, dryrun.cjs, backtest-output.txt), used
//      the look-ahead definition and was not rerun.
//      RECHECK, POST-HOC 2026-12-01 (after efa5110; no rule, cap or minimum changed): the history check was rerun as
//      written, same saved inputs, with each month's year read by models.js yearAt (end + 3 months; at an origin too, with
//      no "today reads every year" exception) in place of its May rule (scratchpad sectors/backtest-r6.cjs, outputs
//      backtest-output-{orig,r6}.txt; `orig` reproduces backtest-output.txt exactly). Correction to the sentence above:
//      backtest.cjs itself never used the label rule; it read fiscal year Y from May of Y+1 at origins and history
//      months alike. The label rule (+1 year) was dryrun.cjs tc()'s, today's values only, and was ported here. Pre-set rule
//      (test-plan.txt): lower median |ln(value / close 12 months later)| than today's method (GEN) on the same
//      stock-origins. Median miss, TC against GEN, before -> after:
//        oil & gas producers (6 stocks, 34 stock-origins)        25% vs 33%  ->  25% vs 31%   rule E still passes
//        refiners (3, 18)                                         16% vs 38%  ->  17% vs 37%   rule E still passes
//        base, battery & uranium miners (5, 35)                  33% vs 40%  ->  31% vs 36%   rule Mp still passes
//        precious-metal miners (3, 16 -> 4, 17)                  51% vs 40%  ->  53% vs 40%   still fails: gold stays out
//      Both still miss by more than the price itself (producers 14%, refiners 21%, miners 24%), as before. Small samples,
//      no confidence interval in the pre-set rule. The six stocks that lost their Aziz Value with efa5110 (among them
//      Occidental, Freeport-McMoRan and Devon) lost it to the look-ahead's removal, not to a change in the evidence: in the
//      history check, under both year rules, only 90 of 185 producer and refiner stock-origins and 46 of 196 miner ones
//      had 2 of the 3 models, and all six were already under 2 at some origin. The cap (a multiple over 100 is left out:
//      engine/fairvalue.js MULT_MAX, a POST-HOC fix of 2026-10-14 for revenue or profit ramping up from near zero) and the
//      12-month minimum (the engine's PARAMS.minSamples) were fixed in test-plan.txt before any run and are the engine's
//      own-history values; nothing written allows tuning them on this data. Changing them would be a new POST-HOC rule
//      needing its own check before use; the written revision path is the adoption test (8).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { flow12, lastInstant } from './change.js'
import { youngRow, quartersOf, lossOnQuarters, peerRow } from './young.js'
import { sharesOf, yearAt } from './models.js'
import { financialSic } from '../../engine/fairvalue.js'

export { financialSic }
export const SIC = {
  B: [2834, 2835, 2836, 8731],
  D: [3721, 3728, 3760, 3812, 3663, 4899, 3443, 4911],
  N: [3690, 3620, 3621, 3629, 3612, 3613, 3511, 3585],
  E: [1311, 2911],
  M: [1000, 1040, 1090, 1094, 1220, 1400],
}
export const PIPELINE = ['B', 'D', 'N', 'M'] // valued on cash and runway; M here is a mine developer
export const NOTE = { B: 'Valued on its pipeline, which its filings do not price', D: 'Valued on its technology, which its filings do not price', N: 'Valued on its technology, which its filings do not price', M: 'Valued on its deposits; the reserve tables are not tagged' }
export const WHO = { B: 'a drug developer before steady profits', D: 'a deep-tech company before steady profits', N: 'a new-energy hardware maker before steady profits', M: 'a mine developer', E: 'an oil and gas producer or refiner', Mp: 'a metal or uranium miner', S: 'a semiconductor or electronic-component maker' }
const pos = (x) => Number.isFinite(x) && x > 0
const median = (v) => { const s = [...v].sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null }

/** The loss test on the saved fiscal years [{ y, ni }] and the 12-month operating cash flow: { in, how } or { in: false, why }. */
export function lossTest(hist, cfo12) {
  const h = (hist ?? []).filter((r) => Number.isFinite(r.ni)), n = h.length
  if (!n) return { in: false, why: 'no saved fiscal year with a profit or loss' }
  const span = (a) => (a.length === 1 ? `fiscal ${a[0].y}` : `fiscal ${a[0].y} to ${a.at(-1).y}`), last5 = h.slice(-5)
  if (last5.every((r) => r.ni <= 0)) return cfo12 < 0 ? { in: true, how: `no profitable fiscal year in ${span(last5)} and operating cash flow negative over 12 months` } : { in: false, why: `no profitable fiscal year in ${span(last5)}, but its operating cash flow over 12 months is not negative` }
  if (n >= 2 && h[n - 1].ni > 0 && h.slice(0, -1).every((r) => r.ni <= 0)) return { in: true, how: `no profitable fiscal year in ${span(h.slice(0, -1))}, profitable in ${h[n - 1].y} only: the exit needs two profitable years` } // POST-HOC p2
  return { in: false, why: `profitable in fiscal ${last5.filter((r) => r.ni > 0).map((r) => r.y).join(', ')}, within its last ${last5.length} saved fiscal years: not a company before profits` }
}

/** Which rule a company enters: { rule: 'B'|'D'|'N'|'E'|'M'|'Mp'|'G', how } or null. hand: the hand file;
 *  smTagged: its latest 10-K tags the standardized measure (only read for 1311, 2911 and 1381). */
export function ruleOf({ T, sic, hist, cfo12, preRevenue, hand = {}, smTagged = false }) {
  const c = +sic, pp = lossTest(hist, cfo12), q = hand.quantum?.[T], sol = c === 3674 && hand.solar?.[T]
  if (SIC.B.includes(c)) return pp.in ? { rule: 'B', how: pp.how } : null
  if (SIC.D.includes(c) || q) return pp.in ? { rule: 'D', how: pp.how, ...(q ? { by: 'quantum' } : {}) } : null
  if (SIC.N.includes(c) || sol) return pp.in ? { rule: 'N', how: pp.how, ...(sol ? { by: 'solar' } : {}) } : null
  if (SIC.E.includes(c) || (c === 1381 && smTagged)) return { rule: 'E', how: `SIC ${c}${c === 1381 ? ' and its 10-K tags the standardized measure' : ''}` }
  if (SIC.M.includes(c)) {
    if (preRevenue || pp.in) return { rule: 'M', how: preRevenue ? 'no sales yet' : pp.how }
    if (c === 1040 || hand.gold?.[T]) return { rule: 'G', how: c === 1040 ? 'SIC 1040, gold and silver ores' : 'its own description: a gold or silver producer' }
    return { rule: 'Mp', how: `SIC ${c}, a producer` }
  }
  return null
}

/** Rule L's pipeline arm (scripts/site/young.js L0): the rule a company on B, D, N or M's lists takes, by SIC or the hand lists. */
export function pipelineOf(sic, T, hand = {}) {
  const c = +sic
  return SIC.B.includes(c) ? 'B' : SIC.D.includes(c) || hand.quantum?.[T] ? 'D' : SIC.N.includes(c) || (c === 3674 && hand.solar?.[T]) ? 'N' : SIC.M.includes(c) ? 'M' : null
}

/** Rule S: the protocol's SEMI group (SIC 3670-3679). Applied only where ruleOf gives no rule. */
export const SEMI = [3670, 3679]
export const semiOf = (sic) => (+sic >= SEMI[0] && +sic <= SEMI[1] ? { rule: 'S', how: `SIC ${+sic}, semiconductors and electronic components (the backtest's SEMI group, 3670-3679)` } : null)
export const SEMI_WHY = 'Backtest 2010–2025: for semiconductors, gross profit against its own history landed closest to the price a year later; this model did not'

// ---- rule E's through-cycle models (a port of the research's backtest.cjs st() and dryrun.cjs tc())
const ym = (t) => { const d = new Date(t * 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth() }
function st(H, y) {
  const h = H.get(y)
  if (!h || !pos(h.shares)) return null
  const yrs = []
  for (let k = 0; k < 10; k += 1) { const x = H.get(y - k); if (x && Number.isFinite(x.ni) && pos(x.rev) && pos(x.shares)) yrs.push(x); else break }
  const avg = (f) => (yrs.length >= 5 ? yrs.reduce((a, x) => a + f(x), 0) / yrs.length : null)
  const m = avg((x) => x.ni / x.rev)
  return { pen10: avg((x) => x.ni / x.shares), margin: m, nm: m != null && pos(h.rev) ? (m * h.rev) / h.shares : null, n: yrs.length }
}
/** Rule E's multiple in each of the 60 months to the last close, [[month index, close / figure f]], each month on the
 *  10 years to the latest fiscal year usable then: from 3 months after its end, models.js yearAt, as ownMedian (POST-HOC
 *  2026-12-01, review finding 6; was the year labelled with the month's calendar year from May on). Multiples above 100
 *  left out. */
export function cycleMonths(s, f, now = Date.now()) {
  const P = new Map(), H = new Map((s.hist ?? []).map((h) => [h.y, h]))
  ;(s.px?.t ?? []).forEach((t, i) => { if (pos(s.px.c[i])) P.set(ym(t), s.px.c[i]) })
  if (!H.size || !P.size) return []
  const last = Math.max(...P.keys()), yearOf = yearAt(s, now), out = []
  for (let m = last; m > last - 60; m -= 1) {
    const c = P.get(m), r = pos(c) ? yearOf(Date.UTC(Math.floor(m / 12), m % 12, 15) / 1000) : null, s2 = r ? st(H, r.y) : null
    if (s2 && pos(s2[f]) && c / s2[f] <= 100) out.push([m, c / s2[f]])
  }
  return out
}
/** { pen10: { v, per, mult, n, months } | { why }, nm: ... } for one computed stock (its saved years and monthly closes). */
export function throughCycle(s, now = Date.now()) {
  const no = (why) => ({ pen10: { why }, nm: { why } })
  const H = new Map((s.hist ?? []).map((h) => [h.y, h]))
  if (!H.size || !(s.px?.c ?? []).some(pos)) return no('No saved yearly statements or monthly prices')
  const y = Math.max(...H.keys()), cur = st(H, y)
  if (!cur || cur.pen10 == null) return no(`Fewer than 5 consecutive saved fiscal years with sales and profit (${cur?.n ?? 0}), and 5 are needed for a 10-year average`)
  const q = s.q ?? {}, sh = sharesOf(s), ttm = pos(q.total_revenue_ttm) && pos(sh) ? q.total_revenue_ttm / sh : null // POST-HOC r1: every share class
  const today = { pen10: cur.pen10, nm: ttm != null ? cur.margin * ttm : cur.nm }
  const out = {}
  for (const f of ['pen10', 'nm']) {
    if (!pos(today[f])) { out[f] = { why: f === 'pen10' ? `Its average earnings over its last ${cur.n} fiscal years are a loss` : `Its average net margin over its last ${cur.n} fiscal years is a loss` }; continue }
    const h = cycleMonths(s, f, now).map((x) => x[1])
    out[f] = h.length >= 12 ? { v: today[f] * median(h), per: today[f], mult: median(h), n: cur.n, months: h.length, ...(f === 'nm' ? { margin: cur.margin, sales: ttm != null ? 'ttm' : 'fy' } : {}) }
      : { why: `Too few months (${h.length}) in the last 5 years with a multiple of at most 100 on this figure; 12 are needed` }
  }
  return out
}

/** Rule E's reserve value per share from the filed figures (row.sm) and the price: { per, ratio } or { why }. */
export function reserveValue(sm, close) {
  if (!sm) return { why: 'Its latest 10-K does not tag the standardized measure of its proved reserves' }
  if (!pos(sm.sh)) return { why: 'The shares outstanding at its 10-K date are not tagged' }
  if (!Number.isFinite(sm.nd)) return { why: 'Its borrowings or its cash at its 10-K date are not tagged, so its net debt is not known' } // POST-HOC r7
  const per = (sm.v - sm.nd) / sm.sh
  return per > 0 ? { per, ratio: pos(close) ? close / per : null } : { why: 'Its net debt is larger than the standardized measure of its proved reserves' }
}

/** What the page draws for a company valued on cash and runway (rules B, D, N and M's developers). */
export function cashPanel(s) {
  const r = s.sector, sh = r.shares?.v, cash = r.cash?.v, debt = r.debt?.v, burn = Number.isFinite(r.cfo12?.v) ? -r.cfo12.v : null
  const ps = (x) => (pos(sh) && Number.isFinite(x) ? +(x / sh).toPrecision(6) : null)
  return { rule: r.rule, who: WHO[r.rule], sic: r.sic ?? null, sicd: r.sicd ?? null, by: r.by ?? null, how: r.how ?? null, quote: r.quote ?? null, src: r.src, srcWhy: r.why ?? null, cash: r.cash ?? null, debt: r.debt ?? null, shares: r.shares ?? null, cfo12: r.cfo12 ?? null, rd12: r.rd12 ?? null, rpo: r.rpo ?? null,
    cashPS: ps(cash), netPS: Number.isFinite(cash) && Number.isFinite(debt) ? ps(cash - debt) : null, months: pos(burn) && pos(cash) ? +((12 * cash) / burn).toFixed(1) : null, burning: pos(burn) }
}

/** The adoption test's miss: median |ln(value / close 12 months later)| of each method on the same stock-months.
 *  logs: [{ at: 'YYYY-MM', rows: { sym: { tc, today } } }]; later: (sym, 'YYYY-MM') -> the close that month. */
export function adoptionMiss(logs, later) {
  const a = [], b = []
  for (const l of logs) {
    const [y, m] = l.at.split('-').map(Number), at = `${y + 1}-${String(m).padStart(2, '0')}`
    for (const [sym, r] of Object.entries(l.rows)) { const p = later(sym, at); if (pos(p) && pos(r.tc) && pos(r.today)) { a.push(Math.abs(Math.log(r.tc / p))); b.push(Math.abs(Math.log(r.today / p))) } }
  }
  return { n: a.length, tc: median(a), today: median(b), keep: a.length ? median(a) <= median(b) : null }
}

// ======================================================================================== the run (network: sec.gov)
const usd = (cf, tag) => cf?.facts?.['us-gaap']?.[tag]?.units?.USD ?? []
const PERIODIC = /^(10-Q|10-K|20-F|40-F)(\/A)?$/
const pick = (x) => (x ? { v: x.v, end: x.end, form: x.form, filed: x.filed, accn: x.accn, tag: x.tag, ...(x.start ? { start: x.start } : {}), ...(x.how ? { how: x.how } : {}) } : null)
/** The cover page's latest share count (dei), or the first one dated on or after `on`. */
export function coverShares(cf, on = null) {
  const rows = (cf?.facts?.dei?.EntityCommonStockSharesOutstanding?.units?.shares ?? []).filter((x) => PERIODIC.test(x.form))
  const ends = [...new Set(rows.map((x) => x.end))].sort(), end = on ? ends.find((e) => e >= on) : ends.at(-1)
  if (!end) return null
  const at = rows.filter((x) => x.end === end), filed = at.map((x) => x.filed).sort().at(-1), same = at.filter((x) => x.filed === filed) // a cover can list several classes: their sum
  return { v: same.reduce((t, x) => t + x.val, 0), end, form: same[0].form, filed, accn: same[0].accn, tag: 'EntityCommonStockSharesOutstanding' }
}
/** Cash, debt and dates at the latest balance sheet with cash (debt.js balanceAt). */
function balance(cf, balanceAt) {
  const e = [...new Set(['CashCashEquivalentsAndShortTermInvestments', 'CashAndCashEquivalentsAtCarryingValue', 'Cash'].flatMap((t) => usd(cf, t)).filter((x) => !x.start && PERIODIC.test(x.form)).map((x) => x.end))].sort().pop()
  if (!e) return null
  const b = balanceAt(cf, e), p = b.cash?.parts?.[0]
  if (!b.cash) return null
  return { end: e, cash: { v: b.cash.v, end: e, form: p.form, filed: p.filed, accn: p.accn, tag: b.cash.parts.map((x) => x.tag).join(' + ') },
    debt: b.debt ? { v: b.debt.v, end: e, form: b.debt.parts[0].form, filed: b.debt.parts[0].filed, how: b.debt.how, tag: b.debt.parts.map((x) => x.tag).join(' + ') } : { v: 0, end: e, how: 'no borrowings tagged at that date' } }
}
const SM = /<(us-gaap|srt):StandardizedMeasureOfDiscountedFutureNetCashFlowsRelatingToProvedOilAndGasReserves\b[^>]*contextRef="([^"]+)"[^>]*>([^<]*)</g
/** The standardized measure's facts in an XBRL instance: [{ end, dims, val }]. */
export function smFacts(xml) {
  const ctx = {}
  for (const m of xml.matchAll(/<(?:xbrli:)?context id="([^"]+)">([\s\S]*?)<\/(?:xbrli:)?context>/g)) ctx[m[1]] = { end: m[2].match(/(?:endDate|instant)>([^<]+)/)?.[1], dims: Object.fromEntries([...m[2].matchAll(/dimension="([^"]+)">([^<]+)</g)].map((x) => [x[1], x[2]])) }
  return [...xml.matchAll(SM)].map((m) => ({ end: ctx[m[2]]?.end ?? null, dims: ctx[m[2]]?.dims ?? {}, val: +m[3] })).filter((f) => Number.isFinite(f.val))
}
/** The total at the report date: the fact without dimensions, else the consolidated member, else none (and why). */
export function smTotal(facts, rep) {
  const at = facts.filter((f) => f.end === rep), nodim = at.find((f) => !Object.keys(f.dims).length)
  const cons = at.find((f) => Object.keys(f.dims).length === 1 && Object.values(f.dims).some((v) => /Consolidated|Total/i.test(v)))
  const x = nodim ?? cons
  return x ? { v: x.val, how: nodim ? 'no dimension' : 'the consolidated member' } : { why: at.length ? 'tagged only by part (by country or segment), with no total' : 'not tagged' }
}

async function main() {
  const argv = process.argv.slice(2)
  if (argv[0] === '--adopt') return adopt(argv[1], argv[2])
  const [file, dir, handFile, work = `${dir}/../sectors-run`, stmts] = argv
  if (!file || !dir || !handFile) { console.error('usage: node scripts/site/sector.js <computed.json> <export dir> <hand.json> [work dir] [statements folder]'); process.exit(1) }
  if (stmts && !existsSync(`${stmts}/stocks`)) { console.error(`no ${stmts}/stocks`); process.exit(1) }
  const { secGet, cacheKey } = await import('../sec/fetch.js'), { balanceAt } = await import('./debt.js')
  const S = join(dir, '..'), caches = [`${S}/secstmt/cache`, `${S}/sec`].filter(existsSync)
  mkdirSync(`${work}/tmp`, { recursive: true }); mkdirSync(`${work}/sm`, { recursive: true })
  const raw = secGet(`${work}/tmp`, caches), sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
  let lastNet = 0, net = 0
  const cached = (url) => [`${work}/tmp`, ...caches].some((d) => existsSync(join(d, cacheKey(url))))
  const get = (url, json = true, o) => { if (!cached(url)) { const w = 520 - (Date.now() - lastNet); if (w > 0) sleep(w); lastNet = Date.now(); net += 1 } return raw(url, json, o) } // under 2 a second: SEC is shared
  const hand = JSON.parse(readFileSync(handFile, 'utf8')), computed = JSON.parse(readFileSync(file, 'utf8'))
  const tick = get('https://www.sec.gov/files/company_tickers.json'), cikOf = Object.fromEntries(Object.values(tick).map((v) => [v.ticker, v.cik_str]))
  const factsOf = (cik) => { const p = String(cik).padStart(10, '0'), f = `${S}/sec-facts/CIK${p}.json`; if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8')); return get(`https://data.sec.gov/api/xbrl/companyfacts/CIK${p}.json`) }
  const smOf = (cik, sub) => {
    const r = sub.filings.recent, i = r.form.findIndex((f) => f === '10-K')
    if (i < 0) return { why: r.form.some((f) => /^(20-F|40-F)/.test(f)) ? 'It files a 20-F or 40-F, whose reserve tables are not read here' : 'Its SEC registrant has filed no 10-K yet' }
    const acc = r.accessionNumber[i], rep = r.reportDate[i], ck = `${work}/sm/${cik}_${acc}.json`
    let x
    if (existsSync(ck)) x = JSON.parse(readFileSync(ck, 'utf8'))
    else {
      const base = `https://www.sec.gov/Archives/edgar/data/${cik}/${acc.replace(/-/g, '')}/`, names = (get(base + 'index.json')?.directory?.item ?? []).map((it) => it.name)
      const inst = names.find((n) => /_htm\.xml$/i.test(n)) ?? names.find((n) => /\.xml$/i.test(n) && !/(_cal|_def|_lab|_pre)\.xml$|FilingSummary|MetaLinks/i.test(n))
      x = { acc, rep, filed: r.filingDate[i], inst: inst ?? null, facts: inst ? smFacts(get(base + inst, false, { store: false }) ?? '') : [] }
      writeFileSync(ck, JSON.stringify(x))
    }
    return { acc: x.acc ?? acc, rep: x.rep ?? rep, filed: x.filed ?? r.filingDate[i], ...smTotal(x.facts, x.rep ?? rep) }
  }
  const rows = {}, sic = {}, report = { rows: [], kept: [], errors: [], financial: [] } // sic: every US stock's SEC SIC (the Sectors page, sectors.js R1)
  // rule L (young.js): the hand file of figures read from prospectuses and the frozen peer lists (document azsec/listed)
  const LH = existsSync(`${dir}/azsec/listed.json`) ? JSON.parse(readFileSync(`${dir}/azsec/listed.json`, 'utf8')).stocks ?? {} : {}
  const bySym = Object.fromEntries(computed.stocks.map((x) => [x.sym, x]))
  // cash, and borrowings plus finance-lease liabilities, at the latest balance sheet with cash in company facts: for a company
  // with no SEC statements file (young.js L3, L4, POST-HOC p1)
  const evBal = (cf) => {
    const x = cf?.facts?.['us-gaap'] ? balance(cf, balanceAt) : null
    if (!x) return null
    const b = balanceAt(cf, x.end), fl = !b.debt?.leaseIn && b.finl?.v > 0 ? b.finl.v : 0
    return { ...x, noDebt: !b.debt, debt: { ...x.debt, v: x.debt.v + fl, ...(fl ? { finl: fl, how: `${x.debt.how ?? 'borrowings'} plus finance-lease liabilities` } : {}) } }
  }
  // POST-HOC p1 (young.js): the site's SEC statements' latest quarter, as the loader read it (balanceAt with the latest
  // 10-K's balance-sheet lines): borrowings (total_debt) plus finance leases not inside them, and cash_sti
  const evSec = (sym) => {
    // (2026-12-01: the site's statements folder is out-foreign2, US and foreign filers; out the US filers' of before;
    // 2026-12-02: out-foreign3, the foreign filers' second round; out-foreign4 the third, out-foreign5 the fourth)
    // (2026-12-02, C4: the folder is the fifth argument, the same as compute.cjs's --statements; the list is only the
    // fallback for a run without it; 2026-12-02, Job B: out-6, the version-4/5 extract cache and the co-registrant fixes)
    const f = (stmts ? [stmts] : ['out-6', 'out-foreign5', 'out-foreign4', 'out-foreign3', 'out-foreign2', 'out'].map((d) => `${S}/secstmt/${d}`)).map((d) => `${d}/stocks/${sym.replace(':', '_')}.json`).find(existsSync)
    if (!f) return null
    const q = JSON.parse(readFileSync(f, 'utf8')).fq, i = (q?.labels?.length ?? 0) - 1, at = (k) => q?.series?.[k]?.[i] ?? {}
    const d = at('total_debt'), l = at('leases'), c = at('cash_sti')
    if (i < 0 || c.value == null) return null
    const finl = /CapitalLease/.test(d.tag ?? '') ? 0 : (l.from ?? []).filter((x) => /^FinanceLease/.test(x.tag ?? '')).reduce((a, x) => a + x.value, 0)
    return { end: q.ends[i], cash: c.value, debt: (d.value ?? 0) + finl, noDebt: d.value == null, how: `its SEC statements, quarter ended ${q.ends[i]}`, cashTag: c.tag ?? null, debtTag: d.tag ?? null, finl }
  }
  const peersOf = (list) => list.map((p) => {
    const t = p.sym.split(':')[1], ck = cikOf[t.replace('.', '-')], e = evSec(p.sym), b = e ? null : ck ? evBal(factsOf(ck)) : null
    return peerRow(p, bySym[p.sym], e ?? (b ? { cash: b.cash.v, debt: b.debt.v, how: `${b.cash.form} for ${b.end}`, ...(b.noDebt ? { noDebt: true } : {}) } : null))
  })
  const us = computed.stocks.filter((s) => s.market === 'us')
  let k = 0
  for (const s of us) {
    k += 1
    if (k % 100 === 0) console.error(`${k}/${us.length} (${net} SEC requests)`)
    const T = s.sym.split(':')[1], cik = cikOf[T.replace('.', '-')]
    if (!cik) { report.errors.push(`${T}: no SEC company number`); continue }
    try {
      const sub = get(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, '0')}.json`), c = +sub?.sic
      if (c) sic[s.sym] = c
      if (financialSic(c) || s.q?.sector === 'Finance') report.financial.push({ T, sic: c, sicd: sub?.sicDescription ?? null, tv: s.q?.sector ?? null, financial: financialSic(c) })
      // rule L: fewer than 2 fiscal years (shadow.js secInfo `young`), or no SEC statements and figures in the hand file
      const young = s.sec?.young ?? (s.statements !== 'sec' && LH[s.sym] ? { fy: 0, before: 0, q: [] } : null)
      let yr = null
      if (young && !s.ai && !s.treasury) {
        const lt = lossOnQuarters(quartersOf(young, LH[s.sym])), pr = pipelineOf(c, T, hand), $m = (x) => `${(x / 1e6).toFixed(1)}M`
        if (pr && lt.in) yr = { rule: pr, how: `listed recently (${young.fy ? 'one fiscal year' : 'no fiscal year'} on record); over its last ${lt.n} filed quarters a net loss of ${$m(-lt.ni)} and cash used in operations of ${$m(-lt.cfo)}` }
        else {
          const cf = factsOf(cik), h = LH[s.sym], tg = s.tangFacts?.shares, cs = coverShares(cf)
          const e = evSec(s.sym), bal = h?.balance ? { cash: { v: h.balance.cash, end: h.balance.end, src: h.balance.src }, debt: { v: h.balance.debt, end: h.balance.end, src: h.balance.src } }
            : e ? { cash: { v: e.cash, end: e.end, tag: e.cashTag, src: `${e.how}: cash ${e.cashTag}` }, debt: { v: e.debt, end: e.end, how: `${e.debtTag ?? 'no borrowings tagged'}${e.finl ? ' plus finance-lease liabilities' : ''}` } } : evBal(cf)
          const shares = h?.shares ? { v: h.shares.v, end: h.shares.end, src: h.shares.src } : tg?.v > 0 ? { v: tg.v, end: tg.asOf, src: `${tg.how} of its ${s.tangFacts.form} for ${s.tangFacts.end} (${s.tangFacts.accn}, filed ${s.tangFacts.filed})` } : cs ? { v: cs.v, end: cs.end, src: `the cover page of its ${cs.form} (${cs.accn}, filed ${cs.filed})` } : null
          rows[s.sym] = youngRow({ s, young, hand: h, sic: c, sicd: sub?.sicDescription ?? null, peersOf, bal, shares })
          report.rows.push({ T, rule: 'L', sic: c, how: rows[s.sym].how, why: rows[s.sym].why ?? null })
          continue
        }
      }
      const all = [...SIC.B, ...SIC.D, ...SIC.N, ...SIC.E, 1381, ...SIC.M], semi = semiOf(c), viaHand = hand.quantum?.[T] || (c === 3674 && hand.solar?.[T])
      if (!yr && !all.includes(c) && !semi && !viaHand) continue
      if (s.ai || s.treasury) { report.kept.push({ T, sic: c, why: s.ai ? 'rule P first' : 'rule T first' }); continue }
      if (semi && !viaHand && !yr) { rows[s.sym] = { rule: 'S', sic: c, sicd: sub.sicDescription ?? null, how: semi.how }; report.rows.push({ T, rule: 'S', sic: c, how: semi.how, src: null }); continue } // rule S: only N or D (by the hand lists) can come first in 3670-3679
      const cf = factsOf(cik), cfoSec = flow12(cf, ['NetCashProvidedByUsedInOperatingActivities', 'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations'])
      const q = s.q ?? {}, cfo12 = cfoSec ? pick(cfoSec) : Number.isFinite(q.cash_f_operating_activities_ttm) ? { v: q.cash_f_operating_activities_ttm, src: 'quote' } : null
      const sm = SIC.E.includes(c) || c === 1381 ? smOf(cik, sub) : null
      const preRevenue = s.fair?.profile === 'Pre-revenue' || !(q.total_revenue_ttm > 0)
      const r = yr ?? ruleOf({ T, sic: c, hist: s.hist, cfo12: cfo12?.v, preRevenue, hand, smTagged: sm?.v > 0 }) ?? semi
      if (!r) { report.kept.push({ T, sic: c, why: c === 1381 ? `SIC 1381 and its 10-K does not tag the standardized measure (${sm?.why ?? 'none'})` : lossTest(s.hist, cfo12?.v).why }); continue }
      if (r.rule === 'G') { report.kept.push({ T, sic: c, why: `gold or silver producer, today's method (${r.how})` }); continue }
      const row = { rule: r.rule, sic: c, sicd: sub.sicDescription ?? null, how: r.how, ...(r.by ? { by: r.by } : {}), ...(yr ? { young: true } : {}), cfo12 }
      if (r.by === 'quantum') row.quote = hand.quantum[T]
      if (r.by === 'solar') row.quote = hand.solar[T]
      if (PIPELINE.includes(r.rule)) {
        const b = balance(cf, balanceAt), sh = coverShares(cf)
        if (b && sh) {
          Object.assign(row, { src: 'sec', cash: b.cash, debt: b.debt, shares: sh, rd12: pick(flow12(cf, ['ResearchAndDevelopmentExpense', 'ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost'])) })
          if (r.rule === 'D') { const x = lastInstant(cf, 'RevenueRemainingPerformanceObligation'); if (x && (new Date(b.end) - new Date(x.end)) / 864e5 <= 120) row.rpo = pick(x) }
        } else Object.assign(row, { src: 'quote', cash: Number.isFinite(q.cash_n_short_term_invest_fq) ? { v: q.cash_n_short_term_invest_fq } : null, debt: Number.isFinite(q.total_debt_fq) ? { v: q.total_debt_fq } : null, shares: pos(sharesOf(s)) ? { v: sharesOf(s) } : null, rd12: null, why: cf?.facts?.['us-gaap'] ? 'its cash or cover-page shares are not tagged under the tags read here' : 'it does not file US-GAAP XBRL facts (an IFRS or foreign filer)' })
      }
      if (r.rule === 'E' && sm?.v > 0) {
        const b = balanceAt(cf, sm.rep), sh = coverShares(cf, sm.rep)
        row.sm = { v: sm.v, how: sm.how, rep: sm.rep, filed: sm.filed, acc: sm.acc, nd: Number.isFinite(b.debt?.v) && Number.isFinite(b.cash?.v) ? b.debt.v - b.cash.v : null, ndHow: b.debt ? b.debt.how : 'no borrowings tagged at that date', sh: sh?.v ?? null, shEnd: sh?.end ?? null }
      } else if (r.rule === 'E') row.smWhy = sm?.why ?? null
      rows[s.sym] = row
      report.rows.push({ T, rule: r.rule, sic: c, how: r.how, src: row.src ?? null })
    } catch (e) { report.errors.push(`${T}: ${e.message}`); if (/refused|did not answer/.test(e.message)) throw e }
  }
  mkdirSync(`${dir}/azsector`, { recursive: true })
  writeFileSync(`${dir}/azsector/rows.json`, JSON.stringify({ at: Date.now(), rows, sic }))
  writeFileSync(`${work}/report.json`, JSON.stringify(report, null, 1))
  const n = {}; for (const r of report.rows) n[r.rule] = (n[r.rule] ?? 0) + 1
  console.log(`${us.length} US stocks; ${net} SEC requests. Entered: ${JSON.stringify(n)}; looked at and kept on today's method ${report.kept.length}; errors ${report.errors.length}`)
}

/** Rule 8's monthly reading: each E and producer-M stock's price, through-cycle value and today's method's value. */
async function adopt(file, rowsFile) {
  const { azizValue } = await import('./aziz.js'), { peerMedians } = await import('./models.js'), { cutStock } = await import('./change.js')
  const computed = JSON.parse(readFileSync(file, 'utf8')), rows = JSON.parse(readFileSync(rowsFile, 'utf8')).rows, peers = peerMedians(computed.stocks), out = {}
  for (const s0 of computed.stocks) {
    const r = rows[s0.sym]
    if (!r || !['E', 'Mp'].includes(r.rule)) continue
    const s = cutStock(s0), tc = azizValue({ ...s, sector: r }, peers).az, today = azizValue({ ...s, sector: null }, peers).az
    out[s0.sym] = { c: s.q?.close ?? null, tc: tc ?? null, today: today ?? null }
  }
  const at = new Date().toISOString().slice(0, 7)
  process.stdout.write(JSON.stringify({ at, rows: out }))
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1) })
