// Financial statements from the SEC's XBRL "company facts" (data.sec.gov/api/xbrl/companyfacts/CIK##########.json) of a
// company that files 10-K and 10-Q, in the shape the stocks page reads from TradingView (q/<sym>.fq and cache/<sym>.fin:
// { labels, series: { field: [{ value }] } }, oldest first), so it can replace those frozen saves later. Pure: no I/O.
//
// The rules, fixed before the first run on the owner's list (a change after it is marked POST-HOC with its reason):
//   a fact        a us-gaap (or dei) fact with no segment, in US dollars (shares, USD/shares for per-share figures), from a
//                 10-K, 10-Q, 10-KT, 10-QT or an amendment of one, for a period ending 2009-01-01 or later. 8-Ks,
//                 registration statements and 20-F/40-F are not read (foreign filers are another loader's job).
//   restatements  when the same period (same start and end) is filed more than once, the LATEST filing wins (a restated
//                 or recast figure); the first-filed value is kept beside it as `orig` when it differs.
//   periods       a quarter is a period of 80-100 days (start to end), a year 350-380 days: 13-, 14-, 52- and 53-week
//                 periods and any fiscal year end are taken as filed; nothing is assumed about calendar quarters.
//   de-cumulation cash-flow statements (and some income statements) are filed year-to-date: H1, 9M, FY. Within one tag,
//                 two periods with the same start give the quarter between them (9M - H1 = Q3; FY - 9M = Q4), and a
//                 cumulative period plus the quarter that follows it gives the longer cumulative period, until nothing
//                 new comes out. Cumulative sums start only at a fiscal-year start (the start of a filed period of
//                 150-380 days). Every value made this way is flagged `derived` with its formula and both inputs. Q4 is
//                 therefore always the fiscal year minus the nine months (or minus the three filed quarters), derived.
//                 Weighted-average shares are de-cumulated day-weighted ((FY x days - 9M x days) / Q4 days). EPS is never
//                 subtracted: a missing quarter's (or year's) EPS is net income to common / diluted shares, derived.
//   tags          each field has a fixed list of tags, in priority order (TAGS below). For each period the first tag
//                 that has a value (filed or derived within that tag) is used; inputs of one derivation always come from
//                 one tag. When a series uses more than one tag over time, meta.<field>.tags counts each, so the mix is
//                 said, never hidden.
//   splits        a split is detected when the same period's share count (weighted basic or diluted shares, or shares
//                 outstanding) is filed twice with a ratio within 0.3% of 1.5, 2, 3, ... 100 or its inverse (a reverse
//                 split); the first filing on the new basis dates it, and us-gaap
//                 StockholdersEquityNoteStockSplitConversionRatio1 confirms the ratio (a ratio tagged without such a
//                 pair is listed as unplaced, not applied). Every share count and per-share figure (EPS, dividends per
//                 share) filed BEFORE that date is put on today's basis (shares x ratio, per-share / ratio); `split`
//                 on the value gives the factor used and `asFiled` the filed number.
//   fiscal labels quarters are labelled by the calendar quarter of (period end - 10 days) ("Q3 2026"), as TradingView
//                 labels them by the month of the quarter's close (the 10 days keep a 52/53-week quarter ending on
//                 3 January in the December quarter). Years: the calendar year of (end - 10 days) when that falls in
//                 June-December, else the year before: TradingView's naming, checked on its saves (NVDA's year ended
//                 January 2026 and ORCL's ended May 2026 are "2025"; MSFT's ended June 2026 and AAPL's September 2026
//                 are "2026"). The company's own fiscal-year name is kept in fin.fiscalYear.
//   fields        revenue, cost_of_revenue, gross_profit (filed GrossProfit, else revenue - cost of revenue, derived),
//                 operating_income, net_income (to the parent: NetIncomeLoss), net_income_common (the numerator of
//                 diluted EPS: available to common stockholders, diluted, else basic, else NetIncomeLoss), eps (diluted),
//                 diluted_shares (weighted), shares_outstanding (balance-sheet CommonStockSharesOutstanding at the period
//                 end, else the cover page's dei:EntityCommonStockSharesOutstanding of the next filing, as of its own
//                 date, flagged), cfo, capex and fcf (see FREE CASH FLOW), da, ebitda = operating income + depreciation
//                 and amortisation (the cash-flow statement's D&A line; this is the definition, said here once), dps
//                 (dividends declared per share, else paid), total_debt and cash_sti (scripts/site/debt.js balanceAt:
//                 borrowings without leases; cash, equivalents and short-term investments), leases (operating + finance
//                 lease liabilities, the same function; TradingView's total debt holds them), total_equity (with
//                 non-controlling interests, else the parent's), total_assets, total_liabilities,
//                 liabilities_and_equity, mezzanine (temporary equity, for the balance-sheet check), preferred_dividends
//                 (for the EPS check); twoClass lists the two-class EPS tags the company files.
//   banks etc.    SIC 6000-6099 (banks) and 6300-6411 (insurers) are marked: no gross profit is derived for them and
//                 their capex and free cash flow carry meta notMeaningful (a lender's cash flow from operations is not
//                 a business's). Nothing is invented for them.
//
// FREE CASH FLOW = cash from operations (cfo) - capital expenditures (capex), both from the cash-flow statement of the
// same period, exactly; no capex tagged for a period means no FCF for it (not FCF = CFO).
//   capex = purchases of property, plant and equipment: the first of PaymentsToAcquirePropertyPlantAndEquipment,
//           PaymentsToAcquireProductiveAssets (AMZN, NVDA and T file their "capital expenditures" line under it),
//           PaymentsForCapitalImprovements (real-estate companies);
//         + capitalised software when the company shows it as its own investing line (PaymentsToDevelopSoftware, else
//           PaymentsForSoftware, else PaymentsToAcquireSoftware), added only when the first part is
//           PaymentsToAcquirePropertyPlantAndEquipment (PaymentsToAcquireProductiveAssets already holds intangibles,
//           so adding software to it would count it twice). Software is a long-lived asset bought to run the
//           business, as equipment is; TradingView's capital expenditures include "other assets" too.
//   NOT capex: principal paid on finance leases (FinanceLeasePrincipalPayments: a debt repayment, in financing),
//           capex incurred but not yet paid (non-cash), equipment bought to lease to customers
//           (PaymentsToAcquireEquipmentOnLease: CAT's finance arm, an investment like a loan), businesses acquired,
//           intangible assets bought (PaymentsToAcquireIntangibleAssets), securities.
//   A negative capex fact (a net proceeds figure) is not read.
//
// POST-HOC, after the first run on the owner's list (2026-11-30) and the coordinator's EPS / TradingView research of the
// same day (80 stocks, scratchpad epsdiff/). Each change answers something that research showed:
//   EPS           eps.value stays the FILED figure (cents); every EPS also carries `unrounded` = net income to common /
//                 diluted weighted shares of the same period (the check: it must round to the filed cents; beyond that
//                 the filing's EPS tag is suspect: one company tagged 0.92 where 629M / 327M = 1.92). TradingView keeps
//                 the unrounded figure.
//   Q4 EPS        Q4 weighted shares = 4 x FY shares - Q1 - Q2 - Q3 shares when the three quarters are there (it matched
//                 TradingView in 183 of 263 fourth quarters, against 131 for FY EPS - 9M EPS); the day-weighted rule
//                 stays the fallback. Q4 EPS = Q4 net income to common / those shares, derived; the earnings release
//                 (8-K item 2.02, exhibit 99.1, cited by accession) gives the filed cents when its diluted EPS for the
//                 quarter agrees with that figure to the cent (applyReleases). When it does not, the 10-K-based figure
//                 wins and the release's is kept beside it, flagged (CSCO FY25: release net income 10,453 vs 10-K 10,180).
//   splits        one ledger: pairs of filings (above), the ratio tag, and jumps in the as-filed share counts between
//                 consecutive quarters (a jump is applied only when the ratio tag confirms it; otherwise listed).
//                 TradingView adjusts all history (NVDA's fiscal 2011 EPS 0.43 / 40 = 0.0107), and so does this.
//   discontinued  cfo is the total cash from operations only (NetCashProvidedByUsedInOperatingActivities; else
//                 continuing + discontinued, derived; else continuing alone where no discontinued cash flow is tagged,
//                 flagged); cfo_continuing, income_continuing and eps_continuing are their own series. No hybrid: before,
//                 a missing total fell back to the continuing figure (AT&T 2026).
//   pre-IPO       periods ending before the company's first 10-Q/10-K as a public company are kept as filed and
//                 flagged preIpo ("pre-IPO, not comparable": share counts before the listing).
//   restatements  every version of a restated value is kept (`versions`: value, accession, filed date, form), the latest
//                 used, `restated: true`.
//   labels        fq.fiscal holds the company's own fiscal quarter ("FY2026 Q1", from the fiscal-year focus and period
//                 of the filing that first reported it) beside the calendar label and the actual end date.
//   banks         revenue of a bank or broker is the filed NET revenue: RevenuesNetOfInterestExpense, else Revenues
//                 (both net for JPM, BAC, C, COF, GS, WFC), else net interest income + noninterest income, derived;
//                 revenue_gross (interest and dividend income + noninterest income) is shown apart. TradingView's bank
//                 revenue is the gross figure (JPM 2024: 278,683M against 177,556M filed).
//   capex         PaymentsToAcquireOtherPropertyPlantAndEquipment (LLY) joins the PP&E list. Equipment bought for
//                 operating leases (PaymentsToAcquireEquipmentOnLease) IS now subtracted: TradingView subtracts it in all
//                 52 such periods seen (Deere 2024: 9,231 - 1,640 - 3,162 = 4,429; Plug Power), and for a lessor it is
//                 a purchase of fixed assets kept on its own balance sheet. It stays its own series (equipment_on_lease),
//                 as do capex_ppe and capex_software, so FCF can be rebuilt either way.
//   financials    banks, brokers (SIC 6200-6299) and insurers: no FCF (null, meta says why); capex shown as filed.
//   oil and gas   PaymentsToAcquireOtherPropertyPlantAndEquipment alone matched TradingView's FCF in 69 of 278 periods: at
//                 oil and gas producers it is only the non-oil-field part. Their capex is now
//                 PaymentsToAcquireOilAndGasPropertyAndEquipment, else PaymentsToExploreAndDevelopOilAndGasProperties, plus
//                 that "other property" line (EOG 2024: 12,143 - 5,353 - 1,019 = 5,771, TradingView's figure). Buying oil
//                 and gas properties (PaymentsToAcquireOilAndGasProperty) is an acquisition, not capex: TradingView
//                 counts it for some producers and not others. The "other property" tag alone stays the last fallback.
import { balanceAt } from '../site/debt.js';

export const FORMS = /^(10-K|10-Q|10-KT|10-QT)(\/A)?$/;
export const FROM = '2009-01-01';
const DAY = 864e5;
export const addDays = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
export const span = (s, e) => Math.round((Date.parse(e) - Date.parse(s)) / DAY); // end - start, in days
const isQ = (s, e) => { const n = span(s, e); return n >= 80 && n <= 100; };
const isY = (s, e) => { const n = span(s, e); return n >= 350 && n <= 380; };

export const TAGS = {
  // the order of engine/sec-facts.js REVENUE (Revenues first: where both are filed, RevenueFromContract... can leave out
  // lease, interest or other income that the total holds), then the older and the narrower names
  revenue: ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'RevenueFromContractWithCustomerIncludingAssessedTax', 'SalesRevenueNet',
    'RevenuesNetOfInterestExpense', 'RegulatedAndUnregulatedOperatingRevenue', 'SalesRevenueGoodsNet', 'SalesRevenueServicesNet'],
  revenue_fin: ['RevenuesNetOfInterestExpense', 'Revenues'],
  net_interest_income: ['InterestIncomeExpenseNet'],
  noninterest_income: ['NoninterestIncome'],
  interest_income: ['InterestAndDividendIncomeOperating'],
  cost_of_revenue: ['CostOfRevenue', 'CostOfGoodsAndServicesSold', 'CostOfGoodsSold', 'CostOfServices'],
  gross_profit: ['GrossProfit'],
  operating_income: ['OperatingIncomeLoss'],
  net_income: ['NetIncomeLoss', 'ProfitLoss'],
  net_income_common: ['NetIncomeLossAvailableToCommonStockholdersDiluted', 'NetIncomeLossAvailableToCommonStockholdersBasic', 'NetIncomeLoss'],
  income_continuing: ['IncomeLossFromContinuingOperations'],
  eps: ['EarningsPerShareDiluted', 'EarningsPerShareBasicAndDiluted'],
  eps_continuing: ['IncomeLossFromContinuingOperationsPerDilutedShare', 'IncomeLossFromContinuingOperationsPerBasicAndDilutedShare'],
  diluted_shares: ['WeightedAverageNumberOfDilutedSharesOutstanding', 'WeightedAverageNumberOfShareOutstandingBasicAndDiluted'],
  cfo_total: ['NetCashProvidedByUsedInOperatingActivities'],
  cfo_continuing: ['NetCashProvidedByUsedInOperatingActivitiesContinuingOperations'],
  cfo_discontinued: ['CashProvidedByUsedInOperatingActivitiesDiscontinuedOperations'],
  capex_ppe: ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets', 'PaymentsToAcquireOilAndGasPropertyAndEquipment',
    'PaymentsToExploreAndDevelopOilAndGasProperties', 'PaymentsForCapitalImprovements', 'PaymentsToAcquireOtherPropertyPlantAndEquipment'],
  capex_other_ppe: ['PaymentsToAcquireOtherPropertyPlantAndEquipment'],
  capex_software: ['PaymentsToDevelopSoftware', 'PaymentsForSoftware', 'PaymentsToAcquireSoftware'],
  equipment_on_lease: ['PaymentsToAcquireEquipmentOnLease'],
  da: ['DepreciationDepletionAndAmortization', 'DepreciationAmortizationAndAccretionNet', 'DepreciationAndAmortization', 'Depreciation'],
  dps: ['CommonStockDividendsPerShareDeclared', 'CommonStockDividendsPerShareCashPaid'],
  total_equity: ['StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest', 'StockholdersEquity'],
  total_assets: ['Assets'],
  total_liabilities: ['Liabilities'],
  liabilities_and_equity: ['LiabilitiesAndStockholdersEquity'],
  mezzanine: ['TemporaryEquityCarryingAmountIncludingPortionAttributableToNoncontrollingInterests', 'TemporaryEquityCarryingAmountAttributableToParent', 'RedeemableNoncontrollingInterestEquityCarryingAmount'],
  shares_outstanding: ['CommonStockSharesOutstanding'],
  preferred_dividends: ['PreferredStockDividendsIncomeStatementImpact', 'PreferredStockDividendsAndOtherAdjustments', 'DividendsPreferredStock'],
};
// tags that show EPS is computed by the two-class method (participating securities take part of the earnings)
export const TWO_CLASS = ['UndistributedEarningsLossAllocatedToParticipatingSecuritiesBasic', 'DistributedEarnings', 'ParticipatingSecuritiesDistributedAndUndistributedEarningsLossBasic',
  'NetIncomeLossAllocatedToParticipatingSecurities', 'UndistributedEarningsLossAllocatedToParticipatingSecuritiesDiluted'];
const UNIT = { eps: 'USD/shares', eps_continuing: 'USD/shares', dps: 'USD/shares', diluted_shares: 'shares', shares_outstanding: 'shares' };
const AVG = new Set(['diluted_shares']);
const PER_SHARE = new Set(['eps', 'eps_continuing']); // filed only, never de-cumulated
// the fields kept in the output, in this order
export const FIELDS = ['revenue', 'revenue_gross', 'cost_of_revenue', 'gross_profit', 'operating_income', 'net_income', 'net_income_common', 'income_continuing',
  'eps', 'eps_continuing', 'diluted_shares', 'shares_outstanding', 'cfo', 'cfo_continuing', 'capex', 'capex_ppe', 'capex_software', 'equipment_on_lease', 'fcf',
  'fcf_continuing', 'da', 'ebitda', 'dps', 'total_debt', 'leases', 'cash_sti', 'total_equity', 'total_assets', 'total_liabilities', 'liabilities_and_equity',
  'mezzanine', 'preferred_dividends'];
const FLOWS = ['revenue', 'revenue_fin', 'net_interest_income', 'noninterest_income', 'interest_income', 'cost_of_revenue', 'gross_profit', 'operating_income',
  'net_income', 'net_income_common', 'income_continuing', 'eps', 'eps_continuing', 'diluted_shares', 'cfo_total', 'cfo_continuing', 'cfo_discontinued',
  'capex_ppe', 'capex_other_ppe', 'capex_software', 'equipment_on_lease', 'da', 'dps', 'preferred_dividends'];
const OIL_GAS = new Set(['PaymentsToAcquireOilAndGasPropertyAndEquipment', 'PaymentsToExploreAndDevelopOilAndGasProperties']);
const INSTANTS = ['total_equity', 'total_assets', 'total_liabilities', 'liabilities_and_equity', 'mezzanine', 'shares_outstanding'];

/** bank, broker, insurer or other, from the SEC's SIC code */
export const kindOf = (sic) => {
  const n = +sic;
  return n >= 6000 && n <= 6099 ? 'bank' : n >= 6200 && n <= 6299 ? 'broker' : n >= 6300 && n <= 6411 ? 'insurer' : 'general';
};
const FINANCIAL = new Set(['bank', 'broker', 'insurer']);

/** TradingView's labels: quarter by the calendar quarter of (end - 10 days), year as in the header */
export function qLabel(end) {
  const d = addDays(end, -10), m = +d.slice(5, 7);
  return `Q${Math.ceil(m / 3)} ${d.slice(0, 4)}`;
}
export function yLabel(end) {
  const d = addDays(end, -10), m = +d.slice(5, 7), y = +d.slice(0, 4);
  return String(m >= 6 ? y : y - 1);
}

/** a company's facts for one tag and unit, as filed in the forms read, newest periods included */
export function rowsOf(cf, tag, unit = 'USD', ns = 'us-gaap') {
  return (cf?.facts?.[ns]?.[tag]?.units?.[unit] ?? []).filter((x) => FORMS.test(x.form) && typeof x.val === 'number' && x.end >= FROM);
}

// ---- splits
const SPLIT_RATIOS = [1.5, ...Array.from({ length: 99 }, (_, i) => i + 2)];
/** the split ratio r is near (r or 1/r), else null */
export function splitRatio(r) {
  if (!(r > 0)) return null;
  for (const k of SPLIT_RATIOS) { if (Math.abs(r / k - 1) <= 0.003) return k; if (Math.abs(r * k - 1) <= 0.003) return 1 / k; }
  return null;
}
const SHARE_TAGS = ['WeightedAverageNumberOfDilutedSharesOutstanding', 'WeightedAverageNumberOfSharesOutstandingBasic', 'CommonStockSharesOutstanding'];
const sameRatio = (a, b) => Math.abs(a - b) < 1e-6 || Math.abs(1 / a - b) < 1e-6;

/** The split ledger: [{ ratio, date, window: [last old-basis filing, first new-basis filing], evidence: { pairs, jumps },
 *  confirmed (the ratio tag agrees) }], oldest first; `unplaced`: ratios tagged that nothing dates; `unconfirmed`:
 *  share-count jumps no ratio tag or pair of filings confirms (listed, not applied). */
export function detectSplits(cf) {
  const pairs = [], jumps = [];
  for (const tag of SHARE_TAGS) {
    const by = new Map();
    for (const x of rowsOf(cf, tag, 'shares')) { const k = `${x.start ?? ''}|${x.end}`; (by.get(k) ?? by.set(k, []).get(k)).push(x); }
    // the same period filed twice on two bases
    for (const v of by.values()) {
      v.sort((a, b) => a.filed.localeCompare(b.filed));
      for (let i = 1; i < v.length; i++) {
        if (v[i].filed === v[i - 1].filed || !(v[i - 1].val > 0)) continue;
        const r = splitRatio(v[i].val / v[i - 1].val);
        if (r) pairs.push({ ratio: r, after: v[i - 1].filed, by: v[i].filed });
      }
    }
    // consecutive quarters as first filed: a jump between them (weighted shares of 80-100 days, or shares outstanding)
    const firsts = [...by.values()].map((v) => v[0]).filter((x) => !x.start || isQ(x.start, x.end)).sort((a, b) => a.end.localeCompare(b.end));
    for (let i = 1; i < firsts.length; i++) {
      const a = firsts[i - 1], b = firsts[i];
      if (!(a.val > 0) || span(a.end, b.end) > 100 || b.filed <= a.filed) continue;
      const r = splitRatio(b.val / a.val);
      if (r) jumps.push({ ratio: r, after: a.filed, by: b.filed });
    }
  }
  const events = [];
  for (const e of pairs.sort((a, b) => a.by.localeCompare(b.by))) {
    const hit = events.find((x) => x.ratio === e.ratio && e.after < x.by && x.after < e.by);
    if (hit) { hit.after = hit.after > e.after ? hit.after : e.after; hit.by = hit.by < e.by ? hit.by : e.by; hit.pairs += 1; }
    else events.push({ ...e, pairs: 1, jumps: 0 });
  }
  const tagged = rowsOf(cf, 'StockholdersEquityNoteStockSplitConversionRatio1', 'pure');
  const isTagged = (r) => tagged.some((t) => t.val > 0 && sameRatio(t.val, r));
  const unconfirmed = [];
  for (const j of jumps) {
    const hit = events.find((x) => x.ratio === j.ratio && j.after < x.by && x.after < j.by);
    if (hit) hit.jumps += 1;
    else if (isTagged(j.ratio) && !events.some((x) => x.ratio === j.ratio && x.jumpOnly)) events.push({ ...j, pairs: 0, jumps: 1, jumpOnly: true });
    else if (!unconfirmed.some((u) => u.ratio === j.ratio && u.by === j.by)) unconfirmed.push({ ratio: j.ratio, window: [j.after, j.by] });
  }
  const out = events.map((e) => ({ ratio: e.ratio, date: e.by, window: [e.after, e.by], evidence: { pairs: e.pairs, jumps: e.jumps }, confirmed: isTagged(e.ratio) }));
  const unplaced = [...new Set(tagged.map((t) => t.val))].filter((v) => v > 0 && !out.some((e) => sameRatio(v, e.ratio)));
  return { splits: out.sort((a, b) => a.date.localeCompare(b.date)), unplaced, unconfirmed };
}
/** the factor that puts a share count filed on `filed` on today's basis */
export const splitFactor = (filed, splits) => splits.reduce((f, s) => (filed < s.date ? f * s.ratio : f), 1);
/** a fact on today's basis: shares x factor, per-share / factor; the filed number stays in asFiled */
export function adjust(x, unit, splits) {
  const f = unit === 'shares' || unit === 'USD/shares' ? splitFactor(x.filed, splits) : 1;
  if (f === 1) return x;
  return { ...x, val: unit === 'shares' ? x.val * f : x.val / f, asFiled: x.val, split: f };
}

// ---- one tag's periods
const src = (x, tag) => ({ tag, form: x.form, accn: x.accn, filed: x.filed, start: x.start ?? null, end: x.end });
/** the value of one period: the latest filing; when the filings differ, every version is kept and it is marked restated */
export function pick(versions, tag) {
  const v = [...versions].sort((a, b) => a.filed.localeCompare(b.filed) || a.accn.localeCompare(b.accn)), last = v.at(-1), first = v[0];
  const restated = v.some((x) => x.val !== last.val);
  return { value: last.val, ...src(last, tag), ...(last.split ? { split: last.split, asFiled: last.asFiled } : {}),
    ...(restated ? { restated: true, orig: { value: first.val, accn: first.accn, filed: first.filed },
      versions: v.map((x) => ({ value: x.val, accn: x.accn, filed: x.filed, form: x.form, ...(x.split ? { asFiled: x.asFiled } : {}) })) } : {}) };
}
const parts = (...xs) => xs.map((x) => ({ value: x.value, tag: x.tag, accn: x.accn ?? null, filed: x.filed ?? null, start: x.start, end: x.end, ...(x.derived ? { derived: x.derived } : {}) }));

/** Fiscal-year starts: the start of any filed period of 150-380 days (a year-to-date or a fiscal year) */
export function yearStarts(cf) {
  const out = new Set();
  for (const t of Object.values(cf?.facts?.['us-gaap'] ?? {})) for (const rows of Object.values(t.units ?? {})) for (const x of rows) {
    if (x.start && FORMS.test(x.form) && x.end >= FROM) { const n = span(x.start, x.end); if (n >= 150 && n <= 380) out.add(x.start); }
  }
  return out;
}

/** Every period of one tag: filed ones (latest filing) and the ones de-cumulated from them (see the header). avg: the
 *  values are averages over the period (weighted shares), combined day-weighted. Returns Map 'start|end' -> value. */
export function periodsOfTag(rows, tag, starts, avg = false) {
  const by = new Map(), m = new Map();
  for (const x of rows) if (x.start) { const k = `${x.start}|${x.end}`; (by.get(k) ?? by.set(k, []).get(k)).push(x); }
  for (const [k, v] of by) m.set(k, pick(v, tag));
  const days = (x) => span(x.start, x.end) + 1;
  for (let pass = 0, added = true; added && pass < 8; pass++) {
    added = false;
    const byStart = new Map();
    for (const x of m.values()) (byStart.get(x.start) ?? byStart.set(x.start, []).get(x.start)).push(x);
    for (const [S, list] of byStart) {
      list.sort((a, b) => a.end.localeCompare(b.end));
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j], qs = addDays(a.end, 1), k = `${qs}|${b.end}`;
        if (m.has(k) || !isQ(qs, b.end)) continue;
        const n = span(qs, b.end) + 1, value = avg ? (b.value * days(b) - a.value * days(a)) / n : b.value - a.value;
        m.set(k, { value, tag, start: qs, end: b.end, derived: `${label(b)} - ${label(a)}`, from: parts(b, a) }); added = true;
      }
      if (!starts.has(S)) continue;
      for (const a of list) {
        const q = (byStart.get(addDays(a.end, 1)) ?? []).find((x) => isQ(x.start, x.end));
        if (!q) continue;
        const k = `${S}|${q.end}`;
        if (m.has(k) || span(S, q.end) > 380) continue;
        const value = avg ? (a.value * days(a) + q.value * days(q)) / (days(a) + days(q)) : a.value + q.value;
        m.set(k, { value, tag, start: S, end: q.end, derived: `${label(a)} + ${label(q)}`, from: parts(a, q) }); added = true;
      }
    }
  }
  return m;
}
const label = (x) => { const n = span(x.start, x.end); return n <= 100 ? 'quarter' : n <= 200 ? 'H1' : n <= 300 ? '9M' : 'FY'; };

/** quarters and years of one tag, keyed by end: a filed period before a derived one for the same end */
export function splitPeriods(m) {
  const q = new Map(), y = new Map();
  for (const x of m.values()) {
    const into = isQ(x.start, x.end) ? q : isY(x.start, x.end) ? y : null;
    if (!into) continue;
    const old = into.get(x.end);
    if (!old || (old.derived && !x.derived)) into.set(x.end, x);
  }
  return { q, y };
}

/** a year made by adding periods is dropped when a FILED year of the same tag overlaps it by more than 60 days (POST-HOC:
 *  a company that changed its fiscal year, or a reverse merger, gave two "years" for one label) */
export function dropOverlapping(y) {
  const filed = [...y.values()].filter((x) => !x.derived);
  for (const [e, x] of y) if (x.derived && filed.some((f) => f.end !== x.end && span(x.start > f.start ? x.start : f.start, x.end < f.end ? x.end : f.end) > 60)) y.delete(e);
  return y;
}

/** Q4 of an average (weighted shares) = 4 x FY - Q1 - Q2 - Q3 where the year's three other quarters are there
 *  (POST-HOC: closer to TradingView than the day-weighted rule, which stays the fallback) */
export function q4FromQuarters(q, y) {
  for (const fy of y.values()) {
    const q4 = q.get(fy.end);
    if (!q4?.derived) continue;
    const three = [...q.values()].filter((x) => x.start >= fy.start && x.end < fy.end);
    // each within half of the year's figure: a quarter filed at the wrong scale (KO's Q1 2018: 4,306 for 4,306 million)
    // keeps the day-weighted figure
    if (three.length !== 3 || three.some((x) => !(Math.abs(x.value / fy.value - 1) < 0.5))) continue;
    q.set(fy.end, { value: 4 * fy.value - three.reduce((a, x) => a + x.value, 0), tag: fy.tag, start: q4.start, end: fy.end, derived: '4 x FY - Q1 - Q2 - Q3', from: parts(fy, ...three) });
  }
  return q;
}

// ---- a field from its tags
/** quarters and years of a duration field: per period end, the first tag (in priority order) with a value */
export function flowField(cf, tags, unit, splits, starts, avg = false) {
  const q = new Map(), y = new Map();
  for (const tag of tags) {
    const rows = rowsOf(cf, tag, unit).map((x) => adjust(x, unit, splits)).filter((x) => !(tag.startsWith('Payments') && x.val < 0));
    const p = splitPeriods(periodsOfTag(rows, tag, starts, avg));
    dropOverlapping(p.y);
    if (avg) q4FromQuarters(p.q, p.y);
    for (const [e, x] of p.q) if (!q.has(e)) q.set(e, x);
    for (const [e, x] of p.y) if (!y.has(e)) y.set(e, x);
  }
  return { q, y };
}
/** a per-share field (EPS): filed only, latest filing, split-adjusted; never de-cumulated */
export function epsField(cf, splits, tags = TAGS.eps) {
  const q = new Map(), y = new Map();
  for (const tag of tags) {
    const by = new Map();
    for (const x of rowsOf(cf, tag, 'USD/shares')) if (x.start) { const k = `${x.start}|${x.end}`; (by.get(k) ?? by.set(k, []).get(k)).push(adjust(x, 'USD/shares', splits)); }
    for (const v of by.values()) {
      const p = pick(v, tag), into = isQ(p.start, p.end) ? q : isY(p.start, p.end) ? y : null;
      if (into && !into.has(p.end)) into.set(p.end, p);
    }
  }
  return { q, y };
}
/** a balance-sheet field at one date: the first tag with a fact at that date (latest filing) */
export function instantField(cf, tags, end, unit = 'USD', splits = [], ns = 'us-gaap') {
  for (const tag of tags) {
    const v = rowsOf(cf, tag, unit, ns).filter((x) => !x.start && x.end === end).map((x) => adjust(x, unit, splits));
    if (v.length) return pick(v, tag);
  }
  return null;
}
/** shares outstanding at a period end: the balance sheet's, else the cover page of the first filing after it (its date) */
export function sharesAt(cf, end, splits) {
  const bs = instantField(cf, TAGS.shares_outstanding, end, 'shares', splits);
  if (bs) return bs;
  const cover = rowsOf(cf, 'EntityCommonStockSharesOutstanding', 'shares', 'dei').filter((x) => x.end > end && span(end, x.end) <= 120)
    .sort((a, b) => a.end.localeCompare(b.end) || b.filed.localeCompare(a.filed))[0];
  return cover ? { ...pick([adjust(cover, 'shares', splits)], 'dei:EntityCommonStockSharesOutstanding'), asOf: cover.end, note: 'cover page, as of its own date' } : null;
}

// ---- derived values of one period
const cut = (x) => (x ? { value: x.value, tag: x.tag, accn: x.accn ?? null, filed: x.filed ?? null, start: x.start, end: x.end, ...(x.derived ? { derived: x.derived } : {}) } : null);
const ok = (x) => x != null && Number.isFinite(x.value);
const both = (a, b) => ok(a) && ok(b);
const sumOf = (xs, derived) => ({ value: xs.reduce((a, x) => a + x.value, 0), start: xs[0].start, end: xs[0].end, derived, from: xs.map(cut) });
/** the row of one period from its raw fields: the output fields, derived where the header says */
export function derive(r, kind) {
  const out = {};
  for (const f of ['cost_of_revenue', 'gross_profit', 'operating_income', 'net_income', 'net_income_common', 'income_continuing', 'eps_continuing', 'diluted_shares',
    'shares_outstanding', 'cfo_continuing', 'capex_ppe', 'capex_software', 'equipment_on_lease', 'da', 'dps', 'total_debt', 'leases', 'cash_sti', 'total_equity',
    'total_assets', 'total_liabilities', 'liabilities_and_equity', 'mezzanine', 'preferred_dividends']) if (r[f]) out[f] = r[f];
  // revenue: a bank's or broker's is its net revenue
  if (kind === 'bank' || kind === 'broker') {
    out.revenue = r.revenue_fin ?? (both(r.net_interest_income, r.noninterest_income) ? sumOf([r.net_interest_income, r.noninterest_income], 'net interest income + noninterest income') : undefined);
    if (both(r.interest_income, r.noninterest_income)) out.revenue_gross = sumOf([r.interest_income, r.noninterest_income], 'interest and dividend income + noninterest income');
  } else if (r.revenue) out.revenue = r.revenue;
  if (!out.revenue) delete out.revenue;
  if (!out.gross_profit && kind === 'general' && both(out.revenue, out.cost_of_revenue) && out.revenue.end === out.cost_of_revenue.end)
    out.gross_profit = { value: out.revenue.value - out.cost_of_revenue.value, start: out.revenue.start, end: out.revenue.end, derived: 'revenue - cost_of_revenue', from: ['revenue', 'cost_of_revenue'] };
  // EPS: the filed cents, and net income to common / diluted shares beside them
  const unrounded = both(r.net_income_common, r.diluted_shares) && r.diluted_shares.value > 0 ? r.net_income_common.value / r.diluted_shares.value : null;
  if (r.eps) out.eps = { ...r.eps, ...(unrounded != null ? { unrounded } : {}) };
  else if (unrounded != null) out.eps = { value: unrounded, unrounded, start: r.net_income_common.start, end: r.net_income_common.end, derived: 'net_income_common / diluted_shares', from: ['net_income_common', 'diluted_shares'] };
  // CFO: the total only (no hybrid with the continuing figure)
  if (r.cfo_total) out.cfo = r.cfo_total;
  else if (both(r.cfo_continuing, r.cfo_discontinued)) out.cfo = sumOf([r.cfo_continuing, r.cfo_discontinued], 'continuing + discontinued operations');
  else if (ok(r.cfo_continuing)) out.cfo = { ...r.cfo_continuing, derived: 'continuing operations; no discontinued operations cash flow tagged for the period', from: [cut(r.cfo_continuing)] };
  // capex: PP&E (+ software when the PP&E tag is the plain one) + equipment bought for operating leases
  const ppe = r.capex_ppe;
  if (ppe) {
    const add = [r.capex_software && ppe.tag === 'PaymentsToAcquirePropertyPlantAndEquipment' && r.capex_software.end === ppe.end ? r.capex_software : null,
      OIL_GAS.has(ppe.tag) && r.capex_other_ppe?.end === ppe.end ? r.capex_other_ppe : null,
      r.equipment_on_lease?.end === ppe.end ? r.equipment_on_lease : null].filter(Boolean);
    out.capex = add.length ? sumOf([ppe, ...add], [ppe, ...add].map((x) => x.tag).join(' + ')) : ppe;
  }
  if (!FINANCIAL.has(kind)) {
    if (both(out.cfo, out.capex)) out.fcf = { value: out.cfo.value - out.capex.value, start: out.cfo.start, end: out.cfo.end, derived: 'cfo - capex', from: ['cfo', 'capex'] };
    if (both(out.cfo_continuing, out.capex)) out.fcf_continuing = { value: out.cfo_continuing.value - out.capex.value, start: out.cfo_continuing.start, end: out.cfo_continuing.end, derived: 'cfo_continuing - capex', from: ['cfo_continuing', 'capex'] };
  }
  if (both(out.operating_income, out.da)) out.ebitda = { value: out.operating_income.value + out.da.value, start: out.operating_income.start, end: out.operating_income.end, derived: 'operating_income + da', from: ['operating_income', 'da'] };
  return out;
}

/** period ends seen in the fields, ends less than 8 days apart taken as one (the end most fields use) */
export function canonicalEnds(fieldMaps) {
  const count = new Map();
  for (const mp of fieldMaps) for (const e of mp.keys()) count.set(e, (count.get(e) ?? 0) + 1);
  const ends = [...count.keys()].sort(), groups = [];
  for (const e of ends) { const g = groups.at(-1); if (g && span(g.at(-1), e) < 8) g.push(e); else groups.push([e]); }
  return groups.map((g) => ({ end: g.reduce((b, e) => (count.get(e) > count.get(b) ? e : b)), all: g }));
}

/** Older facts filed by a predecessor registrant (a holding-company reorganisation gives the company a new CIK and its
 *  history stays under the old one): the old facts of periods the new CIK does not file are added. */
export function mergePredecessor(cf, old) {
  if (!old?.facts) return cf;
  const out = { ...cf, facts: {}, predecessor: { cik: old.cik, name: old.entityName } };
  for (const ns of new Set([...Object.keys(cf.facts ?? {}), ...Object.keys(old.facts)])) {
    out.facts[ns] = {};
    for (const tag of new Set([...Object.keys(cf.facts?.[ns] ?? {}), ...Object.keys(old.facts[ns] ?? {})])) {
      const units = {}, a = cf.facts?.[ns]?.[tag]?.units ?? {}, b = old.facts[ns]?.[tag]?.units ?? {};
      for (const u of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const have = new Set((a[u] ?? []).map((x) => `${x.start ?? ''}|${x.end}`));
        units[u] = [...(a[u] ?? []), ...(b[u] ?? []).filter((x) => !have.has(`${x.start ?? ''}|${x.end}`))];
      }
      out.facts[ns][tag] = { units };
    }
  }
  return out;
}

/** the company's own fiscal quarter of a period ending at `end`: "FY2026 Q1", from the filing that first reported it */
export function fiscalQuarterOf(cf, end) {
  let first = null;
  for (const t of ['NetIncomeLoss', 'Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'NetCashProvidedByUsedInOperatingActivities', 'EarningsPerShareDiluted', 'OperatingIncomeLoss'])
    for (const u of ['USD', 'USD/shares']) for (const x of rowsOf(cf, t, u)) if (x.end === end && x.start && (!first || x.filed < first.filed)) first = x;
  if (!first || !Number.isInteger(first.fy) || !/^(Q[1-3]|FY)$/.test(first.fp ?? '')) return null;
  return `FY${first.fy} ${first.fp === 'FY' ? 'Q4' : first.fp}`;
}

/** The statements of one company: { cik, name, kind, splits, fq, fin, meta, notes }. sic: from its submissions; ipo: the
 *  period end of its first 10-Q/10-K as a public company (earlier periods are flagged preIpo). */
export function buildStatements(cf, { sic = null, ipo = null } = {}) {
  const kind = kindOf(sic), notes = [];
  const { splits, unplaced, unconfirmed } = detectSplits(cf);
  if (unplaced.length) notes.push(`split ratio tagged but not dated by any pair of filings: ${unplaced.join(', ')} (not applied)`);
  if (unconfirmed.length) notes.push(`share-count jumps no split confirms: ${unconfirmed.map((u) => `${u.ratio} (${u.window.join('..')})`).join(', ')} (not applied)`);
  const starts = yearStarts(cf);
  const flows = Object.fromEntries(FLOWS.map((f) => [f, PER_SHARE.has(f) ? epsField(cf, splits, TAGS[f]) : flowField(cf, TAGS[f], UNIT[f] ?? 'USD', splits, starts, AVG.has(f))]));
  const build = (key) => canonicalEnds(Object.values(flows).map((x) => x[key])).map(({ end, all }) => {
    const r = {};
    for (const [f, x] of Object.entries(flows)) { const v = all.map((e) => x[key].get(e)).find(Boolean); if (v) r[f] = v; }
    for (const f of INSTANTS) { const v = f === 'shares_outstanding' ? sharesAt(cf, end, splits) : instantField(cf, TAGS[f], end); if (v) r[f] = v; }
    const b = balanceAt(cf, end), fromParts = (ps) => ps.map((p) => ({ value: p.v, tag: p.tag, accn: p.accn, filed: p.filed, form: p.form }));
    if (b.debt) r.total_debt = { value: b.debt.v, end, tag: b.debt.parts.map((p) => p.tag).join(' + '), how: b.debt.how, from: fromParts(b.debt.parts) };
    if (b.opl || b.finl) r.leases = { value: (b.opl?.v ?? 0) + (b.finl?.v ?? 0), end, tag: [b.opl && 'operating', b.finl && 'finance'].filter(Boolean).join(' + '), from: fromParts([...(b.opl?.parts ?? []), ...(b.finl?.parts ?? [])]) };
    if (b.cash) r.cash_sti = { value: b.cash.v, end, tag: b.cash.parts.map((p) => p.tag).join(' + '), from: fromParts(b.cash.parts) };
    const row = derive(r, kind);
    if (ipo && end < ipo) for (const v of Object.values(row)) v.preIpo = true;
    return { end, row };
  });
  const shape = (rows, labelOf) => ({
    labels: rows.map((x) => labelOf(x.end)), ends: rows.map((x) => x.end),
    series: Object.fromEntries(FIELDS.map((f) => [f, rows.map((x) => x.row[f] ?? { value: null })])),
  });
  const qRows = build('q'), yRows = build('y');
  const fq = shape(qRows, qLabel), fin = shape(yRows, yLabel);
  fq.fiscal = qRows.map((x) => fiscalQuarterOf(cf, x.end));
  fin.fiscalYear = yRows.map((x) => fiscalYearOf(cf, x.end));
  const meta = {};
  for (const f of FIELDS) {
    const tags = {};
    for (const v of [...fq.series[f], ...fin.series[f]]) if (v.value != null) { const t = v.derived && !v.tag ? `derived: ${v.derived}` : v.tag; tags[t] = (tags[t] ?? 0) + 1; }
    meta[f] = { tags, ...(Object.keys(tags).filter((t) => !t.startsWith('derived')).length > 1 ? { mixed: true } : {}) };
  }
  if (FINANCIAL.has(kind)) {
    meta.gross_profit.notMeaningful = `a ${kind} has no gross profit`;
    for (const f of ['fcf', 'fcf_continuing']) meta[f].notMeaningful = `a ${kind}'s cash flow from operations is not a business's: no free cash flow`;
    meta.capex.notMeaningful = `shown as filed; a ${kind}'s capex means little`;
  }
  const twoClass = TWO_CLASS.filter((t) => cf.facts?.['us-gaap']?.[t]);
  return { cik: cf.cik == null ? null : String(cf.cik).padStart(10, '0'), name: cf.entityName ?? null, sic, kind, splits, notes, twoClass,
    ...(ipo ? { ipo } : {}), ...(cf.predecessor ? { predecessor: cf.predecessor } : {}), fq, fin, meta };
}

/** the company's own name for the fiscal year ending at `end`: the fiscal-year focus of the 10-K that first reported it */
export function fiscalYearOf(cf, end) {
  let first = null;
  for (const t of ['NetCashProvidedByUsedInOperatingActivities', 'NetIncomeLoss', 'Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'Assets'])
    for (const x of rowsOf(cf, t)) if (x.end === end && /^10-K/.test(x.form) && (!first || x.filed < first.filed)) first = x;
  const y = +end.slice(0, 4);
  return first?.fy === y || first?.fy === y - 1 || first?.fy === y + 1 ? first.fy : y;
}

/** 10-K filer, foreign filer (20-F / 40-F / 6-K) or neither: the newest of those forms in the company's submissions */
export function filerType(sub) {
  const last = (sub?.filings?.recent?.form ?? []).find((f) => /^(10-K|10-Q|20-F|40-F|6-K)/.test(f)); // newest first
  return !last ? 'none' : /^10-/.test(last) ? 'domestic' : 'foreign';
}

/** The period end of the company's first 10-Q/10-K as a public company, when its submissions reach back to its first
 *  filing (no older pages); else null (unknown, nothing flagged). Periods ending before it are pre-IPO. (A registration
 *  statement before the first 10-Q in the recent list is NOT used: shelf prospectuses of long-listed companies made it
 *  flag them, POST-HOC.) A company listed through a SPAC files under the SPAC's number: not caught. */
export function firstReport(sub) {
  const r = sub?.filings?.recent;
  if (!r?.form?.length) return null;
  let first = -1;
  r.form.forEach((f, i) => { if (/^10-[QK]$/.test(f) && (first < 0 || r.filingDate[i] < r.filingDate[first])) first = i; });
  if (first < 0) return null;
  return !(sub.filings.files ?? []).length ? r.reportDate[first] || null : null;
}

// ---- earnings releases (8-K item 2.02, exhibit 99.1): the quarter's diluted EPS in cents
/** Diluted EPS figures the release prints in a row named "diluted" (not "adjusted" / "non-GAAP", not a share count),
 *  the first number of each such row (the quarter's column comes first), from the release's text with tables as
 *  "a | b | c" rows. A non-GAAP figure that slips through is harmless: applyReleases takes a figure only when it agrees
 *  with the 10-K-based EPS of the quarter. */
export function releaseEps(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    if (!/\|/.test(line)) continue;
    const [head, ...cells] = line.split('|').map((c) => c.trim());
    if (!/\bdiluted\b/i.test(head) || /\bshares\b|weighted|average|non-gaap|adjusted|operational/i.test(head)) continue;
    const nums = cells.map((c) => c.replace(/[$\s,]/g, '')).filter((c) => /^\(?-?\d+(\.\d+)?\)?$/.test(c)).map((c) => (c.startsWith('(') ? -parseFloat(c.slice(1)) : parseFloat(c)));
    if (nums.length && Math.abs(nums[0]) < 1000 && !Number.isInteger(nums[0])) out.push(nums[0]);
  }
  return [...new Set(out)];
}

/** Q4 EPS in cents from releases ([{ end, accn, filed, eps: [candidates] }]): a derived Q4 EPS takes the release's
 *  figure when one is within 1.5 cents or 1.5% of the 10-K-based figure (net income to common / derived Q4 shares; the
 *  share count is an estimate, the release's is the company's own); otherwise the 10-K-based figure stays and the
 *  release's first figure is kept beside it, flagged `release.differs`. A release filed before a split is put on today's
 *  basis (divided by the split factor). */
export function applyReleases(s, releases) {
  for (const rel of releases ?? []) {
    const i = s.fq.ends.indexOf(rel.end), e = s.fq.series.eps[i];
    if (i < 0 || !e?.derived || e.unrounded == null) continue;
    // a release before a split: today's basis. A release filed inside a split's window (after the last old-basis filing,
    // before the first new-basis one) may be on either basis: both are tried (NOW's release of January 2026)
    const f = splitFactor(rel.filed, s.splits ?? []), inWindow = (s.splits ?? []).some((x) => rel.filed > x.window?.[0] && rel.filed < x.date);
    const eps = (rel.eps ?? []).flatMap((v) => (inWindow && f !== 1 ? [v / f, v] : [v / f]));
    const hit = eps.find((v) => Math.abs(v - e.unrounded) <= Math.max(0.015, 0.015 * Math.abs(e.unrounded)));
    if (hit != null) { const { derived, from, ...rest } = e; s.fq.series.eps[i] = { ...rest, value: hit, tag: 'earnings release (8-K item 2.02, exhibit 99.1)', form: '8-K', accn: rel.accn, filed: rel.filed, release: true, shares: derived, ...(f !== 1 && !(rel.eps ?? []).includes(hit) ? { split: f, asFiled: hit * f } : {}) }; }
    else if (eps.length) s.fq.series.eps[i] = { ...e, release: { value: eps[0], accn: rel.accn, differs: true } };
  }
  return s;
}
