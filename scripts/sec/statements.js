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
//           intangible assets bought (PaymentsToAcquireIntangibleAssets: capex since POST-HOC 2026-12-06, below), securities.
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
//
// POST-HOC, 2026-12-01, after the comparison of Aziz Value computed on these statements against today's (TradingView)
// data: 138 of 596 US 10-K/10-Q filers moved more than 10% (scratchpad secswitch/). Each change answers a fault it showed:
//   Q4 EPS        the earnings release (8-K item 2.02, exhibit 99.1) is the company's own figure and wins over a derived
//                 Q4 EPS that differs beyond rounding: the release's column whose net income is the quarter's 10-K-based
//                 net income gives the EPS (McDonald's Q4 2025 was derived as 3,031,236.87 on share counts tagged in
//                 millions, the release says 3.03, 0000063908-26-000032; an oil producer's release prints its quarters oldest first, so
//                 the release's first number, 0.75, was Q1 2024's and the quarter's is -0.07, as derived). A release
//                 whose net income is not the 10-K's for the quarter means a later 10-K restated the year: the 10-K-based
//                 figure stays, flagged (applyReleases). A derived Q4 share count below half or above four times the
//                 year's is refused (an optical-parts maker's fiscal Q4 2026: -198.39 a share on 36.1M de-cumulated shares; its
//                 release says -84.65). A missing Q4 EPS is the year's less the three quarters', derived, when the share
//                 count held within 25% over the year (q4Eps). Net income to the
//                 parent is ProfitLoss less non-controlling interests when NetIncomeLoss is not tagged (Mastercard and
//                 Broadcom tag only ProfitLoss in 2025: no Q4 EPS could be derived). EPS filed per share class (Visa
//                 class A, Berkshire class A and B, Constellation class A) is read from the filing's own XBRL for the
//                 class the listed ticker is (scripts/sec/xbrl.js, load-statements.js).
//   sanity        refused, the reason kept on the value ({ value: null, refused, was }) and in `refused`, nothing put
//                 in its place: a quarter of revenue (or cost of revenue) worth more than 60% of its filed year (unless
//                 the year's four quarters add up to it within 1%: the cruise lines' 2020 is lumpy, not wrong), and a
//                 negative derived one (refuseQuarters); a 10-Q's figure for a full year never replaces the 10-K's (pick:
//                 a 10-Q tagged $1.83B for 2025 where the 10-K said $9.10B); a 10-K figure with a quarter's dates and no
//                 year of its own, not below the nine months, is the year, flagged `misdated` (redate: a defense contractor filed
//                 2025's $21.87B with quarter dates); weighted share counts tagged in thousands or millions are put
//                 back by the same filing's net income / (shares x EPS) (fixShareScale: McDonald's 713.5, a 2022 listing's
//                 2020 count 750); revenue - cost of revenue is refused as gross profit when gross profit less operating
//                 income exceeds the total operating expenses the company tags (plus impairments and restructuring) by
//                 more than 10% of revenue and half the gross profit, or when it tags benefits and claims costs over 10%
//                 of revenue beside the cost tag (partialCost: CVS's cost tag leaves out its health care costs, 44.2%
//                 for a real 14.2%).
//   history       fiscal years ending before the company's first 10-K are left out (`listed`, from load-statements.js:
//                 the owner's decision, the site values a company as listed; TradingView's prospectus years are not
//                 used). A successor issuer (8-K12B / 8-K12G3: a reorganisation or redomicile) keeps them.
//   definitions   decided by the owner, 2026-12-01: EBITDA = operating income + depreciation and amortisation + tagged
//                 impairment charges (AssetImpairmentCharges, else goodwill, intangible, long-lived asset, oil and gas
//                 property, real estate impairments added; impairmentOf), so a write-down does not swing it. FCF keeps
//                 equipment bought for operating leases in capex; purchases of leased vehicles (PaymentsToAcquire-
//                 LeasesHeldForInvestment, General Motors' for GM Financial) are that line too. Net debt includes lease
//                 liabilities (TradingView's definition, on which the engine's models were built): `leases` stays its
//                 own series here and scripts/site/shadow.js adds it to the borrowings.
//   brokers       a broker (SIC 6200-6299) that files neither net revenue nor net interest income takes the ordinary
//                 revenue tags (BlackRock, Nasdaq). Any other company that files revenue net of interest expense
//                 (RevenuesNetOfInterestExpense) has that as its revenue: card issuers and lenders filed under SIC 6199
//                 (American Express) were read on their fee revenue alone, a third to a tenth of the total.
//
// POST-HOC, 2026-12-01, second round: after the first round 124 of 596 filers still moved Aziz Value more than 10%
// (scratchpad secswitch2/). The coordinator decided these definitions from the evidence (the owner asked for that):
//   1 revenue     a broker (SIC 6200-6299) whose revenue is the gross sales of the assets it trades has its NET revenue:
//                 the filed net revenue when tagged (RevenuesNetOfInterestExpense, as before), else revenue less the
//                 cost of the assets sold (its cost of revenue, or the SellingExpense under which a digital-asset trader
//                 files its "transaction expenses"), when that cost is 90-110% of the revenue of the same period
//                 (assetsSold). Evidence: that trader's 2025 revenue of $60.4B was the coins it sold; less their cost it
//                 is $0.6B, the figure its P/S means the same as other companies' on. revenue_gross keeps the gross;
//                 a period of such a company with no cost tagged is left empty with the reason (never the gross).
//                 Card issuers and lenders under SIC 6199 stay on revenue net of interest expense.
//   2 EBITDA      operating income + D&A + tagged impairment charges, a combined restructuring-and-impairment line
//                 (RestructuringSettlementAndImpairmentProvisions, RestructuringCostsAndAssetImpairmentCharges) counting
//                 for them when larger (Air Products' fiscal 2025 "business and asset actions", $3.75B of mostly project
//                 write-downs, against $0.43B tagged as impairment), - gains (+ losses) on sales of businesses or assets
//                 (GAIN_TAGS) where the latest 10-K's calculation linkbase puts them inside operating income (Boeing's
//                 2025 operating income holds a $9.67B gain on the sale of its digital-aviation businesses). Where the
//                 10-K's calculation does not place a tagged gain, it is left in and the value flagged. EBITDA_DEF is
//                 the definition in one line, kept on every EBITDA value and in meta.ebitda.definition.
//   3 EPS         `discontinued` (IncomeLossFromDiscontinuedOperationsNetOfTax...) marks a period with discontinued
//                 operations; eps_continuing is then the filed continuing-operations EPS, else (net income to common -
//                 discontinued operations) / diluted shares, derived. eps stays the headline total. The models value on
//                 the continuing figure (scripts/site/shadow.js; Occidental's Q1 2026: 3.13 total with the OxyChem sale,
//                 0.05 from continuing operations).
//   4 capex       loader:CapexAllLines, first in the capex_ppe list: every purchase-of-PP&E line of the investing section
//                 of each filing's cash-flow statement, by element and label (scripts/sec/xbrl.js capexLines), summed,
//                 each component with its element; read (load-statements.js) when the latest 10-K's lines add up to more
//                 than the loader's tags gave for that year. Evidence: a satellite operator's main capex line is
//                 PaymentsForConstructionInProcess ($97.1M of $102.6M in 2025), which no tag list here read; the first
//                 standard tag found was its $5.5M of "other" equipment. Software and equipment bought for leases are
//                 added to it as to the plain PP&E tag.
//   5 Q4 EPS      without a filed or released figure, the derived Q4 EPS (net income to common / Q4 diluted shares) is
//                 kept only when the year's four quarters of net income to common add up to the year and the derived
//                 share count is a share count (half to four times the year's, and not below 90% of the shares
//                 outstanding at the quarter's start or end); else it is empty with the reason (q4Eps, q4Why). The
//                 year-less-three-quarters fallback is dropped: it disagreed with net income / shares.
//   6 the 60% rule a quarter worth over 60% of its year is still refused unless the year's four quarters add up to it,
//                 but the quarters are now taken across the line's tags (refuseQuarters after merging): per tag, years
//                 whose quarters were filed under another tag never added up, and real lumpy quarters were refused (an
//                 energy-storage maker's Q4 2024, $33.5M of $46.2M; a solar maker's first revenue, all in Q4 2024).
//   also, from this round's run (the (d) list): the revenue tag the latest 10-K's income statement uses comes first
//                 (an asset manager's Revenues tag, $0.57B, was a note's figure; its statement's total is $2.87B under
//                 RevenueFromContractWithCustomerExcludingAssessedTax); a revenue year tagged 0 beside quarters with revenue is refused (a
//                 bitcoin miner's fiscal 2026 10-K), and a filed EPS of the opposite sign to, or over 10 times away from,
//                 its period's net income to common / diluted shares is refused (epsAgrees: loss years tagged as positive
//                 EPS; a SPAC's own net income beside its target's restated EPS). Each keeps its reason; nothing replaces it.
//
// POST-HOC, 2026-12-01, fourth round: two faults found by hand on the owner's list (a 2026 listing's share count shown
// 1,000 times too big; a serial reverse-splitter whose per-share history came out in the millions of dollars a share):
//   share scale   fixShareScale also divides back a weighted count tagged 1,000 or 1,000,000 times TOO BIG (the filer
//                 printed 95,141,928 under the inline-XBRL scale of thousands), only when the corrected count is within
//                 a fifth to five times a share count outstanding the same filing tags.
//   split ledger  a pair of filings whose window holds splits already found is that basis change seen from an older
//                 filing, not another split: both were applied (a serial reverse-splitter: 1/84 and 1/24 dated by one
//                 filing, 2,016 times where the filings say 84; another company's two 2-for-1 splits counted three
//                 times, its EPS before 2023 halved). Shortest window first, a pair adds only the factor the splits
//                 inside its window do not account for, dated by the old filing of the first of them (detectSplits).
//   basis check   the ledger is checked against the filings it rests on (basisBreak): every share count filed twice for
//                 the same period (weighted diluted or basic, or outstanding), both put on today's basis, must agree
//                 within a factor of 1.4 (a scale error of 1,000 or 1,000,000 in one filing excepted: that is a tag, read
//                 elsewhere). A disagreement counts when a second share count of the same two filings is off by the same
//                 factor (within 3%): one stray fact is a tag error (a merger-year count in one 10-K), not a basis. Where
//                 they do not, a split no pair of filings or ratio tag names (a ratio over 100, or
//                 several splits between two filings) lies before the later filing: every per-share figure and share
//                 count (EPS, continuing-operations EPS, dividends per share, diluted and outstanding shares) filed
//                 before it is refused with the reason, and no earnings-release EPS filed before it is read. Values
//                 filed on or after it stay. A stock with no per-share history says why; never a figure on a wrong basis.
//
// POST-HOC, 2026-12-01, fifth round: the accuracy study of the SEC loader against figures read by hand from the filings
// (scratchpad d1/RESULT.md: 30 golden filings and 40 sampled disagreements with TradingView) found these faults:
//   debt          short-term borrowings left out beside a combined tag holding the long-term debt only, current
//                 maturities tagged per segment only, convertible notes and a secured term loan under tags the rule
//                 never read, short-term debt that was a company's only borrowing: scripts/site/debt.js balanceAt (its
//                 header), with `face` (the latest 10-K's balance-sheet debt lines, load-statements.js) given here. A
//                 balance-sheet debt line filed only per member of one axis (no total) is the sum of its members
//                 (xbrl.js candidates). Finance leases inside a borrowing tag that includes capital leases are not
//                 counted again in `leases` (scripts/site/shadow.js adds `leases` to the borrowings).
//   cash          cash_sti adds the largest current-securities tag the Shariah screen reads (debt.js balanceAt).
//   D&A           the largest of the D&A tags and of depreciation + amortisation of intangibles (daField), never a
//                 depreciation-only figure beside a fuller one.
//   vintage       where one of two filed periods was restated, a quarter is derived only from two of one vintage (no
//                 filing re-based the tag between them): the latest versions, else both as first reported (said), else
//                 none, refused with the reason (sameVintage).
//   shares        with no diluted weighted count tagged, the basic count when diluted EPS equals basic EPS wherever both
//                 are filed (basicAsDiluted).
//
// POST-HOC, 2026-12-02, the foreign filers' fourth round (an independent check of the third; tests in
// test/sec-foreign-round4.test.js):
//   EPS scale     epsAgrees: a filed EPS more than 10 times from net income to common / diluted shares stands when the
//                 numerator times 1,000 (or 1,000,000) gives the filed EPS within 2%: the numerator is tagged in thousands
//                 (a solar maker's FY2020 diluted numerator -232,367 for RMB -232,367 thousand: -232,367,000 / 171,438,853
//                 = -1.355 against its filed -1.36). `unrounded` takes the rescaled numerator; the note says so.
//   intangibles   buildStatements({ intangibles: true }) adds purchases of intangible assets (PaymentsToAcquireIntangibleAssets)
//                 to capex beside the plain PP&E tag, as capitalised software is: used for the foreign filers only
//                 (scripts/sec/foreign-statements.js), whose cash-flow statements print 'Purchase of intangible assets' where a US
//                 filer tags software; a US 10-K/10-Q filer's capex is unchanged. (Replaced by the one rule of POST-HOC 2026-12-06.)
//
// POST-HOC, 2026-12-02, after checking the fourth round's share-count rule against the filings (tests in
// test/sec-posthoc-1202.test.js):
//   net income    with neither NetIncomeLoss nor ProfitLoss tagged for a period, net income available to common stockholders
//                 (basic) is its net income when the period tags no preferred dividends (derive): Booking Holdings tags only
//                 that line since 2016 (10-K 0001075531-26-000009: FY2025 5,404,000,000), so every year's net income was empty.
//                 Only in a period with an EPS or a revenue filed: an aluminium maker's stray 2015-04-01..2016-03-31 figure
//                 would otherwise have become a second fiscal 2015.
//   EPS scale     epsAgrees' rescaled numerator is not taken when net income to common is within 10 times of the period's net
//                 income: the numerator is then on its own scale and the EPS is the figure tagged too big (an oilfield-services
//                 company's 10-Q EPS read as -1,910,000 beside a -1,676,000,000 net loss on 877,000,000 shares); it is refused,
//                 as before the fourth round. The thousands case it was written for stands (a solar maker's numerator
//                 -232,367 beside its net income of 230,384,653).
// POST-HOC 2026-12-06, streaming and royalty companies (the owner left it to us, progress/AZIZVALUE-PLAN.md; tests in
// test/sec-streams.test.js, each from the filings' quoted lines):
//   capex         at a company whose business is buying streams and royalties (STREAMERS, by CIK), the cash it pays for
//                 stream and royalty interests (capex_stream: PaymentsToAcquireRoyaltyInterestsInMiningProperties, else
//                 PaymentsToAcquireMineralRights; a foreign filer's 6-K line, foreign.js 'capex_stream') IS capex, added to
//                 its PP&E purchases; with no PP&E purchase tagged in any period it is the whole capex (Wheaton files none).
//                 Evidence, 2026-12-06: the three file the payments in investing activities and carry what they buy as
//                 depletable long-lived assets: Wheaton 40-F 2025 note 3.7, mineral stream interests 'stated at cost less
//                 accumulated depletion', 'depleted on a unit-of-production basis', cash flow 'Mineral stream interests
//                 (1,341,369)'; Franco-Nevada 40-F 2025, 'recorded at cost and capitalized as tangible assets with finite
//                 lives', 'Acquisition of royalty, stream and working interests (2,191.6)'; Royal Gold 10-K 2025, 'Acquisition of
//                 stream and royalty interests' (1,164,753) under PaymentsToAcquireMineralRights, 'depleted using the units of
//                 production method'. They are the only productive assets these companies buy, as a mine is a miner's: FCF
//                 without them is cash from operations, which adds back their depletion and pays for none of the growth
//                 the models then credit. Each period's own payments, as for every other company (no averaging: lumpy capex
//                 is the rule, not the exception, and the site smooths no one's). TradingView counts them too.
//                 Not for a miner that tags the same element (a gold miner's royalty payments to a streamer, 2011-2014: an
//                 obligation, not an asset bought), hence the list.
//
// POST-HOC 2026-12-06, capex: ONE rule for US and foreign filers (tests in test/sec-capex-1206.test.js). Before, the foreign reader
// added purchases of intangible assets to capex (as the first of software and intangibles: a company that printed both lost one)
// and a US filer's capex left them out, so the same line of two companies' cash flows counted on one side only.
//   capex         = purchases of PP&E + software + other intangible assets (capex_intangible: PaymentsToAcquireIntangibleAssets; a
//                 foreign filer's ifrs-full:PurchaseOfIntangibleAssetsClassifiedAsInvestingActivities or 6-K line 'Purchase of
//                 intangible assets'), each its own line, beside the plain PP&E tag or the investing section's PP&E lines (never
//                 beside PaymentsToAcquireProductiveAssets, which holds them already). buildStatements({ intangibles }) is true for
//                 every filer.
//   evidence      the US GAAP taxonomy's own capex aggregate, PaymentsToAcquireProductiveAssets (read as capex here for the
//                 companies that tag it): 'The cash outflow for purchases of and capital improvements on property, plant and
//                 equipment (capital expenditures), software, and other intangible assets'; IAS 7.16(a) names 'payments to acquire
//                 property, plant and equipment, intangibles and other long-term assets ... including those relating to
//                 capitalised development costs' as one class of investing payment. Companies: ASML 20-F 2025 (0001628280-26-011378),
//                 'Free cash flow ... is defined as net cash provided by operating activities ... minus purchase of property, plant
//                 and equipment ... and purchase of intangible assets'; Zillow 10-K 2025 (0001617640-26-000015), 'Adjusted free cash
//                 flow as net cash provided by operating activities adjusted for purchases of property and equipment, purchases of
//                 intangible assets, ...'; Comcast 10-K 2025 (0001628280-26-004994), 'funding our capital expenditures and cash
//                 paid for intangible assets', its line 'Cash paid for intangible assets ( 2,658 )' being 'software development';
//                 a CDN company tags its 'Capitalized internal-use software' under PaymentsToAcquireIntangibleAssets, so the
//                 owner's software rule (2026-12-01) was not applied to it. TradingView's capital expenditures include 'other
//                 assets'. Against: a wireless carrier's own free cash flow leaves its spectrum purchases out (T-Mobile 10-K 2025);
//                 they are counted here, as the licences its network cannot run without. The site's models value cash after the
//                 reinvestment that keeps the business running: a capitalised development cost or licence leaves cash from
//                 operations exactly as a machine does, and a company that capitalises the work would otherwise look richer than
//                 one that expenses it (the owner's reason for software).
//   NOT capex     emission allowances and energy credits bought to be surrendered (a power producer's 'Purchases of environmental
//                 allowances', 1,189 million for 2025: used up in operating, as fuel is, not a long-lived asset); and
//                 the line where the company's own label names a business acquisition (intangiblesWhyNot: 'Acquisitions, net of
//                 cash acquired', a chip-design software company's 16,681,257 thousand for FY2025, 10-K 0000883241-25-000028), and
//                 at a company that tags crypto assets (CryptoAsset*): its intangible purchases are digital assets held as
//                 investments (a bitcoin treasury's 22,072,759,000 for 2024).
//
// POST-HOC, 2026-12-06, after the site build of 6 December (tests in test/sec-posthoc-1206.test.js):
//   split ledger  a split is dated only by filings on its new basis (a pair of filings, a jump, the ratio tag), so a split
//                 effected after the latest 10-Q or 10-K was in no ledger until the next 10-Q: a flash-memory maker's 8-K of
//                 19 November 2026 (0001628280-26-075127, item 5.03, "to effect the previously announced 8-for-1 forward
//                 stock split") left its statements on the old basis beside post-split prices (Aziz Value 3.4 times the
//                 price, unranked). Now an item 5.03 8-K filed after the latest 10-Q / 10-K whose text effects an
//                 "N-for-M (forward | reverse) stock split" (announcedSplit; read by load-statements.js splitEightKs) is a
//                 split dated by that 8-K's filing date (buildStatements `announced`). A ledger split of the same ratio
//                 whose window holds that date, or dated by a filing up to 100 days before it (a 10-Q already on the new
//                 basis, the 8-K filed after it), is the same split: not added again.
//
// POST-HOC 2026-12-06, the 6-K capex round (test in test/sec-foreign-capex.test.js): a weighted count worked out by subtraction
// (Q4 = FY - 9M, day-weighted) is refused when it is not positive, or more than 2.5 times the largest or under 0.4 times the
// smallest of the filed quarters just before and after it (countBounds): a microcap's 10-K re-filed its 2023 count unadjusted for
// its 1-for-5 reverse split of 2024, so the year less the nine months mixed two share bases (-5.8 million and 10.0 million shares).
//
// POST-HOC 2026-12-06, EPS in cents (test in test/sec-eps-cents-1206.test.js), found when Rio Tinto's Aziz Value fell 16% on
// moving to its SEC statements: epsAgrees reads a filed EPS that is 100 times net income to common / diluted shares, within 1%,
// as cents tagged under USD/shares, and divides it by 100 (note `cents`). Rio Tinto prints EPS in US cents and its 20-Fs of
// 2018-2020 tag them so (ifrs-full:DilutedEarningsLossPerShare 2015 -47.5, 2016 255.3, 2017 486.919 against
// -866 / 1,824.7 = -0.475, 4,617 / 1,808.6 = 2.553, 8,762 / 1,799.5 = 4.869): they were refused, so its history kept no EPS
// and no share count for 2015-2017 and its 10-year average earnings stood on 8 years. Within 1% only: a steelmaker's Q3
// 2014, 97.7 times, stays refused. Over the whole list on 2026-12-06 it changes these three and one year of a minerals
// developer that is not on its SEC statements (FY2024 -527 against net income / shares -5.27).
import { balanceAt } from '../site/debt.js';
import { GAIN_TAGS } from './xbrl.js';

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
  net_income: ['NetIncomeLoss'],
  profit_loss: ['ProfitLoss'],
  nci: ['NetIncomeLossAttributableToNoncontrollingInterest'],
  net_income_common: ['NetIncomeLossAvailableToCommonStockholdersDiluted', 'NetIncomeLossAvailableToCommonStockholdersBasic', 'NetIncomeLoss'],
  nic_basic: ['NetIncomeLossAvailableToCommonStockholdersBasic'], // (POST-HOC 2026-12-02) net income's last fallback, derive()
  income_continuing: ['IncomeLossFromContinuingOperations'],
  eps: ['EarningsPerShareDiluted', 'EarningsPerShareBasicAndDiluted'],
  eps_continuing: ['IncomeLossFromContinuingOperationsPerDilutedShare', 'IncomeLossFromContinuingOperationsPerBasicAndDilutedShare'],
  diluted_shares: ['WeightedAverageNumberOfDilutedSharesOutstanding', 'WeightedAverageNumberOfShareOutstandingBasicAndDiluted'],
  cfo_total: ['NetCashProvidedByUsedInOperatingActivities'],
  cfo_continuing: ['NetCashProvidedByUsedInOperatingActivitiesContinuingOperations'],
  cfo_discontinued: ['CashProvidedByUsedInOperatingActivitiesDiscontinuedOperations'],
  capex_ppe: ['loader:CapexAllLines', 'PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets', 'PaymentsToAcquireOilAndGasPropertyAndEquipment',
    'PaymentsToExploreAndDevelopOilAndGasProperties', 'PaymentsForCapitalImprovements', 'PaymentsToAcquireOtherPropertyPlantAndEquipment'],
  capex_other_ppe: ['PaymentsToAcquireOtherPropertyPlantAndEquipment'],
  capex_software: ['PaymentsToDevelopSoftware', 'PaymentsForSoftware', 'PaymentsToAcquireSoftware'],
  capex_intangible: ['PaymentsToAcquireIntangibleAssets'], // (POST-HOC 2026-12-06: capex for every filer, header)
  equipment_on_lease: ['PaymentsToAcquireEquipmentOnLease', 'PaymentsToAcquireLeasesHeldForInvestment'],
  capex_stream: ['PaymentsToAcquireRoyaltyInterestsInMiningProperties', 'PaymentsToAcquireMineralRights'], // STREAMERS only (POST-HOC 2026-12-06)
  da: ['DepreciationDepletionAndAmortization', 'DepreciationAmortizationAndAccretionNet', 'DepreciationAndAmortization', 'Depreciation'],
  dps: ['CommonStockDividendsPerShareDeclared', 'CommonStockDividendsPerShareCashPaid'],
  // impairment charges for EBITDA (POST-HOC 2026-12-01): the aggregate first, else the parts
  impairment: ['AssetImpairmentCharges'],
  imp_goodwill: ['GoodwillAndIntangibleAssetImpairment', 'GoodwillImpairmentLoss'],
  imp_intangible: ['ImpairmentOfIntangibleAssetsExcludingGoodwill', 'ImpairmentOfIntangibleAssetsFinitelived', 'ImpairmentOfIntangibleAssetsIndefinitelivedExcludingGoodwill'],
  imp_longlived: ['ImpairmentOfLongLivedAssetsHeldForUse', 'ImpairmentOfLongLivedAssetsToBeDisposedOf', 'TangibleAssetImpairmentCharges'],
  imp_other: ['ImpairmentOfOilAndGasProperties', 'ImpairmentOfRealEstate', 'OtherAssetImpairmentCharges'],
  // the operating expenses below gross profit, for the cost-of-revenue check (POST-HOC 2026-12-01)
  opex: ['OperatingExpenses'],
  sga: ['SellingGeneralAndAdministrativeExpense'],
  rnd: ['ResearchAndDevelopmentExpense'],
  other_opex: ['OtherCostAndExpenseOperating'],
  claims: ['PolicyholderBenefitsAndClaimsIncurredNet', 'BenefitsLossesAndExpenses'],
  restructuring: ['RestructuringSettlementAndImpairmentProvisions', 'RestructuringCostsAndAssetImpairmentCharges', 'RestructuringCharges'],
  // POST-HOC, second round (2026-12-01): combined restructuring-and-impairment lines (EBITDA), a broker's cost of the
  // assets it sold (revenue), discontinued operations (EPS for valuation)
  imp_combined: ['RestructuringSettlementAndImpairmentProvisions', 'RestructuringCostsAndAssetImpairmentCharges'],
  selling: ['SellingExpense'],
  disc_ops: ['IncomeLossFromDiscontinuedOperationsNetOfTaxAttributableToReportingEntity', 'IncomeLossFromDiscontinuedOperationsNetOfTax'],
  ...Object.fromEntries(GAIN_TAGS.map((t) => [`gain:${t}`, [t]])),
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
  'eps', 'eps_continuing', 'diluted_shares', 'shares_outstanding', 'cfo', 'cfo_continuing', 'capex', 'capex_ppe', 'capex_software', 'capex_intangible', 'equipment_on_lease', 'fcf',
  'fcf_continuing', 'da', 'ebitda', 'dps', 'total_debt', 'leases', 'cash_sti', 'total_equity', 'total_assets', 'total_liabilities', 'liabilities_and_equity',
  'mezzanine', 'preferred_dividends', 'impairment', 'disposal_gains', 'discontinued'];
const FLOWS = ['revenue', 'revenue_fin', 'net_interest_income', 'noninterest_income', 'interest_income', 'cost_of_revenue', 'gross_profit', 'operating_income',
  'net_income', 'profit_loss', 'nci', 'net_income_common', 'nic_basic', 'income_continuing', 'eps', 'eps_continuing', 'diluted_shares', 'cfo_total', 'cfo_continuing', 'cfo_discontinued',
  'capex_ppe', 'capex_other_ppe', 'capex_software', 'capex_intangible', 'equipment_on_lease', 'capex_stream', 'da', 'dps', 'preferred_dividends', 'impairment', 'imp_goodwill', 'imp_intangible',
  'imp_longlived', 'imp_other', 'opex', 'sga', 'rnd', 'other_opex', 'restructuring', 'claims', 'imp_combined', 'selling', 'disc_ops', ...GAIN_TAGS.map((t) => `gain:${t}`)];
// lines a quarter of which cannot be most of the year, nor negative when derived (POST-HOC 2026-12-01)
const SANE_QUARTER = new Set(['revenue', 'revenue_fin', 'cost_of_revenue']);
const OIL_GAS = new Set(['PaymentsToAcquireOilAndGasPropertyAndEquipment', 'PaymentsToExploreAndDevelopOilAndGasProperties']);
// streaming and royalty companies, by CIK (header, POST-HOC 2026-12-06): Wheaton Precious Metals, Franco-Nevada, Royal Gold,
// Texas Pacific Land, Uranium Royalty
// ponytail: a hand list; a streamer that joins the site is added here, with its filing's quote in the header
export const STREAMERS = new Set([1323404, 1456346, 85535, 1811074, 2143673]);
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
  const i = tag.indexOf(':'); // 'loader:CapexAllLines': a namespace of the loader's own (load-statements.js)
  if (i > 0) { ns = tag.slice(0, i); tag = tag.slice(i + 1); }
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
  // POST-HOC (fourth round): shortest window first, a pair whose ratio the splits already found inside its window account
  // for is the same basis change seen from an older filing (no split of its own); otherwise only its remainder is a split,
  // dated by the old filing of the first split found inside it (that filing is already on the remainder's new basis)
  const kept = [];
  for (const e of events.sort((a, b) => span(a.after, a.by) - span(b.after, b.by))) {
    const inside = kept.filter((x) => x.by > e.after && x.by <= e.by), r = e.ratio / inside.reduce((f, x) => f * x.ratio, 1);
    if (Math.abs(Math.log(r)) < 0.01) continue;
    const later = inside.filter((x) => x.after > e.after).sort((a, b) => a.after.localeCompare(b.after))[0];
    kept.push({ ...e, ratio: r, by: later ? later.after : e.by });
  }
  events.splice(0, events.length, ...kept);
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
const NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100 };
/** POST-HOC 2026-12-06 (header "split ledger"): the ratio of the stock split a text effects ("8-for-1 forward stock split"
 *  8, "1-for-20 reverse stock split" 1/20, "two-for-one stock split" 2), or null */
export function announcedSplit(text) {
  const n = '(\\d{1,3}|' + Object.keys(NUMW).join('|') + ')', m = new RegExp(`\\b${n}[- ]for[- ]${n}\\s+(?:forward\\s+|reverse\\s+)?(?:common\\s+)?(?:stock|share)\\s+split\\b`, 'i').exec(String(text));
  const v = (x) => NUMW[x.toLowerCase()] ?? +x, r = m ? v(m[1]) / v(m[2]) : null;
  return r > 0 && r !== 1 ? splitRatio(r) : null;
}
/** the ledger with the 8-K splits not yet on any filing's basis added (header "split ledger", POST-HOC 2026-12-06) */
export function withAnnounced(splits, announced = []) {
  // (the same ratio dated by filings up to a quarter before the 8-K is that split too: a 10-Q filed before a late 8-K already on
  // the new basis, an AI company's 1-for-48 reverse split dated by its 10-Q of 13 November 2026, the 8-K filed on the 16th)
  const add = announced.filter((a) => !splits.some((x) => sameRatio(x.ratio, a.ratio) && x.window[0] <= a.date && (a.date <= x.window[1] || span(x.date, a.date) <= 100)))
    .map((a) => ({ ratio: a.ratio, date: a.date, window: [a.date, a.date], evidence: { eightK: a.accn, quote: a.quote }, confirmed: false }));
  return [...splits, ...add].sort((a, b) => a.date.localeCompare(b.date));
}
/** the factor that puts a share count filed on `filed` on today's basis */
export const splitFactor = (filed, splits) => splits.reduce((f, s) => (filed < s.date ? f * s.ratio : f), 1);
/** a fact on today's basis: shares x factor, per-share / factor; the filed number stays in asFiled */
export function adjust(x, unit, splits) {
  const f = unit === 'shares' || unit === 'USD/shares' ? splitFactor(x.filed, splits) : 1;
  if (f === 1) return x;
  return { ...x, val: unit === 'shares' ? x.val * f : x.val / f, asFiled: x.val, split: f };
}

/** POST-HOC (fourth round, header "basis check"): the latest filing whose share counts the ledger cannot put on one basis
 *  with an earlier filing of the same period, { date, reason }, or null */
export function basisBreak(cf, splits) {
  let worst = null;
  const seen = [];
  for (const tag of SHARE_TAGS) {
    const by = new Map();
    for (const x of rowsOf(cf, tag, 'shares')) if (x.val > 0) { const k = `${x.start ?? ''}|${x.end}`; (by.get(k) ?? by.set(k, []).get(k)).push(x); }
    for (const v of by.values()) {
      v.sort((a, b) => a.filed.localeCompare(b.filed));
      for (let i = 1; i < v.length; i++) {
        const a = v[i - 1], b = v[i];
        if (a.filed === b.filed) continue;
        const r = adjust(b, 'shares', splits).val / adjust(a, 'shares', splits).val, m = Math.max(r, 1 / r);
        if (m < 1.4 || [1e3, 1e6].some((k) => Math.abs(m / k - 1) < 0.15)) continue;
        // corroborated: another share count of the same two filings off by the same factor (one stray fact is a tag error)
        const twin = seen.find((x) => x.a.filed === a.filed && x.b.filed === b.filed && Math.abs(Math.log(x.r / r)) < 0.03);
        seen.push({ a, b, r });
        if (twin && (!worst || b.filed > worst.b.filed)) worst = { a, b, m, tag };
      }
    }
  }
  if (!worst) return null;
  const { a, b, m, tag } = worst, per = a.start ? `${a.start} to ${a.end}` : `at ${a.end}`;
  return { date: b.filed, tag, accn: b.accn, reason: `per-share figures and share counts filed before ${b.filed} are on a basis the splits found cannot set: the ${tag} ${per} filed ${a.filed} (${a.val}) and again on ${b.filed} (${b.val}) are ${m.toFixed(1)} times apart on today's basis (a split no pair of filings or ratio tag confirms)` };
}
/** refuses, in place, the per-share figures and share counts filed before the break (`from` filings included) */
const BASIS_FIELDS = ['diluted_shares', 'shares_outstanding', 'eps', 'eps_continuing', 'dps'];
export function refuseBeforeBreak(p, brk) {
  for (const f of BASIS_FIELDS) p.series[f] = p.series[f].map((x, i) => {
    if (x?.value == null) return x;
    const dates = [x.filed, ...(Array.isArray(x.from) ? x.from.map((y) => y?.filed) : [])].filter(Boolean);
    const onShares = Array.isArray(x.from) && x.from.includes('diluted_shares') && p.series.diluted_shares[i]?.refused; // derived from a refused count
    if (!onShares && !dates.some((d) => d < brk.date)) return x;
    return { value: null, start: x.start ?? null, end: x.end, tag: x.tag, accn: x.accn ?? null, was: x.value, refused: brk.reason };
  });
  return p;
}

// ---- one tag's periods
const src = (x, tag) => ({ tag, form: x.form, accn: x.accn, filed: x.filed, start: x.start ?? null, end: x.end, ...(x.element ? { element: x.element } : {}), ...(x.scaled ? { scaled: x.scaled, asTagged: x.asTagged } : {}), ...(x.misdated ? { misdated: x.misdated } : {}) });
/** the value of one period: the latest filing; when the filings differ, every version is kept and it is marked restated.
 *  A year-long period filed in a 10-K is never replaced by a 10-Q's figure for it (POST-HOC: a 10-Q tagged $1.83B with a
 *  full year's dates where the 10-K had filed the year's $9.10B). */
export function pick(versions, tag) {
  const annual = versions.filter((x) => /^10-K/.test(x.form)), use = annual.length && versions[0].start && isY(versions[0].start, versions[0].end) ? annual : versions;
  const v = [...use].sort((a, b) => a.filed.localeCompare(b.filed) || a.accn.localeCompare(b.accn)), last = v.at(-1), first = v[0];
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
  // (weighted share counts are left out: a share count filed again is a split basis, the split ledger's business)
  const rebased = avg ? [] : rebasings(by), firstFiled = (x) => by.get(`${x.start}|${x.end}`)?.reduce((f, y) => (y.filed < f ? y.filed : f), x.filed) ?? x.filed;
  const days = (x) => span(x.start, x.end) + 1;
  for (let pass = 0, added = true; added && pass < 8; pass++) {
    added = false;
    const byStart = new Map();
    for (const x of m.values()) (byStart.get(x.start) ?? byStart.set(x.start, []).get(x.start)).push(x);
    for (const [S, list] of byStart) {
      list.sort((a, b) => a.end.localeCompare(b.end));
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        if (list[i].value == null || list[j].value == null) continue;
        const [a, b, vintage, why] = avg ? [list[i], list[j], null, null] : sameVintage(list[i], list[j], rebased, firstFiled), qs = addDays(a.end, 1), k = `${qs}|${b.end}`;
        if (m.has(k) || !isQ(qs, b.end)) continue;
        if (why) { m.set(k, { value: null, tag, start: qs, end: b.end, derived: `${label(b)} - ${label(a)}`, refused: why, from: parts(b, a) }); added = true; continue; }
        const n = span(qs, b.end) + 1, value = avg ? (b.value * days(b) - a.value * days(a)) / n : b.value - a.value;
        m.set(k, { value, tag, start: qs, end: b.end, derived: `${label(b)} - ${label(a)}`, from: parts(b, a), ...(vintage ? { vintage } : {}) }); added = true;
      }
      if (!starts.has(S)) continue;
      for (const a0 of list) {
        const q0 = (byStart.get(addDays(a0.end, 1)) ?? []).find((x) => isQ(x.start, x.end));
        if (!q0 || a0.value == null || q0.value == null) continue;
        const [a, q, vintage, why] = avg ? [a0, q0, null, null] : sameVintage(a0, q0, rebased, firstFiled), k = `${S}|${q.end}`;
        if (m.has(k) || span(S, q.end) > 380 || why) continue;
        const value = avg ? (a.value * days(a) + q.value * days(q)) / (days(a) + days(q)) : a.value + q.value;
        m.set(k, { value, tag, start: S, end: q.end, derived: `${label(a)} + ${label(q)}`, from: parts(a, q), ...(vintage ? { vintage } : {}) }); added = true;
      }
    }
  }
  return m;
}
const label = (x) => { const n = span(x.start, x.end); return n <= 100 ? 'quarter' : n <= 200 ? 'H1' : n <= 300 ? '9M' : 'FY'; };
/** Two filed periods to combine, of ONE vintage (POST-HOC, fifth round: a nerve-repair company's Q4 2022 gross profit
 *  came out as its fiscal 2022 recast in a 2025 10-K, 108,809, less the nine months as first filed, 84,414: 24.4M, where
 *  its 10-K for 2022 prints 114,437 - 84,414 = 30.0M). Only where one of the two was restated: the pair is of one vintage
 *  when no filing re-based the tag over their span (`rebased`: filings that changed an earlier-filed value of it, for a
 *  period overlapping the two) after the earlier of the two was filed and up to the later. The latest versions first, else both as first reported (said in the
 *  note); else none: [a, b, note, why refused]. `firstFiled(x)`: when an unrestated value was first filed. Derived inputs
 *  are taken as they are. Where neither was restated nothing changes (a 10-K that re-bases the prior year beside a nine
 *  months never filed again is the ordinary FY - 9M, as before). */
export function sameVintage(a, b, rebased = [], firstFiled = (x) => x.filed) {
  if (!a.filed || !b.filed || a.derived || b.derived || !(a.restated || b.restated)) return [a, b, null, null];
  const S = a.start < b.start ? a.start : b.start, E = a.end > b.end ? a.end : b.end;
  const hits = (x, y) => { const [t1, t2] = [x.filed, y.filed].sort(); return rebased.filter((r) => r.filed > t1 && r.filed <= t2 && r.start <= E && r.end >= S).map((r) => r.filed); };
  const clean = (x, y) => !hits(x, y).length;
  if (clean(a, b)) return [a, b, null, null];
  const first = (x) => (x.orig ? { ...x, value: x.orig.value, accn: x.orig.accn, filed: x.orig.filed } : { ...x, filed: firstFiled(x) });
  const fa = first(a), fb = first(b), later = hits(a, b).sort()[0];
  if (clean(fa, fb)) return [fa, fb, `as first reported (${fa.filed}, ${fb.filed}): a filing of ${later} re-based one of the two and not the other`, null];
  return [a, b, null, `not derived: no two of the same vintage (the ${label(a)} and the ${label(b)} as last filed straddle a filing of ${later} that re-based them, and so do they as first filed, ${hits(fa, fb).sort()[0]})`];
}
/** the filings that changed an earlier-filed value of one tag: [{ filed, start, end }] (the period changed); a change by
 *  10 times or more, or of sign, is a tag error put right (or made) in one filing, not a new basis (a small lab's nine
 *  months were first tagged 1,000 times too big) */
export function rebasings(by) {
  const out = [];
  for (const v of by.values()) {
    const s = [...v].sort((x, y) => x.filed.localeCompare(y.filed));
    for (let i = 1; i < s.length; i++) { const o = s[i - 1].val, n = s[i].val; if (n !== o && s[i].filed !== s[i - 1].filed && o && n && Math.sign(o) === Math.sign(n) && Math.max(o / n, n / o) < 10) out.push({ filed: s[i].filed, start: s[i].start, end: s[i].end }); }
  }
  return out;
}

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
/** A 10-K figure filed with a quarter's dates, where that 10-K files no year-long figure of the same tag ending the same
 *  day, and which is at least the nine months the company filed for the same fiscal year: it is the year, mis-dated
 *  (POST-HOC: a defense contractor's 10-K for 2025 filed revenue of $21.87B for 4 October 2025 - 2 January 2026). It is moved to
 *  the year's dates and flagged `misdated`. A quarter-dated 10-K figure equal to a year-long figure of the same tag
 *  ending the same day (in that 10-K or another: Oracle's 10-Ks did it for three years) is that year filed twice and is
 *  dropped. Any other quarter-dated 10-K
 *  figure is left as filed. */
export function redate(rows) {
  return rows.map((x) => {
    if (!/^10-K/.test(x.form) || !x.start || !isQ(x.start, x.end) || !(x.val > 0)) return x;
    const year = rows.filter((r) => r.accn === x.accn && r.end === x.end && r.start && isY(r.start, r.end));
    if (rows.some((r) => r.end === x.end && r.start && isY(r.start, r.end) && r.val === x.val)) return null;
    if (year.length) return x;
    const nine = rows.filter((r) => r.start && /^10-Q/.test(r.form) && span(r.start, r.end) >= 250 && span(r.start, r.end) <= 290 && span(r.end, x.end) >= 80 && span(r.end, x.end) <= 100 && isY(r.start, x.end))
      .sort((a, b) => b.filed.localeCompare(a.filed))[0];
    if (!nine || x.val < nine.val) return x;
    return { ...x, start: nine.start, misdated: `filed in the 10-K with a quarter's dates (${x.start}..${x.end}); it is not below the nine months to ${nine.end} (${nine.val}, ${nine.accn}), so it is the year` };
  }).filter(Boolean);
}

/** Refuses the quarters of a revenue-like line that cannot be right (POST-HOC 2026-12-01): a derived quarter below zero
 *  (the year or the nine months mis-tagged), or a quarter worth more than 60% of its filed year. The refused value
 *  stays in the series as { value: null, refused, was } and in `refused`; a year added up from a refused quarter goes
 *  too. Nothing is put in its place. */
export function refuseQuarters(p, tag, refused = []) {
  const bad = new Set();
  for (const [e, x] of p.q) {
    if (x.value == null) continue;
    const yr = [...p.y.values()].find((Y) => !Y.derived && Y.value > 0 && Y.start <= x.start && Y.end >= x.end);
    // a year whose four quarters add up to it (within 1%) is lumpy, not mis-tagged (a cruise line's 2020: Q1 was 92%)
    const four = yr ? [...p.q.values()].filter((q) => q.value != null && q.start >= yr.start && q.end <= yr.end) : [];
    const adds = four.length === 4 && Math.abs(four.reduce((a, q) => a + q.value, 0) - yr.value) <= 0.01 * yr.value;
    const why = x.derived && x.value < 0 ? `a negative quarter derived as ${x.derived} (the year or the nine months is mis-tagged)`
      : yr && !adds && x.value > 0.6 * yr.value ? `${Math.round((100 * x.value) / yr.value)}% of its fiscal year (${yr.value}, ${yr.accn}): a quarter cannot be most of the year` : null;
    if (!why) continue;
    p.q.set(e, { value: null, tag: x.tag ?? tag, start: x.start, end: x.end, refused: why, was: x.value, accn: x.accn ?? null, ...(x.derived ? { derived: x.derived } : {}) });
    refused.push({ tag: x.tag ?? tag, period: `${x.start}..${x.end}`, value: x.value, accn: x.accn ?? null, reason: why });
    bad.add(`${x.start}|${x.end}`);
  }
  // a filed year of 0 whose own filed quarters had revenue is a filer's tag error (POST-HOC, second round: a bitcoin
  // miner's fiscal 2026 10-K tags Revenues 0 beside three quarters of $136-181M each)
  for (const [e, Y] of p.y) {
    const qs = Y.derived || Y.value !== 0 ? [] : [...p.q.values()].filter((q) => !q.derived && q.value > 0 && q.start >= Y.start && q.end <= Y.end);
    if (!qs.length) continue;
    const why = `the year is tagged 0 where its quarters had ${qs.map((q) => q.value).join(', ')}: a tag error in the filing`;
    p.y.set(e, { value: null, tag: Y.tag ?? tag, start: Y.start, end: Y.end, refused: why, was: 0, accn: Y.accn ?? null });
    refused.push({ tag: Y.tag ?? tag, period: `${Y.start}..${Y.end}`, value: 0, accn: Y.accn ?? null, reason: why });
  }
  for (const [e, Y] of p.y) if (Y.derived && (Y.from ?? []).some((f) => bad.has(`${f.start}|${f.end}`))) {
    p.y.set(e, { value: null, tag: Y.tag ?? tag, start: Y.start, end: Y.end, refused: 'added up from a refused quarter', was: Y.value, derived: Y.derived });
    refused.push({ tag: Y.tag ?? tag, period: `${Y.start}..${Y.end}`, value: Y.value, accn: null, reason: 'added up from a refused quarter' });
  }
  return p;
}

/** quarters and years of a duration field: per period end, the first tag (in priority order) with a value. `sane`: the
 *  quarter checks of refuseQuarters (revenue-like lines); refusals are pushed to `refused`. */
export function flowField(cf, tags, unit, splits, starts, avg = false, { sane = false, refused = [] } = {}) {
  const q = new Map(), y = new Map();
  for (const tag of tags) {
    const rows = rowsOf(cf, tag, unit).map((x) => adjust(x, unit, splits)).filter((x) => !(tag.startsWith('Payments') && x.val < 0));
    const p = splitPeriods(periodsOfTag(avg || unit !== 'USD' ? rows : redate(rows), tag, starts, avg));
    dropOverlapping(p.y);
    if (avg) q4FromQuarters(p.q, p.y);
    for (const [e, x] of p.q) if (!q.has(e)) q.set(e, x);
    for (const [e, x] of p.y) if (!y.has(e)) y.set(e, x);
  }
  // on the line's quarters of every tag (POST-HOC, second round: per tag, a year whose quarters were filed under another
  // tag never "added up", and lumpy years were refused: an energy-storage maker's 2024, Q4 $33.5M of $46.2M, its four
  // quarters adding up to the year across two revenue tags; a solar maker's first revenue, all in Q4 2024)
  if (sane) refuseQuarters({ q, y }, tags[0], refused);
  if (avg) countBounds(q, refused);
  return { q, y };
}

/** POST-HOC 2026-12-06 (the quarterly P/E job's flag, checked against the filings): a weighted share count worked out by
 *  subtraction (FY - 9M, day-weighted) is refused when it is not positive, or when it is over 2.5 times the larger, or under 0.4
 *  times the smaller, of the counts FILED for the quarters right before and right after it: a weighted count moves between two
 *  quarters' counts that way only through a split, which the split ledger puts on one basis. A holding company's 10-K of 2025-04-15
 *  re-filed its 2023 count (2,891,144) and EPS (-23.63) as first reported, unadjusted for its 1-for-5 reverse split of November 2024,
 *  beside its 10-Q of 2024-11-14 that re-based the 2023 nine months (483,146; first 2,415,732): Q4 2023 came out at 10.0 million
 *  between 696,852 and 1,369,177. Its 2022 (a 10-K count of 313,072 against nine months of 10,249,464 in a 10-Q) gave -5.8 million.
 *  A real jump passes (its Q4 2025, 200.7 million between 44.7 and 240.6 million after a share placement). */
export function countBounds(q, refused = []) {
  const filed = [...q.values()].filter((x) => !x.derived && x.value > 0).sort((a, b) => a.end.localeCompare(b.end));
  for (const [e, x] of q) {
    if (!x.derived || x.value == null) continue;
    const prev = filed.filter((f) => f.end < x.start && span(f.end, x.start) <= 10).at(-1), next = filed.find((f) => f.start > x.end && span(x.end, f.start) <= 10);
    const why = !(x.value > 0) ? `the weighted count worked out as ${x.derived} is ${Math.round(x.value)}: the two filed counts are not on one basis`
      : prev && next && (x.value > 2.5 * Math.max(prev.value, next.value) || x.value < 0.4 * Math.min(prev.value, next.value))
        ? `the weighted count worked out as ${x.derived} (${Math.round(x.value)}) is far outside the counts filed for the quarters around it (${prev.value}, ${next.value}): the year and the nine months are not on one share basis` : null;
    if (!why) continue;
    q.set(e, { value: null, tag: x.tag, start: x.start, end: x.end, refused: why, was: x.value, derived: x.derived, from: x.from });
    refused.push({ tag: x.tag, period: `${x.start}..${x.end}`, value: x.value, accn: null, reason: why });
  }
}

/** D&A per period (POST-HOC, fifth round): the LARGEST of the D&A tags (each de-cumulated on its own) and of
 *  Depreciation + AmortizationOfIntangibleAssets of the same period. A tag that holds depreciation alone is then never
 *  the D&A beside a fuller figure (a superconductor maker tags 3.7M as DepreciationDepletionAndAmortization beside 5.352M
 *  of DepreciationAndAmortization; a ratings agency's fourth quarter had only Depreciation, 15, beside 260 of
 *  amortisation). */
export function daField(cf, splits, starts) {
  const one = (t) => flowField(cf, [t], 'USD', splits, starts), dep = one('Depreciation'), am = one('AmortizationOfIntangibleAssets');
  const sum = { q: new Map(), y: new Map() }, out = { q: new Map(), y: new Map() };
  for (const k of ['q', 'y']) for (const [e, d] of dep[k]) {
    const a = am[k].get(e);
    if (a?.value > 0 && d.value != null && a.start === d.start) sum[k].set(e, { value: d.value + a.value, start: d.start, end: e, derived: 'Depreciation + AmortizationOfIntangibleAssets', from: parts(d, a) });
  }
  for (const m of [...TAGS.da.map(one), sum]) for (const k of ['q', 'y']) for (const [e, x] of m[k]) { const o = out[k].get(e); if (x.value != null && (!o || x.value > o.value)) out[k].set(e, x); }
  return out;
}

/** Diluted weighted shares where none is tagged (POST-HOC, fifth round: an oil major's new holding company tags one
 *  share count, WeightedAverageNumberOfSharesOutstandingBasic, and files diluted EPS equal to basic EPS): the basic
 *  count, for every period lacking a diluted one, when in every such period where both EPSs are filed they are equal
 *  (no dilution), and there is at least one. Adds to flows.diluted_shares; returns the note, or null. */
export function basicAsDiluted(cf, splits, starts, flows) {
  const basic = flowField(cf, ['WeightedAverageNumberOfSharesOutstandingBasic'], 'shares', splits, starts, true), epsB = epsField(cf, splits, ['EarningsPerShareBasic']);
  const dil = flows.diluted_shares, lack = ['q', 'y'].flatMap((k) => [...basic[k].keys()].filter((e) => !dil[k].has(e)).map((e) => [k, e]));
  const pairs = lack.map(([k, e]) => [flows.eps[k].get(e), epsB[k].get(e)]).filter(([d, b]) => d && b);
  if (!pairs.length || pairs.some(([d, b]) => Math.abs(d.value - b.value) > 1e-9)) return null;
  const why = 'basic weighted shares: no diluted count is tagged, and diluted EPS equals basic EPS wherever both are filed (no dilution)';
  for (const [k, e] of lack) dil[k].set(e, { ...basic[k].get(e), asDiluted: why });
  return `no diluted weighted share count tagged for ${lack.length} period(s): ${why} (${pairs.length} periods checked)`;
}

// ---- share counts filed at the wrong scale (POST-HOC 2026-12-01)
const SCALED_SHARES = { WeightedAverageNumberOfDilutedSharesOutstanding: ['EarningsPerShareDiluted'], WeightedAverageNumberOfSharesOutstandingBasic: ['EarningsPerShareBasic'],
  WeightedAverageNumberOfShareOutstandingBasicAndDiluted: ['EarningsPerShareBasicAndDiluted', 'EarningsPerShareDiluted', 'EarningsPerShareBasic'] };
const SCALE_NI = ['NetIncomeLossAvailableToCommonStockholdersDiluted', 'NetIncomeLossAvailableToCommonStockholdersBasic', 'NetIncomeLoss', 'ProfitLoss'];
/** A weighted share count tagged in thousands or millions (McDonald's 713.5 for 713.5 million; a 2022 listing's 2020 count
 *  750): where the same filing's net income / (shares x EPS) of the same period is 1,000 or 1,000,000 within 15%, the
 *  count is multiplied by it, flagged `scaled` with the tagged number in `asTagged`. A count of a filing with no such
 *  check takes the factor its other counts of the same tag agree on. Returns { cf, fixed: [{ tag, accn, period, factor }] }.
 *  POST-HOC (2026-12-01, fourth round): a count tagged 1,000 or 1,000,000 times TOO BIG (the ratio near 1/1,000 or
 *  1/1,000,000) is divided back, but only when the corrected count is within a fifth to five times the shares
 *  outstanding the same filing tags (balance sheet or cover page): a filer printed 95,141,928 with the inline-XBRL scale
 *  of thousands, so company facts hold 95,141,928,000 shares beside its filed EPS of -0.12 on a $11.7M loss; the
 *  outstanding count rules out the other reading (an EPS tagged 1,000 times too big). The same check now holds for a
 *  count multiplied back, where the filing tags an outstanding count: a pre-listing 10-Q tagged its NET INCOME in
 *  dollars for thousands (-499,085,000 for -499,085), and its 9.5M weighted shares were multiplied to 9.5 billion. */
export function fixShareScale(cf) {
  const g = cf?.facts?.['us-gaap'], fixed = [];
  if (!g) return { cf, fixed };
  const key = (x) => `${x.accn}|${x.start}|${x.end}`;
  const index = (tags, unit) => { const m = new Map(); for (const t of tags) for (const x of g[t]?.units?.[unit] ?? []) if (x.start && !m.has(key(x))) m.set(key(x), x.val); return m; };
  const ni = index(SCALE_NI, 'USD'), out = { ...cf, facts: { ...cf.facts, 'us-gaap': { ...g } } };
  const outstanding = new Map(); // accession -> the share counts outstanding it tags (balance sheet, cover page)
  for (const x of [...(g.CommonStockSharesOutstanding?.units?.shares ?? []), ...(cf.facts?.dei?.EntityCommonStockSharesOutstanding?.units?.shares ?? [])]) if (x.val > 0) (outstanding.get(x.accn) ?? outstanding.set(x.accn, []).get(x.accn)).push(x.val);
  const fits = (x, k) => { const o = outstanding.get(x.accn) ?? []; return o.length ? o.some((v) => x.val * k >= v / 5 && x.val * k <= v * 5) : k > 1; };
  for (const [tag, epsTags] of Object.entries(SCALED_SHARES)) {
    const rows = g[tag]?.units?.shares;
    if (!rows) continue;
    const eps = index(epsTags, 'USD/shares');
    const own = (x) => { const n = ni.get(key(x)), e = eps.get(key(x)); if (!(x.val > 0) || !n || !(Math.abs(e) >= 0.01)) return null; const r = n / (x.val * e); return [1e3, 1e6, 1e-3, 1e-6].find((k) => Math.abs(r / k - 1) < 0.15 && fits(x, k)) ?? (Math.abs(r - 1) < 0.15 ? 1 : null); };
    const byAccn = new Map();
    for (const x of rows) { const f = own(x); if (f != null) (byAccn.get(x.accn) ?? byAccn.set(x.accn, new Set()).get(x.accn)).add(f); }
    // (POST-HOC 2026-12-02, foreign filers' fourth round) a filing with no check of its own (an annual report that tags no EPS) takes
    // the factor every checked filing of the tag agrees on, for a count within 25% of a checked one as tagged (an iron-ore miner's
    // 20-F weighted counts, 4,268,775 thousand, beside its 6-K/A counts that net income / EPS put at x1,000)
    const every = new Set([...byAccn.values()].flatMap((x) => [...x])), one = every.size === 1 ? [...every][0] : 1;
    const checked = one !== 1 ? rows.filter((x) => own(x) === one) : [];
    const like = (x) => checked.some((c) => Math.abs(x.val / c.val - 1) <= 0.25) && fits(x, one);
    out.facts['us-gaap'][tag] = { ...g[tag], units: { ...g[tag].units, shares: rows.map((x) => {
      const acc = byAccn.get(x.accn), f = own(x) ?? (acc?.size === 1 && fits(x, [...acc][0]) ? [...acc][0] : !acc && like(x) ? one : 1);
      if (f === 1) return x;
      fixed.push({ tag, accn: x.accn, period: `${x.start}..${x.end}`, factor: f, asTagged: x.val });
      return { ...x, val: f < 1 ? x.val / Math.round(1 / f) : x.val * f, scaled: f, asTagged: x.val };
    }) } };
  }
  return { cf: out, fixed };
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
/** POST-HOC 2026-12-06 (header, capex): why a company's PaymentsToAcquireIntangibleAssets is not capex, from the labels its latest
 *  annual report gives that element (xbrl.js extract `labels`), or null: a label naming a business acquisition ('Acquisitions, net of
 *  cash acquired', 'Acquisition of Van's', 'business'), or digital assets. */
export function intangiblesWhyNot(labels) {
  const own = [].concat(labels ?? []).filter((l) => !/^payments? to acquire intangible assets$/i.test(l.trim()));
  const hit = own.find((l) => /net of cash acquired|\bbusiness(es)?\b|\bacquisitions?,? net\b|^acquisitions?$|^acquisition of [A-Z][\w.&-]*(['’]s)?$|digital assets?|crypto|bitcoin/i.test(l.trim()) && !/intangib|licen[cs]|spectrum|patent|software|rights?\b|IPR&D|intellectual|technology/i.test(l));
  if (hit) return `the company's own label for PaymentsToAcquireIntangibleAssets is '${hit}': a business acquisition, not capex`;
  // (emission allowances and renewable-energy credits bought to be surrendered for the year's output are used up in operating, as
  // fuel is: a power producer's 'Purchases of environmental allowances', 1,189 million for 2025)
  const used = own.find((l) => /\b(environmental|emissions?|carbon|renewable energy|REC)\b.*\b(allowances?|credits?|certificates?)\b|^(allowances?|emission credits?)$/i.test(l.trim()));
  return used ? `the company's own label for PaymentsToAcquireIntangibleAssets is '${used}': allowances used up in operating, not a long-lived asset` : null;
}
export function derive(r, kind, { gains = null, streamer = null, intangibles = true } = {}) {
  const out = {};
  for (const f of ['cost_of_revenue', 'gross_profit', 'operating_income', 'net_income', 'net_income_common', 'income_continuing', 'eps_continuing', 'diluted_shares',
    'shares_outstanding', 'cfo_continuing', 'capex_ppe', 'capex_software', 'capex_intangible', 'equipment_on_lease', 'da', 'dps', 'total_debt', 'leases', 'cash_sti', 'total_equity',
    'total_assets', 'total_liabilities', 'liabilities_and_equity', 'mezzanine', 'preferred_dividends']) if (r[f]) out[f] = r[f];
  // (POST-HOC 2026-12-02, Job C) a net income "restated" by a filing that tags its own net income to common stockholders
  // for the period at the figure filed before is that filing's tag error, not a restatement: the figure filed before
  // stands (a solar-inverter maker's FY2024 10-K tags its 2022 segment operating profit, 441,725 thousand, as NetIncomeLoss;
  // its statement prints "Net income (loss) | … | 93,779" and it tags 93,779 to common stockholders)
  const ni = r.net_income, nc = r.net_income_common ?? r.nic_basic;
  if (ni?.restated && nc && nc.accn === ni.accn && nc.start === ni.start && nc.end === ni.end && Math.abs(ni.value - nc.value) > 0.01 * Math.abs(nc.value)) {
    const prior = [...ni.versions].reverse().find((v) => v.accn !== ni.accn && v.value === nc.value);
    if (prior) out.net_income = { ...ni, value: prior.value, accn: prior.accn, filed: prior.filed, form: prior.form,
      tagError: `the ${ni.form} ${ni.accn} tags ${ni.value} as the period's net income but ${nc.value} as its net income to common stockholders, the figure filed before (${prior.accn}): a tag error, not a restatement` };
  }
  // net income to the parent: NetIncomeLoss, else ProfitLoss less the non-controlling interests' share (POST-HOC: Mastercard
  // and Broadcom tag only ProfitLoss in their 2025 filings, so no Q4 EPS could be derived)
  if (!r.net_income && ok(r.profit_loss)) {
    const nci = ok(r.nci) && r.nci.end === r.profit_loss.end && r.nci.start === r.profit_loss.start ? r.nci : null;
    out.net_income = nci ? { value: r.profit_loss.value - nci.value, start: r.profit_loss.start, end: r.profit_loss.end, derived: 'ProfitLoss - NetIncomeLossAttributableToNoncontrollingInterest', from: [cut(r.profit_loss), cut(nci)] }
      : { ...r.profit_loss, derived: 'ProfitLoss (no non-controlling interest tagged for the period)', from: [cut(r.profit_loss)] };
  }
  // (POST-HOC 2026-12-02) neither tagged: net income available to common stockholders (basic), when the period tags no
  // preferred dividends (Booking Holdings tags only that line for its bottom line since 2016), in a period with an EPS or a
  // revenue filed (a stray twelve months tagged with that line alone is no income statement)
  if (!out.net_income && ok(r.nic_basic) && (ok(r.eps) || ok(r.revenue) || ok(r.revenue_fin)) && !(ok(r.preferred_dividends) && r.preferred_dividends.value !== 0))
    out.net_income = { ...r.nic_basic, derived: 'NetIncomeLossAvailableToCommonStockholdersBasic (no NetIncomeLoss or ProfitLoss tagged, no preferred dividends)', from: [cut(r.nic_basic)] };
  if (!out.net_income_common && out.net_income) out.net_income_common = out.net_income;
  // revenue: a bank's or broker's is its net revenue; one that files neither net revenue nor net interest income takes the
  // ordinary revenue tags (POST-HOC: asset managers and exchanges filed under SIC 62xx, BlackRock and Nasdaq, had none)
  if (kind === 'bank' || kind === 'broker') {
    out.revenue = r.revenue_fin ?? (both(r.net_interest_income, r.noninterest_income) ? sumOf([r.net_interest_income, r.noninterest_income], 'net interest income + noninterest income') : r.revenue);
    if (both(r.interest_income, r.noninterest_income)) out.revenue_gross = sumOf([r.interest_income, r.noninterest_income], 'interest and dividend income + noninterest income');
    // a broker or trader that books the gross sales of the assets it trades: its net revenue (POST-HOC, second round)
    const rev = out.revenue, cost = kind === 'broker' && rev && TAGS.revenue.includes(rev.tag) && rev.tag !== 'RevenuesNetOfInterestExpense' ? assetsSold(rev, r) : null;
    if (cost) {
      out.revenue_gross = rev;
      out.revenue = { value: rev.value - cost.value, start: rev.start, end: rev.end, derived: `revenue - ${cost.tag} (the cost of the assets sold)`, from: [cut(rev), cut(cost)], net: true };
    }
  } else if (r.revenue_fin?.tag === 'RevenuesNetOfInterestExpense' && r.revenue_fin.value != null) out.revenue = r.revenue_fin; // POST-HOC: a lender filed under SIC 6199
  else if (r.revenue) out.revenue = r.revenue;
  if (!out.revenue) delete out.revenue;
  if (!out.gross_profit && kind === 'general' && both(out.revenue, out.cost_of_revenue) && out.revenue.end === out.cost_of_revenue.end) {
    out.gross_profit = { value: out.revenue.value - out.cost_of_revenue.value, start: out.revenue.start, end: out.revenue.end, derived: 'revenue - cost_of_revenue', from: ['revenue', 'cost_of_revenue'] };
    const why = partialCost(out, r);
    if (why) out.gross_profit = { value: null, start: out.revenue.start, end: out.revenue.end, refused: why, was: out.gross_profit.value, derived: 'revenue - cost_of_revenue' };
  }
  // EPS: the filed cents, and net income to common / diluted shares beside them
  const nic = out.net_income_common;
  const unrounded = both(nic, r.diluted_shares) && r.diluted_shares.value > 0 ? nic.value / r.diluted_shares.value : null;
  if (r.eps) out.eps = { ...r.eps, ...(unrounded != null ? { unrounded } : {}) };
  else if (unrounded != null) out.eps = { value: unrounded, unrounded, start: nic.start, end: nic.end, derived: 'net_income_common / diluted_shares', from: ['net_income_common', 'diluted_shares'] };
  // discontinued operations: continuing-operations EPS beside the total (POST-HOC, second round; scripts/site/shadow.js
  // values on it): the filed figure, else (net income to common - discontinued operations) / diluted shares, derived
  const disc = ok(r.disc_ops) && r.disc_ops.value !== 0 ? r.disc_ops : null;
  if (disc) {
    out.discontinued = disc;
    const u = both(nic, r.diluted_shares) && r.diluted_shares.value > 0 ? (nic.value - disc.value) / r.diluted_shares.value : null;
    if (out.eps_continuing) { if (u != null) out.eps_continuing = { ...out.eps_continuing, unrounded: u }; }
    else if (u != null) out.eps_continuing = { value: u, unrounded: u, start: nic.start, end: nic.end, derived: '(net_income_common - discontinued operations) / diluted_shares', from: ['net_income_common', 'discontinued', 'diluted_shares'] };
  }
  // CFO: the total only (no hybrid with the continuing figure)
  if (r.cfo_total) out.cfo = r.cfo_total;
  else if (both(r.cfo_continuing, r.cfo_discontinued)) out.cfo = sumOf([r.cfo_continuing, r.cfo_discontinued], 'continuing + discontinued operations');
  else if (ok(r.cfo_continuing)) out.cfo = { ...r.cfo_continuing, derived: 'continuing operations; no discontinued operations cash flow tagged for the period', from: [cut(r.cfo_continuing)] };
  // capex: PP&E (+ software when the PP&E tag is the plain one) + equipment bought for operating leases
  const ppe = r.capex_ppe;
  if (ppe) {
    // software beside the plain PP&E tag, or beside the investing section's PP&E lines read from the filings (POST-HOC,
    // second round: those lines are PP&E only)
    const plain = ppe.tag === 'PaymentsToAcquirePropertyPlantAndEquipment' || ppe.tag === 'loader:CapexAllLines';
    // (POST-HOC 2026-12-06, header: purchases of intangible assets beside them, as software, for every filer)
    const add = [r.capex_software && plain && r.capex_software.end === ppe.end ? r.capex_software : null,
      intangibles && r.capex_intangible?.value > 0 && plain && r.capex_intangible.end === ppe.end ? r.capex_intangible : null,
      OIL_GAS.has(ppe.tag) && r.capex_other_ppe?.end === ppe.end ? r.capex_other_ppe : null,
      r.equipment_on_lease?.end === ppe.end ? r.equipment_on_lease : null].filter(Boolean);
    out.capex = add.length ? sumOf([ppe, ...add], [ppe, ...add].map((x) => x.tag).join(' + ')) : ppe;
  }
  // a streamer's stream and royalty purchases (header, POST-HOC 2026-12-06): `streamer` 'ppe' adds them to the PP&E purchases,
  // 'all' (no PP&E purchase tagged in any period) makes them the capex
  const st = streamer && r.capex_stream?.value > 0 ? r.capex_stream : null;
  if (st && out.capex && out.capex.end === st.end) out.capex = sumOf([out.capex, st], `${out.capex.tag ?? out.capex.derived} + ${st.tag}`);
  else if (st && streamer === 'all') out.capex = st;
  if (!FINANCIAL.has(kind)) {
    if (both(out.cfo, out.capex)) out.fcf = { value: out.cfo.value - out.capex.value, start: out.cfo.start, end: out.cfo.end, derived: 'cfo - capex', from: ['cfo', 'capex'] };
    if (both(out.cfo_continuing, out.capex)) out.fcf_continuing = { value: out.cfo_continuing.value - out.capex.value, start: out.cfo_continuing.start, end: out.cfo_continuing.end, derived: 'cfo_continuing - capex', from: ['cfo_continuing', 'capex'] };
  }
  const imp = impairmentOf(r, true), g = disposalGains(r, gains);
  if (imp) out.impairment = imp;
  if (g.inside) out.disposal_gains = g.inside;
  if (both(out.operating_income, out.da)) {
    out.ebitda = { value: out.operating_income.value + out.da.value + (imp?.value ?? 0) - (g.inside?.value ?? 0), start: out.operating_income.start, end: out.operating_income.end,
      derived: ['operating_income + da', imp && ' + impairment', g.inside && ' - disposal_gains'].filter(Boolean).join(''), from: ['operating_income', 'da', ...(imp ? ['impairment'] : []), ...(g.inside ? ['disposal_gains'] : [])], definition: EBITDA_DEF,
      ...(g.unplaced.length ? { flag: `gains on disposals tagged (${g.unplaced.map((x) => `${x.tag} ${x.value}`).join(', ')}) whose place in operating income the latest 10-K's calculation does not show: left in` } : {}) };
  }
  return out;
}

/** The definition of EBITDA here, in one line (the page's source line for it) */
export const EBITDA_DEF = 'EBITDA = operating income + depreciation and amortisation + impairment charges (combined restructuring-and-impairment lines included) - gains (+ losses) on sales of businesses or assets that sit inside operating income, from the SEC filings';

/** A broker's cost of the assets it sold in the period (POST-HOC, second round): its cost of revenue, else the
 *  SellingExpense a digital-asset trader files its "transaction expenses" under, when it is at least 90% of the gross
 *  revenue of the same period (the revenue is the gross sales of assets, not fees); else null */
export function assetsSold(rev, r) {
  if (!ok(rev) || !(rev.value > 0)) return null;
  return [r.cost_of_revenue, r.selling].find((c) => ok(c) && c.start === rev.start && c.end === rev.end && c.value >= 0.9 * rev.value && c.value <= rev.value * 1.1) ?? null;
}

/** The gains (net of losses) on sales of businesses or assets inside operating income (POST-HOC, second round):
 *  { inside: { value: sum of weight x value, ... } | null, unplaced: [the tagged gains the latest 10-K's calculation
 *  does not place] }. `gains`: xbrl.js gainPlacement of the latest 10-K ({ w: { Tag: weight } }), or null (not read). */
export function disposalGains(r, gains) {
  const tagged = GAIN_TAGS.map((t) => r[`gain:${t}`]).filter((x) => ok(x) && x.value !== 0);
  const inside = tagged.filter((x) => gains?.w?.[x.tag]), unplaced = tagged.filter((x) => !(gains?.w && x.tag in gains.w));
  if (!inside.length) return { inside: null, unplaced };
  const value = inside.reduce((a, x) => a + gains.w[x.tag] * x.value, 0);
  return { inside: { value, start: inside[0].start, end: inside[0].end, tag: inside.map((x) => x.tag).join(' + '), derived: `inside operating income in the calculation of 10-K ${gains.accn}`, from: inside.map(cut) }, unplaced };
}

/** the impairment charges of a period (EBITDA adds them back, POST-HOC): AssetImpairmentCharges (the aggregate), else
 *  the sum of goodwill (with intangibles when one tag holds both), other intangibles, long-lived assets and the rest.
 *  Only positive charges; none tagged: null. */
export function impairmentOf(r, combined = false) {
  const parts = [r.imp_goodwill, r.imp_goodwill?.tag === 'GoodwillAndIntangibleAssetImpairment' ? null : r.imp_intangible, r.imp_longlived, r.imp_other].filter((x) => ok(x) && x.value > 0);
  const base = ok(r.impairment) && r.impairment.value > 0 ? r.impairment : parts.length ? (parts.length === 1 ? parts[0] : sumOf(parts, parts.map((x) => x.tag).join(' + '))) : null;
  // `combined` (EBITDA, POST-HOC second round): a combined restructuring-and-impairment line (Air Products' "business and
  // asset actions", $3.75B in fiscal 2025, RestructuringSettlementAndImpairmentProvisions) holds the impairments: the
  // larger of it and the impairments alone, never both
  const c = combined && ok(r.imp_combined) && r.imp_combined.value > 0 ? r.imp_combined : null;
  return c && !(base?.value >= c.value) ? c : base;
}

/** Why revenue - cost of revenue is not the gross profit (POST-HOC: CVS's CostOfGoodsAndServicesSold leaves out its
 *  health care costs, a 45% gross margin where the real one is 14%), or null. The company's own figures decide:
 *   - it tags benefits and claims costs (PolicyholderBenefitsAndClaimsIncurredNet, BenefitsLossesAndExpenses) of more
 *     than 10% of revenue beside its cost tag: those are a cost of its revenue the cost tag leaves out;
 *   - it tags its total operating expenses (OperatingExpenses), and gross profit less operating income exceeds them
 *     (plus impairment and restructuring charges) by more than 10% of revenue and half the gross profit.
 *  (A first version added up SG&A, R&D and other operating costs where no total was tagged: it refused the gross profit of
 *  92 companies, Amazon and Meta among them, whose other expense lines carry other names. Dropped before any use.) */
export function partialCost(out, r) {
  const gp = out.gross_profit?.value, oi = out.operating_income?.value, rev = out.revenue?.value, tag = out.cost_of_revenue?.tag;
  if (!(rev > 0) || !(gp > 0)) return null;
  const claims = ok(r.claims) && r.claims.value > 0.1 * rev ? r.claims : null;
  if (claims) return `revenue - ${tag} gives a ${(100 * gp / rev).toFixed(1)}% gross margin, but the company also tags ${claims.tag} of ${claims.value} (${(100 * claims.value / rev).toFixed(1)}% of revenue) outside it: the cost tag holds only part of the cost of revenue`;
  if (!ok(r.opex) || !Number.isFinite(oi)) return null;
  const gap = gp - oi - r.opex.value - (impairmentOf(r)?.value ?? 0) - (ok(r.restructuring) && r.restructuring.value > 0 ? r.restructuring.value : 0);
  return gap > 0.1 * rev && gap > 0.5 * gp ? `revenue - ${tag} gives a ${(100 * gp / rev).toFixed(1)}% gross margin, but gross profit less operating income exceeds the operating expenses the company tags by ${gap} (${(100 * gap / rev).toFixed(1)}% of revenue): the cost tag holds only part of the cost of revenue` : null;
}

/** POST-HOC 2026-12-06 (the second fix of C1; tests in test/sec-fiscal-year-end.test.js): the company's fiscal-year ends, from its
 *  own annual reports. `annual`: [{ accn, form, period }] of its filing index (annualReports). Each annual report (10-K, 10-K405,
 *  10-KSB, 10-KT, 20-F, 40-F, amendments) gives
 *    (a) its period: the index's report date (one that is not within 8 days of a month end is not a period end: a gold miner's
 *        40-F for 2016 is dated 17 March 2017 there; such a report's period is the latest end on or before that date on the day
 *        of the year of the company's nearest other annual report); for an accession of company facts the index does not list
 *        (a predecessor's) the latest 12-month end it tagged on or before its filing date. Unless it is a TRANSITION period: a
 *        10-KT, or a report whose own XBRL has no 12-month period ending on that date while that date is not on the day of the
 *        year of the company's previous annual report (an 11-month 20-F to a new December year end; a first year from
 *        inception, on the same day as before, is a fiscal year); a report with no XBRL counts only on a day of the year on which
 *        some annual report's XBRL closes a 12-month statement line (a shell's June years before a December reverse merger);
 *    (b) the comparative years it presents on its own fiscal-year day (k years back, within 8 days, for 52/53-week years) with a
 *        statement line (revenue, net income, operating cash flow, EPS; US GAAP or IFRS names): a game publisher's "fiscal year
 *        ended March 31, 2010" after its change from October years, an acquirer's own years after a reverse acquisition.
 *    (c) a period that no annual report tags as 12 months (transition, or first from inception): the day before its longest
 *        tagged period begins (the last year on the old year end, where only a later report's XBRL shows it).
 *  Not a fiscal-year end: any other 12-month figure an annual report tags (one calendar-year line in each June 10-K of a
 *  payroll company, calendar-year net income in a March 10-K's restatement note, a July 10-K's year tagged with June dates,
 *  an investee's year to 30 November in a uranium miner's 40-F), and 12-month figures of the 10-Qs and 6-Ks. [] when none is
 *  known (every year is then kept, as before). */
const ANNUAL = /^(10-K|20-F|40-F)/;
const STATEMENT_TAGS = new Set([...TAGS.revenue, 'NetIncomeLoss', 'ProfitLoss', 'NetCashProvidedByUsedInOperatingActivities', 'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations',
  'EarningsPerShareDiluted', 'EarningsPerShareBasic', 'EarningsPerShareBasicAndDiluted',
  'Revenue', 'ProfitLossAttributableToOwnersOfParent', 'CashFlowsFromUsedInOperatingActivities', 'DilutedEarningsLossPerShare', 'BasicEarningsLossPerShare', 'BasicAndDilutedEarningsLossPerShare']);
const sameDay = (a, b) => { const d = span(a, b), k = Math.round(d / 365.25); return Math.abs(d - 365.25 * k) < 8; }; // same day of the year (52/53 weeks)
const nearMonthEnd = (d) => { const t = new Date(Date.parse(d)), y = t.getUTCFullYear(), m = t.getUTCMonth(); return Math.min(Math.abs(Date.UTC(y, m + 1, 0) - t), Math.abs(t - Date.UTC(y, m, 0))) / DAY <= 8; };
export function fiscalYearEnds(cf, annual = []) {
  const facts = new Map(); // accn -> { filed, rows }
  for (const ns of Object.values(cf?.facts ?? {})) for (const [tag, t] of Object.entries(ns)) for (const rows of Object.values(t.units ?? {})) for (const x of rows)
    if (x.start && ANNUAL.test(x.form ?? '')) (facts.get(x.accn) ?? facts.set(x.accn, { filed: x.filed, rows: [] }).get(x.accn)).rows.push({ start: x.start, end: x.end, tag });
  const listed = annual.filter((a) => ANNUAL.test(a.form ?? '') && a.period), reports = new Map(listed.filter((a) => nearMonthEnd(a.period)).map((a) => [a.accn, a]));
  for (const [accn, o] of facts) if (!reports.has(accn) || !o.rows.some((r) => Math.abs(span(r.end, reports.get(accn).period)) < 8)) { // (or an index date none of its periods ends on)
    const ys = o.rows.filter((r) => isY(r.start, r.end)).map((r) => r.end).sort(), own = ys.filter((e) => !o.filed || e <= o.filed).at(-1) ?? ys.at(-1);
    if (own) reports.set(accn, { accn, form: reports.get(accn)?.form ?? '10-K', period: own });
  }
  const good = [...reports.values()];
  for (const a of listed) if (!reports.has(a.accn) && good.length) { // a report date that is not a period end
    const g = good.reduce((b, x) => (Math.abs(span(x.period, a.period)) < Math.abs(span(b.period, a.period)) ? x : b)), k = Math.ceil(span(g.period, a.period) / 365.25);
    const at = (n) => `${+g.period.slice(0, 4) + n}${g.period.slice(4)}`, E = [k, k - 1, k - 2].map(at).find((e) => !Number.isNaN(Date.parse(e)) && e <= a.period);
    if (E) reports.set(a.accn, { ...a, period: E });
  }
  const byEnd = [...reports.values()].sort((x, y) => x.period.localeCompare(y.period)), out = new Set();
  // the days of the year on which the annual reports' XBRL closes a 12-month statement line: a report with no XBRL counts only
  // on one of them (a biologics company's June years were those of the shell it merged into, read from the shell's 10-Qs)
  const xbrlDays = [...facts.values()].flatMap((o) => o.rows).filter((r) => isY(r.start, r.end) && STATEMENT_TAGS.has(r.tag)).map((r) => r.end);
  for (const a of byEnd) {
    const rows = facts.get(a.accn)?.rows ?? [], E = a.period, at = rows.filter((r) => Math.abs(span(r.end, E)) < 8), own12 = at.some((r) => isY(r.start, r.end));
    const prev = byEnd.filter((x) => span(x.period, E) >= 8).at(-1);
    if (!own12 && (/^10-KT/.test(a.form) || (at.length && prev && !sameDay(prev.period, E)))) continue; // a transition period
    if (!rows.length && xbrlDays.length && !xbrlDays.some((e) => sameDay(e, E))) continue; // no XBRL, on a day the XBRL never uses
    out.add(E);
    for (const r of rows) if (span(r.end, E) >= 300 && sameDay(r.end, E) && isY(r.start, r.end) && STATEMENT_TAGS.has(r.tag)) out.add(r.end);
  }
  // (c) a report period that no annual report tags as 12 months (a transition period, or a first period from inception): the
  // day before its longest period begins ends the fiscal year before it (a food company's year to 31 March 2015, before its
  // nine months to 31 December 2015, both only in a later 20-F's XBRL)
  const all = [...facts.values()].flatMap((o) => o.rows).filter((r) => STATEMENT_TAGS.has(r.tag));
  for (const { period: E } of byEnd) {
    const at = all.filter((r) => Math.abs(span(r.end, E)) < 8);
    if (!at.length || at.some((r) => isY(r.start, r.end))) continue;
    const longest = at.reduce((b, r) => (span(r.start, r.end) > span(b.start, b.end) ? r : b));
    if (span(longest.start, longest.end) >= 28) out.add(addDays(longest.start, -1));
  }
  return [...out].sort();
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
export function buildStatements(cf0, { sic = null, ipo = null, listed = null, gains = null, revenueTag = null, face = null, intangibles = true, announced = [], annual = [], fyFacts = null } = {}) {
  const kind = kindOf(sic), notes = [], refused = [];
  const { cf, fixed: scaled } = fixShareScale(cf0);
  if (scaled.length) notes.push(`share counts tagged at the wrong scale (thousands, millions, or 1,000 times too big), put back: ${scaled.length} facts (x ${[...new Set(scaled.map((x) => x.factor))].join(', ')})`);
  const found = detectSplits(cf), { unplaced, unconfirmed } = found, splits = withAnnounced(found.splits, announced), brk = basisBreak(cf, splits);
  for (const x of splits) if (x.evidence.eightK) notes.push(`split of ${x.ratio} effected by the 8-K ${x.evidence.eightK} filed ${x.date} ("${x.evidence.quote}"), before any 10-Q on the new basis: applied to everything filed before it`);
  if (brk) notes.push(brk.reason);
  if (unplaced.length) notes.push(`split ratio tagged but not dated by any pair of filings: ${unplaced.join(', ')} (not applied)`);
  if (unconfirmed.length) notes.push(`share-count jumps no split confirms: ${unconfirmed.map((u) => `${u.ratio} (${u.window.join('..')})`).join(', ')} (not applied)`);
  const starts = yearStarts(cf);
  // the revenue tag of the latest 10-K's income statement first (POST-HOC, second round; not for banks): a tag the
  // statement does not use is a note's figure; a broker's net-revenue chain takes it in place of Revenues
  const tags = { ...TAGS };
  // (POST-HOC 2026-12-06) a company that holds crypto assets: its PaymentsToAcquireIntangibleAssets are digital assets bought, not capex
  if (intangibles && Object.keys(cf.facts?.['us-gaap'] ?? {}).some((t) => /^CryptoAsset/.test(t)) && rowsOf(cf, 'PaymentsToAcquireIntangibleAssets').length) {
    intangibles = false;
    notes.push('purchases of intangible assets (PaymentsToAcquireIntangibleAssets) left out of capex: the company holds crypto assets (it tags CryptoAsset elements), so the line is digital assets bought, not assets for its operations');
  }
  if (revenueTag && kind !== 'bank') {
    tags.revenue = [revenueTag, ...TAGS.revenue.filter((t) => t !== revenueTag)];
    if (revenueTag !== 'Revenues' && revenueTag !== 'RevenuesNetOfInterestExpense') tags.revenue_fin = ['RevenuesNetOfInterestExpense', revenueTag];
  }
  const flows = Object.fromEntries(FLOWS.map((f) => [f, PER_SHARE.has(f) ? epsField(cf, splits, tags[f]) : flowField(cf, tags[f], UNIT[f] ?? 'USD', splits, starts, AVG.has(f), { sane: SANE_QUARTER.has(f), refused })]));
  flows.da = daField(cf, splits, starts);
  const streamer = STREAMERS.has(+cf0.cik) ? ([...flows.capex_ppe.q.values(), ...flows.capex_ppe.y.values()].some((x) => x?.value > 0) ? 'ppe' : 'all') : null;
  const basic = basicAsDiluted(cf, splits, starts, flows);
  if (basic) notes.push(basic);
  const build = (key) => canonicalEnds(Object.values(flows).map((x) => x[key])).map(({ end, all }) => {
    const r = {};
    for (const [f, x] of Object.entries(flows)) { const v = all.map((e) => x[key].get(e)).find(Boolean); if (v) r[f] = v; }
    for (const f of INSTANTS) { const v = f === 'shares_outstanding' ? sharesAt(cf, end, splits) : instantField(cf, TAGS[f], end); if (v) r[f] = v; }
    const b = balanceAt(cf, end, face), fromParts = (ps) => ps.map((p) => ({ value: p.v, tag: p.tag, accn: p.accn, filed: p.filed, form: p.form, ...(p.element ? { element: p.element } : {}) }));
    if (b.debt) r.total_debt = { value: b.debt.v, end, tag: b.debt.parts.map((p) => p.tag).join(' + '), how: b.debt.how, from: fromParts(b.debt.parts), ...(b.debt.leaseIn ? { leaseIn: true } : {}) };
    // finance leases already inside a borrowing tag that includes capital leases are not counted again (POST-HOC, fifth
    // round: a retailer's 1,636 + 14,304 hold them, and shadow.js adds `leases` to the borrowings)
    const finl = b.debt?.leaseIn ? null : b.finl;
    if (b.opl || finl) r.leases = { value: (b.opl?.v ?? 0) + (finl?.v ?? 0), end, tag: [b.opl && 'operating', finl && 'finance'].filter(Boolean).join(' + '), from: fromParts([...(b.opl?.parts ?? []), ...(finl?.parts ?? [])]), ...(b.debt?.leaseIn && b.finl ? { financeInDebt: b.finl.v } : {}) };
    if (b.cash) r.cash_sti = { value: b.cash.v, end, tag: b.cash.parts.map((p) => p.tag).join(' + '), from: fromParts(b.cash.parts) };
    const row = derive(r, kind, { gains, streamer, intangibles });
    if (ipo && end < ipo) for (const v of Object.values(row)) v.preIpo = true;
    return { end, row, all };
  });
  const shape = (rows, labelOf) => ({
    labels: rows.map((x) => labelOf(x.end)), ends: rows.map((x) => x.end),
    series: Object.fromEntries(FIELDS.map((f) => [f, rows.map((x) => x.row[f] ?? { value: null })])),
  });
  // fiscal years before the company's first 10-K are not kept (POST-HOC, the owner's decision of 2026-12-01: the site values
  // a company as listed; the prospectus years of its first 10-K's comparative columns are not used)
  // POST-HOC 2026-12-06 (C1, the outside check): a 12-month figure at a quarter's end is not a fiscal year (some filers tag
  // trailing net income and cash flows in every 10-Q: one filer had 71 "years" for 17, the last ending on the latest quarter,
  // which moved every fiscal-year date the site reads, zones.js fyEnd). The first fix (8006223) took as a fiscal-year day any
  // day on which some 10-K tagged ANY 12-month figure, which one stray calendar-year line per 10-K defeated. Second fix, same
  // day: a year is kept only when it ends within 8 days of one of the company's fiscal-year ends (fiscalYearEnds: its annual
  // reports' own periods and the comparative years they present; transition periods excluded). None known: every year kept.
  // (fyFacts: the foreign reader's company facts as filed, every currency: its own facts keep the reporting currency only)
  const fyEnds = fiscalYearEnds(fyFacts ?? cf, annual), fyDay = (end) => !fyEnds.length || fyEnds.some((e) => Math.abs(span(e, end)) < 8);
  const qRows = build('q'), yAll = build('y').filter((x) => fyDay(x.end)), yRows = listed ? yAll.filter((x) => x.end >= addDays(listed, -7)) : yAll;
  if (yRows.length < yAll.length) notes.push(`${yAll.length - yRows.length} fiscal year(s) ending before its first 10-K (for the year ended ${listed}) left out`);
  const fq = shape(qRows, qLabel), fin = shape(yRows, yLabel);
  // POST-HOC 2026-12-06 (the owner's decision on the valuation history, scripts/site/zones.js header "history"): the day each
  // period was first published, as the earliest filing of a results form holding any figure for it (firstFiled)
  { const first = firstFiled(cf); for (const [p, rows] of [[fq, qRows], [fin, yRows]]) p.filed = rows.map((x) => x.all.map((e) => first.get(e)).filter(Boolean).sort()[0] ?? null); }
  // a broker whose revenue is the gross sales of assets in some periods: a period without the cost of those assets is
  // not on the same basis, and is left empty with the reason (POST-HOC, second round), never the gross figure
  if ([...fq.series.revenue, ...fin.series.revenue].some((x) => x.net)) for (const p of [fq, fin]) p.series.revenue = p.series.revenue.map((x, i) => (x.value == null || x.net || !TAGS.revenue.includes(x.tag) || x.tag === 'RevenuesNetOfInterestExpense' ? x
    : { value: null, start: x.start, end: x.end, tag: x.tag, refused: 'gross sales of assets: the cost of the assets sold is not tagged for this period, so no net revenue', was: x.value, accn: x.accn ?? null }));
  if (brk) for (const p of [fq, fin]) refuseBeforeBreak(p, brk);
  for (const p of [fq, fin]) epsAgrees(p);
  q4Eps(fq, fin);
  fq.fiscal = qRows.map((x) => fiscalQuarterOf(cf, x.end));
  fin.fiscalYear = yRows.map((x) => fiscalYearOf(cf, x.end));
  const meta = {};
  for (const f of FIELDS) {
    const tags = {};
    for (const v of [...fq.series[f], ...fin.series[f]]) if (v.value != null) { const t = v.derived && !v.tag ? `derived: ${v.derived}` : v.tag; tags[t] = (tags[t] ?? 0) + 1; }
    meta[f] = { tags, ...(Object.keys(tags).filter((t) => !t.startsWith('derived')).length > 1 ? { mixed: true } : {}) };
  }
  meta.ebitda.definition = EBITDA_DEF;
  if (FINANCIAL.has(kind)) {
    meta.gross_profit.notMeaningful = `a ${kind} has no gross profit`;
    for (const f of ['fcf', 'fcf_continuing']) meta[f].notMeaningful = `a ${kind}'s cash flow from operations is not a business's: no free cash flow`;
    meta.capex.notMeaningful = `shown as filed; a ${kind}'s capex means little`;
  }
  const twoClass = TWO_CLASS.filter((t) => cf.facts?.['us-gaap']?.[t]);
  refused.length = 0; // every value refused, with its reason, as the series hold it
  for (const [p, nm] of [[fq, 'Q'], [fin, 'FY']]) for (const [f, v] of Object.entries(p.series)) v.forEach((x, i) => { if (x?.refused) refused.push({ field: f, period: `${nm === 'FY' ? 'FY ' : ''}${p.labels[i]}`, end: p.ends[i], was: x.was ?? null, accn: x.accn ?? null, reason: x.refused }); });
  return { cik: cf.cik == null ? null : String(cf.cik).padStart(10, '0'), name: cf.entityName ?? null, sic, kind, splits, notes, twoClass, refused, ...(scaled.length ? { scaled } : {}), ...(brk ? { basisBreak: brk } : {}),
    ...(ipo ? { ipo } : {}), ...(listed ? { listed } : {}), ...(cf.predecessor ? { predecessor: cf.predecessor } : {}), fq, fin, meta };
}

/** POST-HOC 2026-12-06: Map period end -> the earliest filing date of a 10-K, 10-Q, 20-F, 40-F or 6-K (amendments too) holding a
 *  fact for a period ending that day: when the period's figures were first public. A fact filed before its period ended
 *  (a future-dated context) does not count. A period first seen in a later filing's comparative columns (no XBRL original,
 *  before 2011, or a year before the listing) gets that later date: never earlier than it was public. */
export function firstFiled(cf) {
  const out = new Map();
  for (const ns of Object.values(cf?.facts ?? {})) for (const t of Object.values(ns)) for (const rows of Object.values(t.units ?? {})) for (const x of rows) {
    if (!x.end || !x.filed || x.filed < x.end || !/^(10-[QK]|20-F|40-F|6-K)/.test(x.form ?? '')) continue;
    const f = out.get(x.end); if (!f || x.filed < f) out.set(x.end, x.filed);
  }
  return out;
}

/** Fiscal Q4 EPS with no filed figure (POST-HOC 2026-12-01; second round, the coordinator's decision 5): the derived
 *  figure, net income to common / Q4 diluted shares (derive), is kept only when both pass their checks; otherwise Q4 EPS
 *  is left empty with the reason (the earnings release, applyReleases, can still give the company's own cents). Never a
 *  figure that disagrees with net income / shares: the earlier fallback (the year's EPS less the three quarters') is
 *  dropped, as it disagreed with net income / shares wherever the share count moved.
 *    net income   the year's four quarters of net income to common add up to the year's figure, within 2.5 units of the
 *                 coarsest rounding of the five or 1% of the quarters' sizes, checked where the year's figures are under
 *                 more than one tag (a tag mixed within the year: a 2025 listing's Q4 came out
 *                 +$21.2M from a nine-month figure of another basis, the year being a $0.9M loss);
 *    shares       a derived Q4 count is a share count: positive, between half and four times the year's diluted shares,
 *                 and not below 90% of the shares outstanding at both the quarter's start and end, where both are
 *                 filed and not over 1.5 times the year's diluted count (a quarter's weighted count
 *                 cannot fall below both; a bitcoin miner's Q4 2025 came out at 247.5M as 4 x 340.7M less three quarters
 *                 of which two were profitable, on diluted counts, against 371M outstanding at both ends: -2.80 a share
 *                 for a real -1.87). */
export function q4Eps(fq, fin) {
  fin.ends.forEach((end, j) => {
    const i = fq.ends.indexOf(end), e = fq.series.eps[i];
    if (i < 0 || (e?.value != null && !e.derived) || e?.refused) return;
    const why = q4Why(fq, fin, i, j);
    // nothing derived: the reason kept as `missing` (not `refused`: the loader still reads the filings for it, gapsOf)
    if (e?.value == null) { if (why && fq.series.net_income_common?.[i]?.value != null) fq.series.eps[i] = { ...e, value: null, end, missing: why }; return; }
    if (why) fq.series.eps[i] = { value: null, start: e.start ?? null, end, refused: why, was: e.value };
  });
  return fq;
}
/** A filed EPS that its own period's net income to common / diluted shares contradicts is refused, with the reason
 *  (POST-HOC, second round): the opposite sign (a deep-sea miner tags its yearly loss per share as positive, 0.83 for a
 *  $320M loss on 385M shares), or more than 10 times away (a share count tagged in thousands; a SPAC's own 2020 net loss
 *  of $2.4M beside its merged target's restated EPS of -0.82 on 99M shares). Within 10 times is left alone: per-class
 *  EPS of multi-class companies sits 2-3.5 times from net income / one class's shares. The filed EPS at least 0.05 (and,
 *  for a sign, net income / shares too). */
export function epsAgrees(p) {
  p.series.eps = p.series.eps.map((e, i) => {
    const nic = p.series.net_income_common?.[i]?.value, sh = p.series.diluted_shares?.[i]?.value;
    if (e?.value == null || e.derived || !Number.isFinite(nic) || !(sh > 0)) return e;
    const u = nic / sh, r = u / e.value;
    if (Math.abs(e.value) < 0.05 || (r > 0 ? r >= 0.1 && r <= 10 : Math.abs(u) < 0.05)) return e;
    // (POST-HOC 2026-12-02) a numerator tagged in thousands (or millions): the filed EPS stands on the rescaled numerator
    // (POST-HOC 2026-12-02) not when the numerator sits on net income's own scale: then the EPS is the mis-scaled figure
    // (an oilfield-services 10-Q's EPS read as -1,910,000 beside its -1,676,000,000 net income), refused as before
    const ni = p.series.net_income?.[i]?.value;
    const k = Number.isFinite(ni) && ni !== 0 && Math.abs(nic / ni) > 0.1 ? null : [1e3, 1e6].find((f) => Math.abs((nic * f) / sh / e.value - 1) <= 0.02);
    if (k) return { ...e, unrounded: (nic * k) / sh, numerator: `net income to common is tagged ${nic}, ${k === 1e3 ? 'a thousand' : 'a million'} times below its value: ${nic} x ${k} / ${Math.round(sh)} = ${((nic * k) / sh).toFixed(4)} agrees with the filed EPS` };
    // (POST-HOC 2026-12-06, header "EPS in cents") cents tagged as dollars per share: 100 times net income / shares within 1%
    if (r > 0 && Math.abs((u * 100) / e.value - 1) <= 0.01) return { ...e, value: Math.round(e.value * 1e4) / 1e6, unrounded: u, cents: `the filed EPS ${e.value} is in cents, tagged as dollars per share: ${nic} / ${Math.round(sh)} = ${u.toFixed(4)} agrees with ${e.value} / 100` };
    return { value: null, start: e.start, end: e.end, tag: e.tag, accn: e.accn ?? null, was: e.value, refused: `the filed EPS ${e.value} disagrees with the period's net income to common / diluted shares (${nic} / ${Math.round(sh)} = ${u.toFixed(2)}): ${r < 0 ? 'opposite sign' : 'over 10 times apart'}, a tag error in the filings` };
  });
  return p;
}
/** the rounding unit of a filed figure: the largest power of ten (up to a million) that divides it */
export function unitOf(v) {
  if (!Number.isFinite(v) || !Number.isInteger(v) || v === 0) return 1;
  let u = 1;
  while (u < 1e6 && v % (u * 10) === 0) u *= 10;
  return u;
}
/** why the derived Q4 EPS at fq index i (fiscal year at fin index j) is not kept, or null */
export function q4Why(fq, fin, i, j) {
  const nic = fq.series.net_income_common?.[i], Y = fin.series.net_income_common?.[j], sh = fq.series.diluted_shares?.[i], fy = fin.series.diluted_shares?.[j]?.value;
  if (!ok(nic)) return 'no Q4 EPS: no net income to common for the quarter';
  if (!ok(Y) || !Y.start) return 'no Q4 EPS: no net income to common for the year to check the quarter against';
  const qs = fq.series.net_income_common.filter((x) => ok(x) && x.start >= Y.start && x.end <= Y.end);
  // checked only when the year's figures are under more than one tag: within one tag, Q4 = FY - 9M is the tag's own,
  // and the diluted numerator is not additive (convertible interest is added back only in the quarters where it dilutes)
  // within 2.5 units of the coarsest rounding, or 1% of the quarters' absolute sizes (a quarter restated by a few
  // thousand dollars in a later 10-Q is not a mixed tag)
  const sum = qs.reduce((a, x) => a + x.value, 0), tol = Math.max(2.5 * Math.min(...[Y, ...qs].map((x) => unitOf(x.value))), 0.01 * qs.reduce((a, x) => a + Math.abs(x.value), 0));
  if (new Set([Y, ...qs].map((x) => x.tag)).size > 1 && (qs.length !== 4 || Math.abs(sum - Y.value) > tol)) return `no Q4 EPS: the year's quarters of net income to common (${qs.length}, adding up to ${sum}) are not its ${Y.value}`;
  if (!ok(sh) || !(sh.value > 0)) return 'no Q4 EPS: no diluted share count for the quarter';
  if (!sh.derived) return null;
  if (!(fy > 0 && sh.value >= 0.5 * fy && sh.value <= 4 * fy)) return `Q4 diluted shares derived as ${Math.round(sh.value)} (${sh.derived}) against ${fy ?? null} for the year: not a share count`;
  const so = [i > 0 && span(fq.ends[i - 1], fq.ends[i]) <= 100 ? fq.series.shares_outstanding?.[i - 1] : null, fq.series.shares_outstanding?.[i]].filter((x) => ok(x) && x.value > 0).map((x) => x.value);
  // both ends needed (shares issued late in a quarter leave its average below the end's count); a count of outstanding
  // shares over 1.5 times the year's diluted shares holds classes outside the EPS (an Up-C's class B), and is not used.
  // ponytail: no upper bound on outstanding shares: a balance sheet's count can be one class of several (diluted counts all)
  if (so.length === 2 && Math.min(...so) <= 1.5 * fy && sh.value < 0.9 * Math.min(...so)) return `Q4 diluted shares derived as ${Math.round(sh.value)} (${sh.derived}): below the ${Math.round(Math.min(...so))} shares outstanding at the quarter's start or end`;
  return null;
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

/** The annual reports in a company's filing index (POST-HOC 2026-12-06, fiscalYearEnds): [{ accn, form, period }] for every
 *  10-K, 10-K405, 10-KSB, 10-KT, 20-F and 40-F (amendments too) with a report date, from the recent list and every older page
 *  filed up to 2009 or later (XBRL facts start in 2009). get(url): a page of the index (the loaders' cached secGet). */
export function annualReports(sub, get = () => null) {
  const out = [], scan = (r) => r?.form?.forEach((f, i) => { if (ANNUAL.test(f) && r.reportDate?.[i]) out.push({ accn: r.accessionNumber[i], form: f, period: r.reportDate[i] }); });
  scan(sub?.filings?.recent);
  for (const p of sub?.filings?.files ?? []) if ((p.filingTo ?? '9') >= FROM) scan(get(`https://data.sec.gov/submissions/${p.name}`));
  return out;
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

/** The rows of a release that matter for Q4 EPS: diluted EPS rows (as releaseEps) and net income rows (net income, or net
 *  income attributable to the company or its common stockholders; not non-controlling interests, margins, per-share or
 *  adjusted rows), each with every number it prints, in the release's order (POST-HOC: an oil producer's release prints its
 *  quarters oldest first, so a row's first number is not always the quarter). */
export const EPS_ROW = (h) => /\bdiluted\b/i.test(h) && !/\bshares\b|weighted|average|non-gaap|adjusted|operational/i.test(h);
export const NI_ROW = (h) => /^net (income|earnings|loss|\(loss\))/i.test(h) && !/per (diluted |basic |common )?share|margin|adjusted|non-gaap|controlling|minority|before|continuing|comprehensive|%|ratio/i.test(h);
export function releaseRows(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    if (!/\|/.test(line)) continue;
    const [head, ...cells] = line.split('|').map((c) => c.trim());
    if (!EPS_ROW(head) && !NI_ROW(head)) continue;
    const nums = cells.map((c) => c.replace(/[$\s,]/g, '')).filter((c) => /^\(?-?\d+(\.\d+)?\)?$/.test(c)).map((c) => (c.startsWith('(') ? -parseFloat(c.slice(1)) : parseFloat(c)));
    if (nums.length) out.push({ head: head.slice(0, 80), nums });
  }
  return out;
}

/** Q4 EPS from the company's own earnings release ([{ end, accn, filed, rows (releaseRows), eps (releaseEps) }]), for a Q4
 *  whose EPS is derived or missing (POST-HOC 2026-12-01, the owner's rule):
 *   1. a diluted EPS figure of the release within 1.5 cents or 1.5% of the 10-K-based figure: the release's cents;
 *   2. else the release's column whose net income is the quarter's 10-K-based net income (to common, else to the
 *      parent; in units, thousands or millions): the diluted EPS of that column. The derived figure differed beyond
 *      rounding (its share count is an estimate); the release is the company's own figure, cited by accession, and the
 *      10-K-based one is kept beside it (`derivedValue`);
 *   3. else, when the release prints net income but never the 10-K's figure for the quarter, a later 10-K restated the
 *      year: the 10-K-based figure stays, flagged `release.restated`;
 *   4. else the 10-K-based figure stays and the release's first figure is kept beside it, flagged `release.differs`.
 *  A release filed before a split is put on today's basis (divided by the split factor); one filed inside a split's
 *  window is tried on both bases. */
export function applyReleases(s, releases) {
  for (const rel of releases ?? []) {
    const i = s.fq.ends.indexOf(rel.end), e = s.fq.series.eps[i];
    if (i < 0 || !e || !(e.derived || e.value == null) || rel.filed < (s.basisBreak?.date ?? '')) continue;
    const f = splitFactor(rel.filed, s.splits ?? []), inWindow = (s.splits ?? []).some((x) => rel.filed > x.window?.[0] && rel.filed < x.date);
    const basis = (v) => (inWindow && f !== 1 ? [v / f, v] : [v / f]);
    const rows = rel.rows ?? (rel.eps ?? []).map((v) => ({ head: 'Diluted', nums: [v] }));
    const all = rows.filter((r) => EPS_ROW(r.head)).flatMap((r) => r.nums).flatMap(basis);
    const u = e.unrounded ?? e.value;
    const take = (v, how) => {
      const { derived, from, refused, ...rest } = e;
      s.fq.series.eps[i] = { ...rest, value: v, tag: 'earnings release (8-K item 2.02, exhibit 99.1)', form: '8-K', accn: rel.accn, filed: rel.filed, release: true, how,
        ...(derived ? { shares: derived } : {}), ...(u != null && how !== 'agrees' ? { derivedValue: u } : {}), ...(refused ? { refusedDerived: refused } : {}),
        ...(f !== 1 && !rows.some((r) => r.nums.includes(v)) ? { split: f, asFiled: v * f } : {}) };
    };
    const hit = u != null ? all.find((v) => Math.abs(v - u) <= Math.max(0.015, 0.015 * Math.abs(u))) : undefined;
    if (hit !== undefined) { take(hit, 'agrees'); continue; }
    const ni = [s.fq.series.net_income_common?.[i], s.fq.series.net_income?.[i]].map((x) => x?.value).filter(Number.isFinite);
    // a release EPS times the year's diluted shares must be the quarter's net income within a factor of 2.5 (a share
    // count printed in a row named "Diluted" is not an EPS: an HVAC maker's 223.6)
    const fy = s.fin?.series?.diluted_shares?.[s.fin.ends.indexOf(rel.end)]?.value, n0 = ni[0];
    const plausible = (x) => !(fy > 0) || !n0 || ((x * fy) / n0 >= 0.4 && (x * fy) / n0 <= 2.5);
    const col = releaseColumn(rows, ni, (x) => plausible(x / f));
    if (col) { take(basis(col.eps)[0], "the column of the release whose net income is the quarter's"); continue; }
    if (ni.length && rows.some((r) => NI_ROW(r.head))) { s.fq.series.eps[i] = { ...e, release: { accn: rel.accn, restated: true, why: "the release's net income differs from the 10-K's for the quarter: the year was restated by the 10-K, whose figure is used" } }; continue; }
    if (all.length) s.fq.series.eps[i] = { ...e, release: { value: all[0], accn: rel.accn, differs: true } };
  }
  return s;
}

/** The release's diluted EPS in the column whose net income row prints `ni` (any of them, in units, thousands or
 *  millions), from the first diluted EPS row after it with as many numbers: { eps, k } or null */
export function releaseColumn(rows, ni, plausible = () => true) {
  const hits = (row, k) => ni.some((n) => [1e6, 1e3, 1].some((sc) => Math.abs(row.nums[k] * sc - n) <= 0.5 * sc)); // to its rounding unit
  for (const [r, row] of rows.entries()) {
    if (!NI_ROW(row.head)) continue;
    const k = row.nums.findIndex((_, j) => hits(row, j));
    if (k < 0) continue;
    // the first diluted EPS row of the same table after it: as many numbers, before a net income row of another table
    // (POST-HOC: General Motors' release has a second table whose EPS row was taken for the quarter's)
    for (const x of rows.slice(r + 1)) {
      if (NI_ROW(x.head) && !(x.nums.length === row.nums.length && hits(x, k))) break;
      if (EPS_ROW(x.head) && x.nums.length === row.nums.length) { if (Math.abs(x.nums[k]) < 1000 && plausible(x.nums[k])) return { eps: x.nums[k], k }; break; }
    }
  }
  return null;
}
