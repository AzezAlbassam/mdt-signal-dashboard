// What would be left for the common shareholders: three readings of a stock's latest balance sheet at the SEC, each per
// common share. The owner (2026-12-01): «نبي نضيف القيمة الملموسة لكل سهم … لو السهم أفلس وش بيكون سعره».
//   node scripts/site/tangible.js <computed.json> <export dir> [cache dir] [cover dir]
//     writes <export dir>/aztang/b00.json … b31.json: one row per US stock (the filed lines and their sources, or a reason)
// The rows name stocks of the private list: they are saved as the artifact documents aztang/bNN, never committed.
//
// The rules, all fixed before the first run on the real list (anything changed after it is marked POST-HOC):
//   the balance sheet  the latest balance-sheet date (an instant of `Assets` in US dollars) in a 10-K, 10-Q, 10-KT, 10-QT,
//                  20-F, 40-F or 6-K (or an amendment) in the SEC's XBRL company facts; every line is read at that one
//                  date, from the newest filing that filed it. us-gaap tags; a filer whose facts are under ifrs-full uses
//                  the IFRS names listed beside them. A date more than 15 months before the day the facts were read is
//                  too old to show (a company that stopped filing).
//   shares         the cover page of the filing the balance sheet came from (dei:EntityCommonStockSharesOutstanding of
//                  that accession). Company facts keep only a single-class count; when a company reports one count per
//                  class (Ford: common and class B), the filing's own XBRL instance is read and the classes are added: in
//                  a wind-up each common share takes the same part. CHECK (the data source is used only to decide
//                  whether the count is the right basis, never shown): the count must lie within 20% of the data source's
//                  market value ÷ price. A price move or new shares since the cover date stay well inside that; a class
//                  worth many times another (Berkshire's A and B) or a depositary share standing for several shares does
//                  not, and then no per-share figure is shown, with the reason.
//   claims ahead   preferred stock: permanent preferred (PreferredStockValue, carrying value as filed) plus temporary
//   of common      (mezzanine) equity: TemporaryEquityCarryingAmountIncludingPortionAttributableToNoncontrollingInterests,
//                  else TemporaryEquityCarryingAmountAttributableToParent (or the older TemporaryEquityCarryingAmount) plus
//                  RedeemableNoncontrollingInterestEquityCarryingAmount: redeemable convertible preferred and redeemable
//                  minority stakes. Minority (non-controlling) interests in equity, MinorityInterest: the part of the
//                  subsidiaries that belongs to others. Total liabilities: Liabilities, else LiabilitiesAndStockholders-
//                  Equity less total equity (with minority interests) less temporary equity, said as derived.
//   common equity  = equity attributable to the parent (StockholdersEquity; else total equity less minority interests)
//                  less permanent preferred. Temporary equity sits OUTSIDE StockholdersEquity under US GAAP (assets =
//                  liabilities + temporary equity + equity), so it is not taken off a second time: common equity =
//                  assets − liabilities − temporary equity − minority interests − preferred. The reading checks that
//                  identity and says when the filed figures do not close within 1% of assets.
//   1. tangible book a share = (common equity − goodwill − intangible assets other than goodwill) ÷ shares. Goodwill:
//                  Goodwill. Intangibles: IntangibleAssetsNetExcludingGoodwill, else FiniteLivedIntangibleAssetsNet plus
//                  IndefiniteLivedIntangibleAssetsExcludingGoodwill; IntangibleAssetsNetIncludingGoodwill when neither
//                  goodwill nor intangibles are tagged apart.
//   2. net current assets a share (Graham's net-net) = (current assets − total liabilities − temporary equity − minority
//                  interests − preferred) ÷ shares. A balance sheet without current assets (AssetsCurrent) has none.
//   3. liquidation value a share = (the balance sheet line by line, each at its share of book value in a liquidation,
//                  − total liabilities − temporary equity − minority interests − preferred) ÷ shares. The shares are the
//                  "rough average" column of Graham & Dodd, Security Analysis (1934), chapter 43 "Significance of the
//                  Current-Asset Value", the schedule under "Realizable Value of Assets Varies with Their Character"
//                  (read 2026-12-01 in the retyped text at github.com/gusaiani/security-analysis-graham-dodd,
//                  chapter-43.md): "Cash assets (including securities at market)" 100 (normal range 100); "Receivables
//                  (less usual reserves)" 80 (75-90); "Inventories (at lower of cost or market)" 66 2/3 (50-75); "Fixed
//                  and miscellaneous assets (Real estate, buildings, machinery, equipment, nonmarketable investments,
//                  intangibles, etc)" 15 approx. (1-50). The low and high ends of the normal ranges give the range shown.
//                  Why this table and not the recovery studies of Moody's or S&P: those give what each CLASS OF DEBT got
//                  back (bank loans, secured and unsecured bonds) after defaults, not what each class of ASSET fetched,
//                  so they cannot be applied line by line to a balance sheet; the owner named Graham & Dodd, whose table
//                  is per asset class. (Moody's and S&P's own pages could not be opened from here on 2026-12-01.)
//                  The lines: cash and short-term investments (CashCashEquivalentsAndShortTermInvestments, else
//                  CashAndCashEquivalentsAtCarryingValue, Cash or cash with restricted cash, plus the first of
//                  ShortTermInvestments, MarketableSecuritiesCurrent, AvailableForSaleSecuritiesDebtSecuritiesCurrent,
//                  AvailableForSaleSecuritiesCurrent) and non-current marketable securities (MarketableSecurities-
//                  Noncurrent, else AvailableForSaleSecuritiesDebtSecuritiesNoncurrent) at 100: "securities at market";
//                  current receivables (AccountsReceivableNetCurrent, else ReceivablesNetCurrent, else
//                  AccountsNotesAndLoansReceivableNetCurrent; with the first, also NontradeReceivablesCurrent and the
//                  first of NotesAndLoansReceivableNetCurrent and FinancingReceivableExcludingAccruedInterestAfter-
//                  AllowanceForCreditLossCurrent) at 80; inventories (InventoryNet, else InventoryNetOfAllowances-
//                  CustomerAdvancesAndProgressBillings, else RetailRelatedInventoryMerchandise) at 66 2/3; the rest of
//                  the current assets (prepaid expenses and other: not one of the table's three current lines) and every
//                  other non-current asset (property, plant and equipment, investments, goodwill, intangibles, deferred
//                  taxes, other) at 15: "fixed and miscellaneous". Receivables due after a year (a car maker's finance
//                  receivables) are in that last class: the table counts only current receivables at 80. When the
//                  current lines read add up to more than the current assets (a tag that holds another), the extras
//                  (non-trade and financing receivables) are dropped, then the reading stops with its reason.
//   banks, insurers SIC 6000-6099 and 6300-6411 (scripts/sec/statements.js kindOf): their assets are loans and
//                  securities, not a business's stock and plant, and their balance sheets have no current assets. Net
//                  current assets and the liquidation value are not read for them; tangible book is.
//   POST-HOC (2026-12-01, after the first run on the real list: 573 of 703 US stocks with the panel, 77 stopped by
//   the share check). In most of the 77 the cover's count was the data source's own share count (total shares
//   outstanding) to the share, but the saved quote's market value was out of step with its price (a price saved later
//   than the market value): market value ÷ price is not a reliable count. Now the cover's count passes when it lies
//   within 20% of EITHER the data source's share count OR its market value ÷ price. Because a multi-class company passes
//   that check with its classes added even when one class is worth many times another (the data source counts the
//   listed class), the filing's own instance is also read for each class's earnings per share: classes whose earnings
//   per share differ by more than 10% (Berkshire's A and B) give no per-share figure, with the reason.
//   POST-HOC (2026-12-01, same run, read on a bank's page): preferred stock was read only under PreferredStockValue
//   (often the par value alone) and PreferredStockValueOutstanding; a bank that files its $21.0B of preferred as
//   PreferredStockIncludingAdditionalPaidInCapitalNetOfDiscount had none taken off. Now the carrying value is the first of
//   those two, PreferredStockIncludingAdditionalPaidInCapitalNetOfDiscount, PreferredStockIncludingAdditionalPaidInCapital
//   and PreferredStockNoParValue; and the liquidation preference (PreferredStockLiquidationPreferenceValue) replaces it
//   when larger, below total assets, and no temporary equity is tagged (whose preferred it might also cover).
//   POST-HOC (2026-12-06, Rio Tinto's panel read about 30% high; test/site-tangible-cover-dlc-1206.test.js): company facts keep
//   only a cover's UNDIMENSIONED count, and a dual-listed company tags its second listed company's shares on the legal-entity
//   axis (Rio Tinto's 20-F for 2025: 1,256,010,314 Rio Tinto plc + 371,216,214 Rio Tinto Limited on rio:RioTintoLimited-
//   Member). Now, when the count from company facts fails the share check above, the filing's own instance is read
//   (readCover) and its count used when that one passes. The instance's count: the undimensioned count, else every share
//   class's on us-gaap's StatementClassOfStockAxis, as before; never a treasury or depositary-share member (a depositary
//   share stands for shares already counted). Not IFRS's ClassesOfShareCapitalAxis: on the three 20-F covers of the list
//   that tag counts there it holds warrants, preferred units and preference shares beside the ordinary shares, which no
//   wind-up divides equally. PLUS each legal-entity member's count when that member
//   is a co-registrant on the cover (its own dei:EntityRegistrantName) and the filing tags no total assets of its own for
//   it: one group, one balance sheet, two listed companies whose shareholders own it together (a dual listing). A
//   co-registrant with its own balance sheet (a utility's subsidiaries in a combined 10-K, whose shares the parent holds)
//   is not added.
//   foreign filers  read as above when their facts are in US dollars; a company that reports in another currency says
//                  so (no currency is converted here), as does one whose US security is a depositary share (the check
//                  on shares).
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const RATES = { cash: [1, 1, 1], rec: [0.75, 0.8, 0.9], inv: [0.5, 2 / 3, 0.75], misc: [0.01, 0.15, 0.5] } // [low, rough average, high]
const FORMS = /^(10-K|10-Q|10-KT|10-QT|20-F|40-F|6-K)(\/A)?$/
const IFRS = { StockholdersEquity: 'EquityAttributableToOwnersOfParent', StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest: 'Equity', MinorityInterest: 'NoncontrollingInterests',
  Assets: 'Assets', AssetsCurrent: 'CurrentAssets', Liabilities: 'Liabilities', Goodwill: 'Goodwill', IntangibleAssetsNetExcludingGoodwill: 'IntangibleAssetsOtherThanGoodwill',
  IntangibleAssetsNetIncludingGoodwill: 'IntangibleAssetsAndGoodwill', CashAndCashEquivalentsAtCarryingValue: 'CashAndCashEquivalents', AccountsReceivableNetCurrent: 'TradeAndOtherCurrentReceivables',
  InventoryNet: 'Inventories', PropertyPlantAndEquipmentNet: 'PropertyPlantAndEquipment', LiabilitiesAndStockholdersEquity: 'EquityAndLiabilities' }
const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5

/** The filed lines of one company's latest balance sheet (company facts `cf`), the row saved for the panel. `at`: the
 *  day the facts were read; `cover(accn)`: the cover-page share count of a filing when company facts have none. */
export function extract(cf, at, { sic = null, cover = () => null } = {}) {
  if (!cf?.facts) return { at, none: 'The SEC has no XBRL facts for this company' }
  const ns = cf.facts['us-gaap']?.Assets ? 'us-gaap' : cf.facts['ifrs-full']?.Assets ? 'ifrs-full' : null
  if (!ns) return { at, none: 'Its total assets are not tagged in its SEC filings' }
  const G = cf.facts[ns], name = (t) => (ns === 'ifrs-full' ? IFRS[t] ?? null : t)
  const rows = (t) => (name(t) ? (G[name(t)]?.units?.USD ?? []).filter((x) => !x.start && FORMS.test(x.form) && typeof x.val === 'number') : [])
  const ends = rows('Assets').map((x) => x.end).sort()
  if (!ends.length) {
    const ccy = Object.keys(G.Assets?.units ?? {})[0] ?? Object.keys(G[name('Assets')]?.units ?? {})[0]
    return { at, none: ccy && ccy !== 'USD' ? `It reports in ${ccy}, not US dollars; this panel does not convert currencies` : 'Its total assets are not tagged in US dollars in its periodic filings' }
  }
  const D = ends.at(-1)
  if (days(D, at) > 457) return { at, none: `Its latest balance sheet at the SEC is for ${D}: too old to show as where it stands` }
  const one = (t) => { const r = rows(t).filter((x) => x.end === D).sort((a, b) => a.filed.localeCompare(b.filed) || a.accn.localeCompare(b.accn)).at(-1); return r ? { v: r.val, tag: name(t), accn: r.accn, form: r.form, filed: r.filed } : null }
  const first = (...ts) => { for (const t of ts) { const r = one(t); if (r) return r } return null }
  const sum = (parts, how) => (parts.length ? { v: parts.reduce((a, p) => a + p.v, 0), tag: parts.map((p) => p.tag).join(' + '), ...(how ? { how } : {}) } : null)
  const assets = one('Assets')
  const L = {
    assets, cur: one('AssetsCurrent'), liab: one('Liabilities'), equity: one('StockholdersEquity'), total: one('StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'),
    nci: one('MinorityInterest'), pref: first('PreferredStockValue', 'PreferredStockValueOutstanding', 'PreferredStockIncludingAdditionalPaidInCapitalNetOfDiscount', 'PreferredStockIncludingAdditionalPaidInCapital', 'PreferredStockNoParValue'),
    temp: one('TemporaryEquityCarryingAmountIncludingPortionAttributableToNoncontrollingInterests') ?? sum([first('TemporaryEquityCarryingAmountAttributableToParent', 'TemporaryEquityCarryingAmount'), one('RedeemableNoncontrollingInterestEquityCarryingAmount')].filter(Boolean)),
    goodwill: one('Goodwill'), intang: one('IntangibleAssetsNetExcludingGoodwill') ?? sum([one('FiniteLivedIntangibleAssetsNet'), one('IndefiniteLivedIntangibleAssetsExcludingGoodwill')].filter(Boolean)),
    cash: null, rec: null, inv: first('InventoryNet', 'InventoryNetOfAllowancesCustomerAdvancesAndProgressBillings', 'RetailRelatedInventoryMerchandise'),
    secNc: first('MarketableSecuritiesNoncurrent', 'AvailableForSaleSecuritiesDebtSecuritiesNoncurrent'), ppe: first('PropertyPlantAndEquipmentNet', 'PropertyPlantAndEquipmentAndFinanceLeaseRightOfUseAssetAfterAccumulatedDepreciationAndAmortization'),
  }
  const lp = one('PreferredStockLiquidationPreferenceValue') // (POST-HOC: what the preferred holders are paid in a wind-up)
  if (lp && !L.temp && lp.v > (L.pref?.v ?? 0) && lp.v < assets.v) L.pref = { ...lp, note: 'its liquidation preference' }
  if (!L.goodwill && !L.intang) { const both = one('IntangibleAssetsNetIncludingGoodwill'); if (both) L.intang = { ...both, withGoodwill: true } }
  const whole = one('CashCashEquivalentsAndShortTermInvestments'), plain = first('CashAndCashEquivalentsAtCarryingValue', 'Cash', 'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents')
  L.cash = whole ?? (plain ? sum([plain, first('ShortTermInvestments', 'MarketableSecuritiesCurrent', 'AvailableForSaleSecuritiesDebtSecuritiesCurrent', 'AvailableForSaleSecuritiesCurrent')].filter(Boolean)) : null)
  const trade = one('AccountsReceivableNetCurrent')
  L.rec = trade ? sum([trade, one('NontradeReceivablesCurrent'), first('NotesAndLoansReceivableNetCurrent', 'FinancingReceivableExcludingAccruedInterestAfterAllowanceForCreditLossCurrent')].filter(Boolean)) : first('ReceivablesNetCurrent', 'AccountsNotesAndLoansReceivableNetCurrent')
  if (L.cur && L.rec && trade && (L.cash?.v ?? 0) + L.rec.v + (L.inv?.v ?? 0) > L.cur.v * 1.001) L.rec = { ...trade, note: 'other receivables left out: with them the current lines exceed the current assets' }
  if (!L.equity && L.total) L.equity = { v: L.total.v - (L.nci?.v ?? 0), tag: `${L.total.tag} − ${L.nci?.tag ?? 'no minority interests'}`, how: 'derived' }
  if (!L.liab && assets && L.total) { const lse = one('LiabilitiesAndStockholdersEquity'); if (lse) L.liab = { v: lse.v - L.total.v - (L.temp?.v ?? 0), tag: `${lse.tag} − ${L.total.tag}${L.temp ? ' − temporary equity' : ''}`, how: 'derived' } }
  const src = { end: D, form: assets.form, filed: assets.filed, accn: assets.accn }
  // the cover page of the same filing: company facts' count (one class), else the filing's own instance (every class)
  const dei = (cf.facts.dei?.EntityCommonStockSharesOutstanding?.units?.shares ?? []).filter((x) => x.accn === assets.accn)
  const lastDei = dei.sort((a, b) => a.end.localeCompare(b.end)).at(-1)
  const shares = lastDei ? { v: lastDei.val, asOf: lastDei.end, how: 'the cover page' } : cover(assets.accn)
  const out = Object.fromEntries(Object.entries(L).filter(([, v]) => v).map(([k, v]) => [k, { v: v.v, tag: v.tag, ...(v.how ? { how: v.how } : {}), ...(v.note ? { note: v.note } : {}), ...(v.withGoodwill ? { withGoodwill: true } : {}) }]))
  return { at, cik: cf.cik == null ? null : String(cf.cik).padStart(10, '0'), name: cf.entityName ?? null, sic: sic == null ? null : +sic, ns, ...src, lines: out, shares: shares ?? null }
}

const isFin = (sic) => (sic >= 6000 && sic <= 6099) || (sic >= 6300 && sic <= 6411) // scripts/sec/statements.js kindOf: bank or insurer

/** the share check (rules, "shares"): the reason when the cover's count `sh` is over 20% from both of the data source's counts */
function countOff(sh, q) {
  const implied = q.market_cap_basic > 0 && q.close > 0 ? q.market_cap_basic / q.close : null, own = q.total_shares_outstanding > 0 ? q.total_shares_outstanding : null
  const near = (x) => x && Math.abs(sh / x - 1) <= 0.2
  return (implied || own) && !near(implied) && !near(own) ? `Its filing counts ${(sh / 1e6).toFixed(1)}M common shares on its cover, but the data source counts ${own ? `${(own / 1e6).toFixed(1)}M` : 'no number'} of the listed shares${implied ? ` (${(implied / 1e6).toFixed(1)}M from its market value at today's price)` : ''}: one share class worth many times another, or a depositary share standing for several shares, so a figure a share would mislead` : null
}

/** POST-HOC 2026-12-06 (header): the cover's count from a filing's own XBRL instance (parseInstance's result): the
 *  undimensioned count or the share classes', plus the listed companies of a dual-listed group; with each class's EPS */
export function readCover(x) {
  const ctx = (f) => x.contexts.get(f.ctx) ?? {}, only = (f, axis) => { const d = Object.entries(ctx(f).dims ?? {}); return d.length === 1 && axis.test(d[0][0]) ? d[0][1] : null }
  const facts = x.facts.filter((f) => f.el === 'dei:EntityCommonStockSharesOutstanding' && typeof f.val === 'number')
  const CLASS = /^StatementClassOfStockAxis$/, ENT = /^LegalEntityAxis$/, NOT = /Treasury|Depositary/i
  const plainF = facts.filter((f) => !Object.keys(ctx(f).dims ?? {}).length), cls = facts.filter((f) => only(f, CLASS) && !NOT.test(only(f, CLASS)))
  const named = new Set(x.facts.filter((f) => f.el === 'dei:EntityRegistrantName').map((f) => only(f, ENT)).filter(Boolean))
  const books = new Set(x.facts.filter((f) => /:Assets$/.test(f.el)).map((f) => ctx(f).dims?.LegalEntityAxis).filter(Boolean))
  const group = facts.filter((f) => named.has(only(f, ENT)) && !books.has(only(f, ENT)))
  const use = [...(plainF.length ? plainF : cls), ...group]
  const asOf = use.map((f) => ctx(f).end).sort().at(-1), at = use.filter((f) => ctx(f).end === asOf)
  if (!at.length) return null
  const firms = at.filter((f) => group.includes(f)).length, classes = at.length - firms
  // each class's earnings per share for the latest period the filing gives one (basic, else diluted): classes that do not
  // share earnings equally (Berkshire's A and B) are not one basis
  const per = x.facts.filter((f) => /^us-gaap:EarningsPerShare(Basic|Diluted|BasicAndDiluted)$/.test(f.el) && typeof f.val === 'number' && only(f, /^StatementClassOfStockAxis$/))
  const last = per.map((f) => ctx(f).end).sort().at(-1), classEps = {}
  for (const f of per.filter((g) => ctx(g).end === last).sort((a, b) => (a.el < b.el ? -1 : 1))) classEps[ctx(f).dims.StatementClassOfStockAxis] ??= f.val
  const how = ['the cover page', classes > 1 ? `${classes} share classes added` : null, firms ? `the shares of the ${firms + 1} listed companies of one group added (a dual listing)` : null].filter(Boolean).join(', ')
  return { v: at.reduce((a, f) => a + f.val, 0), asOf, how, ...(classes > 1 ? { classEps } : {}) }
}

/** POST-HOC 2026-12-06 (header): a row whose cover count from company facts fails the share check takes the filing's own
 *  cover count (`cover(accn)`, readCover through the cache) when that one passes; otherwise the row is kept, with its reason */
export function groupCover(row, q = {}, cover = () => null) {
  if (!(row?.shares?.v > 0) || !countOff(row.shares.v, q)) return row
  const all = cover(row.accn)
  return all?.v > 0 && all.v !== row.shares.v && !countOff(all.v, q) ? { ...row, shares: all } : row
}

/** What the page draws: the three measures a share, each with its value or its reason, the liquidation build line by
 *  line, and the sources. `f` is the row extract() made; `q` the quote (close, and the market value for the share check). */
export function tangiblePanel(f, q = {}) {
  if (!f) return { none: 'Its SEC balance sheet has not been read for this panel yet' }
  if (f.none) return { none: f.none }
  const L = f.lines, v = (k) => L[k]?.v ?? 0, sh = f.shares?.v, fin = isFin(f.sic)
  if (!L.equity) return { none: 'Its shareholders’ equity is not tagged at its latest balance-sheet date' }
  if (!(sh > 0)) return { none: 'The cover page of its latest filing gives no count of its common shares' }
  const eps = Object.values(f.shares.classEps ?? {}).map(Math.abs).filter((x) => x > 0)
  if (eps.length > 1 && Math.max(...eps) > 1.1 * Math.min(...eps)) return { none: `Its share classes do not share its earnings equally (its filing gives each class a different earnings per share), so the cover's ${(sh / 1e6).toFixed(1)}M shares of all classes are not one basis for a figure a share` }
  const off = countOff(sh, q)
  if (off) return { none: off }
  const common = L.equity.v - v('pref')
  const tb = common - v('goodwill') - v('intang')
  const gap = L.liab ? L.assets.v - L.liab.v - v('temp') - v('nci') - L.equity.v : null
  const base = { name: f.name, at: f.at, end: f.end, form: f.form, filed: f.filed, shares: sh, sharesAsOf: f.shares.asOf, sharesHow: f.shares.how, fin, price: q.close > 0 ? q.close : null,
    common, pref: v('pref'), temp: v('temp'), nci: v('nci'), goodwill: v('goodwill'), intang: v('intang'), ...(L.intang?.withGoodwill ? { withGoodwill: true } : {}), ...(L.pref?.note ? { prefNote: L.pref.note } : {}),
    tb: tb / sh, book: common / sh, ...(gap != null && Math.abs(gap) > 0.01 * L.assets.v ? { open: gap } : {}), tags: Object.fromEntries(Object.entries(L).map(([k, x]) => [k, x.tag + (x.how ? ' (derived)' : '')])) }
  if (fin) return { ...base, ncav: null, liq: null, why: 'A bank’s or an insurer’s assets are loans and securities, not stock and plant, and its balance sheet has no current assets, so net current assets and a liquidation value do not fit it' }
  if (!L.liab) return { ...base, ncav: null, liq: null, why: 'Its total liabilities are not tagged at that date' }
  if (!L.cur) return { ...base, ncav: null, liq: null, why: 'Its balance sheet does not separate current assets' }
  const owed = L.liab.v + v('temp') + v('nci') + v('pref')
  const cash = v('cash'), rec = v('rec'), inv = v('inv'), secNc = Math.min(v('secNc'), L.assets.v - L.cur.v)
  const other = L.cur.v - cash - rec - inv
  if (other < -0.001 * L.cur.v) return { ...base, ncav: (L.cur.v - owed) / sh, liq: null, why: 'Its cash, receivables and inventories as tagged add up to more than its current assets, so the lines cannot be split' }
  const lines = [['cash', 'Cash and short-term investments', cash, RATES.cash], ['rec', 'Receivables', rec, RATES.rec], ['inv', 'Inventories', inv, RATES.inv],
    ['oca', 'Other current assets', Math.max(0, other), RATES.misc], ['secNc', 'Marketable securities, non-current', secNc, RATES.cash],
    ['fixed', 'Fixed and other assets', L.assets.v - L.cur.v - secNc, RATES.misc]].filter(([, , b]) => b > 0)
  const at = (i) => lines.reduce((a, [, , b, r]) => a + b * r[i], 0)
  const liq = (i) => (at(i) - owed) / sh
  return { ...base, ncav: (L.cur.v - owed) / sh, cur: L.cur.v, liab: L.liab.v, assets: L.assets.v, ...(L.liab.how ? { liabDerived: true } : {}), ...(L.rec?.note ? { recNote: L.rec.note } : {}),
    liq: { v: liq(1), lo: liq(0), hi: liq(2), got: at(1), owed, lines: lines.map(([k, label, b, r]) => ({ k, label, book: b, rate: r[1], got: b * r[1] })) }, ...(L.ppe ? { ppe: L.ppe.v } : {}) }
}

/** POST-HOC 2026-12-06 (quotes.js header "split basis"): the cover's count on today's basis, by the SEC split ledger of the
 *  stock's statements (statements.js: a split dated after the filing multiplies a count filed before it, as `adjust` does) */
export function sharesOnToday(f, splits = []) {
  const k = (splits ?? []).reduce((x, s) => (f?.filed && f.filed < s.date ? x * s.ratio : x), 1)
  return k === 1 || !(f?.shares?.v > 0) ? f : { ...f, shares: { ...f.shares, v: f.shares.v * k, split: k } }
}
/** price ÷ tangible book a share, for the list's sort: only when both are positive */
export const priceToTangible = (p) => (p && !p.none && p.tb > 0 && p.price > 0 ? +(p.price / p.tb).toFixed(3) : null)

// ---- the run: every US stock of the computed list
async function main() {
  const [file, dir, cache, coverDir = `${dir}/../tangible-cover`] = process.argv.slice(2)
  if (!file || !dir || !cache) { console.error('usage: node scripts/site/tangible.js <computed.json> <export dir> <SEC cache dir> [cover dir]'); process.exit(1) }
  const { secGet, cacheKey } = await import('../sec/fetch.js'), { parseInstance } = await import('../sec/xbrl.js'), { dbBucketOf } = await import('./snapshot.js')
  const raw = secGet(cache), sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
  let asked = 0
  // ponytail: at most 2 SEC requests a second (the owner's limit for this job) on top of fetch.js's own pacing
  const get = (url, json = true, o) => { if (!existsSync(join(cache, cacheKey(url)))) { sleep(500); asked += 1 } return raw(url, json, o) }
  mkdirSync(coverDir, { recursive: true })
  const computed = JSON.parse(readFileSync(file, 'utf8')), us = computed.stocks.filter((s) => s.market === 'us')
  const cik = Object.fromEntries(Object.values(get('https://www.sec.gov/files/company_tickers.json')).map((x) => [x.ticker, String(x.cik_str).padStart(10, '0')]))
  const buckets = Object.fromEntries(Array.from({ length: 32 }, (_, i) => [`b${String(i).padStart(2, '0')}`, {}])), today = new Date().toISOString().slice(0, 10), why = {}
  // the cover page of one filing, every share class (and a dual listing's companies) added: from its own XBRL instance (readCover;
  // cached as the small result)
  const coverOf = (c) => (accn) => {
    const acc = accn.replace(/-/g, ''), p = join(coverDir, `${+c}_${acc}.json`)
    if (existsSync(p)) { const o = JSON.parse(readFileSync(p, 'utf8')); if (!o || !/classes/.test(o.how) || o.classEps) return o } // (a class count read before class EPS was kept: read again)
    const base = `https://www.sec.gov/Archives/edgar/data/${+c}/${acc}/`, names = (get(`${base}index.json`)?.directory?.item ?? []).map((x) => x.name)
    const inst = names.find((n) => /_htm\.xml$/i.test(n))
    const out = inst ? readCover(parseInstance(get(base + inst, false, { store: false }) ?? '')) : null
    writeFileSync(p, JSON.stringify(out))
    return out
  }
  let full = 0
  for (const s of us) {
    const t = s.sym.split(':')[1].replace('.', '-'), c = cik[t]
    let row = { at: today, none: 'The SEC lists no company number for its ticker' }
    if (c) {
      const url = `https://data.sec.gov/api/xbrl/companyfacts/CIK${c}.json`, cf = get(url), sub = get(`https://data.sec.gov/submissions/CIK${c}.json`)
      const read = existsSync(join(cache, cacheKey(url))) ? statSync(join(cache, cacheKey(url))).mtime.toISOString().slice(0, 10) : today
      row = groupCover({ ...extract(cf, read, { sic: sub?.sic || null, cover: coverOf(c) }), cik: c }, s.q ?? {}, coverOf(c))
    }
    buckets[dbBucketOf(s.sym)][s.sym] = row
    const p = tangiblePanel(row, s.q ?? {}), reason = p.none?.replace(/\d{4}-\d\d-\d\d/g, 'DATE').replace(/[\d.]+M/g, 'N').replace(/in [A-Z]{3},/, 'in CCY,')
    if (reason) why[reason] = (why[reason] ?? 0) + 1; else full += 1
  }
  mkdirSync(`${dir}/aztang`, { recursive: true })
  for (const [b, rows] of Object.entries(buckets)) writeFileSync(`${dir}/aztang/${b}.json`, JSON.stringify({ at: Date.now(), rows }))
  console.log(`${us.length} US stocks: ${full} with the panel, ${us.length - full} with a reason; ${asked} SEC requests`)
  for (const [k, n] of Object.entries(why).sort((a, b) => b[1] - a[1])) console.log(`  ${n}  ${k}`)
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main()
