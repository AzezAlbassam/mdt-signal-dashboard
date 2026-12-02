// The statements of foreign filers (20-F / 40-F, results on 6-K) in the shape load-statements.js writes for 10-K/10-Q
// filers (<out>/stocks/<sym>.json: { fq, fin, meta, ... }, scripts/site/shadow.js reads it), so the site values them on
// their own SEC filings as it does US companies.
//   node scripts/sec/foreign-statements.js <out dir of load-statements.js> [cache dir]
// (SEC_USER_AGENT in the environment, sent to sec.gov only; FRED's daily rates fetched without it.) It reads the foreign
// filers of <out>/index.json and writes, in <out>:
//   stocks/<sym>.json        a QUARTERLY reporter that passes every check below: the site reads it like a US stock
//   foreign/<sym>.json       every foreign filer: the same statements, a half-year reporter's half years (`fh`), the
//                            checks, or the reason it has no figures
//   foreign.json             per symbol: quarterly | half-year | none, with the reason
//   golden-foreign.json      the hand-read figures of test/fixtures/sec-foreign/golden-statements.json against the output
// The output names the owner's stocks: it stays in the scratchpad, never in this repository.
//
// Rules, written before the first run on the list (a change after it is marked POST-HOC with its reason):
//   annual      the 20-F / 40-F XBRL in SEC's company facts, US GAAP as filed, IFRS through IFRS_TAGS (each IFRS element
//               put under the US GAAP name of the same line, its own name kept in `element`). Read by
//               scripts/sec/statements.js buildStatements unchanged: the same periods, restatements (latest filing wins,
//               the first-filed value kept as `orig`), de-cumulation, EPS and EBITDA rules as a 10-K filer.
//   quarters    from the 6-K XBRL where the company tags its quarters there; else from the tables of its 6-K results
//               exhibits (scripts/sec/foreign.js: period, currency, units, IFRS line names, the first statement of a
//               document wins, the value most documents print wins and every other is kept in `disagree`). Each such
//               figure goes in as a fact of its 6-K, `element` naming the exhibit, table, row and column it was read
//               from, so buildStatements makes the quarters (Q4 = the 20-F year less the nine months, flagged derived)
//               exactly as for a 10-Q filer. A balance sheet read from a 6-K (foreign-shariah.js readBalance, every check
//               ok) gives borrowings, leases and cash at its date in place of the XBRL tags, which miss bonds (TSMC).
//   half years  a company that prints six-month periods and no quarters gets `fh` (H1 as printed, H2 = the year less H1,
//               derived); no quarter is made up from a half year. (POST-HOC 2026-12-02: the site reads `fh`,
//               scripts/site/shadow.js halfTtm; such a company is on it when halfGap finds nothing missing.)
//   currency    figures are read in the reporting currency and kept there (`local` on every cell); the site's figures
//               are in US dollars at FRED's H.10 noon rate of the period's last day (the latest rate within 7 days
//               before it), named on the file. A currency H.10 does not quote gets no figures. (POST-HOC 2026-12-01:
//               flows at the period's average rate, see 6 below.)
//   per share   on the US-listed security: EPS x the ordinary shares per ADS, share counts / that ratio (the ratio from
//               the 20-F cover, the 6-K text, the EPS printed per share and per ADS, or the 8-A12B: foreign-shariah.js
//               adsFor). An ADS of unknown ratio gets no figures.
//   checks      a company is refused, with the reason, when the revenue of a fiscal year printed in its 6-K differs from
//               its 20-F/40-F by over 2% (a unit or basis misread), or when four printed quarters of a year add up to
//               more than 1% away from the year. On the site only with the four latest quarters (consecutive, the
//               newest within 200 days) each holding net income and diluted EPS, and revenue unless it has none.
//
// POST-HOC 2026-12-01, after an independent check of the first run on the list against the filings (each with its test in
// test/sec-foreign-posthoc.test.js):
//   1 diluted EPS  never net income / diluted shares where the company prints a diluted numerator ('Net income used in the
//                  computation of diluted earnings per share': Spotify's 942 = 1,174 less 232 of fair-value gains on its
//                  exchangeable notes) and not for that period (epsChecks: left empty with the reason); the 5% check
//                  compares with that numerator / diluted shares (statements.js takes the diluted numerator first), so
//                  Spotify's printed Q3 2025 3.28 = 702 / 213.8M stands. htmlDocs reads each of the last eight quarters'
//                  own results release (foreign.js deckTables: Spotify's Q4 2025 deck, EPS 4.43) past `want`.
//   3 D&A, capex   D&A printed on several lines of one table is their sum (Globant: 12,675 + 25,192); 'Capital
//                  expenditures' is the capex of a period whose 6-K prints no purchases of PP&E (foreign.js).
//   4 depletion    'Depletion' and 'Depreciation and depletion' are D&A (Wheaton). Mineral stream purchases are NOT read
//                  as capex: whether a streamer's stream purchases are capital expenditure is the owner's decision.
//   5 revenue      tables titled 'Managerial' or non-GAAP / non-IFRS give no revenue (Nu's Managerial P&L).
//   6 currency     the rule above is replaced: flows and per-share figures at FRED H.10's AVERAGE daily rate over their
//                  period (a quarter's for a quarter, the year's for a fiscal year), balance-sheet items at the closing
//                  rate of their date (inUsd), as IAS 21.39-40 translates statements and as foreign-shariah.js already did.
//   7 shares       a 6-K share count a thousand times off net income / diluted EPS of its period is put back (htmlExtracts;
//                  Sigma Lithium's 2024 quarters read 110.8 billion shares); every 6-K quarter's EPS carries `unrounded`
//                  = net income / the printed weighted shares (statements.js derive), which shadow.js reads. Discontinued
//                  operations and continuing-operations EPS are read from the quarterly 6-Ks (Sohu's Q2 2026).
//
// POST-HOC 2026-12-02, second round, after the run that put 27 of the 105 on the site (each with its test in
// test/sec-foreign-round2.test.js; the golden fixture gained three companies read by hand):
//   8  ADS ratio   the annual report's own document is read where its cover's XBRL names the ADS without the ratio
//                  (foreign-shariah.js adsFor, foreign.js adsFromAnnual: the 12(b) table, else present-tense statements
//                  that all agree); more wordings of the ratio; a company with no annual report yet whose 8-A12B
//                  registers ordinary shares and names no depositary share: 1.
//   9  EPS         a printed EPS off net income / diluted shares stands when a second print confirms it and no misread
//                  explains the gap (epsCorroborated): the company's numerator is not its net income there.
//   10 tables      (foreign.js) a loss printed as a positive amount under a 'Net loss' label; a figure the same document
//                  prints again in a finer unit replaces its rounded summary; a duration row inside a table heads the rows
//                  below it; month spans ('2025 Oct-Dec'); 'Attributable to:' under a profit line; share counts printed in
//                  ADSs (x the ratio); 'Operating loss per share' and the dilutive shares added are not EPS or the
//                  diluted count; a note number on a per-share row; revenue printed as parts from third and related
//                  parties; a title that states only its currency is in whole units; another revenue line's name.
//   11 arbitrate   documents that print different figures for a quarter: the one equal to the cumulative difference (or
//                  to net income / diluted shares for EPS) wins when it is the only one.
//   12 htmlDocs    reads up to 500 filings (was 80) until the quarters are covered.
//   13 counts      one EPS printed for basic and diluted: the basic count is the diluted count.
//   14 half years  a half-year reporter goes on the site when halfGap finds its last two halves complete
//                  (scripts/site/shadow.js halfTtm adds them up; no quarter is made from a half).
//   15 checks      a year with no revenue in the 6-K and none in the annual report agrees (it was refused as NaN times).
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { secGet } from './fetch.js';
import { buildStatements, periodsOfTag, rowsOf, span, addDays, kindOf } from './statements.js';
import { inject } from './xbrl.js';
import { text, extract, merge, snap, adsRatio } from './foreign.js';
import { H10, fxRates, reportingCcy, statedCcy, balanceSheets, readBalance, adsFor, annualOf, epsAdsRatio } from './foreign-shariah.js';

// ---- the company facts as the 10-K/10-Q reader takes them ----
// IFRS elements -> the US GAAP name of the same line (statements.js TAGS, scripts/site/debt.js balanceAt)
export const IFRS_TAGS = {
  Revenue: 'Revenues', RevenueFromContractsWithCustomers: 'RevenueFromContractWithCustomerExcludingAssessedTax', CostOfSales: 'CostOfRevenue', GrossProfit: 'GrossProfit',
  ProfitLossFromOperatingActivities: 'OperatingIncomeLoss', ProfitLossAttributableToOwnersOfParent: 'NetIncomeLoss', ProfitLoss: 'ProfitLoss',
  ProfitLossAttributableToNoncontrollingInterests: 'NetIncomeLossAttributableToNoncontrollingInterest',
  ProfitLossAttributableToOrdinaryEquityHoldersOfParentEntityIncludingDilutiveEffects: 'NetIncomeLossAvailableToCommonStockholdersDiluted',
  ProfitLossAttributableToOrdinaryEquityHoldersOfParentEntity: 'NetIncomeLossAvailableToCommonStockholdersBasic',
  ProfitLossFromDiscontinuedOperations: 'IncomeLossFromDiscontinuedOperationsNetOfTax',
  DilutedEarningsLossPerShare: 'EarningsPerShareDiluted', BasicEarningsLossPerShare: 'EarningsPerShareBasic',
  DilutedEarningsLossPerShareFromContinuingOperations: 'IncomeLossFromContinuingOperationsPerDilutedShare',
  AdjustedWeightedAverageShares: 'WeightedAverageNumberOfDilutedSharesOutstanding', WeightedAverageShares: 'WeightedAverageNumberOfSharesOutstandingBasic',
  CashFlowsFromUsedInOperatingActivities: 'NetCashProvidedByUsedInOperatingActivities',
  PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities: 'PaymentsToAcquirePropertyPlantAndEquipment',
  AdjustmentsForDepreciationAndAmortisationExpense: 'DepreciationDepletionAndAmortization', DepreciationAndAmortisationExpense: 'DepreciationAndAmortization',
  DividendsPaidOrdinarySharesPerShare: 'CommonStockDividendsPerShareCashPaid',
  Assets: 'Assets', Liabilities: 'Liabilities', EquityAndLiabilities: 'LiabilitiesAndStockholdersEquity',
  Equity: 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest', EquityAttributableToOwnersOfParent: 'StockholdersEquity',
  CashAndCashEquivalents: 'CashAndCashEquivalentsAtCarryingValue',
  // borrowings: the total, else the parts (LongtermBorrowings is the non-current part where filers tag both: Equinox,
  // GlobalFoundries, Nomad add it and the current portion up to Borrowings)
  Borrowings: 'DebtLongtermAndShorttermCombinedAmount', NoncurrentPortionOfNoncurrentBorrowings: 'LongTermDebtNoncurrent', LongtermBorrowings: 'LongTermDebtNoncurrent',
  CurrentBorrowingsAndCurrentPortionOfNoncurrentBorrowings: 'DebtCurrent', CurrentPortionOfLongtermBorrowings: 'LongTermDebtCurrent', ShorttermBorrowings: 'ShortTermBorrowings',
  // IFRS 16 has one lease model: its lease liabilities are the operating ones of balanceAt (TradingView's debt holds them)
  LeaseLiabilities: 'OperatingLeaseLiability', NoncurrentLeaseLiabilities: 'OperatingLeaseLiabilityNoncurrent', CurrentLeaseLiabilities: 'OperatingLeaseLiabilityCurrent',
};
const FORM = { '6-K': '10-Q', '6-K/A': '10-Q/A', '20-F': '10-K', '20-F/A': '10-K/A', '40-F': '10-K', '40-F/A': '10-K/A' };

/** us-gaap facts (IFRS ones under IFRS_TAGS, only where US GAAP has no such tag) of the 20-F/40-F/6-K forms under the
 *  10-K/10-Q names, the reporting currency's units under the name 'USD' (the 10-K reader reads that unit only: the values
 *  stay in the reporting currency until inUsd), every other currency dropped (a non-dollar reporter's dollar facts are
 *  convenience translations). */
export function localFacts(cf, ccy) {
  const src = [['us-gaap', cf?.facts?.['us-gaap'] ?? {}, (t) => t], ['ifrs-full', cf?.facts?.['ifrs-full'] ?? {}, (t) => IFRS_TAGS[t]]], g = {};
  for (const [ns, facts, name] of src) for (const [t, v] of Object.entries(facts)) {
    const to = name(t);
    if (!to || g[to]) continue;
    const units = {};
    for (const [u, xs] of Object.entries(v.units ?? {})) {
      const [cur, per] = u.split('/'), money = /^[A-Z]{3}$/.test(cur);
      if (money && cur !== ccy) continue;
      const key = money ? ['USD', per].filter(Boolean).join('/') : u;
      const rows = xs.filter((x) => FORM[x.form]).map((x) => ({ ...x, form: FORM[x.form], ...(ns === 'ifrs-full' ? { element: `ifrs-full:${t}` } : {}) }));
      if (rows.length) units[key] = [...(units[key] ?? []), ...rows];
    }
    if (Object.keys(units).length) g[to] = { ...v, units };
  }
  return { ...cf, facts: { ...(cf?.facts?.dei ? { dei: cf.facts.dei } : {}), 'us-gaap': g } };
}

// ---- the 6-K results exhibits ----
// the reader's lines (foreign.js concept) -> the US GAAP name buildStatements reads
export const HTML_TAGS = { revenue: 'Revenues', cost_of_revenue: 'CostOfRevenue', gross_profit: 'GrossProfit', operating_income: 'OperatingIncomeLoss', net_income_parent: 'NetIncomeLoss',
  net_income: 'ProfitLoss', net_income_common: 'NetIncomeLossAvailableToCommonStockholdersBasic', eps_diluted: 'EarningsPerShareDiluted', shares_diluted: 'WeightedAverageNumberOfDilutedSharesOutstanding', shares_basic: 'WeightedAverageNumberOfSharesOutstandingBasic',
  ocf: 'NetCashProvidedByUsedInOperatingActivities', capex: 'PaymentsToAcquirePropertyPlantAndEquipment', da: 'DepreciationDepletionAndAmortization',
  net_income_diluted: 'NetIncomeLossAvailableToCommonStockholdersDiluted', disc_ops: 'IncomeLossFromDiscontinuedOperationsNetOfTax', eps_cont_diluted: 'IncomeLossFromContinuingOperationsPerDilutedShare' };
const accnOf = (doc) => { const m = /\/(\d{10})(\d{2})(\d{6})\//.exec(doc); return m ? `${m[1]}-${m[2]}-${m[3]}` : doc; };
const lastOfMonth = (d) => new Date(Date.parse(d) + 864e5).getUTCDate() === 1;
const monthsBack = (end, m) => { const d = new Date(`${end}T00:00:00Z`); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - m + 1); return d.toISOString().slice(0, 10); };

/** The start of a period the 6-K gives by its end and length: a fiscal-year start (`starts`) for a cumulative period, the
 *  day after another period end (`ends`) for a quarter, else by the calendar (a month end: the first of the month
 *  months-1 back; else end - the period's days + 1). The same period always gets the same start, so H1, 9M and the year
 *  de-cumulate as a 10-Q filer's do. */
export function startOf(end, months, starts = [], ends = []) {
  const want = (months * 365.25) / 12;
  const near = (cands) => cands.map((s) => [s, Math.abs(span(s, end) + 1 - want)]).filter(([, d]) => d <= 20).sort((a, b) => a[1] - b[1])[0]?.[0];
  const s = months > 3 ? near(starts) : near(ends.map((e) => addDays(e, 1)));
  return s ?? (lastOfMonth(end) ? monthsBack(end, months) : addDays(end, -Math.round(want) + 1));
}

/** The 6-K figures (merged across documents: foreign.js merge) as facts for xbrl.js inject: one extract per 6-K, each
 *  fact under its US GAAP name with the exhibit, table, row and column it was read from in `element`. EPS printed per
 *  ADS only goes in per ordinary share (/ ads). `starts`: the fiscal-year starts known from the annual XBRL. */
export function htmlExtracts(merged, { ads = null, starts = [] } = {}) {
  const yearStarts = new Set(starts);
  for (const x of merged) if (x.months === 12) yearStarts.add(addDays(x.endReported ?? x.end, 1));
  const qEnds = [...new Set(merged.filter((x) => x.months === 3).map((x) => x.endReported ?? x.end))];
  const by = new Map(), has = (c) => new Set(merged.filter((x) => x.concept === c).map((x) => `${x.months}|${x.end}`));
  const hasEps = has('eps_diluted'), hasCont = has('eps_cont_diluted'), hasParent = has('net_income_parent'), hasCapex = has('capex');
  // the common shareholders' line is the parent's net income where the 6-K prints no other
  for (const x of merged.filter((m) => m.concept === 'net_income_common' && !hasParent.has(`${m.months}|${m.end}`))) merged = [...merged, { ...x, concept: 'net_income_parent' }];
  // (POST-HOC 2026-12-01) a share count printed a thousand times off net income / diluted EPS of its period is put back
  // (Sigma Lithium's 2024 quarters read 110.8 billion shares), as foreign-shariah.js checks its count; EPS of 0.05 or more
  const of = (c, x) => merged.find((y) => y.concept === c && y.months === x.months && y.end === x.end)?.value;
  const scaleFix = (x, value = x.value) => {
    const eps = of('eps_diluted', x) ?? (ads > 0 && of('eps_diluted_ads', x) != null ? of('eps_diluted_ads', x) / ads : null);
    const ni = of('net_income_diluted', x) ?? of('net_income_common', x) ?? of('net_income_parent', x) ?? of('net_income', x);
    if (!(Math.abs(eps) >= 0.05) || !ni) return 1;
    const im = Math.abs(ni / eps), tol = 0.2 + 0.005 / Math.abs(eps), fits = (u) => Math.abs((value * u) / im - 1) <= tol;
    return fits(1) ? 1 : [1e-3, 1e3].find(fits) ?? 1;
  };
  const hasShares = { shares_diluted_ads: has('shares_diluted'), shares_basic_ads: has('shares_basic') };
  // (POST-HOC 2026-12-02) a company that prints one EPS for both ('Basic and diluted': a carmaker, a tanker owner, a photonics company) has no dilution:
  // its basic weighted count is its diluted count, for every period it prints a basic count and no diluted one (a carmaker's six
  // months and year had no diluted count, so no quarter's EPS could be worked out)
  // (only for a period whose EPS line says so: a company that prints both elsewhere keeps its own diluted count there)
  const oneEps = new Set(merged.filter((x) => x.concept === 'eps_diluted' && /basic (and|&) diluted|diluted (and|&) basic/i.test(`${x.label} ${x.heading ?? ''}`)).map((x) => `${x.months}|${x.end}`));
  if (oneEps.size) { const dil = has('shares_diluted'); merged = [...merged, ...merged.filter((x) => x.concept === 'shares_basic' && oneEps.has(`${x.months}|${x.end}`) && !dil.has(`${x.months}|${x.end}`)).map((x) => ({ ...x, concept: 'shares_diluted', label: `${x.label} (the company prints one EPS, basic and diluted)` }))]; }
  for (const x of merged) {
    let tag = HTML_TAGS[x.concept], val = x.value, note = '';
    // (POST-HOC 2026-12-02) a count printed in ADSs, x the ratio, where no count of ordinary shares is printed (a chip designer)
    if (hasShares[x.concept] && ads > 0 && !hasShares[x.concept].has(`${x.months}|${x.end}`)) { tag = HTML_TAGS[x.concept.replace('_ads', '')]; val = x.value * ads; note = ` | ${x.value} ADSs x ${ads}`; }
    if (hasShares[x.concept] && tag) { const u = scaleFix(x, val); if (u !== 1) { val *= u; note += ` | rescaled x${u} to net income / EPS`; } }
    if (x.concept === 'eps_diluted_ads' && ads > 0 && !hasEps.has(`${x.months}|${x.end}`)) { tag = 'EarningsPerShareDiluted'; val = x.value / ads; }
    if (x.concept === 'eps_cont_diluted_ads' && ads > 0 && !hasCont.has(`${x.months}|${x.end}`)) { tag = 'IncomeLossFromContinuingOperationsPerDilutedShare'; val = x.value / ads; }
    // (POST-HOC 2026-12-01) 'Capital expenditures' where the 6-K prints no purchases of PP&E for the period (Globant's
    // summary cash flow prints only that line)
    if (x.concept === 'capex_other' && !hasCapex.has(`${x.months}|${x.end}`)) tag = 'PaymentsToAcquirePropertyPlantAndEquipment';
    if (/^shares_(diluted|basic)$/.test(x.concept)) { const u = scaleFix(x); if (u !== 1) { val = x.value * u; note = ` | rescaled x${u} to net income / EPS`; } }
    if (!tag) continue;
    if (tag.startsWith('Payments') || x.concept === 'da') val = Math.abs(val); // printed as an outflow '(1,234)'
    const end = x.endReported ?? x.end, accn = accnOf(x.doc);
    const unit = /^eps/.test(x.concept) ? 'USD/shares' : /^shares/.test(x.concept) ? 'shares' : 'USD';
    const e = by.get(accn) ?? by.set(accn, { accn, form: '10-Q', filed: x.filed, fy: null, fp: null, facts: [] }).get(accn);
    e.facts.push({ tag, unit, start: startOf(end, x.months, [...yearStarts], qEnds), end, val,
      element: `6-K ${x.doc} | table ${x.table} | ${x.label} | ${x.header}${note}${x.disagree?.length ? ` | other documents print ${x.disagree.map((d) => d.value).join(', ')}` : ''}${x.arbitrated ? ` | ${x.arbitrated}` : ''}` });
  }
  return [...by.values()];
}

/** POST-HOC 2026-12-02: where documents print different figures for a quarter, arithmetic breaks the vote. A quarter's revenue
 *  or net income that the company also prints as a cumulative pair (nine months less six, six less three) must be their
 *  difference; a quarter's diluted EPS must be its net income / diluted shares to 5% (or a cent). When exactly one of the
 *  printed candidates passes and it is not the one the vote chose, it replaces it (`arbitrated` says why); otherwise
 *  nothing changes. a payments company's Q3 2026 statements read 755,700 (the nine months of 2025, a column off) against 398,049 in its
 *  press release; 1,133,575 - 735,526 = 398,049. */
export function arbitrate(merged) {
  const find = (c, m, end) => merged.find((x) => x.concept === c && x.months === m && x.end === end);
  const back = (end, m) => snap(monthsBack(end, m + 1).replace(/-01$/, '-28'));
  return merged.map((x) => {
    if (!x.disagree?.length || x.months !== 3) return x;
    let check = null, tol = 0;
    if (/^(revenue|net_income|net_income_parent|net_income_common)$/.test(x.concept)) {
      for (const m of [6, 9, 12]) { const a = find(x.concept, m, x.end), b = find(x.concept, m - 3, back(x.end, 3)); if (a && b && !a.disagree?.length && !b.disagree?.length) { check = a.value - b.value; tol = 0.5001 * (a.scale + b.scale) + 0.5001 * x.scale; break; } }
    } else if (x.concept === 'eps_diluted') {
      const ni = find('net_income_diluted', 3, x.end) ?? find('net_income_common', 3, x.end) ?? find('net_income_parent', 3, x.end), sh = find('shares_diluted', 3, x.end);
      if (ni && sh?.value > 0 && !ni.disagree?.length && !sh.disagree?.length) { check = ni.value / sh.value; tol = Math.max(0.05 * Math.abs(check), 0.006); }
    }
    if (check == null) return x;
    const ok = [x, ...x.disagree].filter((c) => Math.abs(c.value - check) <= tol);
    if (ok.length !== 1 || ok[0] === x) return x;
    const w = ok[0];
    return { ...x, ...w, disagree: [{ value: x.value, doc: x.doc, label: x.label, header: x.header, table: x.table }, ...x.disagree.filter((c) => c !== w)], arbitrated: `${x.value} (${x.doc}) set aside: ${w.value} is the ${x.concept === 'eps_diluted' ? 'net income / diluted shares' : 'difference of the cumulative periods'} (${+check.toPrecision(8)})` };
  });
}

/** The 6-K exhibits of one company, newest first, read with foreign.js extract and foreign-shariah.js balanceSheets:
 *  every 6-K of minSize bytes or more filed since `since`, until the documents hold `want` quarter or half-year ends of
 *  revenue or net income (with the year-earlier columns, about three years), at most maxFilings filings.
 *  POST-HOC 2026-12-01: and until each of the eight quarters (four half years) back from the newest one a document
 *  reports as its own (its latest period) has its own document too, or the filings reach two years and two months
 *  before that quarter: the comparative columns of other releases do not stand in for a quarter's own release (Spotify's
 *  Q4 2025 deck, the only 6-K that prints that quarter alone, was never reached after 12 ends had been collected). */
// POST-HOC 2026-12-02: maxFilings 80 -> 500. A company that files many large 6-Ks (Hong Kong announcements, buyback reports:
// a recruiting platform's 176 in three years) used its 80 on the last six months and never reached its older results releases, so its
// quarters stopped short (Q4 2025 revenue missing); the reading still stops once the quarters are covered.
export function htmlDocs(cik, sub, get, { ccy, fyeMonth = 12, since, minSize = 60e3, want = 12, maxFilings = 500 } = {}) {
  const r = sub?.filings?.recent ?? {}, docs = [], ends = new Set(), own = new Set();
  let newest = null; // { months, end } of the newest period a document reports as its own
  const covered = () => {
    if (!newest) return false;
    const n = newest.months === 6 ? 4 : 8;
    return Array.from({ length: n }, (_, k) => snap(monthsBack(newest.end, k * newest.months + 1).replace(/-01$/, '-28'))).every((e) => own.has(`${newest.months}|${e}`));
  };
  const picks = (r.form ?? []).map((f, i) => i).filter((i) => /^6-K/.test(r.form[i]) && r.filingDate[i] >= since && r.size[i] >= minSize).slice(0, maxFilings);
  for (const i of picks) {
    if (ends.size >= want && (covered() || (newest && r.filingDate[i] < addDays(newest.end, -800)))) break;
    const dir = `https://www.sec.gov/Archives/edgar/data/${+cik}/${r.accessionNumber[i].replace(/-/g, '')}/`, filed = r.filingDate[i];
    for (const it of get(`${dir}index.json`)?.directory?.item ?? []) {
      if (!/\.htm$/i.test(it.name) || /index|^R\d+\.htm$/i.test(it.name) || +it.size > 12e6) continue;
      const html = get(dir + it.name, false);
      if (!html || /standalone|parent company only/i.test(text(html.slice(0, 20000)))) continue;
      const { facts } = extract(html, { ccy: ccy ?? statedCcy(text(html.slice(0, 20000))), fyeMonth });
      const bs = balanceSheets(html);
      // (a period ending after the document was filed is a misread column)
      for (const e of Object.keys(bs)) if (e > filed) delete bs[e];
      const fs = facts.filter((f) => f.end <= filed);
      if (!fs.length && !Object.keys(bs).length) continue;
      const t = text(html);
      docs.push({ doc: dir + it.name, accession: r.accessionNumber[i], filed, facts: fs, bs, ccy: statedCcy(t.slice(0, 200000)), ads: adsRatio(t),
        epsAds: /per (ADR unit|ADS|ADR)\b/i.test(t) ? t.match(/.{0,300}per (ADR unit|ADS|ADR)\b.{0,50}/i)?.[0] ?? '' : '' });
      for (const f of fs) if ((f.months === 3 || f.months === 6) && /^(revenue|net_income)/.test(f.concept)) ends.add(`${f.months}|${snap(f.end)}`);
      const mine = fs.filter((f) => (f.months === 3 || f.months === 6) && /^(revenue|net_income)/.test(f.concept)).sort((a, b) => b.end.localeCompare(a.end) || a.months - b.months)[0];
      if (mine) { own.add(`${mine.months}|${snap(mine.end)}`); if (!newest || snap(mine.end) > newest.end) newest = { months: mine.months, end: snap(mine.end) }; }
    }
  }
  return docs;
}

/** The balance sheets the 6-Ks print, one per date: the finest unit, the latest document among equals, every check ok.
 *  { <snapped date>: { b: readBalance, doc, date } } */
export function htmlBalances(docs) {
  const out = {};
  for (const d of docs) for (const [e, bs] of Object.entries(d.bs)) {
    const b = readBalance(bs);
    if (!b || Object.values(b.checks).some((x) => x !== 'ok')) continue;
    const k = snap(e), o = out[k];
    if (!o || bs.scale < o.scale || (bs.scale === o.scale && d.filed > o.filed)) out[k] = { b, doc: d.doc, filed: d.filed, date: e, scale: bs.scale, ccy: bs.ccy };
  }
  return out;
}

/** borrowings, leases and cash from a 6-K balance sheet in place of the XBRL tags at the same dates (see the header).
 *  Where the XBRL borrowings differ from the 6-K's by over 10% at a date both give, the XBRL ones are not used at any
 *  other date either (left empty with the reason): its tags leave some borrowing out (TSMC's bonds). */
export function overlayBalances(st, bals) {
  const off = [];
  for (const h of [st.fq, st.fin]) h.ends.forEach((end, i) => {
    const x = bals[snap(end)];
    if (!x) return;
    const src = (rows) => rows.map((r) => `${x.doc} | table ${r.table} | ${r.label} | ${r.header} | ${r.raw}`);
    h.series.total_debt[i] = { value: x.b.debt, end, tag: '6-K balance sheet', how: 'the borrowing rows of its balance sheet', element: src(x.b.rows.debt).join(' ; ') || `${x.doc} (no borrowing row)`, xbrl: h.series.total_debt[i]?.value ?? null };
    h.series.leases[i] = { value: x.b.leases, end, tag: '6-K balance sheet', element: src(x.b.rows.lease).join(' ; ') || `${x.doc} (no lease row)` };
    if (x.b.cash != null) h.series.cash_sti[i] = { value: x.b.cash + (x.b.investCur ?? 0), end, tag: '6-K balance sheet', how: 'cash and cash equivalents plus current deposits and investments', element: x.doc };
    const xb = h.series.total_debt[i].xbrl;
    if (xb != null && Math.abs(xb - x.b.debt) > 0.1 * Math.max(x.b.debt, 1)) off.push(`${end}: XBRL ${xb}, 6-K ${x.b.debt}`);
  });
  if (off.length) for (const h of [st.fq, st.fin]) h.series.total_debt = h.series.total_debt.map((x) => (x?.value != null && x.tag !== '6-K balance sheet'
    ? { value: null, end: x.end, refused: `the borrowings its XBRL tags differ from the borrowing rows its 6-K balance sheets print (${off[0]}), so they are not used`, was: x.value } : x));
  return st;
}

// ---- half years ----
const HALF_FIELDS = { revenue: ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax'], gross_profit: ['GrossProfit'], operating_income: ['OperatingIncomeLoss'],
  net_income: ['NetIncomeLoss', 'ProfitLoss'], cfo: ['NetCashProvidedByUsedInOperatingActivities'], capex: ['PaymentsToAcquirePropertyPlantAndEquipment'], eps: ['EarningsPerShareDiluted'],
  diluted_shares: ['WeightedAverageNumberOfDilutedSharesOutstanding'] };
/** Half years from the facts (`cf` in localFacts' shape, 6-K figures injected): H1 = a filed six-month period starting a
 *  fiscal year, H2 = the year less H1 (flagged derived; EPS: net income / diluted shares, never subtracted; shares
 *  day-weighted). { labels: ['H1 2026'], ends, series: { field: [cell] } } in the reporting currency. */
export function halfYears(cf) {
  const per = {};
  for (const [f, tags] of Object.entries(HALF_FIELDS)) {
    const unit = f === 'eps' ? 'USD/shares' : f === 'diluted_shares' ? 'shares' : 'USD';
    for (const tag of tags) {
      const m = periodsOfTag(rowsOf(cf, tag, unit), tag, new Set(), f === 'diluted_shares');
      const ys = [...m.values()].filter((x) => x.start && span(x.start, x.end) >= 350 && span(x.start, x.end) <= 380 && x.value != null);
      for (const h1 of m.values()) {
        if (!(span(h1.start, h1.end) >= 170 && span(h1.start, h1.end) <= 190) || h1.value == null) continue;
        (per[f] ??= new Map()).has(h1.end) || per[f].set(h1.end, h1);
        const y = ys.find((x) => x.start === h1.start);
        if (!y || f === 'eps' || per[f].has(y.end)) continue;
        const d1 = span(h1.start, h1.end) + 1, d2 = span(h1.end, y.end);
        per[f].set(y.end, { value: f === 'diluted_shares' ? (y.value * (d1 + d2) - h1.value * d1) / d2 : y.value - h1.value, tag, start: addDays(h1.end, 1), end: y.end, derived: 'FY - H1', from: [{ value: y.value, accn: y.accn ?? null }, { value: h1.value, accn: h1.accn ?? null }] });
      }
      if (per[f]?.size) break;
    }
  }
  const ends = [...new Set(Object.values(per).flatMap((m) => [...m.keys()]))].sort();
  const series = Object.fromEntries(Object.keys(HALF_FIELDS).map((f) => [f, ends.map((e) => per[f]?.get(e) ?? { value: null })]));
  series.fcf = ends.map((e, i) => (series.cfo[i].value != null && series.capex[i].value != null ? { value: series.cfo[i].value - series.capex[i].value, end: e, derived: 'cfo - capex' } : { value: null }));
  series.eps = series.eps.map((x, i) => (x.value != null ? x : series.net_income[i].value != null && series.diluted_shares[i].value > 0 ? { value: series.net_income[i].value / series.diluted_shares[i].value, end: ends[i], derived: 'net_income / diluted_shares' } : x));
  const half = (e) => { const s = series.revenue[ends.indexOf(e)]?.start ?? Object.values(per).map((m) => m.get(e)?.start).find(Boolean); return s && ends.includes(e) && Object.values(per).some((m) => m.get(e)?.derived) ? 'H2' : 'H1'; };
  return { labels: ends.map((e) => `${half(e)} ${addDays(e, -10).slice(0, 4)}`), ends, series };
}

// ---- dollars ----
const PER_SHARE = new Set(['eps', 'eps_continuing', 'dps']), SHARES = new Set(['diluted_shares', 'shares_outstanding']);
// the balance sheet's items (statements.js INSTANTS and balanceAt): the closing rate; every other money field is a flow
const BALANCE = new Set(['total_debt', 'leases', 'cash_sti', 'total_equity', 'total_assets', 'total_liabilities', 'liabilities_and_equity', 'mezzanine']);
/** One history ({ ends, series }) in US dollars on the US-listed security, as IAS 21.39-40 translates statements
 *  (POST-HOC 2026-12-01; it was every figure at the closing rate of its period's last day): flows and per-share figures
 *  at FRED H.10's average daily rate over the period (fx.avg, its start to its end; a cell without a start: `months`
 *  back from its end), balance-sheet items at the closing rate of their date (fx.close); per-share figures x ads, share
 *  counts / ads; the reporting currency's value kept in `local`, the rate in `usdPer` and which one in `rate`. A period
 *  without a rate keeps no dollar value (`missing` says why). */
export function inUsd(h, { ccy, fx, ads = 1, months = 3 }) {
  const series = {};
  for (const [f, cells] of Object.entries(h.series)) series[f] = cells.map((x, i) => {
    if (!x || x.value == null) return x;
    if (SHARES.has(f)) return { ...x, value: x.value / ads, local: x.value };
    const end = x.end ?? h.ends[i], bs = BALANCE.has(f), start = bs ? null : x.start ?? monthsBack(end, months);
    const rate = ccy === 'USD' ? 1 : bs ? fx.close(ccy, end) : fx.avg(ccy, start, end);
    if (rate == null) return { value: null, missing: bs ? `no ${ccy} rate on FRED within 7 days before ${end}` : `no ${ccy} average rate on FRED for ${start} to ${end}`, local: x.value, end };
    const k = PER_SHARE.has(f) ? rate * ads : rate;
    return { ...x, value: x.value * k, local: x.value, ...(ccy === 'USD' ? {} : { usdPer: rate, rate: bs ? 'closing' : 'average' }), ...(x.unrounded != null ? { unrounded: x.unrounded * k } : {}) };
  });
  return { ...h, series };
}

// ---- checks ----
/** The 6-K's printed years against the 20-F/40-F (revenue; net income only noted), and the four printed quarters of each
 *  year against the year: { checks, refuse } (refuse: the reason, or null). `st` in the reporting currency. */
export function checkForeign(st, merged) {
  const checks = [], refuse = [];
  const yearCell = (end) => { const i = st.fin.ends.findIndex((e) => Math.abs(span(e, end)) < 8); return i < 0 ? null : { i, rev: st.fin.series.revenue[i], ni: st.fin.series.net_income[i] }; };
  for (const x of merged.filter((m) => m.months === 12 && (m.concept === 'revenue' || m.concept === 'net_income_parent'))) {
    const y = yearCell(x.endReported ?? x.end), cell = x.concept === 'revenue' ? y?.rev : y?.ni;
    if (!cell || cell.value == null || /^6-K /.test(cell.element ?? '')) continue; // (no 20-F figure to check it against)
    if (x.value === 0 && cell.value === 0) { checks.push({ check: `6-K vs annual report, ${x.concept === 'revenue' ? 'revenue' : 'net income'}`, end: cell.end, sixK: 0, annual: 0, ok: true, doc: x.doc }); continue; } // (POST-HOC 2026-12-02: no revenue in either, a biotech's 0 / 0 was refused as NaN)
    const r = x.value / cell.value, ok = Math.abs(r - 1) <= 0.02;
    checks.push({ check: `6-K vs annual report, ${x.concept === 'revenue' ? 'revenue' : 'net income'}`, end: cell.end, sixK: x.value, annual: cell.value, ok, doc: x.doc });
    if (!ok && x.concept === 'revenue') refuse.push(`the revenue of the year to ${cell.end} printed in a 6-K (${x.value}, ${x.doc}) is ${r.toFixed(4)} times the annual report's (${cell.value})`);
  }
  const q = st.fq;
  st.fin.ends.forEach((end, i) => {
    const year = st.fin.series.revenue[i];
    if (year?.value == null || !year.start) return;
    const qs = q.ends.map((e, j) => [e, q.series.revenue[j]]).filter(([e, c]) => c?.value != null && !c.derived && c.start >= year.start && e <= end && span(e, end) < 360);
    if (qs.length !== 4) return;
    const sum = qs.reduce((a, [, c]) => a + c.value, 0), ok = Math.abs(sum / year.value - 1) <= 0.01;
    checks.push({ check: 'four printed quarters vs the year, revenue', end, quarters: sum, year: year.value, ok });
    if (!ok) refuse.push(`the four quarters of revenue printed for the year to ${end} add up to ${sum}, the year to ${year.value}`);
  });
  return { checks, refuse: refuse.length ? refuse.join('; ') : null };
}

/** Why the quarters cannot go on the site, or null: the four latest consecutive quarters, the newest within 200 days of
 *  `today`, each with net income and diluted EPS, and revenue unless the company has none */
export function siteGap(fq, fin, today) {
  const n = fq.labels.map((l) => { const m = /^Q([1-4]) (\d{4})$/.exec(l); return m ? +m[2] * 4 + +m[1] : null; });
  let i = n.length - 1;
  const v = (f, j) => fq.series[f]?.[j]?.value;
  while (i >= 0 && v('revenue', i) == null && v('net_income', i) == null) i--;
  if (i < 0) return 'no quarter with revenue or net income';
  if (span(fq.ends[i], today) > 200) return `the latest quarter with results ended ${fq.ends[i]}, over 200 days ago`;
  if (i < 3 || n[i] - n[i - 3] !== 3) return `no four consecutive quarters up to ${fq.labels[i]}`;
  const hasRevenue = fin.series.revenue.some((x) => x?.value > 0);
  const gaps = [i - 3, i - 2, i - 1, i].flatMap((j) => ['net_income', 'eps', ...(hasRevenue ? ['revenue'] : [])].filter((f) => v(f, j) == null).map((f) => `${f} ${fq.labels[j]}`));
  return gaps.length ? `empty in the last four quarters: ${gaps.join(', ')}` : null;
}

/** POST-HOC 2026-12-02 (the site reads half years now: scripts/site/shadow.js halfTtm): why a half-year reporter's halves
 *  cannot go on the site, or null. The two latest half years consecutive, the newer ending within 300 days of `today` (a
 *  second half is reported three months or more after the year ends), each with net income and diluted EPS, and revenue
 *  unless the company has none; and the shares their EPS implies (net income / EPS) within 25% of each other, so no share
 *  split or consolidation falls between the two halves that are added up. */
export function halfGap(fh, fin, today) {
  const n = fh.labels.map((l) => { const m = /^H([12]) (\d{4})$/.exec(l); return m ? +m[2] * 2 + +m[1] : null; });
  const v = (f, j) => fh.series[f]?.[j]?.value;
  let i = n.length - 1;
  while (i >= 0 && v('revenue', i) == null && v('net_income', i) == null) i--;
  if (i < 0) return 'no half year with revenue or net income';
  if (span(fh.ends[i], today) > 300) return `the latest half year with results ended ${fh.ends[i]}, over 300 days ago`;
  if (i < 1 || n[i] - n[i - 1] !== 1) return `no two consecutive half years up to ${fh.labels[i]}`;
  const hasRevenue = fin.series.revenue.some((x) => x?.value > 0);
  const gaps = [i - 1, i].flatMap((j) => ['net_income', 'eps', ...(hasRevenue ? ['revenue'] : [])].filter((f) => v(f, j) == null).map((f) => `${f} ${fh.labels[j]}`));
  if (gaps.length) return `empty in the last two half years: ${gaps.join(', ')}`;
  const sh = [i - 1, i].map((j) => (Math.abs(v('eps', j)) > 0 ? Math.abs(v('net_income', j) / v('eps', j)) : null));
  if (sh.some((x) => !(x > 0)) || Math.max(...sh) / Math.min(...sh) > 1.25) return `the share counts the two half years' EPS imply differ (${sh.map((x) => (x ? Math.round(x) : 'none')).join(' and ')}): a split or a consolidation between them, or a misread`;
  return null;
}

/** Shares per ADS from the diluted EPS a 6-K prints both per share and per ADS in its own currency (Chinese ADRs:
 *  'RMB3.24 per share, RMB25.94 per ADS'): the whole number every such pair of a period with EPS of 0.1 or more gives,
 *  within 1%; null when none, or when two disagree. */
export function epsPairRatio(merged) {
  const ks = merged.filter((x) => x.concept === 'eps_diluted_ads').map((a) => {
    const e = merged.find((x) => x.concept === 'eps_diluted' && x.months === a.months && x.end === a.end);
    if (!e || Math.abs(e.value) < 0.1) return null;
    const r = a.value / e.value, k = Math.round(r);
    return k >= 1 && Math.abs(r / k - 1) <= 0.01 ? k : NaN;
  }).filter((k) => k !== null);
  return ks.length && ks.every((k) => k === ks[0]) ? ks[0] : null;
}

/** The EPS checks of a 6-K reader's statements (`st` in the reporting currency; `merged`: the 6-K figures).
 *  A 6-K's EPS must be its net income / diluted shares to 5% (a cent's rounding): a per-share figure read as per ADS, or
 *  a nine months' read as a quarter, is refused (Silicon Motion's 4Q 2025 per-ADS row). The net income is the diluted
 *  numerator where the 6-K prints one for the period (statements.js derive: NetIncomeLossAvailableToCommonStockholdersDiluted
 *  first), so Spotify's Q3 2025 3.28 = 702 / 213.8M passes (POST-HOC 2026-12-01; it was refused against 899 / 213.8M).
 *  POST-HOC 2026-12-01: a company that prints a diluted numerator (net income less the fair-value gains on dilutive notes)
 *  gets no EPS derived as net income / diluted shares for a period whose numerator it did not print itself (Spotify's
 *  Q4 2025 came out 5.52 where it printed 4.43): left empty with the reason. */
// POST-HOC 2026-12-02 (second round: 13 companies lost a printed quarter's EPS to the 5% check; a search company prints 0.54 a share
// and 4.35 an ADS for Q3 2026 against net income / diluted shares of 0.509, because its EPS numerator is adjusted for its
// subsidiaries' dilutive securities, which its 20-F tags (FY2025: 4,043M against net income of 5,589M) and its 6-K does
// not print). A printed EPS off net income / diluted shares by more than 5% now stands when (1) a second print confirms the
// reading: the same document prints it per ADS too and per ADS = ratio x per share to the cent, or another 6-K prints the
// same figure for the quarter; (2) the gap is not one a misread makes: same sign, the printed figure 0.6 to 1.6 times net
// income / diluted shares (or within 0.05 of it), not within 10% of the ADS ratio (or its inverse) times it, and not the
// cumulative EPS of a longer period ending the same day. Kept: `numerator` says why; `unrounded` is dropped (it is not the
// company's numerator), so the site reads the printed figure. Anything else stays refused as before.
export function epsCorroborated(x, u, merged, ads = 1) {
  const e = snap(x.end), k = ads > 0 ? ads : 1, near = (a, b) => Math.abs(a - b) <= 0.0051;
  const share = merged.find((y) => y.concept === 'eps_diluted' && y.months === 3 && y.end === e);
  const adsRow = merged.find((y) => y.concept === 'eps_diluted_ads' && y.months === 3 && y.end === e);
  const m = share ?? (adsRow ? { ...adsRow, value: adsRow.value / k } : null);
  if (!m || !near(m.value, x.value)) return null;
  const r = x.value / u;
  if (!(x.value === 0 || Math.sign(x.value) === Math.sign(u))) return null;
  if (!((r >= 0.6 && r <= 1.6) || Math.abs(x.value - u) <= 0.05)) return null;
  if (k !== 1 && [k, 1 / k].some((f) => Math.abs(r / f - 1) <= 0.1)) return null;
  if (merged.some((y) => /^eps_diluted/.test(y.concept) && y.months > 3 && y.end === e && near(y.concept === 'eps_diluted_ads' ? y.value / k : y.value, x.value))) return null;
  if (share && adsRow && k !== 1 && share.doc === adsRow.doc && Math.abs(adsRow.value - k * share.value) <= 0.0051 * (k + 1)) return `printed per share (${share.value}) and per ADS (${adsRow.value} = ${k} x) in the same document`;
  if (m.agree >= 1) return `printed alike in ${m.agree + 1} documents`;
  return null;
}
export function epsChecks(st, merged, ads = 1) {
  const numerator = merged.some((x) => x.concept === 'net_income_diluted');
  for (const h of [st.fq, st.fin]) h.series.eps = h.series.eps.map((x, i) => {
    if (x?.value != null && x.unrounded != null && /^6-K /.test(x.element ?? '') && Math.abs(x.value - x.unrounded) > Math.max(0.05 * Math.abs(x.unrounded), 0.006)) {
      const ok = h === st.fq ? epsCorroborated(x, x.unrounded, merged, ads) : null;
      if (ok) { const { unrounded, ...rest } = x; return { ...rest, numerator: `the printed diluted EPS is kept although net income / diluted shares is ${unrounded.toFixed(4)}: ${ok}; the company's EPS numerator is not its net income here (an adjustment its 6-K does not print)` }; }
      return { value: null, end: x.end, start: x.start, refused: `the diluted EPS read from the 6-K (${x.value}, ${x.element}) is not its net income / diluted shares (${x.unrounded.toFixed(4)})`, was: x.value };
    }
    const nic = h.series.net_income_common?.[i];
    if (numerator && x?.value != null && x.derived && !(nic?.tag === 'NetIncomeLossAvailableToCommonStockholdersDiluted' && !nic.derived))
      return { value: null, end: x.end, start: x.start, refused: `no diluted EPS printed for the period, and the company prints a diluted numerator (net income adjusted for dilutive instruments) that it did not print for this period: net income / diluted shares (${x.value.toFixed(4)}) would overstate it`, was: x.value };
    return x;
  });
  return st;
}

// ---- one company ----
const hasQuarterly6K = (cf, minEnd) => Object.values(cf?.facts?.['us-gaap'] ?? {}).some((t) => Object.values(t.units ?? {}).some((xs) => xs.some((x) => x.form === '10-Q' && x.start && x.end >= minEnd && span(x.start, x.end) >= 80 && span(x.start, x.end) <= 100)));

/** One foreign filer: { freq: 'quarterly' | 'half-year' | null, reason, s } (s: the file, null when refused). ctx: get
 *  (SEC getter, FRED too), fx (foreign-shariah.js fxRates), today. */
export function foreignStatements(cik, sub, cf, { get, fx, today = new Date().toISOString().slice(0, 10) }) {
  const fye = +String(sub?.fiscalYearEnd ?? '1231').slice(0, 2) || 12, sic = sub?.sic ?? null;
  const base = { cik, name: sub?.name ?? cf?.entityName ?? null, sic, kind: kindOf(sic) };
  const none = (reason, more = {}) => ({ freq: null, reason, s: null, ...more });
  let ccy = reportingCcy(cf);
  let local = cf ? localFacts(cf, ccy) : { facts: { 'us-gaap': {} } };
  const minEnd = addDays(today, -200), xbrlQ = cf && hasQuarterly6K(local, minEnd);
  let docs = [], merged = [], bals = {};
  const where = new Map(); // a 6-K figure's exhibit, table, row and column, for the derived values' inputs
  if (!xbrlQ) {
    docs = htmlDocs(cik, sub, get, { ccy, fyeMonth: fye, since: addDays(today, -3 * 365 - 90) });
    ccy ??= docs.map((d) => Object.values(d.bs).map((b) => b.ccy).find(Boolean) ?? d.ccy).find(Boolean) ?? null;
    if (!cf) local = localFacts({ facts: {} }, ccy);
  }
  if (!ccy) return none('reporting currency not found (no annual XBRL, no currency stated in the 6-K statements)');
  if (ccy !== 'USD' && !H10[ccy]) return none(`reports in ${ccy}, which FRED's H.10 does not quote`);
  let ads = { k: null, src: 'unknown' };
  if (docs.length) {
    merged = arbitrate(merge(docs));
    // the ADS ratio: the 20-F cover, the 6-K text, the EPS printed per share and per ADS, the 8-A12B (adsFor)
    const epsTxt = docs.map((d) => d.epsAds).find(Boolean) ?? '';
    const e = merged.filter((x) => x.concept === 'eps_diluted' && x.months === 3).sort((a, b) => b.end.localeCompare(a.end))[0];
    const eEnd = e?.endReported ?? e?.end, byEps = e && epsTxt ? epsAdsRatio(epsTxt, e.value, ccy === 'USD' ? 1 : fx.avg(ccy, monthsBack(eEnd, 3), eEnd)) : null; // (the quarter's average, as foreign-shariah.js)
    ads = adsFor(cik, sub, get, today)([[docs.map((d) => d.ads).find(Boolean) ?? null, '6-K text'], [byEps, 'EPS per share and per ADS', !!epsTxt], [epsPairRatio(merged), 'diluted EPS printed per share and per ADS in the reporting currency', merged.some((x) => x.concept === 'eps_diluted_ads')]]);
    const starts = [...new Set(rowsOf(local, 'Revenues').concat(rowsOf(local, 'NetIncomeLoss'), rowsOf(local, 'ProfitLoss')).filter((x) => /^10-K/.test(x.form) && x.start).flatMap((x) => [x.start, addDays(x.end, 1)]))];
    // a company whose minority shareholders take a share of the profit (its latest annual report): the 6-K's group net
    // income is not its net income where the 6-K prints no figure for the parent's shareholders (Canadian Solar)
    const last = (t) => rowsOf(local, t).filter((x) => /^10-K/.test(x.form) && x.start).sort((a, b) => a.end.localeCompare(b.end)).at(-1);
    const nci = last('NetIncomeLossAttributableToNoncontrollingInterest'), pl = last('ProfitLoss');
    if (nci && pl && nci.end === pl.end && Math.abs(nci.val) > 0.01 * Math.abs(pl.val))
      merged = merged.filter((x) => x.concept !== 'net_income' || merged.some((y) => y.concept === 'net_income_parent' && y.months === x.months && y.end === x.end));
    const ex = htmlExtracts(merged, { ads: ads.k, starts });
    for (const e of ex) for (const f of e.facts) where.set(`${e.accn}|${f.tag}|${f.start}|${f.end}`, f.element);
    local = inject(local, ex, () => false).cf;
    bals = htmlBalances(docs);
  } else ads = adsFor(cik, sub, get, today)();
  if (!ads.k) return none('the US-listed security is an ADS whose ratio to the ordinary shares is not stated in the 20-F cover, the 6-Ks or the 8-A12B');
  const st = epsChecks(overlayBalances(buildStatements(local, { sic }), bals), merged, ads.k);
  // the inputs of a derived value (Q3 = 9M - H1) keep the exhibit and line they were read from too, and every figure
  // its own form's name again (6-K, 20-F / 40-F: the site names the latest filing read)
  const annualForm = annualOf(sub)?.form ?? '20-F', own = (x) => { if (x && typeof x === 'object' && x.form) x.form = /^10-Q/.test(x.form) ? x.form.replace('10-Q', '6-K') : x.form.replace('10-K', annualForm); };
  for (const h of [st.fq, st.fin]) for (const cells of Object.values(h.series)) for (const c of cells) {
    own(c);
    for (const p of Array.isArray(c?.from) ? c.from : []) {
      own(p);
      if (p && typeof p === 'object' && !p.element && where.has(`${p.accn}|${p.tag}|${p.start}|${p.end}`)) p.element = where.get(`${p.accn}|${p.tag}|${p.start}|${p.end}`);
    }
  }
  const { checks, refuse } = checkForeign(st, merged);
  const fxSrc = ccy === 'USD' ? null : `FRED ${H10[ccy]} (H.10 noon rates): flows and per-share figures at the average daily rate of their period, the balance sheet at the rate of its date (IAS 21.39-40)`;
  const foreign = { ccy, ads: ads.k, adsSource: ads.src, fx: fxSrc, path: xbrlQ ? '6-K XBRL' : docs.length ? '6-K HTML' : 'annual XBRL only', docs: docs.length, checks };
  if (refuse) return none(refuse, { foreign });
  const fh = halfYears(local), recent = (h) => h.ends.some((e, i) => e >= minEnd && (h.series.revenue[i]?.value != null || h.series.net_income[i]?.value != null));
  const freq = recent(st.fq) ? 'quarterly' : recent(fh) ? 'half-year' : null;
  const s = { ...st, ...base, fq: inUsd(st.fq, { ccy, fx, ads: ads.k, months: 3 }), fin: inUsd(st.fin, { ccy, fx, ads: ads.k, months: 12 }),
    ...(freq === 'half-year' ? { fh: inUsd(fh, { ccy, fx, ads: ads.k, months: 6 }) } : {}), foreign: { ...foreign, freq } };
  if (!freq) return { freq, reason: `no quarter or half year with results ending after ${minEnd} in its 6-K filings`, s };
  return { freq, reason: freq === 'quarterly' ? siteGap(s.fq, s.fin, today) : halfGap(s.fh, s.fin, today), s };
}

/** The hand-read figures (test/fixtures/sec-foreign/golden-statements.json) against one company's output, each in the
 *  reporting currency: [{ field, period, want, got, ok }] (ok: within half a unit of the printed figure) */
export function checkGolden(s, g) {
  return g.values.map((v) => {
    const h = v.period.startsWith('FY') ? s.fin : s.fq, i = h.ends.findIndex((e) => Math.abs(span(e, v.end)) < 8);
    const c = i < 0 ? null : h.series[v.field][i], got = c?.local ?? null;
    const tol = v.field === 'eps' ? 0.0051 : 0.5001 * (v.unit ?? 1);
    return { field: v.field, period: v.period, want: v.value, got, ok: got != null && Math.abs(got - v.value) <= tol, where: v.where };
  }).concat(g.ads ? [{ field: 'ads', want: g.ads, got: s.foreign?.ads ?? null, ok: s.foreign?.ads === g.ads }] : []);
}

// ---- the run ----
function fredGetter() {
  const memo = new Map();
  return (url) => {
    if (!memo.has(url)) memo.set(url, execFileSync('curl', ['-s', '--fail', '--max-time', '60', url], { maxBuffer: 1 << 26 }).toString()); // no contact header: it is SEC's
    return memo.get(url);
  };
}

function main() {
  const [out, cache] = process.argv.slice(2);
  if (!out) { console.error('usage: node scripts/sec/foreign-statements.js <out dir of load-statements.js> [cache dir]'); process.exit(1); }
  const cacheDir = cache ?? `${out}/../cache`, others = [`${cacheDir}/../../secforeign/cache`, `${cacheDir}/../../secarchive`].filter(existsSync);
  const sec = secGet(cacheDir, others), fred = fredGetter();
  const get = (url, json = true) => (new URL(url).hostname === 'fred.stlouisfed.org' ? fred(url) : sec(url, json));
  const fx = fxRates(get), today = new Date().toISOString().slice(0, 10), at = new Date().toISOString();
  const index = JSON.parse(readFileSync(`${out}/index.json`, 'utf8'));
  for (const d of ['stocks', 'foreign']) mkdirSync(`${out}/${d}`, { recursive: true });
  const one = (cik) => {
    const sub = sec(`https://data.sec.gov/submissions/CIK${cik}.json`);
    const cf = sec(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`);
    return foreignStatements(cik, sub, cf, { get, fx, today });
  };
  const summary = {}, syms = Object.entries(index).filter(([, r]) => r.type === 'foreign');
  for (const [k, [sym, row]] of syms.entries()) {
    let r;
    try { r = one(row.cik); } catch (e) { if (/SEC (refused|did not answer)|FRED series/.test(e.message)) throw e; r = { freq: null, reason: `reader error: ${e.message}`, s: null }; }
    const file = sym.replace(/[^A-Za-z0-9._-]/g, '_') + '.json';
    writeFileSync(`${out}/foreign/${file}`, JSON.stringify({ sym, at, freq: r.freq, reason: r.reason, ...(r.foreign ? { foreign: r.foreign } : {}), ...(r.s ?? {}) }));
    const site = (r.freq === 'quarterly' || r.freq === 'half-year') && !r.reason; // (POST-HOC 2026-12-02: half years too)
    if (site) writeFileSync(`${out}/stocks/${file}`, JSON.stringify({ sym, at, ...r.s }));
    else rmSync(`${out}/stocks/${file}`, { force: true }); // (one that passed last time and does not now)
    summary[sym] = { cik: row.cik, name: row.name, freq: r.freq, site, ...(r.reason ? { reason: r.reason } : {}), ...(r.s?.foreign ? { ccy: r.s.foreign.ccy, ads: r.s.foreign.ads, path: r.s.foreign.path } : {}) };
    process.stderr.write(`\r${k + 1}/${syms.length} ${sym}        `);
  }
  writeFileSync(`${out}/foreign.json`, JSON.stringify(summary, null, 1));
  const gFile = new URL('../../test/fixtures/sec-foreign/golden-statements.json', import.meta.url);
  const golden = existsSync(gFile) ? JSON.parse(readFileSync(gFile, 'utf8')).companies : {}, gOut = {};
  for (const [t, g] of Object.entries(golden)) { const r = one(g.cik); gOut[t] = r.s ? checkGolden(r.s, g) : [{ ok: false, why: r.reason }]; }
  writeFileSync(`${out}/golden-foreign.json`, JSON.stringify(gOut, null, 1));
  const n = (f) => Object.values(summary).filter(f).length;
  console.error(`\n${syms.length} foreign filers: on the site (quarterly, every check passed) ${n((x) => x.site)}, quarterly not on the site ${n((x) => x.freq === 'quarterly' && !x.site)}, half-year ${n((x) => x.freq === 'half-year')}, none ${n((x) => !x.freq)}`);
  console.error(`golden: ${Object.entries(gOut).map(([t, rs]) => `${t} ${rs.filter((x) => x.ok).length}/${rs.length}`).join(', ')}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
