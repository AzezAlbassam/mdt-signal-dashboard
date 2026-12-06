// When did a stock's PRESENT business start, and how is a company valued whose value is not in its past? (the owner,
// 2026-12-01, on the neocloud stocks: «لازم نشوف لها حل لتقييمها بالطريقه الصحيحه لان كذا جدا ضالم لهم», and told Claude to
// decide from reliable sources rather than ask him). The research, the dry run and the decisions are in the scratchpad
// (neocloud/proposal.md, business-changes.md, methods.md, dryrun-table.md); this file is the rules as decided.
//   node scripts/site/change.js <computed.json> <export dir> <hand.json> [work dir]
// writes <export dir>/azchange/rows.json (it names stocks of the private list: saved as the artifact document
// azchange/rows of the stocks database, never committed) and <work dir>/report.json.
//
// PRE-REGISTRATION. These rules were written here before the first run on the owner's full list. A dry run on six stocks
// (six AI-infrastructure stocks of the list, named only in the scratchpad: neocloud/dryrun.cjs, 2026-12-01) had already been done to show the
// rules work; nothing was tuned on the full list. Anything changed after the full run is marked POST-HOC with the reason.
//
// RULE H: a stock's own history starts when its present business does.
//   H1 The change month is the LATEST of these, each read from the company's SEC record:
//     a. listing as itself: scripts/site/listing.js (blank-cheque shells, merger registrants), extended to the
//        PREDECESSOR registrant: when the record shows a form 8-K12B or 8-K12G3 (a successor issuer, e.g. a company
//        that re-domiciled) filed after the first saved month, the predecessor is the other SEC registrant whose name,
//        without its legal ending (Inc, Ltd, N.V. ...), matches the successor's name at that filing (EDGAR's company
//        index, efts.sec.gov) and whose own filings end within 183 days after it; listing.js's rules are then run on
//        the predecessor's record too, and rule b below.
//     b. reverse merger into an operating company or a dormant shell: an 8-K with items 2.01 AND 5.01 (change in
//        control), or a form 8-K12B with item 2.01, filed after the first saved month, where one of the registrant's
//        former SEC names ended within 45 days of it -> the month of that 8-K. The former name is the business it was.
//     c. sale of most of the business: an 8-K with item 2.01 whose item-2.01 text speaks of a sale, divestment or
//        disposition (for a foreign filer, a 6-K read by hand: it is named in the hand file), or a former SEC name that
//        ended; AND the saved yearly sales fall under 30% of the year before in a fiscal year from the year before the
//        event to the year after it (the years "as restated": a company restates the years before a sale to the part
//        it keeps). The month is the later of: the sale (the 2.01 or 6-K filing, else the end of the former name) and,
//        when trading was suspended (a gap of two months or more in the saved monthly prices that holds the event or
//        ends within 12 months after it), the first month of trading after the gap.
//     d. pivot into AI infrastructure (rule P): the first fiscal quarter whose AI/HPC revenue (P1a's members) is at
//        least 50% of revenue, from the company's own tagged revenue lines (10-Q quarters; a fiscal Q4 = the 10-K year
//        less its three 10-Q quarters) -> the first month of that quarter. Not the company's rename. When even the
//        oldest quarter read (up to 12 10-Qs and 3 10-Ks back) is at 50% or more, that quarter is used: the history
//        after it is then 36 months or more anyway. A profile member with no such quarter has no change month yet:
//        none of its saved history is its present business.
//     e. treasury pivot (a company that turned into a holder of a crypto asset, rule T): the later of the first 8-K
//        announcing its policy of holding the asset as its treasury reserve or strategy (read by hand: the hand file
//        names the filing and quotes it) and the first quarter whose crypto assets (CryptoAssetFairValue, else its
//        current plus non-current parts; before those tags, only the tag the hand file names with the company's own
//        words for how it books them) are at least 50% of total assets -> the first month of that quarter. Which of
//        the two decided is written beside the date.
//     POST-HOC, after the first run on the full list (2026-12-01; report in the scratchpad change/report.json), three
//     fixes, each answering something that run showed; nothing else was changed:
//       c1 a fall in sales counts only when the year before had at least $20M of sales (the threshold the research's own
//          scan used to flag a break): the first run cut 13 companies on falls between a few hundred thousand dollars
//          of revenue (small miners and producers in the years before they had real sales), which is noise, not the sale of a business.
//       c2 the item-2.01 text must speak of selling a BUSINESS (a business, subsidiary, segment, division or operations
//          sold, divested or disposed of): the first run read "sale" in the sale of drug rights (BEAM 2023) and in other
//          2.01s that were not the sale of most of the company.
//       a1 the predecessor's "own filings" are the forms it files itself (reports, 8-K/6-K, registration and
//          deregistration); forms others file about it (13D/13G, the exchange's 25-NSE) do not count: the first run
//          missed one re-domiciled company's predecessor (a Luxembourg registrant) because others kept filing about it until 2026.
//       d1 a quarter whose AI share comes out under 0 or over 100% is not read (the year's segment lines and its three
//          quarters were on different bases, so the derived fiscal Q4 was impossible: Hut 8's Q4 2024 at 223%).
//       d2 rule d is read for every member that has AI/HPC member lines in its quarters, whichever arm (a or c) let it
//          in; a member whose quarters cannot be read (a 20-F filer with years only) or that has one revenue line
//          (entry b) has no pivot quarter to date, and no d change: the first run applied d to arm-a members only, so a
//          member that entered by its contracts (Cipher) kept its bitcoin-mining months as its history.
//       n1 (rule P5's net debt) the latest balance sheet only: when its borrowings are not under the tags debt.js reads,
//          the company's own total of debt carrying amounts (DebtInstrumentCarryingAmount, no segment) is used, else no
//          net debt is shown: the first run fell back to an older balance sheet (CoreWeave's of March 2026). The same for
//          the tagged backlog: a remaining-performance-obligation or lease figure counts only at a date within 120 days of
//          the latest balance sheet (the first run showed Applied Digital's RPO of May 2023 as today's).
//       b1 a reverse merger into a BLANK-CHEQUE shell (a former name listing.js reads as a shell, or the 8-K also carries
//          item 5.06) is the listing of rule a: its months before are cut, its fiscal years are NOT. The operating company
//          is the accounting acquirer, so the statements before the listing are its own (restated), as listing.js has
//          always read them. The first run cut the fiscal years of 52 such companies (Rocket Lab's 2020 among them),
//          which moved their history's first months for no reason.
//       p1 (2026-12-01, the coordinator's review) rule P1b is for a company whose business IS selling AI/HPC capacity.
//          One general cloud entered on its note's "AI-Native Cloud" wording although the note describes
//          infrastructure, core cloud services, inference, data and agents, and its revenue is not split by AI: the
//          hand file now rejects it with that reason, so it stays on the normal models.
//     POST-HOC 2026-12-06 (the owner approved cutting $RIOT's history at 2017-10, plan "C3"; rules a-e missed it: its medical
//     sales were under c1's $20M floor, and a rename is not a sale):
//     f. a change of business by rename: a former SEC name of the registrant under which it ran ANOTHER business, named
//        in the hand file (`rename: { was, why, src }`: the former name, the company's own words for the change, and the
//        filing they come from). The month is read from the SEC record, never typed: the month the next SEC name began
//        (else the month after the former name ended). Every month, fiscal year and quarter before it is cut (as c: the
//        statements before are the old business). A rename alone is not evidence of a new business (a company renames to
//        a new brand without changing what it sells), so the judgement is a hand read, quoted; the date is the record's.
//        A hand entry whose name is not among the SEC former names gives no change and says so.
//     The run can redo only some stocks: `only=T1,T2` recomputes those and keeps every other row of the rows file.
//   H2 What is cut: every month before the change month and every fiscal year (and quarter) ending before it, in the
//     valuation panel (zones.js), the stocks page's own engine (compute.cjs runs it again on the cut history: its
//     P/E, P/E on average earnings, P/S, EV/EBITDA, growth for PEG and DCF, 5-year average earnings), models.js
//     (P/FCF and gross profit against its own history, the forward P/E and P/S on "its usual multiple"), and the
//     signals that read years (steady, cyclical, growth and risk, buybacks).
//   H3 Too little left: under 36 months (calendar months from the change month to the price date) the valuation panel
//     gives no verdict and says why, with the evidence ("Until July 2024 this listing was Old Holding N.V.; New Group
//     N.V. has traded as itself for 26 months since October 2024: too few to know its usual range (36 are needed)");
//     the own-history models (P/E, P/E on average earnings, P/S, EV/EBITDA, P/FCF, gross profit, forward P/E, forward
//     P/S) show the same sentence instead of a value. 36 is zones.js's MIN, unchanged.
//   H4 Evidence kept per stock: the kind (a-e), the month, the SEC filings, items or revenue shares that set it. A stock
//     that showed a signal (a former name, an 8-K 2.01, 5.01 or 5.06, an 8-K12B/12G3, a fall in sales under 30%) but
//     no change by these rules is kept as "checked, no change" with the reason.
//
// RULE P: the "AI infrastructure" profile.
//   P1 Entry, from the latest 10-Q / 10-K / 20-F and its XBRL instance (no TradingView industry, no SIC code):
//     a. revenue: the revenue members, on the product/service axis or the business-segment axis (the axis giving the
//        larger total), whose names match AI_MEMBER below (frozen), are at least 50% of the latest quarter's revenue
//        (a year for a 20-F); confirmed once by reading the company's segment note: the hand file keeps the quote and
//        may reject the match (a software subscription called "cloud" is not AI/HPC capacity); or
//     b. one line: a company with a single revenue line whose business note (note 1) says it sells cloud or
//        data-centre capacity for AI/HPC (read by hand, quoted); or
//     c. contracts: contracted AI/HPC revenue the company states in an SEC filing (10-Q/10-K/20-F text, or the 8-K/6-K
//        exhibit of its results) is at least 3 times its revenue of the last 12 months, and its business note names
//        AI/HPC data centres as its business (read by hand, quoted).
//   P2 Exit: two quarters in a row failing a, b and c. Read without a saved state: a member passes a in either of its
//     last two quarters, or b or c now.
//   P3 Two kinds, by the larger of the two kinds of revenue line (members matching LANDLORD below are leased capacity;
//     the other AI members sell compute): GPU cloud (sells compute on GPUs it owns) and data-centre landlord (leases
//     powered capacity). A member that entered by b or c takes the kind its quoted business note states.
//   P4 Not counted for a profile member, with the reason on its page: every earnings model (losses while building, and
//     net income moved by non-cash items), the DCF on free cash flow and P/FCF (free cash flow negative by design while
//     it builds), P/S, forward P/S, gross profit and EV/EBITDA against its own history (no history under rule H; and a
//     sales multiple ignores the debt), the industry medians (the data source's industry puts these companies among
//     software makers or bitcoin miners), P/B by ROE, net cash and dividends (not meaningful here).
//   P5 (option 1, decided 2026-12-01): NO Aziz Value for the profile. The page says it is valued on its contracts, not
//     its past, and shows, each from a filing with its date: the contracted backlog (the company's own figure and the
//     tagged figure, RevenueRemainingPerformanceObligation plus LessorOperatingLeasePaymentsToBeReceived, each
//     labelled), EV / backlog (EV = market value from the price date + net debt from the filing), net debt (borrowings
//     plus finance-lease liabilities less cash, debt.js balanceAt; operating leases not added), capital expenditures
//     against cash from operations over the last 12 months, its months as an AI-infrastructure company, and a table of
//     the profile's members (EV / backlog, EV / sales of the last 12 months, EV / the frozen forecast of this fiscal
//     year's sales where one exists, net debt / market value). The list shows "valued on contracts" with no gap and it
//     is not ranked. The analysts' 1-year target stays among the key numbers as before.
//   P6 Members are whatever P1 finds on the list at each run; the hand file holds the reads.
//
// RULE T: the "crypto treasury" profile, valued on net asset value, the method these companies report themselves (mNAV).
//   T1 Entry: crypto assets (as in H1e) at least 50% of total assets in the latest 10-Q/10-K, AND an 8-K announcing its
//     policy of holding the asset as treasury reserve or strategy (hand file, quoted). Not a treasury company: a miner
//     (its coins are its product: most of its revenue is from mining), a broker or exchange holding coins for its
//     customers, a member of profile P. A preferred share of a treasury company (its own ticker) is in the profile but
//     gets no value: it is a claim of fixed size, not a share of the net assets.
//   T2 NAV per share = (coins held x the coin's price on the price date + other crypto assets at their filed fair value
//     + cash - debt - preferred stock at its liquidation preference) / diluted shares. Every input at ONE balance-sheet
//     date, the latest 10-Q/10-K (a later 8-K is not mixed in: coins bought with shares issued after that date would
//     count without the shares). Coins: CryptoAssetNumberOfUnits; other crypto = CryptoAssetFairValue - coins x the
//     coin's price on the balance-sheet date (none when negative). Cash: CashAndCashEquivalentsAtCarryingValue. Debt:
//     debt.js balanceAt's borrowings (carrying amounts), else a hand-read figure. Preferred: hand-read liquidation
//     preference (its total in the 10-Q). Shares: WeightedAverageNumberOfDilutedSharesOutstanding of the quarter.
//     Price: FRED CBBTCUSD (bitcoin) or CBETHUSD (ether), Coinbase's daily close, the last one on or before the date;
//     scripts/site/data/market.json `coins`. mNAV = market value / NAV = price / NAV per share.
//     POST-HOC t1 (after the first run): a 10-K tags only the YEAR's average diluted count; for a company that
//     issued shares fast it is far below the count at the balance-sheet date (BitMine: 482M on average, 613M at its
//     year end). For a 10-K the shares outstanding at that date are read instead, by hand, with the reason.
//   T3 A coin with no price series here (SOL, TRX, WLD, HYPE, ZEC ...), or an input not read, gives no number and says
//     which is missing. The Aziz Value of a treasury company is its NAV per share; every other model is shown with
//     "not counted: a treasury company is worth the coins it holds less what it owes".
import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const MIN = 36
export const AI_MEMBER = /AI(?=[A-Z])|Cloud|GPU|HighPerformanceComput|HPC|Colocation|DataCenterLeas/ // P1a, frozen
export const LANDLORD = /Coloc|Leas|Hosting|DataCenter/ // P3: leased capacity
export const FLOOR = 20e6 // POST-HOC c1: the year before a fall in sales must have had $20M of sales
export const SOLD_BUSINESS = /\b(sold|sale of|sell|divest\w*|dispos\w*)\b[^.]{0,200}\b(business(es)?|subsidiar\w+|segment|division|operations)\b/i // POST-HOC c2
const OWN_FORMS = /^(10-K|10-Q|20-F|40-F|6-K|8-K|10-12|S-1|S-4|F-1|F-4|15-12|15-15|15F|DEF 14A|8-A)/ // POST-HOC a1
export const okShare = (x) => (x != null && x >= 0 && x <= 1 ? x : null) // POST-HOC d1
export const OWN_HISTORY = ['pe', 'pen', 'ps', 'ev', 'pfcf', 'pgp', 'fpe', 'fps']
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const day = (x) => String(x).slice(0, 10)
const days = (a, b) => (new Date(b) - new Date(a)) / 864e5
export const mi = (m) => +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1
const im = (i) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`
const ymOf = (ms) => new Date(ms).toISOString().slice(0, 7)
export const mon = (m) => `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`
const has = (items, it) => new RegExp(`(^|,)${it.replace('.', '\\.')}(,|$)`).test(items ?? '')
/** A company name without its legal ending, for comparing names ("Acme Gaming, Inc." = "Acme Gaming Ltd."). */
export const stem = (x) => String(x).toLowerCase().replace(/\/[a-z]{2}\/?$/, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\b(incorporated|inc|corporation|corp|company|co|ltd|limited|plc|n ?v|s ?a|holdings?|group|the|de|fl)\b/g, ' ').replace(/\s+/g, ' ').trim()
/** An SEC name as people write it: "ACME CORP" -> "Acme Corp"; a mixed-case name is kept. */
export const nice = (x) => (x === x.toUpperCase() ? x.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : x).replace(/\s+\/[A-Za-z]{2}\/?$/, '')
/** Calendar months from the change month to the price date, both counted (H3). */
export const monthsSince = (from, atMs) => (from ? mi(ymOf(atMs)) - mi(from) + 1 : 0)

/** Every filing of a submissions record (its recent page and the older pages given): { f, d, it, acc, doc }. */
export function filings(sub, older = []) {
  return [sub?.filings?.recent ?? {}, ...older].flatMap((r) => (r.form ?? []).map((f, i) => ({ f, d: r.filingDate[i], it: r.items?.[i] ?? '', acc: r.accessionNumber?.[i], doc: r.primaryDocument?.[i] })))
}

/** Rule b. { kind: 'b', from, until, was, src } or null. */
export function reverseMerger(sub, first, older = []) {
  const hits = filings(sub, older).filter((x) => x.d > first && ((/^8-K(\/A)?$/.test(x.f) && has(x.it, '2.01') && has(x.it, '5.01')) || (x.f.startsWith('8-K12B') && has(x.it, '2.01')))).sort((a, b) => (a.d < b.d ? 1 : -1))
  for (const k of hits) {
    const was = (sub?.formerNames ?? []).find((n) => n.to && Math.abs(days(day(n.to), k.d)) <= 45 && stem(n.name) !== stem(sub.name))
    if (was) return { kind: 'b', from: k.d.slice(0, 7), until: k.d.slice(0, 7), was: nice(was.name), src: `form ${k.f} filed ${k.d} (items ${k.it}; ${k.acc}); its SEC name "${was.name}" ended ${day(was.to)}` }
  }
  return null
}

/** Rule f: { kind: 'f', from, until, was, src } from the SEC former names and the hand read h = { was, why, src }; or
 *  { none } when no former name matches h.was. */
export function renamedBusiness(sub, h) {
  const names = [...(sub?.formerNames ?? [])].filter((n) => n.to).sort((a, b) => (a.from < b.from ? -1 : 1))
  const old = names.find((n) => stem(n.name).includes(stem(h.was)))
  if (!old) return { none: `no former SEC name matches "${h.was}"` }
  const next = names.find((n) => day(n.from) > day(old.to)), now = next?.name ?? sub.name
  const from = next ? day(next.from).slice(0, 7) : im(mi(day(old.to).slice(0, 7)) + 1)
  return { kind: 'f', from, until: from, was: nice(old.name), now: nice(now), src: `its SEC name "${old.name}" ended ${day(old.to)}${next ? ` and "${next.name}" began ${day(next.from)}` : ''}; ${h.why}${h.src ? ` (${h.src})` : ''}` }
}

/** The first month of trading after a suspension that holds `event` (YYYY-MM-DD) or ends within 12 months after it:
 *  a gap of 2 months or more in the saved monthly prices. Null when there was none. */
export function resumedAfter(px, event) {
  const ms = (px?.t ?? []).map((t) => ymOf(t * 1000)), e = mi(event.slice(0, 7))
  for (let i = 1; i < ms.length; i += 1) { const a = mi(ms[i - 1]), b = mi(ms[i]); if (b - a >= 3 && a < e + 12 && b > e && b <= e + 12 + 1) return ms[i] } // b - a >= 3: two or more months missing
  return null
}

/** Rule c, given the sale events read from the record: [{ d, how, sale: true|false }], sale true for a 2.01 or 6-K
 *  whose text speaks of a sale (false for a former name only). hist: the saved fiscal years [{ y, rev }]. */
export function saleOfBusiness(events, hist, px) {
  const rev = Object.fromEntries((hist ?? []).filter((r) => Number.isFinite(r.rev)).map((r) => [r.y, r.rev]))
  const fell = (E) => { for (let y = E - 1; y <= E + 1; y += 1) if (rev[y - 1] >= FLOOR && Number.isFinite(rev[y]) && rev[y] < 0.3 * rev[y - 1]) return y; return null } // POST-HOC c1
  const ok = events.filter((e) => fell(+e.d.slice(0, 4)) != null)
  if (!ok.length) return null
  const sale = ok.filter((e) => e.sale).sort((a, b) => (a.d < b.d ? -1 : 1))[0] ?? ok.sort((a, b) => (a.d < b.d ? -1 : 1))[0]
  const y = fell(+sale.d.slice(0, 4)), back = resumedAfter(px, sale.d), from = [sale.d.slice(0, 7), back].filter(Boolean).sort().pop()
  const name = events.find((e) => e.was)?.was ?? null
  return { kind: 'c', from, until: sale.d.slice(0, 7), was: name ? nice(name) : null, resumed: back,
    src: `${sale.how}; saved sales fell from ${(rev[y - 1] / 1e6).toFixed(0)}M in ${y - 1} to ${(rev[y] / 1e6).toFixed(0)}M in ${y} (as restated)${back ? `; trading resumed in ${mon(back)} after a suspension` : ''}` }
}

// ---- revenue lines from an XBRL instance (10-Q, 10-K, 20-F): P1a and H1d
const REV = /^(Revenues|RevenueFromContractWithCustomer(Ex|In)cludingAssessedTax|OperatingLeaseLeaseIncome|RevenueNotFromContractWithCustomer)$/
const AXES = ['ProductOrServiceAxis', 'StatementBusinessSegmentsAxis']
/** { periods: [{ start, end, total, axes: { axis: { member: value } } }], note } from an instance document's text. */
export function revenueLines(xml) {
  const ctx = {}
  for (const m of xml.matchAll(/<(?:xbrli:)?context id="([^"]+)">([\s\S]*?)<\/(?:xbrli:)?context>/g)) {
    const b = m[2]; ctx[m[1]] = { s: b.match(/startDate>([^<]+)/)?.[1], e: b.match(/endDate>([^<]+)/)?.[1], mem: [...b.matchAll(/dimension="([^"]+)">([^<]+)</g)].map((x) => [x[1].split(':').pop(), x[2].split(':').pop()]) }
  }
  const per = {}
  for (const m of xml.matchAll(/<([a-z0-9-]+):([A-Za-z0-9]+)\b[^>]*contextRef="([^"]+)"[^>]*>([^<]*)</g)) {
    if (m[1] !== 'us-gaap' || !REV.test(m[2])) continue
    const x = ctx[m[3]], v = +m[4]
    if (!x?.s || !Number.isFinite(v)) continue
    const p = (per[`${x.s}/${x.e}`] ??= { start: x.s, end: x.e, plain: {}, axes: {} })
    if (!x.mem.length) { p.plain[m[2]] ??= v; continue }
    const ax = x.mem.find(([d]) => AXES.includes(d))
    if (!ax || !x.mem.every(([d]) => d === ax[0] || d === 'ConsolidationItemsAxis') || /Intersegment|Elimination|Total/.test(ax[1])) continue
    ;((p.axes[ax[0]] ??= {})[ax[1]] ??= {})[m[2]] ??= v
  }
  const val = (o) => o.Revenues ?? (o.RevenueFromContractWithCustomerExcludingAssessedTax ?? o.RevenueFromContractWithCustomerIncludingAssessedTax ?? 0) + (o.OperatingLeaseLeaseIncome ?? 0) + (o.RevenueNotFromContractWithCustomer ?? 0)
  const periods = Object.values(per).map((p) => ({ start: p.start, end: p.end, total: Object.keys(p.plain).length ? val(p.plain) : null, axes: Object.fromEntries(Object.entries(p.axes).map(([a, ms]) => [a, Object.fromEntries(Object.entries(ms).map(([k, o]) => [k, val(o)]))])) }))
  const nm = xml.match(/<us-gaap:(NatureOfOperations|OrganizationConsolidationAndPresentationOfFinancialStatementsDisclosureTextBlock|BusinessDescriptionAndBasisOfPresentationTextBlock|OrganizationConsolidationBasisOfPresentationBusinessDescriptionAndAccountingPoliciesTextBlock)\b[^>]*>([\s\S]*?)<\/us-gaap:\1>/)
  const note = nm ? nm[2].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/<[^>]+>/g, ' ').replace(/&#\d+;|&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1500) : null
  return { periods, note }
}

/** P1a on one period: { total, ai, share, axis, members: [[member, value, ai?]], single } (share null when not read). */
export function aiShare(p, re = AI_MEMBER) {
  let best = null
  for (const [axis, ms] of Object.entries(p.axes ?? {})) {
    const ai = Object.entries(ms).filter(([k]) => re.test(k)).reduce((a, [, v]) => a + v, 0)
    if (!best || ai > best.ai) best = { axis, ai, members: Object.entries(ms).map(([k, v]) => [k, v, re.test(k)]) }
  }
  const total = p.total ?? (best ? best.members.reduce((a, [, v]) => a + v, 0) : null)
  if (!best) return { total, ai: null, share: null, axis: null, members: [], single: total > 0 }
  return { total, ai: best.ai, share: total > 0 ? +(best.ai / total).toFixed(3) : null, axis: best.axis, members: best.members, single: false }
}
/** P3 from the members of a period: 'landlord' when leased capacity is the larger AI part, else 'cloud'. */
export const kindOf = (members) => { let l = 0, c = 0; for (const [k, v, ai] of members) if (ai) (LANDLORD.test(k) ? (l += v) : (c += v)); return l > c ? 'landlord' : 'cloud' }

/** Quarters from 10-Q periods (80-100 days) and 10-K years (350-380 days): a fiscal Q4 = the year less the three
 *  quarters inside it. Returns [{ start, end, total, ai, share, derived }] oldest first. */
export function quarters(periods, re = AI_MEMBER) {
  const len = (p) => days(p.start, p.end), q = new Map()
  for (const p of periods) if (len(p) >= 80 && len(p) <= 100) { const a = pick(aiShare(p, re)); q.set(p.end, { start: p.start, end: p.end, ...a, share: okShare(a.share), derived: false }) }
  for (const y of periods.filter((p) => len(p) >= 350 && len(p) <= 380)) {
    const inside = [...q.values()].filter((x) => !x.derived && x.start >= y.start && x.end < y.end)
    const last = [...q.values()].find((x) => x.end === y.end)
    if (last || inside.length !== 3) continue
    const a = aiShare(y, re), start = inside.map((x) => x.end).sort().pop()
    const total = a.total - inside.reduce((s, x) => s + (x.total ?? NaN), 0), ai = a.ai == null ? null : a.ai - inside.reduce((s, x) => s + (x.ai ?? 0), 0)
    if (Number.isFinite(total)) q.set(y.end, { start: new Date(new Date(start).getTime() + 864e5).toISOString().slice(0, 10), end: y.end, total, ai, share: total > 0 && ai != null ? okShare(+(ai / total).toFixed(3)) : null, derived: true })
  }
  return [...q.values()].sort((a, b) => (a.end < b.end ? -1 : 1))
}
const pick = (a) => ({ total: a.total, ai: a.ai, share: a.share })

/** Rule d: the first quarter at 50% or more. { kind: 'd', from, share, end, derived, atOldest } or { kind: 'd', from: null } */
export function aiPivot(qs) {
  const i = qs.findIndex((x) => x.share >= 0.5)
  if (i < 0) { const l = qs.at(-1); return { kind: 'd', from: null, share: l?.share ?? null, end: l?.end ?? null } }
  const x = qs[i]
  return { kind: 'd', from: x.start.slice(0, 7), share: x.share, end: x.end, derived: x.derived, atOldest: i === 0, before: i > 0 ? qs[i - 1].share : null,
    src: `the quarter ${x.start} to ${x.end}: AI/HPC revenue ${(x.share * 100).toFixed(0)}% of its revenue${x.derived ? ' (its 10-K year less its three 10-Q quarters)' : ''}${i > 0 ? `; the quarter before, ${(qs[i - 1].share * 100).toFixed(0)}%` : '; the oldest quarter read, so possibly earlier'}` }
}

/** Rule e: the later of the policy 8-K and the first quarter with crypto >= 50% of total assets.
 *  shares: [{ end, share }] from the filings; policy: { d, acc } from the hand file. */
export function treasuryPivot(shares, policy) {
  const q = [...shares].sort((a, b) => (a.end < b.end ? -1 : 1)).find((x) => x.share >= 0.5)
  if (!q) return { kind: 'e', from: null, why: 'no quarter yet with crypto assets at half of its total assets' }
  const qm = im(mi(q.end.slice(0, 7)) - 2) // the first month of the quarter that ends at q.end
  const pm = policy?.d ? policy.d.slice(0, 7) : null
  const from = [qm, pm].filter(Boolean).sort().pop()
  return { kind: 'e', from, qEnd: q.end, qShare: q.share, policy: pm, by: pm && pm > qm ? 'policy' : 'quarter',
    src: `${pm ? `its 8-K of ${policy.d} (${policy.acc}) announcing the policy; ` : ''}crypto assets first ${(q.share * 100).toFixed(0)}% of total assets at ${q.end}; ${pm && pm > qm ? 'the 8-K is the later of the two' : 'that quarter is the later of the two'}` }
}

/** H1: the latest of the changes found (each { kind, from }); a change with from null (no pivot quarter yet) wins. */
export function changeOf(list) {
  const c = list.filter(Boolean)
  if (!c.length) return null
  const open = c.find((x) => x.from == null)
  return open ?? c.reduce((a, b) => (b.from > a.from ? b : a))
}

/** H3: the sentence a stock with too little history shows (and its own-history models), or null with 36 months or more. */
export function changeSentence(ch, name, atMs) {
  if (!ch) return null
  const n = monthsSince(ch.from, atMs), co = String(name || 'the company').replace(/\s+Class [A-Z]\b.*$/, ''), TOO = 'too few to know its usual range (36 are needed)'
  if (ch.from == null) return ch.kind === 'e' ? `It holds crypto assets but they have not yet been half of its total assets in any quarter, so no month of its saved history belongs to its present business: no usual range can be known yet`
    : `Its AI and data-centre revenue has not yet been half of its sales in any quarter${ch.share != null ? ` (${(ch.share * 100).toFixed(0)}% in the quarter to ${ch.end})` : ''}, so no month of its saved history belongs to its present business: no usual range can be known yet`
  if (n >= MIN) return null
  if (ch.kind === 'd') return `It became an AI-infrastructure company in ${mon(ch.from)}, the first quarter in which AI and data-centre revenue was at least half of its sales (${(ch.share * 100).toFixed(0)}%, its own filings); it has been one for ${n} months: ${TOO}`
  if (ch.kind === 'e') return `It became ${/^[AEIOU]/.test(ch.coin ?? 'crypto') ? 'an' : 'a'} ${ch.coin ?? 'crypto'} treasury company in ${mon(ch.from)}; it has been one for ${n} months: ${TOO}`
  const was = ch.was ? `Until ${mon(ch.until ?? ch.from)} this listing was ${ch.was}; ` : ''
  return `${was}${co} has traded as itself for ${n} months since ${mon(ch.from)}${ch.kind === 'b' ? ', after a reverse merger' : ''}: ${TOO}`
}
/** One short line for the valuation panel's source line when the history is long enough. */
export const changeNote = (ch) => (!ch?.from ? '' : `Its history here starts in ${mon(ch.from)}, when its present business did (${({ a: 'it began trading as itself', b: `a reverse merger${ch.was ? ` into ${ch.was}` : ''}`, c: `the sale of most of the business${ch.was ? ` it was as ${ch.was}` : ''}`, f: `it changed its business${ch.was ? ` from the one it ran as ${ch.was}` : ''}${ch.now ? ` and renamed itself ${ch.now}` : ''}`, d: 'AI and data-centre revenue first passed half of its sales', e: `it became ${/^[AEIOU]/.test(ch.coin ?? 'crypto') ? 'an' : 'a'} ${ch.coin ?? 'crypto'} treasury company` })[ch.kind]}).${ch.src ? ` From its SEC record: ${ch.src}.` : ''}`)

const fyEndOf = (s, y) => { const last = s.hist?.at(-1)?.y; return (s.fyEnd ?? Date.UTC(last, 11, 31) / 1000) - (last - y) * 365.25 * 86400 }
/** H2: the stock with every month, fiscal year and quarter before its change month taken out (unchanged without one). */
export function cutStock(s) {
  const ch = s.change
  if (!ch) return s
  const t0 = ch.from ? Date.UTC(+ch.from.slice(0, 4), +ch.from.slice(5, 7) - 1, 1) / 1000 : Infinity
  const keepY = (r) => fyEndOf(s, r.y) >= t0
  const px = s.px ? (() => { const i = s.px.t.map((t, k) => (t >= t0 ? k : -1)).filter((k) => k >= 0); return { t: i.map((k) => s.px.t[k]), c: i.map((k) => s.px.c[k]) } })() : s.px
  // the quarters ending on or after its change month (POST-HOC 2026-12-06: the SEC's full quarters `qall` the same way)
  const cutQ = (h) => { if (!h) return h; const qi = (h.labels ?? []).map((l, k) => { const [qq, yy] = l.split(' '); return Date.UTC(+yy, 3 * +qq.slice(1), 0) / 1000 >= t0 ? k : -1 }).filter((k) => k >= 0); return { ...h, labels: qi.map((k) => h.labels[k]), eps: qi.map((k) => h.eps?.[k] ?? null), rev: qi.map((k) => h.rev?.[k] ?? null), ...(h.ends ? { ends: qi.map((k) => h.ends[k]) } : {}) } }
  if (ch.years) return { ...s, px } // rule a (and b1): only the months before the listing are not its own
  return { ...s, px, hist: (s.hist ?? []).filter(keepY), years: (s.years ?? []).filter(keepY), quarters: cutQ(s.quarters), ...(s.qall ? { qall: cutQ(s.qall) } : {}), deep: null }
}

// ---- rule P: the page's contracts panel
const pos = (x) => Number.isFinite(x) && x > 0
const median = (v) => { const s = [...v].sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null }
/** EV, backlog and the ratios of one member from its quote (market value) and its filed figures (s.ai). */
export function contractFigures(s) {
  const a = s.ai, q = s.q ?? {}
  const cap = pos(q.market_cap_basic) ? q.market_cap_basic : null, nd = Number.isFinite(a?.nd?.v) ? a.nd.v : null
  const ev = cap != null && nd != null ? cap + nd : null
  const tagged = (a?.rpo?.v ?? 0) + (a?.lease?.v ?? 0), backlog = pos(a?.said?.v) ? a.said.v : pos(tagged) ? tagged : null
  const r = (x) => (Number.isFinite(x) ? +x.toFixed(2) : null)
  return { cap, nd, ev, tagged: pos(tagged) ? tagged : null, backlog, backlogIs: pos(a?.said?.v) ? 'company' : pos(tagged) ? 'tagged' : null,
    evb: ev != null && backlog ? r(ev / backlog) : null, evs: ev != null && pos(a?.rev12?.v) ? r(ev / a.rev12.v) : null,
    evf: ev != null && pos(q.revenue_forecast_next_fy) ? r(ev / q.revenue_forecast_next_fy) : null, ndm: cap && nd != null ? r(nd / cap) : null }
}
/** What the page draws for a member of profile P (s.ai from the hand-checked rows; members: every member's stock). */
export function contractsPanel(s, members, atMs) {
  const a = s.ai, f = contractFigures(s), t = (x) => x.sym.split(':')[1]
  const peers = members.map((m) => ({ s: t(m), kind: m.ai.kind, ...pickF(contractFigures(m)), me: m.sym === s.sym })).sort((x, y) => (x.evb ?? Infinity) - (y.evb ?? Infinity))
  const withB = peers.filter((p) => p.evb != null), rank = withB.findIndex((p) => p.me) + 1
  const from = s.change ? s.change.from : s.px?.t?.length ? ymOf(s.px.t[0] * 1000) : null // no change of business: its own first month
  return { kind: a.kind, by: a.by, share: a.share ?? null, q: a.q ?? null, months: monthsSince(from, atMs ?? s.quoteAt ?? Date.now()), from,
    said: a.said ?? null, rpo: a.rpo ?? null, lease: a.lease ?? null, nd: a.nd ?? null, capex: a.capex12 ?? null, rev12: a.rev12 ?? null, quote: a.quote ?? null,
    ...pickF(f), cap: f.cap, ev: f.ev, backlog: f.backlog, backlogIs: f.backlogIs, tagged: f.tagged, rank, nB: withB.length, medB: withB.length ? +median(withB.map((p) => p.evb)).toFixed(2) : null, peers,
    fwdEnd: s.fyEnd ? ymOf((s.fyEnd + 365.25 * 86400) * 1000) : null }
}
const pickF = (f) => ({ evb: f.evb, evs: f.evs, evf: f.evf, ndm: f.ndm })

// ---- rule T: net asset value
/** The last close on or before `date` (YYYY-MM-DD) in [[day, close], ...]. */
export const closeOn = (d, date) => (d ?? []).filter(([x]) => x <= date).at(-1) ?? null
/** T2. tr: the filed inputs (s.treasury); prices: { btc: [[day, close]], eth: [...] }; date: the price date. */
export function navOf(tr, prices, date, close) {
  if (!tr) return { why: 'Its treasury filings have not been read yet' }
  if (tr.preferredOf) return { why: `A preferred share of ${tr.preferredOf}: a claim of fixed size (its liquidation preference and its dividend), not a share of the coins it holds, so it is not valued on net asset value` }
  const p = prices?.[tr.coin], at = closeOn(p, date), atB = closeOn(p, tr.end)
  const miss = []
  if (!p) miss.push(`no price series for ${tr.coinName ?? tr.coin} is saved here (FRED publishes bitcoin and ether only)`)
  else if (!at) miss.push(`no ${tr.coinName ?? tr.coin} price on or before ${date}`)
  for (const [k, w] of [['units', 'the number of coins it holds'], ['cash', 'its cash'], ['debt', 'its debt'], ['pref', 'its preferred stock'], ['shares', 'its diluted share count']]) if (!Number.isFinite(tr[k]?.v)) miss.push(`${w} is not read from its ${tr.form ?? 'filing'}`)
  if (miss.length) return { why: `No net asset value: ${miss.join('; ')}` }
  const coins = tr.units.v * at[1], other = Number.isFinite(tr.fair?.v) && atB ? Math.max(0, tr.fair.v - tr.units.v * atB[1]) : 0
  const nav = coins + other + tr.cash.v - tr.debt.v - tr.pref.v
  if (!(nav > 0)) return { why: `Its debt and preferred stock (${(tr.debt.v + tr.pref.v) / 1e9 >= 1 ? `$${((tr.debt.v + tr.pref.v) / 1e9).toFixed(2)}B` : `$${((tr.debt.v + tr.pref.v) / 1e6).toFixed(0)}M`}) are larger than its coins and cash: the net asset value is not positive`, coins, other }
  const per = nav / tr.shares.v
  return { nav, per: +per.toPrecision(6), mnav: close > 0 ? +(close / per).toFixed(3) : null, coins, other, price: at, priceB: atB, cash: tr.cash.v, debt: tr.debt.v, pref: tr.pref.v, units: tr.units.v, shares: tr.shares.v }
}

// ======================================================================================== the run (network: sec.gov)
async function main() {
  const args = process.argv.slice(2), onlyArg = args.find((x) => x.startsWith('only=')), only = onlyArg ? new Set(onlyArg.slice(5).split(',')) : null
  const [file, dir, handFile, work = `${dir}/../change`] = args.filter((x) => x !== onlyArg)
  if (!file || !dir || !handFile) { console.error('usage: node scripts/site/change.js <computed.json> <export dir> <hand.json> [work dir]'); process.exit(1) }
  const { secGet, cacheKey } = await import('../sec/fetch.js'), { deSpac, SHELL } = await import('./listing.js'), { balanceAt } = await import('./debt.js')
  const S = join(dir, '..'), caches = [`${S}/secstmt/cache`, `${S}/sec`, `${S}/sec-facts`].filter(existsSync)
  mkdirSync(`${work}/tmp`, { recursive: true }); mkdirSync(`${work}/lines`, { recursive: true })
  const raw = secGet(`${work}/tmp`, caches), sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
  let lastNet = 0, net = 0
  const cached = (url) => [`${work}/tmp`, ...caches].some((d) => existsSync(join(d, cacheKey(url))))
  const get = (url, json = true) => { if (!cached(url)) { const w = 350 - (Date.now() - lastNet); if (w > 0) sleep(w); lastNet = Date.now(); net += 1 } return raw(url, json) } // <= 3 a second: SEC is shared
  const forget = (url) => { const p = join(`${work}/tmp`, cacheKey(url)); if (existsSync(p)) unlinkSync(p) } // instances are large: kept only as their revenue lines
  const hand = JSON.parse(readFileSync(handFile, 'utf8')), computed = JSON.parse(readFileSync(file, 'utf8'))
  const tick = get('https://www.sec.gov/files/company_tickers.json'), cikOf = Object.fromEntries(Object.values(tick).map((v) => [v.ticker, v.cik_str]))
  const subOf = (cik) => { const p = String(cik).padStart(10, '0'); for (const f of [`${S}/sec/s${cik}.json`]) if (existsSync(f)) { try { const j = JSON.parse(readFileSync(f, 'utf8')); if (j.name) return j } catch {} } return get(`https://data.sec.gov/submissions/CIK${p}.json`) }
  const olderOf = (sub) => (sub?.filings?.files ?? []).map((p) => get(`https://data.sec.gov/submissions/${p.name}`)).filter(Boolean)
  const factsOf = (cik) => { const p = String(cik).padStart(10, '0'), f = `${S}/sec-facts/CIK${p}.json`; if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8')); return get(`https://data.sec.gov/api/xbrl/companyfacts/CIK${p}.json`) }
  const text = (html) => String(html).replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#160;|&nbsp;/g, ' ').replace(/&#8217;|&#x2019;/g, "'").replace(/&amp;/g, '&').replace(/&#\w+;/g, ' ').replace(/\s+/g, ' ')
  // the revenue lines of one filing, kept small on disk
  const linesOf = (cik, acc) => {
    const f = `${work}/lines/${acc}.json`
    if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'))
    const base = `https://www.sec.gov/Archives/edgar/data/${cik}/${acc.replace(/-/g, '')}`, idx = get(`${base}/index.json`)
    const xml = idx?.directory?.item?.map((x) => x.name).find((n) => /_htm\.xml$/.test(n))
    let out = { acc, none: 'no XBRL instance in the filing' }
    if (xml) { const url = `${base}/${xml}`, wasCached = cached(url), doc = get(url, false); out = { acc, ...revenueLines(doc ?? '') }; if (!wasCached) forget(url) }
    writeFileSync(f, JSON.stringify(out)); return out
  }
  const ym = (t) => new Date(t * 1000).toISOString().slice(0, 10)
  const rows = {}, report = { changes: [], checked: [], ai: [], aiNo: [], tr: [], trNo: [], errors: [] }
  const us = computed.stocks.filter((s) => s.market === 'us' && (!only || only.has(s.sym.split(':')[1])))
  let k = 0
  for (const s of us) {
    k += 1
    if (k % 50 === 0) console.error(`${k}/${us.length} (${net} SEC requests)`)
    const T = s.sym.split(':')[1], cik = cikOf[T.replace('.', '-')], H = hand[T] ?? {}
    if (!cik) { report.errors.push(`${T}: no SEC company number`); continue }
    try {
      const sub = subOf(cik), first = [s.px?.t?.length ? ym(s.px.t[0]) : null, s.hist?.[0]?.y ? `${s.hist[0].y}-01-01` : null].filter(Boolean).sort()[0] ?? '9999'
      const all = filings(sub), older = (sub?.formerNames ?? []).some((n) => n.to && day(n.to) > first && day(n.to) < (all.at(-1)?.d ?? '')) ? olderOf(sub) : []
      const fl = filings(sub, older), found = [], signals = []
      // a: the predecessor of a successor issuer
      for (const x of fl.filter((x) => /^8-K12(B|G3)/.test(x.f) && x.d > first)) {
        signals.push(`${x.f} ${x.d}`)
        const nameAt = (sub.formerNames ?? []).find((n) => n.from && day(n.from) <= x.d && day(n.to) >= x.d)?.name ?? sub.name
        const hits = get(`https://efts.sec.gov/LATEST/search-index?keysTyped=${encodeURIComponent(stem(nameAt))}`)?.hits?.hits ?? []
        for (const h of hits.filter((h) => +h._id !== +cik && stem(h._source.entity) === stem(nameAt))) {
          const ps = subOf(+h._id), last = filings(ps).filter((y) => OWN_FORMS.test(y.f)).map((y) => y.d).sort().pop()
          if (!last || days(x.d, last) > 183 || days(x.d, last) < -30) continue
          const po = olderOf(ps), hit = deSpac(ps, first, po, s.px), rm = reverseMerger(ps, first, po)
          if (hit) found.push({ kind: 'a', years: true, from: hit.from, until: hit.from, was: hit.was ? nice(hit.was) : null, src: `its predecessor ${h._source.entity} (SEC ${h._id}; succeeded by form ${x.f} filed ${x.d}): ${hit.src}` })
          if (rm) found.push({ ...rm, ...(SHELL.test(rm.was ?? '') || /items [^)]*5\.06/.test(rm.src) ? { kind: 'a', years: true } : {}), src: `its predecessor ${h._source.entity} (SEC ${h._id}): ${rm.src}` })
          if (!hit && !rm) signals.push(`predecessor ${h._source.entity} (SEC ${h._id}): no shell or reverse merger in its record`)
        }
      }
      // b
      const rm = reverseMerger(sub, first, older)
      if (rm) found.push(SHELL.test(rm.was ?? '') || /items [^)]*5\.06/.test(rm.src) ? { ...rm, kind: 'a', years: true } : rm) // POST-HOC b1
      // f (POST-HOC 2026-12-06): a rename the hand file reads as a change of business
      if (H.rename) { const f = renamedBusiness(sub, H.rename); if (f.none) signals.push(`hand rename: ${f.none}`); else found.push(f) }
      // c
      const events = []
      for (const n of (sub.formerNames ?? []).filter((n) => n.to && day(n.to) > first && stem(n.name) !== stem(sub.name))) { events.push({ d: day(n.to), how: `its SEC name "${n.name}" ended ${day(n.to)}`, sale: false, was: n.name }); signals.push(`former name ${n.name} to ${day(n.to)}`) }
      for (const x of fl.filter((x) => /^8-K(\/A)?$/.test(x.f) && has(x.it, '2.01') && x.d > first)) events.push({ d: x.d, how: `8-K item 2.01 filed ${x.d} (${x.acc})`, sale: null, x })
      if (H.sale6k) events.push({ d: H.sale6k.d, how: `6-K filed ${H.sale6k.d} (${H.sale6k.acc}): "${H.sale6k.quote}"`, sale: true })
      const rev = Object.fromEntries((s.hist ?? []).map((r) => [r.y, r.rev]))
      const fall = (d) => { const E = +d.slice(0, 4); for (let y = E - 1; y <= E + 1; y += 1) if (rev[y - 1] >= FLOOR && rev[y] < 0.3 * rev[y - 1]) return true; return false }
      for (const e of events.filter((e) => e.sale === null)) {
        if (!fall(e.d)) { e.sale = false; continue }
        const t = text(get(`https://www.sec.gov/Archives/edgar/data/${cik}/${e.x.acc.replace(/-/g, '')}/${e.x.doc}`, false) ?? ''), i = t.search(/Item\s*2\.01/i)
        e.sale = i >= 0 && SOLD_BUSINESS.test(t.slice(i, i + 1500))
        e.how += e.sale ? ' (its item 2.01 speaks of selling a business)' : ' (its item 2.01 is not the sale of a business)'
        if (!e.sale) signals.push(e.how)
      }
      const sale = saleOfBusiness(events.filter((e) => e.sale || !e.x), s.hist, s.px)
      if (sale) found.push(sale)
      else if (events.length && Object.values(rev).length) for (const e of events) if (fall(e.d)) signals.push(`sales fell under 30% near ${e.d} but no sale was found`)
      for (const x of fl.filter((x) => /^8-K/.test(x.f) && (has(x.it, '5.01') || has(x.it, '5.06')) && x.d > first && !rm)) signals.push(`8-K items ${x.it} ${x.d}`)
      // P: the latest periodic filing's revenue lines
      const per = fl.filter((x) => /^(10-Q|10-K|20-F|40-F)$/.test(x.f)).sort((a, b) => (a.d < b.d ? 1 : -1))
      let ai = null
      if (per[0]) {
        const L = linesOf(cik, per[0].acc), annual = /^(10-K|20-F|40-F)$/.test(per[0].f)
        const ps = (L.periods ?? []).filter((p) => { const n = days(p.start, p.end); return annual ? n >= 350 && n <= 380 : n >= 80 && n <= 100 }).sort((a, b) => (a.end < b.end ? 1 : -1))
        const a = ps[0] ? aiShare(ps[0]) : null
        const note = L.note ?? ''
        const cand = a && (a.share >= 0.5 ? 'a' : a.single && /GPU|\bAI\b|artificial intelligence|high[- ]performance comput|\bHPC\b/i.test(note) && /cloud|data cent/i.test(note) ? 'b' : null)
        const h = H.ai
        if (cand || h) {
          // the quarters, for P2 and H1d: up to 12 10-Qs and 3 10-Ks
          const qf = per.filter((x) => x.f === '10-Q').slice(0, 12), kf = per.filter((x) => x.f === '10-K').slice(0, 3)
          const periods = [...qf, ...kf].flatMap((x) => (linesOf(cik, x.acc).periods ?? []))
          const re = h?.members ? new RegExp(h.members) : AI_MEMBER
          const qs = quarters(periods, re), last2 = qs.slice(-2), passA = last2.some((x) => x.share >= 0.5)
          const by = h?.reject ? null : (cand === 'a' || passA) && h?.confirm ? 'a' : h?.single ? 'b' : h?.contract ? 'c' : null
          const base = { latest: { form: per[0].f, acc: per[0].acc, filed: per[0].d, end: ps[0]?.end ?? null, share: a?.share ?? null, members: a?.members ?? [], total: a?.total ?? null }, quarters: qs.slice(-8).map((x) => [x.end, x.share, x.derived]) }
          if (!by) report.aiNo.push({ T, why: h?.reject ?? (cand ? `candidate by ${cand}: awaiting a read of its segment note` : 'no entry'), ...base })
          else {
            const cf = factsOf(cik), nd = netDebt(cf, balanceAt), latest = usd(cf, 'Assets').filter((x) => !x.start && PERIODIC.test(x.form)).map((x) => x.end).sort().pop()
            const fresh = (x) => (x && latest && days(x.end, latest) <= 120 ? x : null) // POST-HOC n1
            const rpo = fresh(lastInstant(cf, 'RevenueRemainingPerformanceObligation')), lease = fresh(lastInstant(cf, 'LessorOperatingLeasePaymentsToBeReceived'))
            const rev12 = by === 'a' || qs.length >= 4 ? ttmFromQuarters(qs, per[0]) : null
            const yr = annual && a?.total > 0 ? { v: a.total, start: ps[0].start, end: ps[0].end, how: 'its fiscal year', form: per[0].f, accn: per[0].acc, filed: per[0].d } : null // a 20-F filer: its year
            const ttm = rev12 ?? yr ?? flow12(cf, ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax'])
            if (by === 'c' && !(h.contract.v >= 3 * (ttm?.v ?? Infinity))) report.aiNo.push({ T, why: `contracts ${h.contract.v} not 3 times its 12-month revenue ${ttm?.v}`, ...base })
            else {
              ai = { by, kind: h?.kind ?? kindOf(a?.members ?? []), share: a?.share ?? null, q: base.latest, quote: h?.quote ?? null, said: h?.said ?? null,
                rpo, lease, nd, capex12: capexVsCfo(cf), rev12: ttm, quarters: base.quarters }
              const pv = by !== 'b' && qs.some((x) => x.share != null) ? aiPivot(qs) : null // POST-HOC d2
              if (pv) found.push(pv)
              report.ai.push({ T, by, kind: ai.kind, share: ai.share, pivot: pv?.from ?? null })
            }
          }
        }
      }
      // T: crypto treasury
      let tr = null
      if (H.treasury) {
        const ht = H.treasury, cf = factsOf(cik)
        if (ht.preferredOf) tr = { preferredOf: ht.preferredOf }
        else {
          const sh = cryptoShares(cf, ht.legacyTag)
          const pv = treasuryPivot(sh, ht.policy)
          found.push({ ...pv, coin: ht.coinName })
          tr = { coin: ht.coin, coinName: ht.coinName, policy: ht.policy, ...treasuryInputs(cf, ht, balanceAt) }
          report.tr.push({ T, from: pv.from, by: pv.by, end: tr.end })
        }
      }
      const ch = changeOf(found)
      if (ch) report.changes.push({ T, ...ch })
      else if (signals.length) report.checked.push({ T, why: signals.slice(0, 6) })
      if (ch || ai || tr || signals.length) rows[s.sym] = { ...(ch ? { change: ch, all: found } : {}), ...(ai ? { ai } : {}), ...(tr ? { treasury: tr } : {}), ...(!ch && signals.length ? { checked: `checked, no change of business by rule H: ${signals.slice(0, 4).join('; ')}` } : {}) }
    } catch (e) { report.errors.push(`${T}: ${e.message}`); if (/refused|did not answer/.test(e.message)) throw e }
  }
  mkdirSync(`${dir}/azchange`, { recursive: true })
  const kept = only && existsSync(`${dir}/azchange/rows.json`) ? Object.fromEntries(Object.entries(JSON.parse(readFileSync(`${dir}/azchange/rows.json`, 'utf8')).rows ?? {}).filter(([sym]) => !only.has(sym.split(':')[1]))) : {}
  writeFileSync(`${dir}/azchange/rows.json`, JSON.stringify({ at: Date.now(), rows: { ...kept, ...rows } }))
  writeFileSync(`${work}/report.json`, JSON.stringify(report, null, 1))
  console.log(`${us.length} US stocks; ${net} SEC requests. Changes ${report.changes.length}; checked, no change ${report.checked.length}; AI profile ${report.ai.length}; not in it after a look ${report.aiNo.length}; treasury ${report.tr.length}; errors ${report.errors.length}`)
}

// ---- small readers of SEC company facts
const usd = (cf, tag) => cf?.facts?.['us-gaap']?.[tag]?.units?.USD ?? []
const PERIODIC = /^(10-Q|10-K|20-F|40-F)(\/A)?$/
const fact = (x, tag) => (x ? { v: x.val, end: x.end, form: x.form, filed: x.filed, accn: x.accn, tag, ...(x.start ? { start: x.start } : {}) } : null)
const newest = (rows) => rows.reduce((b, x) => (!b || x.filed > b.filed ? x : b), null)
/** The latest instant value of a tag (the newest filing for that date). */
export function lastInstant(cf, tag) {
  const r = usd(cf, tag).filter((x) => !x.start && PERIODIC.test(x.form)), end = r.map((x) => x.end).sort().pop()
  return end ? fact(newest(r.filter((x) => x.end === end)), tag) : null
}
/** A flow over the 12 months to its latest date: a 12-month figure, else the last year + this year to date - the same
 *  part of last year (all from the company's filings). */
export function flow12(cf, tags) {
  for (const tag of tags) {
    const r = usd(cf, tag).filter((x) => x.start && PERIODIC.test(x.form)), L = (s, e) => newest(r.filter((x) => x.start === s && x.end === e))
    const end = r.map((x) => x.end).sort().pop()
    if (!end) continue
    const year = r.filter((x) => x.end === end && days(x.start, x.end) >= 350 && days(x.start, x.end) <= 380)[0]
    if (year) return { ...fact(L(year.start, end), tag), how: 'its fiscal year' }
    const ytd = r.filter((x) => x.end === end).sort((a, b) => (a.start < b.start ? -1 : 1))[0]
    const fy = r.filter((x) => x.end < ytd.start && days(x.end, ytd.start) <= 5 && days(x.start, x.end) >= 350 && days(x.start, x.end) <= 380).sort((a, b) => (a.end < b.end ? 1 : -1))[0]
    const span = days(ytd.start, ytd.end), prior = r.find((x) => Math.abs(days(x.end, ytd.end) - 365) <= 7 && Math.abs(days(x.start, x.end) - span) <= 7)
    if (fy && prior) return { v: fy.val + ytd.val - prior.val, end, start: prior.end, tag, form: ytd.form, filed: ytd.filed, accn: ytd.accn, how: `its fiscal year to ${fy.end} plus ${Math.round(span / 30.4)} months to ${end} less the same months a year earlier` }
  }
  return null
}
const capexVsCfo = (cf) => { const c = flow12(cf, ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets']), o = flow12(cf, ['NetCashProvidedByUsedInOperatingActivities']); return c && o && c.end === o.end ? { capex: c.v, cfo: o.v, end: c.end, start: c.start ?? null, how: c.how, form: c.form, accn: c.accn, filed: c.filed, tag: c.tag } : null }
/** Net debt at the latest balance-sheet date with cash and borrowings: borrowings + finance-lease liabilities - cash. */
function netDebt(cf, balanceAt) {
  const e = [...new Set(usd(cf, 'CashAndCashEquivalentsAtCarryingValue').concat(usd(cf, 'CashCashEquivalentsAndShortTermInvestments')).filter((x) => !x.start && PERIODIC.test(x.form)).map((x) => x.end))].sort().pop()
  if (!e) return null
  const b = balanceAt(cf, e), total = fact(newest(usd(cf, 'DebtInstrumentCarryingAmount').filter((x) => !x.start && x.end === e && PERIODIC.test(x.form))), 'DebtInstrumentCarryingAmount') // POST-HOC n1
  const debt = b.debt ? { v: b.debt.v, how: b.debt.how, p: b.debt.parts[0], leaseIn: b.debt.leaseIn } : total ? { v: total.v, how: 'its own total of debt carrying amounts (DebtInstrumentCarryingAmount)', p: { form: total.form, filed: total.filed, accn: total.accn } } : null
  if (!b.cash || !debt) return null
  const fin = debt.leaseIn ? 0 : b.finl?.v ?? 0
  return { v: debt.v + fin - b.cash.v, debt: debt.v, finl: fin, cash: b.cash.v, end: e, how: debt.how, form: debt.p.form, filed: debt.p.filed, accn: debt.p.accn }
}
/** Revenue of the last 12 months from the quarters read (4 quarters; the last 10-K's year for an annual filer). */
function ttmFromQuarters(qs, latest) {
  const l4 = qs.slice(-4)
  if (l4.length === 4 && l4.every((x) => Number.isFinite(x.total)) && days(l4[0].start, l4[3].end) < 380) return { v: l4.reduce((a, x) => a + x.total, 0), start: l4[0].start, end: l4[3].end, how: 'its last four quarters', form: latest.f, accn: latest.acc, filed: latest.d }
  return null
}
/** Crypto assets as a share of total assets at each balance-sheet date. */
function cryptoShares(cf, legacy) {
  const A = Object.fromEntries(usd(cf, 'Assets').filter((x) => !x.start).map((x) => [x.end, x.val])), out = {}
  const at = (tag, e) => newest(usd(cf, tag).filter((x) => !x.start && x.end === e))?.val
  for (const e of Object.keys(A)) {
    const v = at('CryptoAssetFairValue', e) ?? (at('CryptoAssetFairValueCurrent', e) != null || at('CryptoAssetFairValueNoncurrent', e) != null ? (at('CryptoAssetFairValueCurrent', e) ?? 0) + (at('CryptoAssetFairValueNoncurrent', e) ?? 0) : legacy ? at(legacy, e) : null)
    if (v != null && A[e] > 0) out[e] = { end: e, share: +(v / A[e]).toFixed(3) }
  }
  return Object.values(out)
}
/** T2's inputs at the latest balance-sheet date; a hand-read figure replaces a tag the company does not use. */
function treasuryInputs(cf, ht, balanceAt) {
  const A = usd(cf, 'Assets').filter((x) => !x.start && PERIODIC.test(x.form)), end = ht.end ?? A.map((x) => x.end).sort().pop()
  const I = (tag, unit = 'USD') => { const x = newest((cf?.facts?.['us-gaap']?.[tag]?.units?.[unit] ?? []).filter((y) => !y.start && y.end === end)); return fact(x, tag) }
  const units = ht.units ?? (() => { const u = cf?.facts?.['us-gaap']?.CryptoAssetNumberOfUnits?.units ?? {}; for (const rows of Object.values(u)) { const x = newest(rows.filter((y) => y.end === end)); if (x) return fact(x, 'CryptoAssetNumberOfUnits') } return null })()
  const fair = ht.fair ?? I('CryptoAssetFairValue') ?? (() => { const c = I('CryptoAssetFairValueCurrent'), n = I('CryptoAssetFairValueNoncurrent'); return c || n ? { ...(n ?? c), v: (c?.v ?? 0) + (n?.v ?? 0), tag: 'CryptoAssetFairValueCurrent + Noncurrent' } : null })()
  const b = balanceAt(cf, end)
  const shares = ht.shares ?? (() => { const x = newest((cf?.facts?.['us-gaap']?.WeightedAverageNumberOfDilutedSharesOutstanding?.units?.shares ?? []).filter((y) => y.end === end && days(y.start, y.end) <= 100)); return fact(x, 'WeightedAverageNumberOfDilutedSharesOutstanding') })()
  const form = newest(A.filter((x) => x.end === end))
  return { end, form: form?.form ?? null, accn: form?.accn ?? null, filed: form?.filed ?? null, units, fair, cash: ht.cash ?? I('CashAndCashEquivalentsAtCarryingValue'), debt: ht.debt ?? (b.debt ? { v: b.debt.v, tag: b.debt.parts.map((p) => p.tag).join(' + '), end } : null), pref: ht.pref ?? null, shares }
}

// (not a top-level await: zones.js, which listing.js loads, imports this file)
if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exit(1) })
