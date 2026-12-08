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
//                  (POST-HOC 2026-12-06, the owner left it to us: they ARE capex at a streaming or royalty company; foreign.js
//                  'capex_stream' -> PaymentsToAcquireRoyaltyInterestsInMiningProperties, rule and evidence in statements.js.)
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
//
// POST-HOC 2026-12-02, third round, after the run that put 42 of the 105 on the site (each with its test in
// test/sec-foreign-round3.test.js, built from the filings' quoted rows; the golden fixture gained Petrobras and Barrick):
//   16 Q4 EPS      (q4Checks, groupAsParent) the counts a company prints for the year must be consistent (the fourth quarter's
//                  count from the nine months and from the three quarters within 2%); where its EPS numerator is not its net
//                  income (the year's EPS x diluted count off net income to common), Q4 EPS = the year's printed EPS less the
//                  nine months', only on a count steady within 1% over the year; a quarter of loss takes its basic count; a
//                  company with no minority shareholders has its 6-K group line as its net income. Otherwise empty, with why.
//   17 revenue     (statementRevenueElement, useStatementRevenue) the annual report's own income-statement revenue line (its
//                  SEC viewer page) wins over another revenue element tagged for the same year that differs by over 2%.
//   18 restated    (checkForeign) a 6-K year equal to an earlier annual report's figure, or quarters of a year that a later
//                  annual report re-presented, are a restatement: the latest annual report wins, with the note; a fourth quarter
//                  across two bases, or quarters on more than one basis, are left empty with the reason.
//   19 units       (anchorUnits) a statement that states no unit takes the factor at which its figures equal other 6-Ks'.
//   20 later years (represented) a later year's report that re-presents two or more periods of a line: the latest print wins.
//   21 documents   (htmlDocs) a prospectus, a business acquisition report, and a document whose unit phrases name the other of
//                  reais and dollars are not read; a twelve-month column not ending at the fiscal year's end is no year.
//   22 IFRS fill   (localFacts) an IFRS element fills the periods its company's old US GAAP tag of the same name does not hold.
//   23 EPS checks  (epsCorroborated) a fourth quarter printed once is confirmed by the year less the nine months, to the cent; a
//                  near-zero diluted EPS of the other sign printed alike twice stands. A share count is also put back from
//                  millions by net income / EPS.
//   24 tables      (foreign.js, inline POST-HOC notes) the currency and unit of a document read from the document itself
//                  ('in millions of reais', an except clause's unit, a title not taken from the previous table's last row),
//                  dots as thousands separators, headers of one duration over shifted columns, figures a column off a 'Notes'
//                  header mapped in order, quarter summaries, spans ('Q1-Q3\'25', 'Jan 1 - Jun, 30', 'from ... through'),
//                  month-only columns, statements cut in two tables, pro forma and parent-company columns, corrected columns of a
//                  correction of errors, counts by Basic / Diluted column and by share-class total, more row names.
//
// POST-HOC 2026-12-02, fourth round, after an independent check of the third round's run against the filings (scratchpad
// f4-verify.md; each with its test in test/sec-foreign-round4.test.js, built from the filings' quoted lines; GRAB, DLO and ONON
// added to the golden fixture):
//   25 costs       (htmlExtracts) a cost printed in brackets, 'Cost of revenue (509)', is an expense of 509: gross profit is revenue
//                  less it (a ride-hailing company's gross margin read 155.6% for 44.4%).
//   26 IFRS first  (localFacts) where an IFRS element and a stray US GAAP tag of the same line hold the same period, the IFRS one wins
//                  (not revenue, item 22): the same company's 2022 us-gaap CostOfRevenue 68 beside its ifrs CostOfSales 1,356.
//   27 balance     (foreign-shariah.js balanceSheets) a statement continued in a second table, a section heading in the header rows,
//                  figures a column off a 'Notes' header, 'Financial liabilities' that the document's own note breaks into
//                  borrowings, totals printed without 'Total'; the statements' cash is cash and CURRENT investments, not a row
//                  of prepayments and other assets (readBalance `sti`).
//   28 capex       purchases or additions of intangible assets are capex beside PP&E ('Purchase of intangible assets',
//                  'Additions of intangible assets'; PurchaseOfIntangibleAssetsClassifiedAsInvestingActivities), as capitalised
//                  software is for a US filer (statements.js buildStatements `intangibles`).
//   29 two classes (twoClass) a company that prints its net income and weighted shares per share class ('Class A | Class B'
//                  columns) has its share count in the listed class's equivalents: Class B's count / k, k the ratio of the two
//                  classes' earnings per share from those printed figures, a whole number within 2% (a shoe maker: Class B
//                  earns a tenth of Class A; FY2025 203.7 / (298.78 + 350.79 / 10) = 0.610 against its printed 0.61; its
//                  annual EPS was refused on Class A's count alone).
//   30 lines       'Operating result', 'Cash inflow from operating activities', D&A printed only as its parts in the cash
//                  flow ('Amortization of intangible assets' + 'Depreciation ... of property, plant and equipment and
//                  right-of-use assets'), counts headed 'Weighted number of outstanding shares' (foreign.js).
//   31 currency    a company that changed its presentation currency: a 6-K whose unit phrases name another currency than the
//                  reporting one (Canadian dollars beside US dollars, as reais beside dollars in item 21) is not read, and an
//                  annual report whose statement header names another currency than the XBRL unit of some of its figures
//                  ('CAD ($)' over a net loss tagged in both CAD and USD) has its figures in the reporting currency left out,
//                  with the reason in `foreign.notes`. No year is converted: a pre-change year is left out, never mixed (a
//                  lithium miner's Q4 2024 net income: -51,396 - -42,854 = -8,542 thousand USD, not CAD -69,981 less USD 9M).
//   32 PBR, VALE   ifrs-full:BasicAndDilutedEarningsLossPerShare is the diluted EPS (EarningsPerShareBasicAndDiluted); ifrs-full:
//                  WeightedAverageShares is also the diluted count of a company that tags no adjusted (diluted) count and whose
//                  basic and diluted EPS are equal wherever both are tagged (no dilution, IAS 33).
//   33 older     (POST-HOC 2026-12-02, after Job B; htmlDocs, verifyExtra, test/sec-loader-1202b.test.js) the four quarters'
//                releases before the eight are read as `extra` documents that only fill, each verified against a newer release
//                (see verifyExtra's note).
//
// POST-HOC 2026-12-06, fifth round, the release formats that kept companies off (each with its test in test/sec-foreign-round5.test.js,
// built from the filings' quoted lines; the run that put 58 of the 106 on the site, out-6, is the before):
//   34 periods     (fiscalYearsOnly) no period that ends off the fiscal quarters' months: an investee's three months to 28 February,
//                  'recorded one month in arrears' in a uranium miner's note, made a second first quarter of 2026.
//   35 balance     (foreign.js extract) a balance sheet or statement of financial position gives no flows: a Brazilian telecom's
//                  equity line 'Profit for the period 597,622' was its first quarter's net income (797,622 in its statement of income).
//   36 counts      a weighted count in a table whose only EPS line is the diluted one is the diluted count ('Weighted average number
//                  of shares issued (thousands)', the same telecom's EPS note); a month-only column ('September 2025') beside the
//                  quarter ending that month ('3Q25') is the year to date, there and in the rest of the document.
//   37 EPS lines   'Ordinary shares –diluted ($)' under an EPS heading is the diluted EPS, not a count (a bitcoin miner); one line
//                  'Net (loss)/income and total comprehensive (loss)/income' is the net income; EPS 'Per ordinary share (cents)' is
//                  read in the currency (an oil major's 29.89 cents = 0.2989).
//   38 headers     'Third quarter 2026', 'Nine months 2026' (an oil major's group income statement); a text layer's dot leaders and
//                  the note numbers after them, a lone '$' between its figures, 'USD millions' before its dates and 'Whereof
//                  attributable to:' (a payments company's interim report).
//
// POST-HOC 2026-12-06, sixth round (each with its test in test/sec-foreign-round6.test.js; out-6 again the before, 62 of 106 on):
//   39 cells       (foreign.js tables) an empty cell written '<td />' or '<td colspan="3" />' (inline XBRL) is a cell, as in
//                  programmes.js: it had swallowed the next cell and moved every figure one column (a miner's half, a foundry).
//   40 rows        a 'Unit' column gives its row's unit ('M$', 'M'); a trailing cents mark ('406.3 c'); a bracket opened with the
//                  currency in its own cell ('($ | 0.50 | )') is negative; 'Consolidated sales revenue'; 'attributable to the
//                  Company's ordinary shareholders'; profit lines of the continuing or the discontinued operations alone are not
//                  the net income, the discontinued section ending at its total.
//   41 headers     durations that do not sit over their years ('Three Months Ended | Nine Months Ended' over four years) map to
//                  the figures in order.
//   42 halves      (halfYears) a half with net income and diluted EPS but no diluted count: count = net income / EPS (when the
//                  EPS is precise to 0.5%), H2's count day-weighted from the annual count.
//   43 parent      (parentFollowsGroup) the shareholders' line only older reports print follows the group line a later report
//                  re-presents; byNeighbours' share-count window is 200 days (a company that bought back a quarter of its shares).
//   44 balance     (foreign-shariah.js balanceSheets) a table with the grand totals takes a date from a detail table that locked it
//                  first (an MD&A debt table had replaced the statement's total debt once the cells were read right).
//   capex          purchases of intangible assets: one rule for every filer (statements.js header, POST-HOC 2026-12-06), each line
//                  its own (software and other intangibles both), so `intangibles` here is the default.
//   Diluted EPS stays the site's EPS for every stock, also where diluted EPS only removes a derivative's fair-value gain (a
//   ride-hailing company's convertible notes): the owner's standard, noted in progress/AZIZVALUE-SITE.md.
//
// POST-HOC 2026-12-06, the 6-K capex round (each with its test in test/sec-foreign-capex.test.js, from a trimmed real filing; 47 of the
// 67 foreign filers on the site had no 12-month free cash flow, so the DCF model dropped out of their Aziz Value):
//   45 capex       (foreign.js concept) the 6-K cash flows' investing lines: more verbs and the miners', shippers' and makers' names
//                  of PP&E; PP&E and intangibles in one line is PaymentsToAcquireProductiveAssets (capex_all, also IFRS's aggregate
//                  element); capitalised software is PaymentsToDevelopSoftware; a table's PP&E lines, and its intangibles lines, are
//                  summed (one line printed twice counts once). Net-of-proceeds lines, lines that mix in investments, exploration
//                  and evaluation assets and a free-cash-flow bridge's line with exclusions are not read.
//   46 quarters    (capexChecks) a capex part worked out by subtraction is refused, with its capex and free cash flow, when it is not
//                  positive or its year comes from an annual report whose figure is not the 6-K's line for the year (more than 2%
//                  apart; a release's bare 'Capital expenditures' total is not compared). A half's H2 capex that is not positive too.
//   47 OCF lines   'Cash generated in', 'Cash flows used in', 'Cash from (used in) operating activities'.
//   48 segments    (foreign.js) beside an 'X excl. Y' and a 'Y' column, the third is the company total (a search company's cash
//                  flows had been read from its 'excl.' column).
//   49 copies      (foreign.js) a note headed by the wrong years: a figure printed in the same document at another period end, from
//                  another table, is dropped where its end is the rarer one (a payments company's Q1 2024 net income read as Q1 2023's);
//                  'Numerator of diluted EPS' is an amount, not an EPS.
//   50 rule A      (epsCorroborated; decided by the main session, reported to the owner) a printed diluted EPS that differs from net
//                  income / diluted shares stands when it is printed alike in two or more documents and the quarter's fair-value
//                  gain on convertible notes, debentures or derivatives, or its preferred dividends, explain the gap (between half
//                  and twice it). Net income 'available to <company> ordinary shareholders' is net income to common.
//   51 rule B      (h1LessQ2; decided by the main session, reported to the owner) a company with no annual report yet: Q1 = H1 - Q2
//                  (a memory maker's first year of 6-Ks).
//   52 counts      (statements.js countBounds) a weighted count worked out by subtraction that is not positive, or far outside its
//                  neighbours, is refused (two share bases across a reverse split).
//
// POST-HOC 2026-12-06, after the capex round (tests test/foreign-count-dlc-1206.test.js, test/sec-foreign-ocf-unlabelled-1206.test.js):
//   53 count now   (sharesNowOf, outstandingIn; quotes.js newerCount) a dual-listed company's count is both arms' (Rio Tinto: 'Rio Tinto
//                  plc had 1,255.0 million ordinary shares in issue ... and Rio Tinto Limited had 371.8 million shares in issue', its
//                  half-year report; the site had 1,711.5M, TradingView's market value, which prices the Limited's shares at their own
//                  ASX price, over the ADR's price); a half-year filer's count is read from its half year's documents; counts of
//                  several share classes on one date are added up when each line names its class, else refused; a quote that names
//                  no quarter is compared by its fiscal year.
//   54 OCF         (foreign.js extract) an unlabelled row that ends the operating section, right above the investing heading, in a
//                  table with no labelled operating total, is the operating cash flow (two miners' statements).
//
// POST-HOC 2026-12-07, seventh round (each with its test in test/sec-foreign-round7.test.js, from a trimmed real filing, failing on the
// code before; AU added to the golden fixture, read by hand; out-tb, 70 of the 106 on, is the before):
//   55 periods     (foreign.js period) a duration over a month and year with no day ('Quarter / ended / Sep / 2026' stacked over an
//                  'Unaudited' row, 'Six months / ended / June / 2026': a gold miner's quarterly releases and its half-year interim
//                  report) ends on the month's last day, and the duration in words wins over the month-alone reading (item 36), which
//                  gave the six and nine months no duration: no quarter or half year of the miner was read since its first 6-K of 2025.
//   56 obligors    (foreign.js extract) a table headed 'Obligor Group' or 'Guarantor' (the issuer and guarantors of registered debt,
//                  Regulation S-X 13-01) gives nothing: the same miner's 'Loss for the period (95)' was read as its six months' profit
//                  (1,348) where the report's key statistics print no profit line, and its year's (213) as 2025's.
//   57 counts      'Dilutive weighted average number of ordinary shares' is the diluted count; a plain 'Weighted average number of
//                  ordinary shares' under a diluted EPS line is the basic one where the table prints a diluted count of its own.
//   58 lines       'Revenue from product sales' (its annual report's revenue line) is revenue; 'Capital expenditure on tangible and
//                  intangible assets' is PP&E and intangibles in one line (capex_all, item 45).
//   59 counts      (htmlExtracts) item 42 carried on: where a period of a company that prints one EPS, basic and diluted, has no count
//                  printed at all, the diluted count is its net income to the parent / that EPS, when the EPS's rounding is within 0.5%
//                  (a carmaker prints counts in its half-year and annual reports only, so no quarter between them could be worked out).
//   60 lines       'Basic and diluted loss per LP unit' (a renewables partnership's highlights) is its EPS; 'Net loss and comprehensive
//                  loss for the period' (a quantum-security company's statements) is the net income (item 37 with 'for the period').
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { secGet } from './fetch.js';
import { factsFor, SUB_MAX_AGE_MS } from './load-statements.js';
import { buildStatements, annualReports, periodsOfTag, rowsOf, span, addDays, kindOf } from './statements.js';
import { inject } from './xbrl.js';
import { text, extract, merge, snap, adsRatio, unitCurrency } from './foreign.js';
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
  // (POST-HOC 2026-12-02, fourth round: one EPS printed as basic and diluted, a Brazilian oil major's 2015-2020; intangible purchases in capex)
  BasicAndDilutedEarningsLossPerShare: 'EarningsPerShareBasicAndDiluted', BasicAndDilutedEarningsLossPerShareFromContinuingOperations: 'IncomeLossFromContinuingOperationsPerBasicAndDilutedShare',
  PurchaseOfIntangibleAssetsClassifiedAsInvestingActivities: 'PaymentsToAcquireIntangibleAssets',
  // (POST-HOC 2026-12-06, the 6-K capex round) the IFRS line of PP&E, intangibles and other non-current assets in one (a miner's 'Purchases
  // of property, plant and equipment and intangible assets'): the US GAAP aggregate, as its 6-K line (foreign.js 'capex_all')
  PurchaseOfPropertyPlantAndEquipmentIntangibleAssetsOtherThanGoodwillInvestmentPropertyAndOtherNoncurrentAssets: 'PaymentsToAcquireProductiveAssets',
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
export function localFacts(cf, ccy, skip = new Map()) {
  const src = [['us-gaap', cf?.facts?.['us-gaap'] ?? {}, (t) => t], ['ifrs-full', cf?.facts?.['ifrs-full'] ?? {}, (t) => IFRS_TAGS[t]]], g = {};
  const fromGaap = new Set();
  // (POST-HOC 2026-12-02, item 31) an annual report whose statements are in another currency than some of its tags say: its money facts are not read
  const off = (x, money) => money && skip.has(x.accn);
  const isIfrs = (x) => /^ifrs-full:/.test(x.element ?? '');
  const per = new Map(); // accn -> [US GAAP facts, IFRS facts]
  for (const [i, ns] of ['us-gaap', 'ifrs-full'].entries()) for (const v of Object.values(cf?.facts?.[ns] ?? {})) for (const xs of Object.values(v.units ?? {})) for (const x of xs) { const n = per.get(x.accn) ?? per.set(x.accn, [0, 0]).get(x.accn); n[i]++; }
  const stray = (accn) => { const n = per.get(accn); return !!n && n[1] >= 10 * n[0]; }; // (ten IFRS facts or more for each US GAAP one)
  for (const [ns, facts, name] of src) for (const [t, v] of Object.entries(facts)) {
    const to = name(t);
    // (POST-HOC 2026-12-02, third round) a company that left US GAAP for IFRS: its IFRS element fills the periods its old US GAAP
    // tag does not hold (a gold miner tagged diluted shares under US GAAP to 2010, under IFRS since: its 2025 count of 1,707
    // million was dropped, so no fourth quarter's EPS could be worked out). An IFRS element never fills another IFRS one's.
    // (not revenue: a tanker owner tags IFRS 'Revenue' on its 'Total revenues and other operating income', 2,162,506 thousand
    // for 2024, where its statement's revenue line is 2,050,385; its old US GAAP 'Revenues' kept that out, and still does)
    if (to && g[to] && ns === 'ifrs-full' && fromGaap.has(to) && !REV_TAGS.includes(to)) {
      // (POST-HOC 2026-12-02, item 26) a US GAAP row filed in an IFRS annual report (ten IFRS facts or more for each US GAAP one) is a
      // stray: where this IFRS element holds its period, it goes
      const k = (x) => `${x.start ?? ''}|${x.end}`;
      const mine = new Set(Object.entries(v.units ?? {}).filter(([u]) => { const cur = u.split('/')[0]; return !/^[A-Z]{3}$/.test(cur) || cur === ccy; }).flatMap(([, xs]) => xs.filter((x) => FORM[x.form] && !off(x, true)).map(k)));
      g[to] = { ...g[to], units: Object.fromEntries(Object.entries(g[to].units).map(([u, xs]) => [u, xs.filter((x) => isIfrs(x) || !stray(x.accn) || !mine.has(k(x)))])) };
      const have = new Set(Object.values(g[to].units).flat().map(k));
      for (const [u, xs] of Object.entries(v.units ?? {})) {
        const [cur, per] = u.split('/'), money = /^[A-Z]{3}$/.test(cur);
        if (money && cur !== ccy) continue;
        const key = money ? ['USD', per].filter(Boolean).join('/') : u;
        const rows = xs.filter((x) => FORM[x.form] && !have.has(k(x)) && !off(x, money)).map((x) => ({ ...x, form: FORM[x.form], element: `ifrs-full:${t}` }));
        if (rows.length) g[to] = { ...g[to], units: { ...g[to].units, [key]: [...(g[to].units[key] ?? []), ...rows] } };
      }
      continue;
    }
    if (!to || g[to]) continue;
    if (ns === 'us-gaap') fromGaap.add(to);
    const units = {};
    for (const [u, xs] of Object.entries(v.units ?? {})) {
      const [cur, per] = u.split('/'), money = /^[A-Z]{3}$/.test(cur);
      if (money && cur !== ccy) continue;
      const key = money ? ['USD', per].filter(Boolean).join('/') : u;
      const rows = xs.filter((x) => FORM[x.form] && !off(x, money)).map((x) => ({ ...x, form: FORM[x.form], ...(ns === 'ifrs-full' ? { element: `ifrs-full:${t}` } : {}) }));
      if (rows.length) units[key] = [...(units[key] ?? []), ...rows];
    }
    if (Object.keys(units).length) g[to] = { ...v, units };
  }
  // (POST-HOC 2026-12-02, item 32) IFRS's weighted count is the diluted one too where the company tags no adjusted count and its basic
  // and diluted EPS are equal wherever both are tagged (an iron-ore miner: 'Basic and diluted earnings per share', 2015-2025)
  const ifrs = cf?.facts?.['ifrs-full'] ?? {}, epsRows = (t) => Object.values(ifrs[t]?.units ?? {}).flat();
  const pairs = epsRows('DilutedEarningsLossPerShare').map((d) => [d, epsRows('BasicEarningsLossPerShare').find((b) => b.accn === d.accn && b.start === d.start && b.end === d.end)]).filter(([, b]) => b);
  const wa = g.WeightedAverageNumberOfSharesOutstandingBasic?.units?.shares?.filter((x) => x.element === 'ifrs-full:WeightedAverageShares') ?? [];
  if (wa.length && !ifrs.AdjustedWeightedAverageShares && !g.WeightedAverageNumberOfShareOutstandingBasicAndDiluted && (ifrs.BasicAndDilutedEarningsLossPerShare || (pairs.length && pairs.every(([d, b]) => d.val === b.val))))
    g.WeightedAverageNumberOfShareOutstandingBasicAndDiluted = { units: { shares: wa.map((x) => ({ ...x, element: `${x.element} (no adjusted count tagged; basic and diluted EPS equal wherever both are tagged: no dilution)` })) } };
  return { ...cf, facts: { ...(cf?.facts?.dei ? { dei: cf.facts.dei } : {}), 'us-gaap': g } };
}

/** POST-HOC 2026-12-02 (item 31): the annual reports (20-F / 40-F) whose statements are in another currency than some of their money
 *  tags say. Only a filing that tags the SAME figure (element, period, value) in the reporting currency and in another one is looked
 *  at (a convenience translation, a Chinese filer's dollar column, is another figure and is not): its income statement's (or first
 *  statement's) SEC viewer page names the currency in its header ('Dec. 31, 2024 CAD ($)', 'Consolidated Statements of Loss - USD
 *  ($)'); without one, the currency most of its money facts carry. Map accession -> its statements' currency, for those that are
 *  not the reporting currency. */
export function otherCurrencyFilings(cik, cf, ccy, get) {
  const n = new Map(), seen = new Map(); // accn -> { currency: count }; accn -> { figure: currencies }
  for (const ns of ['us-gaap', 'ifrs-full']) for (const [t, v] of Object.entries(cf?.facts?.[ns] ?? {})) for (const [u, xs] of Object.entries(v.units ?? {})) {
    const [cur, per] = u.split('/');
    if (!/^[A-Z]{3}$/.test(cur)) continue;
    for (const x of xs) if (/^(20|40)-F/.test(x.form)) {
      const m = n.get(x.accn) ?? n.set(x.accn, {}).get(x.accn); m[cur] = (m[cur] ?? 0) + 1;
      const f = seen.get(x.accn) ?? seen.set(x.accn, new Map()).get(x.accn), k = `${ns}:${t}|${per ?? ''}|${x.start ?? ''}|${x.end}|${x.val}`;
      f.set(k, new Set([...(f.get(k) ?? []), cur]));
    }
  }
  const out = new Map();
  for (const [accn, m] of n) {
    if (!m[ccy] || Object.keys(m).length < 2 || ![...seen.get(accn).values()].some((c) => c.size > 1 && c.has(ccy))) continue;
    // (both must name the other currency: the header's first currency, and the one most of its money facts carry; a Chinese filer's
    // viewer page can head a column 'USD ($)' while its statements and nearly all its facts are in yuan)
    const most = Object.entries(m).sort((a, b) => b[1] - a[1])[0][0];
    if (most === ccy) continue;
    const head = statementCurrency(cik, accn, get);
    if (head && head !== most) continue;
    out.set(accn, `the annual report ${accn} states its statements in ${most} (${head ? 'its statement\'s header, and ' : ''}${m[most]} of its money facts) while ${m[ccy]} of its figures are tagged in ${ccy} with the same values: those are not used (a year before the change of presentation currency is left out, not converted)`);
  }
  return out;
}
function statementCurrency(cik, accn, get) {
  const dir = `https://www.sec.gov/Archives/edgar/data/${+cik}/${accn.replace(/-/g, '')}/`, fsx = get(`${dir}FilingSummary.xml`, false);
  if (!fsx || /^__404__/.test(fsx)) return null;
  const reps = [...fsx.matchAll(/<Report[^>]*>([\s\S]*?)<\/Report>/g)].map((m) => ({ short: /<ShortName>([^<]*)/.exec(m[1])?.[1] ?? '', file: /<HtmlFileName>([^<]*)/.exec(m[1])?.[1] }))
    .filter((r) => r.file && /statements? of (operations|income|loss|comprehensive|profit|earnings|financial position)|income statements?|balance sheets?/i.test(r.short) && !/parenthetical/i.test(r.short));
  const html = reps[0] ? get(dir + reps[0].file, false) ?? '' : '';
  const ths = [...html.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => text(m[1]));
  for (const t of ths) { const c = /\b([A-Z]{3}) \((?:[^)]*)\)/.exec(t)?.[1]; if (c && H10[c] !== undefined || c === 'USD') return c; }
  return null;
}

/** POST-HOC 2026-12-02 (third round, item 17): the element the latest annual report's income statement prints as its revenue,
 *  read from SEC's viewer page of that statement (FilingSummary.xml, then the first non-abstract row with a revenue element
 *  and a revenue label), under its US GAAP name (IFRS_TAGS); null when not found. */
const REV_ELEMENT = /^(us-gaap_(Revenues|RevenueFromContractWithCustomer(Ex|In)cludingAssessedTax|SalesRevenueNet)|ifrs-full_(Revenue|RevenueFromContractsWithCustomers))$/;
export function statementRevenueElement(cik, sub, get) {
  const a = annualOf(sub);
  if (!a) return null;
  const dir = `https://www.sec.gov/Archives/edgar/data/${+cik}/${a.accession.replace(/-/g, '')}/`, fsx = get(`${dir}FilingSummary.xml`, false);
  if (!fsx || /^__404__/.test(fsx)) return null;
  const reps = [...fsx.matchAll(/<Report[^>]*>([\s\S]*?)<\/Report>/g)].map((m) => ({ short: /<ShortName>([^<]*)/.exec(m[1])?.[1] ?? '', file: /<HtmlFileName>([^<]*)/.exec(m[1])?.[1] }))
    .filter((r) => r.file && /statements? of (operations|income|comprehensive|profit|earnings)|income statements?|profit or loss/i.test(r.short) && !/parenthetical|parent company|condensed financial information/i.test(r.short));
  for (const r of reps.slice(0, 2)) {
    const html = get(dir + r.file, false) ?? '';
    for (const [, row] of html.matchAll(/<tr class="r[eo]">([\s\S]*?)<\/tr>/g)) {
      const el = /defref_([a-z-]+_\w+?)'/.exec(row)?.[1], label = text(/<td class="pl"[^>]*>([\s\S]*?)<\/td>/.exec(row)?.[1] ?? '');
      if (el && REV_ELEMENT.test(el) && /revenue|sales|turnover/i.test(label)) { const [ns, t] = el.split('_'); return { element: ns === 'ifrs-full' ? IFRS_TAGS[t] : t, as: el, label, page: dir + r.file }; }
    }
  }
  return null;
}
/** Where another revenue element's annual figure differs from the statement's own revenue line (`st`, above) by over 2% for
 *  the same period, it is a sub-line tagged without its dimension (a solar maker's 'Revenues' 405,220 thousand against
 *  'Total revenues' 92,256,302 thousand; an electric-car maker's 167,180 against 55,617,933): its annual rows take the
 *  statement's figure, the element and the sub-line's value named in `element`. */
const REV_TAGS = ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'RevenueFromContractWithCustomerIncludingAssessedTax', 'SalesRevenueNet'];
export function useStatementRevenue(local, st) {
  const g = local?.facts?.['us-gaap'] ?? {}, E = st?.element;
  if (!E || !g[E]) return { local, changed: [] };
  const own = new Map((g[E].units?.USD ?? []).filter((x) => /^10-K/.test(x.form) && x.start).sort((a, b) => a.filed.localeCompare(b.filed)).map((x) => [`${x.start}|${x.end}`, x]));
  const changed = [], out = { ...g };
  for (const t of REV_TAGS) {
    if (t === E || !g[t]?.units?.USD) continue;
    out[t] = { ...g[t], units: { ...g[t].units, USD: g[t].units.USD.map((x) => {
      const e = /^10-K/.test(x.form) && x.start ? own.get(`${x.start}|${x.end}`) : null;
      if (!e || Math.abs(x.val - e.val) <= 0.02 * Math.abs(e.val)) return x;
      changed.push({ tag: t, start: x.start, end: x.end, was: x.val, now: e.val });
      return { ...x, val: e.val, element: `${st.as} (the annual report's income statement prints '${st.label}' on it, ${st.page}); ${t} ${x.val} is a sub-line` };
    }) } };
  }
  return { local: { ...local, facts: { ...local.facts, 'us-gaap': out } }, changed };
}

// ---- the 6-K results exhibits ----
// the reader's lines (foreign.js concept) -> the US GAAP name buildStatements reads
export const HTML_TAGS = { revenue: 'Revenues', cost_of_revenue: 'CostOfRevenue', gross_profit: 'GrossProfit', operating_income: 'OperatingIncomeLoss', net_income_parent: 'NetIncomeLoss',
  net_income: 'ProfitLoss', net_income_common: 'NetIncomeLossAvailableToCommonStockholdersBasic', eps_diluted: 'EarningsPerShareDiluted', shares_diluted: 'WeightedAverageNumberOfDilutedSharesOutstanding', shares_basic: 'WeightedAverageNumberOfSharesOutstandingBasic',
  ocf: 'NetCashProvidedByUsedInOperatingActivities', capex: 'PaymentsToAcquirePropertyPlantAndEquipment', da: 'DepreciationDepletionAndAmortization',
  net_income_diluted: 'NetIncomeLossAvailableToCommonStockholdersDiluted', disc_ops: 'IncomeLossFromDiscontinuedOperationsNetOfTax', eps_cont_diluted: 'IncomeLossFromContinuingOperationsPerDilutedShare',
  capex_intangible: 'PaymentsToAcquireIntangibleAssets', // (POST-HOC 2026-12-02, item 28)
  capex_stream: 'PaymentsToAcquireRoyaltyInterestsInMiningProperties', // (POST-HOC 2026-12-06: capex at statements.js STREAMERS only)
  // (POST-HOC 2026-12-06, the 6-K capex round, foreign.js concept) PP&E and intangibles in one line; capitalised software
  capex_all: 'PaymentsToAcquireProductiveAssets', capex_software: 'PaymentsToDevelopSoftware' };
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
  const hasEps = has('eps_diluted'), hasCont = has('eps_cont_diluted'), hasParent = has('net_income_parent'), hasCapex = new Set([...has('capex'), ...has('capex_all')]); // (POST-HOC 2026-12-06, capex round: or the PP&E-and-intangibles line)
  // the common shareholders' line is the parent's net income where the 6-K prints no other
  for (const x of merged.filter((m) => m.concept === 'net_income_common' && !hasParent.has(`${m.months}|${m.end}`))) merged = [...merged, { ...x, concept: 'net_income_parent' }];
  // (POST-HOC 2026-12-01) a share count printed a thousand times off net income / diluted EPS of its period is put back
  // (Sigma Lithium's 2024 quarters read 110.8 billion shares), as foreign-shariah.js checks its count; EPS of 0.05 or more
  const of = (c, x) => merged.find((y) => y.concept === c && y.months === x.months && y.end === x.end)?.value;
  const byEps = (x, value = x.value) => { // (null: no EPS to check against, or no factor fits)
    const eps = of('eps_diluted', x) ?? (ads > 0 && of('eps_diluted_ads', x) != null ? of('eps_diluted_ads', x) / ads : null);
    const ni = of('net_income_diluted', x) ?? of('net_income_common', x) ?? of('net_income_parent', x) ?? of('net_income', x);
    if (!(Math.abs(eps) >= 0.05) || !ni) return null;
    const im = Math.abs(ni / eps), tol = 0.2 + 0.005 / Math.abs(eps), fits = (u) => Math.abs((value * u) / im - 1) <= tol;
    return fits(1) ? 1 : [1e-3, 1e3, 1e6].find(fits) ?? null; // (POST-HOC 2026-12-02, third round: and a million, a gold miner's '506' diluted shares in millions)
  };
  const scaleFix = (x, value = x.value) => byEps(x, value) ?? byNeighbours(x, value);
  // (POST-HOC 2026-12-02, fourth round) with no EPS to check it against, a count a thousand (or a million) times off the same line's
  // counts of the periods within a year of it, all within 25% of their median, is put back (a lithium miner's Q4 2024 release:
  // 'Weighted avg diluted shares outstanding 111,124' in thousands beside 110.8 and 111.3 million in its other quarters)
  const byNeighbours = (x, value) => {
    // (POST-HOC 2026-12-06, sixth round: the periods within 200 days, not a year: an e-commerce platform bought back 30% of its shares in a
    // year, so its Q3 2025 count printed in units under '(In thousands ...)', 55,651,271 x 1,000, stayed a thousand times too large)
    const vs = merged.filter((y) => y.concept === x.concept && y.end !== x.end && Math.abs(span(y.end, x.end)) <= 200 && y.value > 0 && byEps(y) != null).map((y) => y.value * byEps(y)).sort((a, b) => a - b);
    const med = vs[Math.floor(vs.length / 2)];
    if (vs.length < 2 || vs.some((v) => Math.abs(v / med - 1) > 0.25)) return 1;
    return [1e3, 1e6, 1e-3].find((u) => Math.abs((value * u) / med - 1) <= 0.25) ?? 1;
  };
  const hasShares = { shares_diluted_ads: has('shares_diluted'), shares_basic_ads: has('shares_basic') };
  // (POST-HOC 2026-12-02) a company that prints one EPS for both ('Basic and diluted': a carmaker, a tanker owner, a photonics company) has no dilution:
  // its basic weighted count is its diluted count, for every period it prints a basic count and no diluted one (a carmaker's six
  // months and year had no diluted count, so no quarter's EPS could be worked out)
  // (only for a period whose EPS line says so: a company that prints both elsewhere keeps its own diluted count there)
  const oneEps = new Set(merged.filter((x) => x.concept === 'eps_diluted' && /basic (and|&) diluted|diluted (and|&) basic/i.test(`${x.label} ${x.heading ?? ''}`)).map((x) => `${x.months}|${x.end}`));
  if (oneEps.size) { const dil = has('shares_diluted'); merged = [...merged, ...merged.filter((x) => x.concept === 'shares_basic' && oneEps.has(`${x.months}|${x.end}`) && !dil.has(`${x.months}|${x.end}`)).map((x) => ({ ...x, concept: 'shares_diluted', label: `${x.label} (the company prints one EPS, basic and diluted)` }))]; }
  // (POST-HOC 2026-12-07, item 59: item 42 for any period of a company that prints one EPS, basic and diluted) where the period has no count
  // at all, count = its net income to the parent / that EPS, when the EPS's rounding is within 0.5%: a carmaker prints counts in its half-year
  // report only, so no quarter between two of them could be worked out (its Q1 FY2027 'Owners of the parent 450,915' / 'Basic and diluted
  // 115.84' = 3,892.6 million shares, beside the half year's printed 3,892,829,649)
  if (oneEps.size) {
    const cnt = new Set([...has('shares_diluted'), ...has('shares_basic')]);
    const dec = (r) => (/\.(\d+)/.exec(String(r ?? '').replace(/[^\d.]/g, ''))?.[1].length ?? 0);
    merged = [...merged, ...merged.filter((x) => x.concept === 'eps_diluted' && oneEps.has(`${x.months}|${x.end}`) && !cnt.has(`${x.months}|${x.end}`)).flatMap((x) => {
      const ni = of('net_income_parent', x) ?? of('net_income', x), prec = (0.5 * 10 ** -dec(x.raw)) / Math.abs(x.value);
      return ni && x.value && Math.sign(ni) === Math.sign(x.value) && prec <= 0.005 ? [{ ...x, concept: 'shares_diluted', value: Math.round(ni / x.value), raw: null, label: `net income to the parent ${ni} / '${x.label}' ${x.value} (no count printed for the period; one EPS, basic and diluted)` }] : [];
    })];
  }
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
    if (tag.startsWith('Payments') || x.concept === 'da' || x.concept === 'cost_of_revenue') val = Math.abs(val); // printed as an outflow '(1,234)' (a cost too: POST-HOC 2026-12-02, item 25)
    const end = x.endReported ?? x.end, accn = accnOf(x.doc);
    const unit = /^eps/.test(x.concept) ? 'USD/shares' : /^shares/.test(x.concept) ? 'shares' : 'USD';
    const e = by.get(accn) ?? by.set(accn, { accn, form: '10-Q', filed: x.filed, fy: null, fp: null, facts: [] }).get(accn);
    e.facts.push({ tag, unit, start: startOf(end, x.months, [...yearStarts], qEnds), end, val,
      element: `6-K ${x.doc} | table ${x.table} | ${x.label} | ${x.header}${note}${x.disagree?.length ? ` | other documents print ${x.disagree.map((d) => d.value).join(', ')}` : ''}${x.arbitrated ? ` | ${x.arbitrated}` : ''}${x.restated ? ` | restated: ${x.restated}` : ''}` });
  }
  return [...by.values()];
}

/** POST-HOC 2026-12-02 (item 29): a company with two share classes of different economic rights that prints its net income and
 *  weighted shares per class (`classes` of foreign.js extract): the listed class is the first one its tables print; k = (its net
 *  income / its shares) / (the other class's net income / shares), on basic counts where printed, else diluted, a whole number
 *  within 2% and the same for every period that gives it. Each period's diluted (and basic) count is then the listed class's
 *  count + the other's / k, in place of the listed class's alone: the count its EPS divides by (a shoe maker's Class B earns a
 *  tenth of Class A). Returns { merged, k, how } (merged unchanged when no such pair of classes or no agreed k). */
export function twoClass(docs, merged) {
  const cl = docs.flatMap((d) => (d.classes ?? []).map((x) => ({ ...x, end: snap(x.end), doc: d.doc })));
  if (!cl.length) return { merged, k: null };
  const A = cl[0].cls, B = cl.find((x) => x.cls !== A)?.cls;
  if (!B) return { merged, k: null };
  const row = (c, cls, m, e) => cl.find((x) => (Array.isArray(c) ? c.includes(x.concept) : x.concept === c) && x.cls === cls && x.months === m && x.end === e), at = (...a) => row(...a)?.value;
  // a printed figure's rounding, relative: half a unit of its last digit ('21.0' -> 0.05 / 21.0)
  const rnd = (x) => { const r = String(x?.raw ?? '').replace(/[^\d.]/g, ''), d = r.includes('.') ? r.split('.')[1].length : 0; return +r ? (0.5 * 10 ** -d) / +r : 0; };
  const NI = ['net_income', 'net_income_parent', 'net_income_common'], per = [...new Set(cl.map((x) => `${x.months}|${x.end}`))].map((p) => p.split('|'));
  const ks = per.map(([m, e]) => {
    const c = at('shares_basic', A, +m, e) != null && at('shares_basic', B, +m, e) != null ? 'shares_basic' : 'shares_diluted';
    const a = at(NI, A, +m, e), b = at(NI, B, +m, e), sa = at(c, A, +m, e), sb = at(c, B, +m, e);
    return a > 0 && b > 0 && sa > 0 && sb > 0 ? { k: (a / sa) / (b / sb), tol: 0.02 + rnd(row(NI, A, +m, e)) + rnd(row(NI, B, +m, e)) } : null;
  }).filter(Boolean);
  const ints = ks.map((x) => Math.round(x.k));
  // (within 2% plus the rounding of the two printed net incomes: a half year's Class B net income of 1.6 million is printed to 3%)
  if (!ks.length || ints.some((k, i) => k < 1 || k !== ints[0] || Math.abs(ks[i].k / k - 1) > ks[i].tol)) return { merged, k: null };
  const k = ints[0], how = `Class ${B} earns 1/${k} of Class ${A} a share (its printed net income and weighted shares per class give ${ks.length} ratios from ${Math.min(...ks.map((x) => x.k)).toFixed(3)} to ${Math.max(...ks.map((x) => x.k)).toFixed(3)})`;
  return { k, how, merged: merged.map((x) => {
    if (!/^shares_(basic|diluted)$/.test(x.concept)) return x;
    const a = at(x.concept, A, x.months, x.end), b = at(x.concept, B, x.months, x.end);
    if (!(a > 0 && b > 0) || Math.abs(x.value / a - 1) > 0.005) return x;
    return { ...x, value: +(a + b / k).toPrecision(15), label: `${x.label}: Class ${A} ${a} + Class ${B} ${b} / ${k} (${how})` };
  }) };
}

// (POST-HOC 2026-12-06, fifth round, item 34) and no period of any length that ends off the fiscal quarters' months: an investee's
// 'Three Months Ended February 28 2026', 'recorded one month in arrears' in a uranium miner's note on its joint venture, made a
// second first quarter of 2026 beside its own to 31 March (a December year's quarters end in March, June, September, December)
export const fiscalYearsOnly = (merged, fye) => merged.filter((x) => (x.months !== 12 || +x.end.slice(5, 7) === fye) && (+x.end.slice(5, 7) - fye + 12) % 3 === 0);

/** POST-HOC 2026-12-02 (third round, item 20): a re-presentation in a later year's reports. Where the latest print of a period's
 *  figure comes from a report filed 300 days or more after the period ended (a later year's comparative column) and differs from
 *  the figure the vote chose, and at least two periods of the same line and fiscal year show such a later print, the company
 *  re-presented that year: the latest print wins for each of them, the earlier one kept in `disagree` and named in
 *  `restated` (a drugmaker's 2025 operating cash flows: Q1 24,591 in its four 2025 reports, 24,730 in its Q1 2026 report; H1
 *  65,376 then 66,504; nine months 111,483 then 112,770). A single later print that differs (a typo in a later release: an
 *  earlier test case, 452,713 printed once for 425,713) changes nothing. */
export function represented(merged) {
  const later = (x) => [x, ...(x.disagree ?? [])].filter((c) => c.filed && span(x.end, c.filed) >= 300).sort((a, b) => b.filed.localeCompare(a.filed))[0];
  // (a later print that is the same figure rounded to its own coarser unit is no re-presentation: an e-commerce company's 2026
  // releases print its 2025 quarters in millions, 30,754, against 30,753,457 thousand)
  const tol = (x, l) => 0.5001 * (x.scale ?? 1) + 1.0001 * (l.scale ?? x.scale ?? 1); // (a unit of the coarser print: 30,753.457 printed 30,754)
  const cands = merged.map((x) => { const l = x.months !== 12 && /^(revenue|net_income|net_income_parent|net_income_common|ocf|capex|da|gross_profit|operating_income|cost_of_revenue)$/.test(x.concept) ? later(x) : null; return l && l !== x && l.filed > x.filed && Math.abs(l.value - x.value) > tol(x, l) ? l : null; });
  const fyOf = (x) => x.end.slice(0, 4), count = new Map();
  merged.forEach((x, i) => { if (cands[i]) { const k = `${x.concept}|${fyOf(x)}`; count.set(k, (count.get(k) ?? 0) + 1); } });
  return merged.map((x, i) => {
    const l = cands[i];
    if (!l || count.get(`${x.concept}|${fyOf(x)}`) < 2) return x;
    return { ...x, ...l, disagree: [{ value: x.value, doc: x.doc, label: x.label, header: x.header, table: x.table, filed: x.filed }, ...x.disagree.filter((c) => c !== l)],
      restated: `${x.value} as printed in ${x.agree + 1} earlier document(s); ${l.value} in ${l.doc} filed ${l.filed}, a later year's report that re-presents the year: the latest wins` };
  });
}

/** POST-HOC 2026-12-06 (sixth round): where a later report re-presents a period's net income (the group line) and the line to the
 *  shareholders was printed only in the earlier reports, equal there to the group's earlier figure (no minority share then), the
 *  shareholders' figure follows the group's latest: a gold miner's Q3 2025, 85.6 to its shareholders and 85.6 in all in its 2025
 *  reports, 75.6 in all in its Q3 2026 report (nine months 33.9, then 24.0), made its Q4 2025 the year 221.5 less 33.9 = 187.6
 *  against the 197.5 its own year-end release prints. */
export function parentFollowsGroup(merged) {
  const tol = (a, b) => 0.5001 * ((a.scale ?? 1) + (b.scale ?? 1));
  return merged.map((x) => {
    if (x.concept !== 'net_income_parent' || x.months === 12) return x;
    const g = merged.find((y) => y.concept === 'net_income' && y.months === x.months && y.end === x.end);
    const prints = [x, ...(x.disagree ?? [])];
    if (!g || Math.abs(g.value - x.value) <= tol(g, x) || !g.filed || prints.some((p) => !p.filed || p.filed >= g.filed)
      || !(g.disagree ?? []).some((o) => o.filed < g.filed && Math.abs(o.value - x.value) <= tol(o, x))) return x;
    return { ...x, value: g.value, raw: g.raw, scale: g.scale, doc: g.doc, filed: g.filed, label: g.label, header: g.header, table: g.table,
      disagree: [{ value: x.value, doc: x.doc, label: x.label, header: x.header, table: x.table, filed: x.filed }, ...(x.disagree ?? [])],
      restated: `${x.value} to the shareholders, printed only in earlier reports where it equals the group's earlier figure; the group's latest print ${g.value} (${g.doc}, filed ${g.filed}) re-presents the period` };
  });
}

/** POST-HOC 2026-12-02 (third round, item 19): a statement that states no unit at all (an iron-ore miner's 2026 interim
 *  statements: no 'in millions' anywhere in the document) takes the unit that makes its figures equal the same periods'
 *  figures other 6-Ks print WITH a unit: at least two such figures, and four in five of those that have a counterpart, agreeing at
 *  that one factor (1,000, a million or a billion); its figures then go in with `unit` naming the anchor. Otherwise they
 *  stay unused, as before; never a fiscal fourth quarter (the year less the nine months gives it). Mutates `docs` (each doc's `noUnit`, extract's figures without a unit). */
export function anchorUnits(docs, fye = 12) {
  const stated = merge(docs.map((d) => ({ ...d, facts: d.facts })));
  const at = new Map(stated.map((x) => [`${x.concept}|${x.months}|${x.end}`, x]));
  for (const d of docs) {
    const firsts = [...new Map((d.noUnit ?? []).map((f) => [`${f.concept}|${f.months}|${f.end}`, f]).reverse()).values()].reverse(); // (the first figure of each line and period, as extract keeps)
    d.noUnit = firsts;
    const nu = firsts.map((f) => ({ f, m: at.get(`${f.concept}|${f.months}|${snap(f.end)}`) })).filter((x) => x.m && x.f.value);
    if (nu.length < 2) continue;
    const fits = (u) => nu.filter(({ f, m }) => Math.abs(m.value - f.value * u) <= 0.5001 * Math.max(u, m.scale)).length;
    const k = [1e3, 1e6, 1e9].find((u) => fits(u) >= 2 && fits(u) >= 0.8 * nu.length);
    if (!k) continue;
    // (only figures no 6-K prints with a unit, and never a quarter that the year and the nine months printed with a unit already
    // give by subtraction: an anchored summary's Q4 is not to replace the company's statements' arithmetic)
    const have = new Set(d.facts.map((x) => `${x.concept}|${x.months}|${x.end}`));
    const gives = (f) => f.months === 3 && (+snap(f.end).slice(5, 7) === fye || (at.has(`${f.concept}|12|${snap(f.end)}`) && at.has(`${f.concept}|9|${snap(monthsBack(f.end, 4).replace(/-01$/, '-28'))}`)));
    d.facts = [...d.facts, ...d.noUnit.filter((f) => !have.has(`${f.concept}|${f.months}|${f.end}`) && !at.has(`${f.concept}|${f.months}|${snap(f.end)}`) && !gives(f)).map((f) => ({ ...f, value: +(f.value * k).toPrecision(15), scale: k,
      label: `${f.label} (no unit stated: x${k}, at which ${nu.length} of its figures equal other 6-Ks' with a unit)` }))];
  }
  return docs;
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
  const r = sub?.filings?.recent ?? {}, docs = [], ends = new Set(), own = new Set(), skipped = [];
  docs.skipped = skipped;
  let newest = null; // { months, end } of the newest period a document reports as its own
  const covered = (q) => {
    if (!newest) return false;
    const n = newest.months === 6 ? q / 2 : q;
    return Array.from({ length: n }, (_, k) => snap(monthsBack(newest.end, k * newest.months + 1).replace(/-01$/, '-28'))).every((e) => own.has(`${newest.months}|${e}`));
  };
  const picks = (r.form ?? []).map((f, i) => i).filter((i) => /^6-K/.test(r.form[i]) && r.filingDate[i] >= since && r.size[i] >= minSize).slice(0, maxFilings);
  // (POST-HOC 2026-12-02) past the eight quarters, the four before them are read as `extra` documents: verifyExtra keeps them
  // only to fill what the newer releases do not print
  let extra = false;
  for (const i of picks) {
    const stop = (q, days) => ends.size >= want && (covered(q) || (newest && r.filingDate[i] < addDays(newest.end, -days)));
    if (stop(8, 800)) extra = true;
    if (stop(EXTRA_Q, 1100)) break;
    const dir = `https://www.sec.gov/Archives/edgar/data/${+cik}/${r.accessionNumber[i].replace(/-/g, '')}/`, filed = r.filingDate[i];
    for (const it of get(`${dir}index.json`)?.directory?.item ?? []) {
      if (!/\.htm$/i.test(it.name) || /index|^R\d+\.htm$/i.test(it.name) || +it.size > 12e6) continue;
      const html = get(dir + it.name, false);
      if (!html || /standalone|parent company only/i.test(text(html.slice(0, 20000)))) continue;
      // (POST-HOC 2026-12-02, third round) a prospectus is not the company's results: a gold miner's 6-K of 10 November 2026 carried
      // its subsidiary's Form S-1 ('this prospectus' 170 times), whose carve-out revenue of 11,403 million for 2025 was read
      // as the group's 16,956 million
      // (and a Canadian business acquisition report, Form 51-102F4, carries the acquired company's statements: a gold miner's of
      // August 2026, its target's first quarter 140,670 read as its own 265,706)
      if ((text(html).match(/\b(this|the) prospectus\b/gi) ?? []).length >= 10 || /business acquisition report|form 51-102F4/i.test(text(html.slice(0, 20000)))) continue;
      // (POST-HOC 2026-12-02, third round: a document whose unit phrases name the other of reais and dollars is not in the reporting currency)
      const uc = unitCurrency(text(html));
      // (POST-HOC 2026-12-02, item 31: and Canadian dollars beside US dollars)
      if (ccy && uc && uc !== ccy && ['USD', 'BRL', 'CAD'].includes(ccy)) { skipped.push(`${dir + it.name}: its unit phrases name ${uc}, not ${ccy}`); continue; } // (a krone reporter's 'USD million' asides say nothing of its tables)
      const { facts, noUnit, classes } = extract(html, { ccy: ccy ?? statedCcy(text(html.slice(0, 20000))), fyeMonth });
      const bs = balanceSheets(html);
      // (a period ending after the document was filed is a misread column)
      for (const e of Object.keys(bs)) if (e > filed) delete bs[e];
      const fs = facts.filter((f) => f.end <= filed);
      if (!fs.length && !noUnit.length && !Object.keys(bs).length) continue;
      const t = text(html);
      docs.push({ doc: dir + it.name, accession: r.accessionNumber[i], filed, ...(extra ? { extra: true } : {}), facts: fs, noUnit: noUnit.filter((f) => f.end <= filed), classes: classes.filter((f) => f.end <= filed), bs, ccy: statedCcy(t.slice(0, 200000)), ads: adsRatio(t),
        epsAds: /per (ADR unit|ADS|ADR)\b/i.test(t) ? t.match(/.{0,300}per (ADR unit|ADS|ADR)\b.{0,50}/i)?.[0] ?? '' : '' });
      for (const f of fs) if ((f.months === 3 || f.months === 6) && /^(revenue|net_income)/.test(f.concept)) ends.add(`${f.months}|${snap(f.end)}`);
      const mine = fs.filter((f) => (f.months === 3 || f.months === 6) && /^(revenue|net_income)/.test(f.concept)).sort((a, b) => b.end.localeCompare(a.end) || a.months - b.months)[0];
      if (mine) { own.add(`${mine.months}|${snap(mine.end)}`); if (!newest || snap(mine.end) > newest.end) newest = { months: mine.months, end: snap(mine.end) }; }
    }
  }
  return docs;
}

// POST-HOC 2026-12-02 (after Job B; test/sec-loader-1202b.test.js). A Chinese carmaker's Q3 2026 6-K moved its newest quarter
// on, so the eight-quarter stop above left its 2024 releases unread: its Q1-Q3 2023 quarters (their year-earlier columns) and
// its Q1-Q3 2024 balance sheets dropped from the site. Reading twelve quarters for everything (6740586, reverted) moved about
// 40 companies' figures, because the older releases are on an older basis or in another currency and their figures then
// voted with, or stood in for, the newer ones: a Dutch AI-cloud company's 2023 releases, from before its restructuring, print
// its revenue in roubles (refused: 6-K FY2022 revenue 521,699,000,000 against the annual report's 13,500,000); a telecom
// maker's FY2022 revenue re-presented for discontinued operations (23,761 then 24,911 in the older release); a data-centre
// operator's 2024 quarters before its deconsolidation (no longer adding up to the year); an older release's balance sheet
// replacing a cash figure the XBRL gives at that date; and a shoe maker's FY2023-25 EPS lost. So the four quarters before
// the eight are `extra` documents, and verifyExtra keeps one only when every quarter's revenue and net income it prints that
// a newer release prints too agrees with that newer print (the newer release's year-earlier column is the check: at least
// one such figure is needed); a kept one only fills: three-month figures no newer release prints, from a table in which a
// figure agreed (no cumulative period: a nine months read from another table made a solar maker's FY2022 revenue 821,525
// for 7,468,610), and balance sheets at dates no newer document prints; overlayBalances then puts them in only where the
// statements hold no cash and no borrowings at that date.
export const EXTRA_Q = 12;
const FILL_CHECK = /^(revenue|net_income)$/;
/** the `extra` documents of htmlDocs checked against the others (see above): [docs] with the extra ones verified and trimmed,
 *  and `rejected` [{ doc, why }] */
export function verifyExtra(docs) {
  const key = (f) => `${f.concept}|${f.months}|${snap(f.end)}`, newer = docs.filter((d) => !d.extra), at = new Map(), dates = new Set();
  for (const d of newer) { for (const f of d.facts) (at.get(key(f)) ?? at.set(key(f), []).get(key(f))).push(f); for (const e of Object.keys(d.bs ?? {})) dates.add(snap(e)); }
  const out = [...newer], rejected = [];
  for (const d of docs.filter((x) => x.extra)) {
    const both = d.facts.filter((f) => f.months === 3 && FILL_CHECK.test(f.concept) && at.has(key(f)));
    const off = both.find((f) => at.get(key(f)).some((g) => Math.abs(g.value - f.value) > 0.5001 * Math.max(f.scale ?? 1, g.scale ?? 1) + 1e-9 * Math.abs(g.value)));
    if (!both.length || off) { rejected.push({ doc: d.doc, why: off ? `its ${off.concept} for the quarter to ${off.end} (${off.value}) differs from a newer release's` : 'it prints no quarter a newer release prints too' }); continue; }
    // (only quarters, and only from a table in which a figure agreed: a solar maker's older release also read a segment
    // table's "Net revenues | 100,925" as the group's Q3 2022, and its nine months as part of a year)
    const tables = new Set(both.map((f) => f.table)), fill = (fs) => fs.filter((f) => f.months === 3 && tables.has(f.table) && !at.has(key(f)));
    out.push({ ...d, facts: fill(d.facts), noUnit: fill(d.noUnit ?? []), classes: fill(d.classes ?? []), bs: Object.fromEntries(Object.entries(d.bs ?? {}).filter(([e]) => !dates.has(snap(e)))) });
  }
  out.rejected = rejected; out.skipped = docs.skipped;
  return out;
}

/** The balance sheets the 6-Ks print, one per date: the finest unit, the latest document among equals, every check ok.
 *  { <snapped date>: { b: readBalance, doc, date } } */
export function htmlBalances(docs) {
  const out = {};
  for (const d of docs) for (const [e, bs] of Object.entries(d.bs)) {
    const b = readBalance(bs);
    if (!b || Object.values(b.checks).some((x) => x !== 'ok')) continue;
    const k = snap(e), o = out[k];
    if (!o || bs.scale < o.scale || (bs.scale === o.scale && d.filed > o.filed)) out[k] = { b, doc: d.doc, filed: d.filed, date: e, scale: bs.scale, ccy: bs.ccy, ...(d.extra ? { extra: true } : {}) };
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
    // (POST-HOC 2026-12-02: an older `extra` release's balance sheet only where the statements hold no cash and no borrowings)
    if (x.extra && (h.series.cash_sti[i]?.value != null || h.series.total_debt[i]?.value != null)) return;
    const src = (rows) => rows.map((r) => `${x.doc} | table ${r.table} | ${r.label} | ${r.header} | ${r.raw}`);
    h.series.total_debt[i] = { value: x.b.debt, end, tag: '6-K balance sheet', how: 'the borrowing rows of its balance sheet', element: src(x.b.rows.debt).join(' ; ') || `${x.doc} (no borrowing row)`, xbrl: h.series.total_debt[i]?.value ?? null };
    h.series.leases[i] = { value: x.b.leases, end, tag: '6-K balance sheet', element: src(x.b.rows.lease).join(' ; ') || `${x.doc} (no lease row)` };
    // (POST-HOC 2026-12-02, item 27: current investments only, no row of prepayments or other assets)
    if (x.b.cash != null) h.series.cash_sti[i] = { value: x.b.cash + (x.b.sti ?? x.b.investCur ?? 0), end, tag: '6-K balance sheet', how: 'cash and cash equivalents plus current deposits and investments', element: x.doc };
    const xb = h.series.total_debt[i].xbrl;
    if (xb != null && Math.abs(xb - x.b.debt) > 0.1 * Math.max(x.b.debt, 1)) off.push(`${end}: XBRL ${xb}, 6-K ${x.b.debt}`);
  });
  if (off.length) for (const h of [st.fq, st.fin]) h.series.total_debt = h.series.total_debt.map((x) => (x?.value != null && x.tag !== '6-K balance sheet'
    ? { value: null, end: x.end, refused: `the borrowings its XBRL tags differ from the borrowing rows its 6-K balance sheets print (${off[0]}), so they are not used`, was: x.value } : x));
  return st;
}

// ---- half years ----
const HALF_FIELDS = { revenue: ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax'], gross_profit: ['GrossProfit'], operating_income: ['OperatingIncomeLoss'],
  net_income: ['NetIncomeLoss', 'ProfitLoss'], cfo: ['NetCashProvidedByUsedInOperatingActivities'], capex: ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets'], eps: ['EarningsPerShareDiluted'],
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
        // (POST-HOC 2026-12-06, the 6-K capex round: an H2 capex that is not positive is two different lines, as capexChecks)
        if (f === 'capex' && !(y.value - h1.value > 0)) per[f].set(y.end, { value: null, start: addDays(h1.end, 1), end: y.end, refused: `the year's ${y.value} less H1's ${h1.value} is not positive: not the same line`, was: y.value - h1.value });
      }
      if (per[f]?.size) break;
    }
  }
  // (POST-HOC 2026-12-06, sixth round) a half whose report prints net income and diluted EPS but no diluted count (a miner's
  // interim report: 'Diluted earnings per share 406.3 c', its EPS note gives the basic count only): its count is net income / EPS,
  // the site's fallback (engine/fairvalue.js), when the printed EPS's last digit moves it by under 0.5%; H2's count is then
  // day-weighted from it and the year's filed count as above, and H2's EPS net income / that count, never subtracted
  const tagD = HALF_FIELDS.diluted_shares[0], yd = [...periodsOfTag(rowsOf(cf, tagD, 'shares'), tagD, new Set(), true).values()].filter((x) => x.start && span(x.start, x.end) >= 350 && span(x.start, x.end) <= 380 && x.value > 0);
  for (const [e, h1] of per.eps ?? []) {
    const ni = per.net_income?.get(e)?.value, ev = h1.value, dec = (String(ev).split('.')[1] ?? '').length;
    if (per.diluted_shares?.has(e) || h1.derived || !(ni && ev) || Math.sign(ni) !== Math.sign(ev) || (0.5 * 10 ** -dec) / Math.abs(ev) > 0.005) continue;
    (per.diluted_shares ??= new Map()).set(e, { value: ni / ev, tag: tagD, start: h1.start, end: e, derived: 'net_income / eps (no diluted count printed)' });
    const y = yd.find((x) => x.start === h1.start);
    if (!y || per.diluted_shares.has(y.end)) continue;
    const d1 = span(h1.start, e) + 1, d2 = span(e, y.end);
    per.diluted_shares.set(y.end, { value: (y.value * (d1 + d2) - (ni / ev) * d1) / d2, tag: tagD, start: addDays(e, 1), end: y.end, derived: 'FY - H1', from: [{ value: y.value, accn: y.accn ?? null }, { value: ni / ev, accn: h1.accn ?? null }] });
  }
  const ends = [...new Set(Object.values(per).flatMap((m) => [...m.keys()]))].sort();
  const series = Object.fromEntries(Object.keys(HALF_FIELDS).map((f) => [f, ends.map((e) => per[f]?.get(e) ?? { value: null })]));
  series.fcf = ends.map((e, i) => (series.cfo[i].value != null && series.capex[i].value != null ? { value: series.cfo[i].value - series.capex[i].value, end: e, derived: 'cfo - capex' } : { value: null }));
  series.eps = series.eps.map((x, i) => (x.value != null ? x : series.net_income[i].value != null && series.diluted_shares[i].value > 0 ? { value: series.net_income[i].value / series.diluted_shares[i].value, end: ends[i], derived: 'net_income / diluted_shares' } : x));
  const half = (e) => { const s = series.revenue[ends.indexOf(e)]?.start ?? Object.values(per).map((m) => m.get(e)?.start).find(Boolean); return s && ends.includes(e) && Object.values(per).some((m) => m.get(e)?.derived === 'FY - H1') ? 'H2' : 'H1'; };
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
// POST-HOC 2026-12-02 (third round, item 18): a restatement is not a misread. Where the 6-K's figure for a year, or the sum of
// the year's four printed quarters, equals (within 2%, 1% for the quarters) what an EARLIER annual report filed for that
// year (`local`: every 20-F / 40-F value of it, the restated ones too), the company re-presented the year since (an AI
// cloud company's 2023 revenue: 20.9 million in its 2024 20-F, 9.8 million in its 2025 one, after more businesses went
// to discontinued operations): the latest annual report wins, the check passes with a note, and a fourth quarter worked
// out as the re-presented year less nine months printed on the old basis is left empty with the reason.
function annualValues(local, end) {
  if (!local) return [];
  return REV_TAGS.flatMap((t) => rowsOf(local, t)).filter((x) => /^10-K/.test(x.form) && x.start && Math.abs(span(x.end, end)) < 8 && span(x.start, x.end) >= 350).sort((a, b) => a.filed.localeCompare(b.filed));
}
export function checkForeign(st, merged, local = null) {
  const checks = [], refuse = [];
  const earlier = (end, v, tol) => annualValues(local, end).find((x) => Math.abs(x.val / v - 1) <= tol);
  const yearCell = (end) => { const i = st.fin.ends.findIndex((e) => Math.abs(span(e, end)) < 8); return i < 0 ? null : { i, rev: st.fin.series.revenue[i], ni: st.fin.series.net_income[i] }; };
  for (const x of merged.filter((m) => m.months === 12 && (m.concept === 'revenue' || m.concept === 'net_income_parent'))) {
    const y = yearCell(x.endReported ?? x.end), cell = x.concept === 'revenue' ? y?.rev : y?.ni;
    if (!cell || cell.value == null || /^6-K /.test(cell.element ?? '')) continue; // (no 20-F figure to check it against)
    if (x.value === 0 && cell.value === 0) { checks.push({ check: `6-K vs annual report, ${x.concept === 'revenue' ? 'revenue' : 'net income'}`, end: cell.end, sixK: 0, annual: 0, ok: true, doc: x.doc }); continue; } // (POST-HOC 2026-12-02: no revenue in either, a biotech's 0 / 0 was refused as NaN)
    const r = x.value / cell.value, ok = Math.abs(r - 1) <= 0.02;
    const was = !ok && x.concept === 'revenue' ? earlier(cell.end, x.value, 0.02) : null;
    checks.push({ check: `6-K vs annual report, ${x.concept === 'revenue' ? 'revenue' : 'net income'}`, end: cell.end, sixK: x.value, annual: cell.value, ok: ok || !!was, doc: x.doc,
      ...(was ? { restated: `the 6-K printed the year as the annual report filed ${was.filed} did (${was.val}, ${was.accn}); a later annual report re-presents it as ${cell.value}, which is used` } : {}) });
    if (!ok && !was && x.concept === 'revenue') refuse.push(`the revenue of the year to ${cell.end} printed in a 6-K (${x.value}, ${x.doc}) is ${r.toFixed(4)} times the annual report's (${cell.value})`);
  }
  const q = st.fq;
  st.fin.ends.forEach((end, i) => {
    const year = st.fin.series.revenue[i];
    if (year?.value == null || !year.start) return;
    const qs = q.ends.map((e, j) => [e, q.series.revenue[j]]).filter(([e, c]) => c?.value != null && !c.derived && c.start >= year.start && e <= end && span(e, end) < 360);
    if (qs.length !== 4) return;
    const sum = qs.reduce((a, [, c]) => a + c.value, 0), ok = Math.abs(sum / year.value - 1) <= 0.01;
    // (or the year was re-presented more than once and the quarters sit on a basis between: the same company's 2024 quarters,
    // printed again in its 2025 releases, add up to 93.2 million, its 2025 20-F says 117.5 million and its 2026 one 91.5)
    const vals = annualValues(local, end), was = ok ? null : earlier(end, sum, 0.01) ?? (new Set(vals.map((x) => x.val)).size > 1 && Math.abs(sum / year.value - 1) <= 0.05 ? vals[0] : null);
    checks.push({ check: 'four printed quarters vs the year, revenue', end, quarters: sum, year: year.value, ok: ok || !!was,
      ...(was ? { restated: `the quarters add up to the year as the annual report filed ${was.filed} printed it (${was.val}); a later annual report re-presents the year as ${year.value}` } : {}) });
    if (was) { // (its fourth quarter would mix the two bases)
      const k = q.ends.findIndex((e) => Math.abs(span(e, end)) < 8);
      if (k >= 0) for (const [f, cells] of Object.entries(q.series)) if (cells[k]?.value != null && cells[k].derived && !PER_SHARE_Q.has(f))
        cells[k] = { value: null, start: cells[k].start, end: cells[k].end, refused: `the year to ${end} was re-presented in a later annual report (revenue ${year.value}, first ${was.val}): the year less the nine months printed on the earlier basis is not the quarter`, was: cells[k].value };
    }
    // (a re-presented year whose printed quarters are further off: they sit on more than one basis, the restated comparatives
    // beside the first prints (a gold miner's 2024 after its acquisitions and disposals: 1,298.5 million against 912.8 re-presented,
    // 1,514.1 first): that year's quarters are left empty with the reason, its later years still checked; the company is not refused)
    const mixed = !ok && !was && new Set(vals.map((x) => x.val)).size > 1;
    if (mixed) {
      checks.at(-1).restated = `the year was re-presented (${[...new Set(vals.map((x) => x.val))].join(', ')} across its annual reports) and its quarters add up to ${sum}: they are left empty`;
      for (const [e] of qs) { const k = q.ends.indexOf(e); for (const [f, cells] of Object.entries(q.series)) if (cells[k]?.value != null && !PER_SHARE_Q.has(f)) cells[k] = { value: null, start: cells[k].start, end: cells[k].end, refused: `the year to ${end} was re-presented in a later annual report (revenue ${[...new Set(vals.map((x) => x.val))].join(' then ')}) and its printed quarters add up to ${sum}, on more than one basis`, was: cells[k].value }; }
      const k4 = q.ends.findIndex((e) => Math.abs(span(e, end)) < 8);
      if (k4 >= 0) for (const [f, cells] of Object.entries(q.series)) if (cells[k4]?.value != null && !PER_SHARE_Q.has(f)) cells[k4] = { value: null, start: cells[k4].start, end: cells[k4].end, refused: `the year to ${end} was re-presented and its quarters sit on more than one basis`, was: cells[k4].value };
    }
    if (!ok && !was && !mixed) refuse.push(`the four quarters of revenue printed for the year to ${end} add up to ${sum}, the year to ${year.value}`);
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
  // (POST-HOC 2026-12-02, third round: a near-zero diluted EPS of the other sign, within 0.05 of net income / diluted shares and
  // printed alike in two documents, stands: the diluted numerator removes the convertible notes' fair-value gain, a
  // ride-hailing company's Q1 2026 'Diluted $ (0.01)' beside 'Basic $ 0.03' on a profit of $136 million)
  const flip = Math.abs(x.value) <= 0.05 && Math.abs(x.value - u) <= 0.05 && m.agree >= 1;
  if (k !== 1 && [k, 1 / k].some((f) => Math.abs(r / f - 1) <= 0.1)) return null;
  if (merged.some((y) => /^eps_diluted/.test(y.concept) && y.months > 3 && y.end === e && near(y.concept === 'eps_diluted_ads' ? y.value / k : y.value, x.value))) return null;
  // (POST-HOC 2026-12-06, decided by the main session, reported to the owner) a printed diluted EPS far from net income / diluted shares
  // stands when it is printed alike in two documents or more AND the quarter's statement prints a fair-value or mark-to-market gain on
  // convertibles, derivatives or financial instruments, or preferred dividends (foreign.js 'fv_gain', 'pref_div'), that explains the
  // gap: IAS 33.59 / ASC 260-10-45 take such a gain out of the diluted numerator (and add the shares), so the gap (net income less
  // diluted EPS x diluted shares) is within half and twice the gain plus the dividends. A uranium developer's Q2 2026: 'Diluted loss per
  // share (0.02)' on a profit of 74,545 thousand, 'Mark-to-market gain (loss) on convertible debentures 96,465' (its EPS note: diluted
  // net loss (13,838)); a data-centre operator's Q4 2025: diluted (0.00) on 299,834 to its ordinary shareholders, 'Changes in the fair
  // value of financial instruments 287,384'.
  const sh = merged.find((y) => y.concept === 'shares_diluted' && y.months === 3 && y.end === e)?.value;
  const at = (c) => merged.find((y) => y.concept === c && y.months === 3 && y.end === e && y.doc === m.doc) ?? merged.find((y) => y.concept === c && y.months === 3 && y.end === e);
  const g = at('fv_gain'), pd = at('pref_div'), gap = sh > 0 ? (u - x.value) * sh : null, take = (g?.value > 0 ? g.value : 0) + Math.abs(pd?.value ?? 0);
  if (m.agree >= 1 && gap > 0 && take > 0 && take >= 0.5 * gap && take <= 2 * gap)
    return `printed alike in ${m.agree + 1} documents, and the quarter's ${[g?.value > 0 && `'${g.label}' ${g.value}`, pd && `'${pd.label}' ${Math.abs(pd.value)}`].filter(Boolean).join(' and ')} explain(s) the gap of ${Math.round(gap)} between net income and diluted EPS x diluted shares: diluted EPS takes such a gain (or preferred dividends) out of its numerator`;
  if (!(x.value === 0 || Math.sign(x.value) === Math.sign(u) || flip)) return null;
  if (!((r >= 0.6 && r <= 1.6) || Math.abs(x.value - u) <= 0.05)) return null;
  if (share && adsRow && k !== 1 && share.doc === adsRow.doc && Math.abs(adsRow.value - k * share.value) <= 0.0051 * (k + 1)) return `printed per share (${share.value}) and per ADS (${adsRow.value} = ${k} x) in the same document`;
  if (m.agree >= 1) return `printed alike in ${m.agree + 1} documents`;
  // (POST-HOC 2026-12-02, third round) a fourth quarter printed once is confirmed by the year's printed EPS less the nine
  // months' printed EPS, to the cent (a shoe maker's two-class Q4 2025: Class A 0.21 = 0.61 - 0.40, its net income / Class
  // A diluted shares 0.2306 because Class B takes a tenth-share of the profit)
  const fy = merged.find((y) => y.concept === 'eps_diluted' && y.months === 12 && y.end === e), nine = merged.find((y) => y.concept === 'eps_diluted' && y.months === 9 && y.end === snap(monthsBack(e, 4).replace(/-01$/, '-28')));
  if (share && fy && nine && Math.abs(fy.value - nine.value - x.value) <= 0.0101) return `the year's printed EPS (${fy.value}) less the nine months' (${nine.value})`;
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

/** POST-HOC 2026-12-02 (third round, item 16): the fourth quarter's diluted EPS where no 6-K prints it. statements.js q4Eps
 *  works it out as Q4 net income to common / Q4 diluted shares (the year's count less the nine months', day-weighted).
 *  Two more checks on the year's PRINTED figures (`local`: the facts with the 6-K's injected):
 *   counts     where both the nine months' diluted count and the three quarters' are printed, the Q4 count worked out from
 *              each must agree within 2%; otherwise the counts the company printed are not consistent and Q4 EPS is left
 *              empty with the reason (a drone maker: 42.9M from the nine months, 50.1M from the quarters).
 *   numerator  where the year's printed diluted EPS x its diluted count is not its net income to common (beyond 1% and the
 *              EPS's rounding: the company's EPS numerator deducts something, a Korean telecom's hybrid-bond interest,
 *              388.7 against 408.4 billion won), net income / shares would overstate the quarter: Q4 EPS is the year's
 *              printed EPS less the nine months' (or the three quarters'), and only when every diluted count printed for
 *              the year's periods is within 1% of the year's (EPS adds up only on a steady count) and the subtraction's
 *              rounding is under 5% of the result; otherwise empty with the reason. */
export function q4Checks(st, local) {
  const fq = st.fq, fin = st.fin, days = (s, e) => span(s, e) + 1;
  const printed = (tag, unit, start, end) => rowsOf(local, tag, unit).filter((x) => x.start === start && Math.abs(span(x.end, end)) <= 8).sort((a, b) => b.filed.localeCompare(a.filed))[0] ?? null;
  const dec = (v) => { const s = String(v); return s.includes('.') ? s.split('.')[1].length : 0; };
  fin.ends.forEach((end, j) => {
    const i = fq.ends.indexOf(end), Y = fin.series.diluted_shares?.[j], yEps = fin.series.eps?.[j];
    if (i < 0 || !(Y?.value > 0) || Y.derived || !Y.start) return;
    const e = fq.series.eps[i];
    if (e?.value != null && !e.derived) return; // (printed)
    const qs = fq.ends.map((_, k) => k).filter((k) => k !== i && fq.ends[k] > Y.start && fq.ends[k] < end);
    const q3 = qs.length ? fq.ends[qs.at(-1)] : null;
    if (!q3) return;
    const dQ4 = span(q3, end), dY = days(Y.start, end);
    const qc = qs.map((k) => fq.series.diluted_shares?.[k]).filter((c) => c?.value > 0 && !c.derived && c.start);
    const nine = printed('WeightedAverageNumberOfDilutedSharesOutstanding', 'shares', Y.start, q3);
    const fromNine = nine ? (Y.value * dY - nine.val * (dY - dQ4)) / dQ4 : null;
    const fromQs = qc.length === 3 ? (Y.value * dY - qc.reduce((a, c) => a + c.value * days(c.start, c.end), 0)) / dQ4 : null;
    const refuse = (why) => { fq.series.eps[i] = { value: null, start: e?.start ?? addDays(q3, 1), end, ...(e?.value != null ? { refused: why, was: e.value } : { missing: why }) }; };
    // (a quarter of loss has no dilution, IAS 33.43: its diluted EPS is the loss / its BASIC count, which is additive where the
    // diluted counts are not; the basic count worked out from the year's and the nine months' printed basic counts, kept when
    // within 10% of the year's: an AI cloud company's Q4 2025, its diluted counts swinging with the quarters' profit or loss)
    const nicQ = fq.series.net_income_common?.[i];
    if (fromNine != null && fromQs != null && Math.abs(fromNine / fromQs - 1) > 0.02 && nicQ?.value < 0) {
      const yb = printed('WeightedAverageNumberOfSharesOutstandingBasic', 'shares', Y.start, end), nb = printed('WeightedAverageNumberOfSharesOutstandingBasic', 'shares', Y.start, q3);
      const qb = yb && nb ? (yb.val * dY - nb.val * (dY - dQ4)) / dQ4 : null;
      if (qb > 0 && Math.abs(qb / yb.val - 1) <= 0.1) {
        fq.series.eps[i] = { value: nicQ.value / qb, unrounded: nicQ.value / qb, start: addDays(q3, 1), end, derived: 'net loss / Q4 basic shares',
          numerator: `a quarter of loss has no dilution: the loss ${nicQ.value} / the fourth quarter's basic count ${Math.round(qb)} (the year's ${yb.val} less the nine months' ${nb.val}, day-weighted); its diluted counts are not consistent (${Math.round(fromNine)} from the nine months, ${Math.round(fromQs)} from the quarters)` };
        return;
      }
    }
    if (fromNine != null && fromQs != null && Math.abs(fromNine / fromQs - 1) > 0.02)
      return refuse(`no Q4 EPS: the diluted share counts printed for the year are not consistent (the fourth quarter's count works out at ${Math.round(fromNine)} from the year's ${Y.value} and the nine months' ${nine.val}, at ${Math.round(fromQs)} from the three quarters')`);
    const nic = fin.series.net_income_common?.[j]?.value;
    if (yEps?.value == null || yEps.derived || nic == null || !nic) return;
    const tol = 0.01 + 0.0051 / Math.abs(yEps.value);
    if (Math.abs((yEps.value * Y.value) / nic - 1) <= tol) return; // (its numerator is its net income: net income / shares stands)
    const off = `the year's diluted EPS ${yEps.value} x its diluted shares ${Y.value} is not its net income to common ${nic}: the company's EPS numerator is not its net income`;
    const e9 = printed('EarningsPerShareDiluted', 'USD/shares', Y.start, q3);
    const qe = qs.map((k) => fq.series.eps[k]).filter((c) => c?.value != null && !c.derived);
    const nineEps = e9 ? { value: e9.val, how: `the nine months' printed ${e9.val}`, d: [e9.val] } : qe.length === 3 ? { value: qe.reduce((a, c) => a + c.value, 0), how: `the three quarters' printed ${qe.map((c) => c.value).join(' + ')}`, d: qe.map((c) => c.value) } : null;
    const counts = [...qc.map((c) => c.value), ...(nine ? [nine.val] : []), ...(fromNine != null ? [fromNine] : fromQs != null ? [fromQs] : [])];
    if (!nineEps) return refuse(`no Q4 EPS: ${off}, and no nine months' EPS is printed to take from the year's`);
    if (!counts.length || counts.some((c) => Math.abs(c / Y.value - 1) > 0.01)) return refuse(`no Q4 EPS: ${off}, and the diluted share count moved over the year (${counts.map(Math.round).join(', ')} against the year's ${Y.value}), so the year's EPS less the nine months' is not the quarter's`);
    const v = +(yEps.value - nineEps.value).toPrecision(12), err = [yEps.value, ...nineEps.d].reduce((a, x) => a + 0.5 * 10 ** -dec(x), 0);
    if (!v || err > 0.05 * Math.abs(v)) return refuse(`no Q4 EPS: ${off}, and the year's EPS less the nine months' (${v}) is too small for their rounding`);
    fq.series.eps[i] = { value: v, start: addDays(q3, 1), end, derived: 'FY EPS - 9M EPS', from: [{ value: yEps.value, tag: yEps.tag ?? null, accn: yEps.accn ?? null }, { value: nineEps.value }],
      numerator: `${off}; the quarter is the year's printed EPS less ${nineEps.how}, the diluted counts printed for the year within 1% of the year's (${counts.map(Math.round).join(', ')})` };
  });
  return st;
}

/** POST-HOC 2026-12-06 (rule B, decided by the main session, reported to the owner): a company with no annual report yet (listed on its
 *  6-Ks alone: a Korean chip maker's ADSs) has no fiscal year to take its first quarter from; its second-quarter report prints the six
 *  months and the three months to June, so Q1 = H1 - Q2 for each line printed for both (a weighted share count day-weighted: (H1 x
 *  its days - Q2 x its days) / Q1's days; EPS never subtracted: net income / that count), where no Q1 is printed. Only until its first
 *  annual report (the caller checks). Each such figure is marked `h1LessQ2` with the two it came from. */
export function h1LessQ2(merged) {
  const out = [...merged], has = new Set(merged.filter((x) => x.months === 3).map((x) => `${x.concept}|${x.end}`));
  for (const h of merged) {
    if (h.months !== 6 || /^eps/.test(h.concept)) continue;
    const q2 = merged.find((x) => x.concept === h.concept && x.months === 3 && x.end === h.end), end = addDays(monthsBack(h.end, 3), -1);
    if (!q2 || has.has(`${h.concept}|${end}`) || q2.ccy !== h.ccy) continue;
    const dH = span(monthsBack(h.end, 6), h.end) + 1, dQ2 = span(monthsBack(h.end, 3), h.end) + 1, dQ1 = dH - dQ2;
    const value = /^shares_/.test(h.concept) ? (h.value * dH - q2.value * dQ2) / dQ1 : +(h.value - q2.value).toPrecision(15);
    out.push({ ...h, months: 3, end, endReported: end, value, agree: 0, disagree: [], label: `${h.label} (six months ${h.value} less three months ${q2.value}: no annual report yet)`, h1LessQ2: [h.value, q2.value] });
    has.add(`${h.concept}|${end}`);
  }
  return out;
}

/** POST-HOC 2026-12-06 (the 6-K capex round, decided by the main session): a quarter's capex worked out by subtraction (9M - H1,
 *  FY - 9M: cash-flow statements are printed year to date) is kept only where the two figures are the same line. statements.js
 *  subtracts within one tag and one fiscal year, in the reporting currency (the 6-K figures are read in it, inUsd translates
 *  after); what it cannot see is a 6-K line and an annual-report element under one tag that hold different things: a silver
 *  miner's 6-K prints 'Expenditures on mining interests' and 'Acquisition of property, plant and equipment' (163.2 million for
 *  the nine months of 2025), its 40-F tags only the second (62.1 million for the year), so its fourth quarter came out at -101.1.
 *  A part of capex (PP&E, intangibles, software) worked out by subtraction is refused, with the quarter's capex and free cash
 *  flow, when it is not positive, or when its year comes from the annual report and a 6-K prints the same line for that year
 *  differently (beyond 2% and its rounding). The cells keep the reason (`refused`) and the value refused (`was`). */
export function capexChecks(st, merged) {
  const q = st.fq, PARTS = ['capex_ppe', 'capex_intangible', 'capex_software'];
  const tagOf = (x) => (x.concept === 'capex_other' ? 'PaymentsToAcquirePropertyPlantAndEquipment' : HTML_TAGS[x.concept]);
  q.ends.forEach((e, i) => {
    const why = [];
    for (const f of PARTS) {
      const c = q.series[f]?.[i];
      if (!c?.derived || c.value == null) continue;
      if (!(c.value > 0)) { why.push(`${c.tag} ${c.derived} = ${c.value} (${(c.from ?? []).map((p) => p?.value).join(' less ')}): not positive, so the two are not the same line`); continue; }
      const y = (c.from ?? []).find((p) => p?.start && span(p.start, p.end) >= 350);
      if (!y || /^6-K /.test(y.element ?? '')) continue;
      // (a release's bare 'Capital expenditures' total is not compared with the PP&E part: a car maker's 943 million is its PP&E 485 plus intangibles 458)
      const six = merged.find((x) => x.months === 12 && x.concept !== 'capex_other' && tagOf(x) === y.tag && Math.abs(span(snap(x.endReported ?? x.end), snap(y.end))) < 8);
      const tol = 0.02 * Math.abs(y.value) + 0.5001 * (six?.scale ?? 1);
      if (six && Math.abs(Math.abs(six.value) - y.value) > tol) why.push(`${c.tag} for the year to ${y.end}: ${y.value} in the annual report, ${Math.abs(six.value)} on the 6-K line '${six.label}' (${six.doc}): not the same line, so the year less the ${c.derived.split(' - ')[1]} is not the quarter`);
    }
    if (!why.length) return;
    const refuse = (f) => { const c = q.series[f]?.[i]; if (c?.value != null) q.series[f][i] = { value: null, start: c.start, end: c.end, refused: `no capex for the quarter: ${why.join('; ')}`, was: c.value }; };
    for (const f of [...PARTS, 'capex', 'fcf', 'fcf_continuing']) refuse(f);
  });
  return st;
}

/** POST-HOC 2026-12-02 (third round, item 16): a company with no minority shareholders files its year under NetIncomeLoss
 *  while its 6-Ks print only the group line ('Net loss for the period'): that line is its net income for each period
 *  with no parent line, so Q4 = the year less the nine months can be made under one tag (a drone maker's Q4 2025 net
 *  income and EPS were empty). Only when its latest annual report (`ni`, NetIncomeLoss) tags no non-controlling interest
 *  for that year, or one of 0, and any ProfitLoss of that year equals its NetIncomeLoss. */
export function groupAsParent(merged, ni, nci, pl) {
  if (!ni || (nci && nci.end === ni.end && nci.val) || (pl && pl.end === ni.end && pl.val !== ni.val)) return merged;
  const has = new Set(merged.filter((y) => y.concept === 'net_income_parent' || y.concept === 'net_income_common').map((y) => `${y.months}|${y.end}`)); // (a printed line to the shareholders comes first)
  return [...merged, ...merged.filter((x) => x.concept === 'net_income' && !has.has(`${x.months}|${x.end}`))
    .map((x) => ({ ...x, concept: 'net_income_parent', label: `${x.label} (the group's: no minority shareholders in its annual report)` }))];
}

const PER_SHARE_Q = new Set(['diluted_shares', 'shares_outstanding']);

// ---- one company ----
const hasQuarterly6K = (cf, minEnd) => Object.values(cf?.facts?.['us-gaap'] ?? {}).some((t) => Object.values(t.units ?? {}).some((xs) => xs.some((x) => x.form === '10-Q' && x.start && x.end >= minEnd && span(x.start, x.end) >= 80 && span(x.start, x.end) <= 100)));

/** One foreign filer: { freq: 'quarterly' | 'half-year' | null, reason, s } (s: the file, null when refused). ctx: get
 *  (SEC getter, FRED too), fx (foreign-shariah.js fxRates), today. */
export function foreignStatements(cik, sub, cf, { get, fx, today = new Date().toISOString().slice(0, 10) }) {
  const fye = +String(sub?.fiscalYearEnd ?? '1231').slice(0, 2) || 12, sic = sub?.sic ?? null;
  const base = { cik, name: sub?.name ?? cf?.entityName ?? null, sic, kind: kindOf(sic) };
  const none = (reason, more = {}) => ({ freq: null, reason, s: null, ...more });
  let ccy = reportingCcy(cf);
  const otherCcy = cf && ccy ? otherCurrencyFilings(cik, cf, ccy, get) : new Map(), notes = [...otherCcy.values()]; // (POST-HOC 2026-12-02, item 31)
  let local = cf ? localFacts(cf, ccy, otherCcy) : { facts: { 'us-gaap': {} } }, revLine = null;
  if (cf) { const sr = statementRevenueElement(cik, sub, get); ({ local } = useStatementRevenue(local, sr)); revLine = sr; }
  const minEnd = addDays(today, -200), xbrlQ = cf && hasQuarterly6K(local, minEnd);
  let docs = [], merged = [], bals = {};
  const where = new Map(); // a 6-K figure's exhibit, table, row and column, for the derived values' inputs
  if (!xbrlQ) {
    docs = verifyExtra(htmlDocs(cik, sub, get, { ccy, fyeMonth: fye, since: addDays(today, -3 * 365 - 90) }));
    if (docs.rejected.length) notes.push(`${docs.rejected.length} older 6-K document(s) not read, their figures differing from a newer release's (another basis or currency): ${docs.rejected.slice(0, 3).map((x) => `${x.doc} (${x.why})`).join('; ')}`);
    if (docs.skipped?.length) notes.push(`${docs.skipped.length} 6-K document(s) not read, in another currency than the reporting one: ${docs.skipped.slice(0, 3).join('; ')}`);
    ccy ??= docs.map((d) => Object.values(d.bs).map((b) => b.ccy).find(Boolean) ?? d.ccy).find(Boolean) ?? null;
    if (!cf) local = localFacts({ facts: {} }, ccy);
  }
  if (!ccy) return none('reporting currency not found (no annual XBRL, no currency stated in the 6-K statements)');
  if (ccy !== 'USD' && !H10[ccy]) return none(`reports in ${ccy}, which FRED's H.10 does not quote`);
  let ads = { k: null, src: 'unknown' };
  if (docs.length) {
    // (POST-HOC 2026-12-02, third round) a twelve-month column that does not end in the fiscal year's last month is no fiscal
    // year: a solar maker's Q2 2024 release headed its six months 'For the year ended Jun 30, 2024' (47,097,329, the figure
    // its other releases print for the six months), and a trailing-twelve-month column would de-cumulate as a year
    anchorUnits(docs, fye);
    merged = fiscalYearsOnly(parentFollowsGroup(represented(arbitrate(merge(docs)))), fye);
    if (!annualOf(sub)) merged = h1LessQ2(merged); // (rule B, POST-HOC 2026-12-06: until the first annual report)
    const tc = twoClass(docs, merged); // (POST-HOC 2026-12-02, item 29)
    if (tc.k) { merged = tc.merged; notes.push(`share counts in Class A equivalents: ${tc.how}`); }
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
    else merged = groupAsParent(merged, last('NetIncomeLoss'), nci, pl);
    const ex = htmlExtracts(merged, { ads: ads.k, starts });
    for (const e of ex) for (const f of e.facts) where.set(`${e.accn}|${f.tag}|${f.start}|${f.end}`, f.element);
    local = inject(local, ex, () => false).cf;
    bals = htmlBalances(docs);
  } else ads = adsFor(cik, sub, get, today)();
  if (ads.error) return none(`reader error: ${ads.error}`); // POST-HOC 2026-12-08 (C1): a failed fetch, counted with the reader errors
  if (!ads.k) return none('the US-listed security is an ADS whose ratio to the ordinary shares is not stated in the 20-F cover, the 6-Ks or the 8-A12B');
  const st = capexChecks(q4Checks(epsChecks(overlayBalances(buildStatements(local, { sic, annual: annualReports(sub, get), fyFacts: cf }), bals), merged, ads.k), local), merged); // (capexChecks: POST-HOC 2026-12-06) // (intangibles in capex: the rule for every filer, POST-HOC 2026-12-06)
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
  const { checks, refuse } = checkForeign(st, merged, local);
  const fxSrc = ccy === 'USD' ? null : `FRED ${H10[ccy]} (H.10 noon rates): flows and per-share figures at the average daily rate of their period, the balance sheet at the rate of its date (IAS 21.39-40)`;
  const foreign = { ccy, ads: ads.k, adsSource: ads.src, fx: fxSrc, path: xbrlQ ? '6-K XBRL' : docs.length ? '6-K HTML' : 'annual XBRL only', docs: docs.length, checks, ...(revLine ? { revenueLine: `${revLine.as}: '${revLine.label}'` } : {}), ...(notes.length ? { notes } : {}) };
  if (refuse) return none(refuse, { foreign });
  const fh = halfYears(local), recent = (h) => h.ends.some((e, i) => e >= minEnd && (h.series.revenue[i]?.value != null || h.series.net_income[i]?.value != null));
  // (POST-HOC 2026-12-06, sixth round) the half years' cells named by their own form too: a miner's H1 6-K was '10-Q' on its page
  for (const cells of Object.values(fh.series)) for (const c of cells) { own(c); for (const p of Array.isArray(c?.from) ? c.from : []) own(p); }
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
    const h = v.period.startsWith('FY') ? s.fin : /^H[12] /.test(v.period) ? s.fh : s.fq, i = h.ends.findIndex((e) => Math.abs(span(e, v.end)) < 8);
    const c = i < 0 ? null : h.series[v.field][i], got = c?.local ?? null;
    const tol = v.field === 'eps' ? 0.0051 : 0.5001 * (v.unit ?? 1);
    return { field: v.field, period: v.period, want: v.value, got, ok: got != null && Math.abs(got - v.value) <= tol, where: v.where };
  }).concat(g.ads ? [{ field: 'ads', want: g.ads, got: s.foreign?.ads ?? null, ok: s.foreign?.ads === g.ads }] : []);
}

// ---- the run ----
export function fredGetter(
  fetch = (url) => execFileSync('curl', ['-s', '--fail', '--max-time', '60', url], { maxBuffer: 1 << 26 }).toString(), // no contact header: it is SEC's
  wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms),
) {
  const memo = new Map();
  return (url) => {
    // 2026-12-02 (C4): a timeout used to read as one company's "reader error" and drop it from the site quietly; now three
    // tries, then the whole run stops (the "FRED series" message is rethrown by main; test/sec-foreign-fred.test.js)
    for (let i = 0; !memo.has(url); i++) {
      try { memo.set(url, fetch(url)); }
      catch (e) { if (i === 2) throw new Error(`FRED series ${url} did not answer after 3 tries: ${e.message.split('\n')[0]}`); wait(5000 * (i + 1)); }
    }
    return memo.get(url);
  };
}

// ---- today's share count from the latest results exhibit (POST-HOC 2026-12-06, C1 outside check) ----
// A foreign filer's share count on the site was TradingView's saved one, which lags its 6-Ks by a quarter (a 20-F filer:
// its count of 30 June against the count at 30 September printed in its 6-K of November, 7% more; market value and P/S
// 7% low). The rule: the count of all the company's outstanding shares that the latest quarter's
// results exhibit prints WITH ITS DATE, in one of the sentence forms below (no table is read: a balance sheet's two
// columns of counts do not say which date is which), dated on or after that quarter's end; divided by the ordinary shares
// per ADS; kept only within 25% of that quarter's filed weighted diluted count (a misread, or one class only). Written to
// the statements file as `sharesNow`; quotes.js newerCount lays it over the saved quote when it is the newer.
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DATE = `((?:${MONTHS.join('|')}) \\d{1,2},? \\d{4}|\\d{1,2} (?:${MONTHS.join('|')}) \\d{4})`, N = '(\\d{1,3}(?:,\\d{3}){2,})(?![,.]?\\d| thousand| million| billion)', AT = '(?:as of|as at|at|on)';
const COUNT_FORMS = [ // [regex, index of the date group, index of the number group]
  [`(?:number of (?:[a-z]+ ){0,4}shares (?:of [a-z]+ stock )?(?:issued and )?outstanding|shares outstanding) ${AT} ${DATE},? (?:was|were|is) ${N}`, 1, 2],
  [`${AT} ${DATE},? the number of (?:[a-z]+ ){0,4}shares (?:of [a-z]+ stock )?outstanding (?:was|is) ${N}`, 1, 2],
  [`${AT} ${DATE},? (?:the company|the group|there) (?:had|has|were) ${N}(?: \\([^)]*\\))? (?:[a-z]+ ){0,2}(?:shares outstanding|outstanding shares)`, 1, 2],
  [`${N} (?:[a-z]+ ){0,2}shares (?:issued and )?outstanding ${AT} ${DATE}`, 2, 1],
  [`outstanding share data (?:as at |as of )?${DATE} common shares ${N}`, 1, 2],
  // POST-HOC 2026-12-06 (Rio Tinto): a dual-listed company prints both arms, in millions; the count is their sum (one ADR
  // = one plc share; the Limited's shares carry the same economic interest under the DLC). Its half-year report: 'At 30
  // June 2026 , Rio Tinto plc had 1,255.0 million ordinary shares in issue and held by the public, and Rio Tinto Limited
  // had 371.8 million shares in issue and held by the public'.
  [`${AT} ${DATE} ?,? (?:[a-z]+ ){1,3}plc had ([\\d,]+\\.\\d) million ordinary shares in issue(?: and held by the public)?,? and (?:[a-z]+ ){1,3}limited had ([\\d,]+\\.\\d) million shares in issue`, 1, [2, 3], 1e6],
].map(([re, d, n, k = 1]) => [new RegExp(re, 'gi'), d, [n].flat(), k]);
const isoOf = (d) => { const m = d.toLowerCase().replace(',', '').split(' '), [mo, dd, y] = /^\d/.test(m[0]) ? [m[1], m[0], m[2]] : m; return `${y}-${String(MONTHS.indexOf(mo) + 1).padStart(2, '0')}-${dd.padStart(2, '0')}`; };
/** [{ v, asOf, line }] newest first: the dated counts of all outstanding shares that `t` (a document's text) prints */
export function outstandingIn(t) {
  const out = [];
  for (const [re, d, n, k] of COUNT_FORMS) for (const m of t.matchAll(re)) {
    const cls = t.slice(Math.max(0, m.index - 200), m.index + m[0].indexOf(m[n[0]])).match(/\bclass ([a-z])\b(?![\s\S]*\bclass [a-z]\b)/i)?.[1].toUpperCase(); // the share class its line names, if any
    const x = { v: Math.round(n.reduce((a, g) => a + +m[g].replace(/,/g, ''), 0) * k), asOf: isoOf(m[d]), line: m[0].slice(0, 200), ...(cls ? { cls } : {}) };
    if (!out.some((o) => o.v === x.v && o.asOf === x.asOf)) out.push(x);
  }
  return out.sort((a, b) => b.asOf.localeCompare(a.asOf));
}
/** `sharesNow` for statements `s` (or `sharesNowWhy`), from the documents its latest quarter was read from */
// POST-HOC 2026-12-06 (Rio Tinto): a half-year filer's count from its latest half year's documents (before, none was read);
// several different counts on the newest date are added up only when each names its own share class ('Class A ordinary
// shares, ... 90,581,566 shares issued and outstanding as of June 30, 2026', 'Class B ...'); otherwise refused, with why.
export function sharesNowOf(s, read) {
  const fq = s?.fq?.ends?.length ? s.fq : s?.fh, i = (fq?.ends?.length ?? 0) - 1;
  if (i < 0) return {};
  const end = fq.ends[i], ads = s.foreign?.ads > 0 ? s.foreign.ads : 1, d = fq.series.diluted_shares?.[i]?.value;
  const docs = [...new Set(Object.values(fq.series).map((x) => x[i]?.element?.match(/https:\/\/\S+/)?.[0]).filter(Boolean))];
  const found = docs.flatMap((doc) => { let h; try { h = read(doc); } catch { return []; } return typeof h === 'string' ? outstandingIn(text(h)).map((x) => ({ ...x, doc })) : []; }).filter((x) => x.asOf >= end).sort((a, b) => b.asOf.localeCompare(a.asOf));
  if (!found.length) return { sharesNowWhy: `its results exhibit for the quarter ended ${end} prints no dated count of its outstanding shares in a form read` };
  const top = found.filter((y) => y.asOf === found[0].asOf), kinds = new Set(top.map((y) => y.v));
  if (kinds.size > 1 && !(top.every((y) => y.cls) && new Set(top.map((y) => y.cls)).size === top.length)) return { sharesNowWhy: `its results exhibit prints ${kinds.size} different counts dated ${found[0].asOf} (${[...kinds].join(', ')}), not one of all its shares` };
  const x = kinds.size > 1 ? { ...found[0], v: top.reduce((a, y) => a + y.v, 0), line: top.map((y) => y.line).join(' + ') } : found[0], v = x.v / ads;
  if (!(d > 0) || Math.abs(v / d - 1) > 0.25) return { sharesNowWhy: `the count printed (${x.v} as of ${x.asOf}${ads !== 1 ? `, ${v} ADS` : ''}) is over 25% from the quarter's weighted diluted count (${d})` };
  return { sharesNow: { v, asOf: x.asOf, ...(ads !== 1 ? { ordinary: x.v, ads } : {}), doc: x.doc, line: x.line } };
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
  // POST-HOC 2026-12-02 (Job A): the submissions record read again when older than SUB_MAX_AGE_MS, the company facts when
  // they lack a recent XBRL results filing (load-statements.js factsFor); before, both were kept for ever and a 6-K of
  // results filed after the first run was never read. `src` goes into the company's files for the earnings watcher.
  const one = (cik) => {
    const sub = sec(`https://data.sec.gov/submissions/CIK${cik}.json`, true, { maxAgeMs: SUB_MAX_AGE_MS });
    const { cf, src } = factsFor(cik, sub, sec, today);
    return { ...foreignStatements(cik, sub, cf, { get, fx, today }), src };
  };
  const summary = {}, syms = Object.entries(index).filter(([, r]) => r.type === 'foreign');
  for (const [k, [sym, row]] of syms.entries()) {
    let r;
    try { r = one(row.cik); } catch (e) { if (/SEC (refused|did not answer)|FRED series|Command failed: curl/.test(e.message)) throw e; r = { freq: null, reason: `reader error: ${e.message}`, s: null }; }
    const file = sym.replace(/[^A-Za-z0-9._-]/g, '_') + '.json';
    if (r.s) Object.assign(r.s, sharesNowOf(r.s, (u) => sec(u, false))); // today's share count (POST-HOC 2026-12-06, above)
    writeFileSync(`${out}/foreign/${file}`, JSON.stringify({ sym, at, freq: r.freq, reason: r.reason, ...(r.foreign ? { foreign: r.foreign } : {}), ...(r.s ?? {}), ...(r.src ? { src: r.src } : {}) }));
    const site = (r.freq === 'quarterly' || r.freq === 'half-year') && !r.reason; // (POST-HOC 2026-12-02: half years too)
    if (site) writeFileSync(`${out}/stocks/${file}`, JSON.stringify({ sym, at, ...r.s, src: r.src }));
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
  console.error(`\n${syms.length} foreign filers: on the site (quarterly, every check passed) ${n((x) => x.site)}, quarterly not on the site ${n((x) => x.freq === 'quarterly' && !x.site)}, half-year ${n((x) => x.freq === 'half-year')}, none ${n((x) => !x.freq)}, reader errors ${n((x) => x.reason?.startsWith('reader error'))}`);
  console.error(`golden: ${Object.entries(gOut).map(([t, rs]) => `${t} ${rs.filter((x) => x.ok).length}/${rs.length}`).join(', ')}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
