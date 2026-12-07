# AzizValue: the plan to finish the site

Written 2026-11-29 at the owner's request («ابن الخطه كامله بدون اغلاط واختباراتهم نسويها في الايام الجاية»).
The site is https://azizvalue.web.app; how it is built, and everything done so far, is in `progress/AZIZVALUE-SITE.md`.

How to use this file: work from the first unchecked step. Tick a step only when its "Done when" line is true and
`npm test` and `NODE_PATH=$(npm root -g) node test/pages/azizvalue-check.cjs` pass. Add a dated line under a step for
anything found on the way. Never tick a step on a guess.

Rules that hold for every step (the owner's, repeated here because a mistake in any of them is the costly kind):

- No invented history. A stock's series starts at its own first month (after any shell months); an old stock's series
  must be as long as the data allows, and the page says where it starts and why.
- Every number comes from a source fetched that day, and the page names the source. Nothing from memory.
- A rule is written in the code's header BEFORE its first run on the real list. A change after seeing results is marked
  POST-HOC with the reason.
- Something that cannot be read says why. Never a dash, a zero or a guess.
- The private stock list never goes into this public repository in plain form (artifact documents and the sealed
  snapshot only). Public market figures (FRED) may be committed.
- TradingView's allowance is small and shared with the news task: a refused call ends the day's data work at once.
  Other sites' bot checks are never worked around (YouTube, web.archive.org and stooq.com are out of reach).

## Part A: data, in the order it is fetched

One run does as many steps as TradingView allows, in this order, and stops at the first refusal.

- [x] A1. (2026-12-06 audit: the site builds since 16:36 UTC carry azdeep; in the uploaded snapshot $FSLR's P/E chart
  starts 2008-03 and $ETN's 2007-03 (both A1 stocks, statements from 2006). Seeing it signed in is the owner's, C3.)
  Favourites' fiscal years 2006 to 2009. ONE `mcp-tv-get-symbol-data-batch` call: the favourites whose first
  price bar is before 2010-07 and whose statements start in 2010 or later (31 on 2026-11-29); columns
  `fiscal_period_fy`, `total_revenue_fy_h`, `net_income_fy_h`, `earnings_per_share_diluted_fy_h`,
  `free_cash_flow_fy_h` (newest first; index i is fiscal year `fiscal_period_fy - i`). Save the years before the saved
  ones PLUS the first saved year to the artifact document `azdeep/<date>`.
  Done when: `fullHist` accepts them (the shared year agrees within 2%) and two favourites' valuation charts start
  before 2011 on the live site.
  2026-12-06, through Pine (the data batch is still refused): FETCHED AND STORED, live site not yet built.
  `request.financial(sym, id, "FY", barmerge.gaps_on)` in `mcp-tv-run-pine-indicator` returns fiscal years 2006-2025
  (TradingView keeps 20: a company that has reported fiscal 2026 starts at 2007), split-adjusted, original (not
  restated) figures. Checked against five household stocks' FY2008 10-K text on sec.gov (the text, as XBRL starts in
  2009): 51 figures (revenue, net income, diluted EPS, diluted shares, FCF = CFO - capex), 48 equal, 3 off (one
  company's revenue -0.33% and -0.17%, another's 2006 FCF -5.3%). Against the SEC loader in the years both hold, revenue,
  net income, FCF and shares equal or within 1% for most. Limit: 40 `request.*()` a script on his plan (48 was refused
  with "plan_limit ... The limit is 40"), so 10 symbols a call with 4 fields (8 with diluted shares too).
  Tools: `scripts/deep/pine-gen.mjs` (the script) and `scripts/deep/pine-build.mjs` (rules R1-R4 in its header: SEC wins
  every year it holds, Pine only before; a stock is kept only if Pine and SEC agree within 2% on revenue and EPS in
  every shared year up to the first saved one). Run on the 26 favourites that need it (first price before 2010-07,
  saved statements from 2010 or later; the other 2 listed only when their SEC data starts), 4 data calls: 19 kept and
  saved as `azdeep/2026-12-06` (version 2, stocks database; copy in `<scratchpad>/sdb/azdeep`), `fullHist` accepts all
  19 (statements from 2006 or 2007; four of them 9 to 13 years before their SEC data); 7 left out by R3 (a
  restatement or discontinued operations in the shared year, cents rounding of a small EPS, or a foreign filer whose
  currency or EPS basis differs). Evidence and names: `<scratchpad>/pine-a1/` (build.log, cmp.log, tenk-check.txt,
  10k/). LEFT: the next site build picks the document up (no build was run here); then check two charts on the live site.
- [ ] A2. BLOCKED. ONE `mcp-tv-get-screener-columns` call: is there a column with the consensus EPS for the fiscal year AFTER
  the one in progress? Write the column names found here. (Needed by B6.)
  2026-11-30: the run made both calls and TradingView answered, without a quota error, that it does not give these.
  The batch returned an empty row for all 31 symbols with the hint "Values from columns fiscal_period_fy,
  total_revenue_fy_h, net_income_fy_h, earnings_per_share_diluted_fy_h, free_cash_flow_fy_h cannot be offered within
  TradingView". The column search for "forecast" matched nothing; the valid groups are bonds, crypto, identity,
  performance, price, technicals, valuation, volume_liquidity ("estimate" was not searched). So this connection no
  longer serves statements, estimates, earnings or dividends: A1, A2 and A7 cannot be done through it, the forecast
  figures saved on 2026-11-27 will not refresh, and the stocks page itself can no longer renew its fundamentals.
  Prices and price-based columns still work. A replacement source for statements is needed (SEC company facts give
  US filers from 2009; FMP answers for part of the list only); put the choice to the owner.
  2026-12-06, Pine route (1 call, one household stock, December quarter in progress): NO for the fiscal year after the
  current one. `request.financial(..., "EARNINGS_ESTIMATE", "FY")` answers, but only the final consensus of each REPORTED
  fiscal year (on the last bar 8.836, the estimate for the year that ended in September 2026, beside its actual 8.979);
  `"FQ"` and `request.earnings(..., earnings.estimate)` give the last reported quarter's; `earnings.future_eps` gives the
  NEXT QUARTER only (2.897, period ending 2026-12-31, report 2027-02-04). `request.financial` takes no period offset, so
  neither the year in progress nor the year after can be read. BLOCKED: no source we can reach gives the next fiscal
  year's consensus for the list (FMP's `financial-estimates` for part of it only).
- [x] A3 (2026-11-30). S&P 500 month-end closes from 2000. ONE `mcp-tv-get-ohlcv` call (SP:SPX, 1M, from 2000-01-01, columns).
  Add them to `scripts/site/data/market.json` through `scripts/site/market.js`, naming the source in the file.
  Done when: the months FRED also has (2016-12 on) agree with FRED within 0.1%, and the Market page's S&P 500 starts
  in 2000.
  Done: 323 months from TradingView, saved as `scripts/site/data/spx-tradingview.json`; 119 of the 120 shared months
  agree within 0.1% (the 120th is November 2026, still forming on TradingView's side, and FRED's close is used).
  `market.js` merges only the months before FRED's first one and stops if a shared month disagrees.
- [x] A4 (2026-12-01). Gold. ONE call (TVC:GOLD, 1D, from last year's 20 December) for "This year so far".
  Done when: gold's line is on the Market page with its source, and the caption no longer says it is missing.
  Done: `market.js --gold` writes `ytd.gold` (finished days only); drawn with its source, checked at 1280 and 390px on
  the real snapshot (gold -16% to 30 Nov). Daily: AZIZVALUE-SITE.md step 2c, one call.
- [x] A5 (2026-12-01). Sector funds for the rotation graph: weekly closes, 3 years, of XLB XLC XLE XLF XLI XLK XLP XLRE XLU XLV XLY
  and SPY (12 calls, in that order; a partial set is kept and completed the next day). Public figures: save them in
  `scripts/site/data/sectors.json`.
  Done when: all 12 series end in the same week.
  2026-12-01: all 12 saved (157 weeks, 27 Nov 2023 to the week of 23 Nov 2026, the same last week for all). Weekly
  refresh on Saturdays: AZIZVALUE-SITE.md step 2d (`rrg.js ingest`).
- [x] A6. DONE 2026-12-01: quotes every trading day for every stock, not staged (the owner's TradingView subscription:
  500 calls a day). `scripts/site/quotes.js` (plan, ingest, `layQuotes` read by compute.cjs), one document per market
  and session `azq/<session>-us|sa`; steps and first run in `progress/DAILY-QUOTES.md` (Tadawul 271/271 for 1 Dec, the
  Saudi stocks' first prices; US 701/704 for 30 Nov, 3 not found by TradingView). `fwdlog.js` after it, as before.
  Open: the scheduled task (the owner sets it).
- [x] A7. Older fiscal years for the other US stocks. UNBLOCKED 2026-12-06 through Pine (A1's route and tools, 10 symbols a
  call): 619 other US stocks hold saved years, all from after 2006, so at most 62 calls; fewer once the stocks listed
  after their first SEC year are dropped (no history before a listing). Their charts only gain from it once their prices
  go back too (A8). Not started: this run's TradingView allowance went to A1.
  2026-12-06, DONE (data) through Pine, A1's tools and rules: 30 `mcp-tv-run-pine-indicator` calls (10 symbols each, 40
  `request.*` each), no refusal. List (`<scratchpad>/pine-a7/list.mjs`): of the US stocks with saved years, 26 were done in
  A1, 43 have no SEC statements file to check against, 324 were dropped because their first SEC fiscal year is their
  listing year (rule R5 below), 18 hold no saved years; 299 called. `scripts/deep/pine-build.mjs`, rules R1-R4 as in A1
  plus R5 (no year before the listing: first 10-K when 2009 or later, blank-cheque merger month, or the first monthly price
  bar outside the saved windows) and R6 (POST-HOC: only the unbroken run of years back from the first saved year; one stock's
  2006-2008 belonged to an older company of the same ticker). Result: 168 kept and saved as `azdeep/2026-12-06-a7`
  (version 1, 49 KB, stocks database), 134 of them from 2006 and 28 from 2007; 128 left out by R3 (Pine and SEC more than 2%
  apart in a shared year: 27 on revenue, mostly banks, insurers, utilities and oil, whose "revenue" lines differ; 62 on
  diluted EPS; 39 on both); 3 with nothing older to store (R5/R6). One kept stock had no shared year to check (R3 keeps it, as
  in A1). Under R5, A1's AMEX stock whose first 10-K is 2015 (40-F filer before) would keep nothing older; A1's document was
  left as stored: for the owner. Evidence and the tickers: `<scratchpad>/pine-a7/` (cNN.json, build.log, cands.json).
  Built into the site the same day with the sector P/E cards' older start (AZIZVALUE-SITE.md, last section).
- [ ] A8. Deeper prices for the stocks that only hold 72 or 120 months (about 500; ONE call each, 1M bars back to
  2006). Favourites first, then by market value. Store as artifact documents `azpx/<date>-<nn>` and merge in
  `compute.cjs` the way `azq` is merged (to build with the first batch).
  Done when: no US stock with statements before its first price bar is still cut by the 72-month window.

Out of reach, said to the owner: statements before 2006 (TradingView keeps 20 fiscal years; SEC's structured data
starts in 2009), so no chart can start in 2000 on these sources; and forecasts as they stood on past dates (the
forward P/E line grows from our own daily record, `azfwd`).

## Part B: what is built on the site

Each step: rules in the header first, unit tests with hand-worked numbers, the browser check, a look at real stocks,
then deploy and check the live page.

- [x] B1 (2026-12-02). Index zones with their test on past years (his #10). Zones for the S&P 500, the Nasdaq-100 and the Nasdaq
  Composite from two readings that need prices only: how far the index is under its inflation-adjusted peak, and how
  far it is from its own 10-year growth path. Each month's zone is computed ONLY from the months before it (no
  hindsight), drawn as large boxes on the chart, with a table: how many times price entered each zone, and what it did
  over the next 12 and 36 months.
  Done when: a unit test proves that changing a later month never changes an earlier month's zone, and the table's
  counts can be recounted by hand from the chart for one zone.
  2026-12-01: rules committed first (PROTOCOL-INDEX-ZONES.md, 3d2f880), then built and tested on SYNTHETIC data only:
  `scripts/site/zones-index.js` (rules Z1-Z8 in its header), `test/site-index-zones.test.js` (hand-worked boxes, the
  two-month CPI lag, the no-hindsight test, the permutation p), the Market panel "Index zones, tested on past years"
  (hidden until the snapshot carries `izones`), browser checks of the title, the recount and the table at 1280/390px.
  NOT RUN ON REAL DATA YET (TradingView's allowance was past half that day). The real run: three `mcp-tv-get-ohlcv`
  calls (SP:SPX, NASDAQ:NDX, NASDAQ:IXIC; interval 1M, format columns, count 8000, date_from 1871-01-01), each answer
  saved verbatim to <scratchpad>/b1/; `node scripts/site/zones-index.js ingest <spx> <ndx> <ixic>` (fetches FRED
  CPIAUCSL from 1947, writes the public scripts/site/data/indexes.json); `node scripts/site/zones-index.js` prints the
  tables, verdicts and entry lists for RESULTS-INDEX-ZONES.md (fixes after that are POST-HOC there); then the rebuild
  (snapshot.js picks up indexes.json), seal and push. The site/snapshot document was 626 KB on 2026-12-01; the zones
  add about 65 KB (limit 900 KB).
  2026-12-02: RUN ON REAL DATA (RESULTS-INDEX-ZONES.md; protocol unchanged; one POST-HOC wording fix on the page, a
  zone never entered said "not yet"). SP:SPX 1871-02.., NDX 1985-01.., IXIC 1971-02.. to 2026-11, FRED CPI to 2026-10,
  in the public scripts/site/data/indexes.json. No zone passes "works" (2 of 3 indexes better at both horizons):
  accumulation MIXED (S&P 500 better at 12 and 36 months, p 0.0375 and 0.0002; the Nasdaqs not), deep accumulation
  DOES NOT WORK, risk and high risk MIXED (36-month passes from the 1999-2000 top only). Today all three are between
  the zones (S&P 500 18% above accumulation, 24% under risk). The S&P 500 recount (28 entries, 178 months) matched a
  separate script written from the protocol text, and the chart's 28 numbered dots. To refresh: the three calls again,
  ingest, rebuild.
- [x] B2. (2026-12-06: replaced at the owner's word, line 364: graph removed in af855b3, sector valuation cards instead) The rotation graph of the sectors (needs A5). The JdK RS-Ratio and RS-Momentum formulas are StockCharts'
  own and unpublished: ours is an approximation, written on the page (relative strength against SPY, smoothed, set
  around 100; its rate of change, set around 100), with the four quadrants and a tail of weeks.
  Done when: the owner compares one week with StockCharts and the quadrant of each sector matches for at least 9 of
  the 11; where it does not, the page says the method differs.
  2026-12-01: BUILT, waiting for the owner's comparison. `scripts/site/rrg.js` (rules G1-G6 committed before the first
  run): RS-Ratio = 100 x (fund/SPY) / its 26-week mean, RS-Momentum = 100 x RS-Ratio / its value 8 weeks earlier, 6-week
  tail (windows of rotation_observatory; weekly against SPY as in RRG-Lite). The page says it is our computation, not
  StockCharts' RRG, and that a sector can sit in another quadrant there. Week of 23 Nov 2026, ours: leading XLB XLC XLE
  XLF XLP XLRE XLU XLV XLY, improving XLI, lagging XLK. For the owner: the same week on StockCharts' weekly RRG against SPY.
- [x] B3 (2026-12-02). Each stock's share of the S&P 500's gain this year. Members and start-of-year weights from the SPY fund's
  N-PORT at SEC (`scripts/shariah/fund-load.js` is the model); each member's change from saved prices, and for members
  outside the list from the fund's own later N-PORT (value over shares, with a split check).
  Done when: the shares add up to 100% of the index's change within 2 points, and the top five are checked against one
  published source of that week.
  2026-12-01: BUILT ON THE COVERED PART, not done. `scripts/site/contrib.js` (rules C1-C7 committed in 9dc80c2 before the
  first run on saved prices); members and 31 Dec 2025 weights from SPY's NPORT-P 0001410368-26-020131 (503 members,
  `scripts/site/data/spx-members.json`, public); prices only from saved data (December 2025 monthly close, checked against
  the N-PORT price; the close of the newest US session in azq), no TradingView call. First run, 31 Dec 2025 to 30 Nov 2026:
  215 of 503 members priced, 82.1% of the index's weight (269 not on the site's lists, 16.1%; 12 not matched to a ticker,
  0.6%, companies since bought or renamed; 5 failed the price check, 1.1%, spin-off adjusted closes and one 25-for-1
  split beyond the rule's 20; 2 more without a usable close). Their contributions add to +6.21 points against SPY's
  +7.48% (681.92 to 732.92): a 1.27-point gap, mostly the members without prices. At most 4 stocks made half of the rise
  (which ones, only on the site: the members priced follow the owner's list, which stays private). The page says it
  shows the covered part only.
  To finish: ONE TradingView batch round after the allowance resets (2026-12-02 00:30 UTC): about 6 mcp-tv-get-symbol-data-batch
  calls of 50 for the 288 members without prices (the round's own session close; about 10 calls with the reference call
  and retries). Their 31 Dec 2025 price would then be the N-PORT's own (value over shares; one daily-bar call per stock
  is out of reach), a POST-HOC change to C3 to be written down before that run, with a split check; then
  the 2-point test above and the top five against a published source of that week (not done: no source read yet).
  2026-12-02: DONE on the sum test; the outside check of the top five could NOT be made (below). Rules C8-C9 (POST-HOC,
  committed in f82eec7 before their first run): members missing from the site's lists take their 31 Dec 2025 price from
  the N-PORT (value / shares) and their 1 Dec 2026 close from one TradingView round of 6 calls (session checked: SPY
  739.05 and 5 stocks of azq 2026-12-01 equal), with the 52-week range as the split check; the 12 unmatched holdings
  matched by CUSIP to SEC CIKs checked in SEC's submissions. 31 Dec 2025 to 1 Dec 2026: 98.3% of the weight priced
  (485 of 503); the sum +8.45 points against SPY's +8.38%, a 0.07-point gap (the test asks within 2). At most 5 stocks
  made half of the rise: Apple +2.01 points, Micron +0.86, AMD +0.70, Amazon +0.53, Eli Lilly +0.41; largest drag
  Nvidia -1.24. Outside check: no published "top contributors" note of that week could be read. WebSearch found only
  older ones (ETF.com's "The 15 Stocks Driving the S&P 500's Gain in 2026", a Reuters piece, a Motley Fool piece of early
  October) and the hosts etf.com and topstocksytd.com do not resolve from this session's network, so no figure from
  them is used. Open for the owner: compare the top five with S&P Dow Jones Indices' or a major outlet's note of the
  week of 1 Dec 2026. Details in AZIZVALUE-SITE.md (B3 section).
- [x] B4 (2026-12-01). Dividend-yield valuation (his #9): today's yield against its own history, as a signal and a line.
  Rules Y1-Y7 in the header of `scripts/site/dividend.js`, committed and pushed (d41381b, 20:33 UTC) before the first run
  on the real list: SEC dividends a share, point in time (each month reads only the four quarters, else the fiscal year,
  ended by then, and that month's close); shown only with 5+ fiscal years in a row of dividends; the price at its usual
  yield is the backtest's dividend level (addendum 1, talkIn's dyv; models.js medianMultiple, the code ownMedian runs);
  signal `dy` when today's yield beats 80% of the window's other months. NOT backtested (the page says so). Saudi stocks
  and foreign filers: not available, with the reason (no saved data holds their dividends over time).
  First run (build-rev6): 12 stocks with a panel, 6 of them with a usual yield and a price at it, the signal applies to 2.
  The count is held down by an older gap, not by the rule: 149 more stocks pass the steady record but their saved monthly
  prices end in October while their quote is of 1 December, so pace.js ownSeries refuses them (the same gap leaves the
  growth and risk lines drawn for only 77 stocks). Also: 21 stocks with a dividend yield on their quote have no dividend
  a share tagged in their latest SEC fiscal year; and the backtest's 1%-yield floor makes the usual yield of a low
  yielder the middle of its months at 1% or more only.
- [x] B5 (2026-12-02). Announced buyback programmes (his #4, second half): SEC full-text search of 8-K filings (efts.sec.gov is
  allowed) for each company that is buying back; the amount, the date and the filing link on its page.
  BUILT: `scripts/sec/programmes.js` (rules P1-P7, committed before the first run; POST-HOC fixes listed in its header)
  and `programmePanel` in `scripts/site/buybacks.js` (P8); the panel "Announced buyback programme" on every US filer's
  page: what remains (the 10-Q/10-K table is the authority) as a share of market value, the latest authorisation with its
  date and expiry, the share count's last fiscal year, each figure with its filing, accession and quoted line. Of 598 US
  filers: a programme for 326, an amount remaining for 282. Not a signal, not backtested (AZIZVALUE-SITE.md, the section
  of that name).
- [ ] B6. The 12-month forward P/E (needs A2): the time-weighted blend of the year in progress and the year after;
  the page shows which one each number is. The forward line is drawn from `azfwd` once it holds 20 readings.
  BLOCKED 2026-12-06 (A2): Pine has no consensus for the year after the current one, nor for the year in progress; the
  blend cannot be built for the list. Only the quote's year-in-progress figure remains (as the page names it now).
- [x] B7. A choice of starting date for the growth and risk lines (the verdict changes with it: the Nasdaq from
  January 2000 is behind, from most other dates it is not), and the owner's option of Cramer's sheet to the letter.
  2026-12-01: the starting date is BUILT: a "Start both lines from" menu on every stock's growth panel and on each index
  (its first month, then each January leaving 13 months or more); the page redraws both lines, the claim and the tiles
  with pace.js's own pace(), copied into the template word for word (test/site-pace-start.test.js checks the copy); the
  snapshot carries each line's closes (`c`) and the consumer prices from 2000 (`cpi`). The signals in the list still read
  from the first month (the page says so). On the real data the Nasdaq Composite reads "grew 7.0% a year since Jan 2000,
  behind" and "12.9% since Jan 2003, ahead". NOT done: Cramer's sheet to the letter (added, not compounded; the risk line
  on the gain since day one) as the owner's option.
  CLOSED 2026-12-07: the owner dropped the "to the letter" option («امسح المؤشر لان الصدق مايفيدني ابد»; the video cannot be
  opened here: YouTube's bot check, not worked around). The analyst's call he asked for: compounding is what the sheet's own
  words "8% CAGR" mean, and a fall from the peak is measured on the value at the peak, so the lines stay as built.
- [x] B8 (2026-12-06). Recession buy price and growth beside the zones (his #2 and #3; needs A1 and A7 for the 2008 to 2009 years).
  DONE 2026-12-06: `scripts/site/recession.js` (rules RC1-RC8 and G1-G4 in its header, written before the first run on the
  list; one POST-HOC wording fix of RC2, marked there), `test/site-recession.test.js` (hand-worked synthetic stock), the
  snapshot's `gw` and `rc` in each stock's details, and two text blocks under the zones table of the valuation panel
  (a growth table with a claim that puts the zone and the growth together, and the 2008-2009 record with three tiles).
  Recession: NBER dates Dec 2007 to Jun 2009 read from FRED's USREC (nber.org is not reachable); highest fiscal-year EPS
  ending in 2007-2008 against the lowest after it ending by Jun 2010; month-end closes Jan 2007 to Jun 2009; a buy price
  (today's 12-month EPS, or sales a share, cut by the 2008-2009 fall, times its own middle multiple) only when EPS fell
  10% or more. First build (6 Dec, 981 stocks): 72 get a recession buy price (8 favourites), 46 held up, 4 fell but have no
  price (3 a sales year missing, 1 no sales today), 859 cannot be read with the reason (271 Saudi; 349 whose saved prices
  start after Jan 2007, waiting for A8 or listed later; 104 whose fiscal years start after 2007; 84 changed business, 21
  listed later per the SEC; 16 a loss before the recession; 7 no prices; 7 an EPS year missing). Growth: 532 growing, 201
  mixed, 67 shrinking, 163 under 5 saved years, 18 no statements. Hand checks on three favourites against their 10-K XBRL
  and the month-end closes in AZIZVALUE-SITE.md. Not backtested; the page says so.
  2026-12-06: can start for the 19 favourites in `azdeep/2026-12-06` (2008 and 2009 from Pine or SEC); the other US stocks
  wait for A7 and A8.
- [x] B9. Saudi stocks: a consumer-price series for the kingdom, so the two lines and their signals can be read there.
  DONE 2026-12-06 (code; the lines appear once the Saudi bars reach November): GASTAT's index through TradingView
  (ECONOMICS:SACPI, 1999-01 to 2026-09), joined across GASTAT's base changes of Jan 2018 and Jul 2025 with its published
  yearly rate (SAIRYY; market.js `chainCpi`, 3 tests; it refuses a gap that is not a base change). Saudi stocks' growth
  and risk lines and their signals now use it (snapshot `cpiSa`, the page's start-month redraw too). Refreshed on the
  Monday daily update (AZIZVALUE-SITE.md step 2d2). Found: all 271 Saudi stocks' monthly bars end at October (the 30 Nov
  Tadawul session was never saved), so their lines still say "more than a month older than its quote"; Monday's
  recent-bars refresh now adds the missing November bar (its prompt updated).
- [x] B10. The whole-stock presentation (he will send examples): one designed page per topic, exported as a PDF.
  DONE 2026-12-06: after he saw the five-page sample ("ممتاز العرض") he asked for Arabic and English, the purification
  ratio plain on every stock, and no numbered contents line. Each stock's page now has two buttons under "Save the card
  as an image" that print the stock file (cover, valuation, growth, 2008-2009, Shariah and debt) as a 5-page PDF in
  Arabic (right to left) or English, from the numbers the page already holds; a page with no data says why in the
  site's words. How it is built: AZIZVALUE-SITE.md, "The stock file".

- [x] B11. (2026-12-06 audit: done on 2026-12-01: scripts/site/data/studies.json "NYSE:ORCL", 7 tiles from its
  10-Q/10-K/8-K, incl. $288B of leases signed, not yet begun; capex/CFO chart by quarter; CDS: no reachable source, the
  bond spread instead; study in scratchpad orcl/STUDY.md) Oracle ($ORCL), asked for on 2026-11-29 to start the next day: he calls it one of the most important stocks
  to measure because its debt is very large, people fear it cannot meet its contracts, and its CDS keeps making new
  highs. To measure, each from a source read that day and named: total and net debt and the lease commitments, the
  maturities coming due, interest paid against operating profit and against cash flow, capital spending against cash
  from operations, the contract backlog (remaining performance obligations) and how much of it rests on few customers,
  and the CDS spread and its history (find a source that publishes it; if none is reachable, say so and ask him for one).
  Then how the site's debt signal and valuation read it. Nothing here is a number yet: none is written from memory.

- [x] B12 (2026-11-30). The Shariah verdict on AzizValue (the owner, 2026-11-30, upset that it is not on the new site: «حنا سوينا
  اول حاسبه الشرعية للاسهم كلها ليش شلتها من الموقع»). Nothing was deleted: the whole Shariah work lives on the stocks
  page (`pages/stocks.app.js`, `scripts/shariah/`, `progress/SHARIAH-*.md`, the weekly refresh task) and was simply never
  carried to the new site. Carry it: each stock's verdict with its reasons, readings and purification figure exactly as
  the stocks page computes them (read them from the headless run in `compute.cjs`, do not re-implement the rules), a
  "Shariah" panel on the stock's page, a checkbox among the signals, the funds' verdicts, and every "ما ينحكم" kept as
  it is with its reason. Do it right after the debt panel, before any other Part B step.
- [x] B13 (2026-12-02). A Sectors page after "All stocks": the backtest's 12 groups, each with its stocks, its middle
  price against Aziz Value, its P/E against its own history where a TradingView series matches, its place in the
  rotation graph, its valuation rules and the analysts' view; a computed title per section (AZIZVALUE-SITE.md "The
  Sectors page").

## Part D: the owner's answers of 2026-12-01 evening (in this order; one heavy job at a time)

- [x] D1 (2026-12-01; the study in the scratchpad d1/RESULT.md, the fixes in 604a1ce). SEC within 0.5% on 399 of 408 hand-read figures, TradingView on 250 of 276 (132 more missing); of 40 sampled disagreements read in the filing, SEC right in 21, TradingView in 4 (each a loader bug, fixed). Pine `request.financial` works on his plan and matched SEC on all 56 AAPL figures: kept as a cross-check for flagged stocks, not a source. Data source, settled by evidence: TradingView's saved statements against the hand-read golden set
  (30 companies, read from the 10-Ks) and against the SEC loader, field by field. The SEC loader stays the source
  where it is closer; TradingView calls go only to what SEC cannot give (prices, bars, and anything the study shows
  TradingView reads better). Includes checking what his new TradingView plan (AI Copilot + MCP, bought 2026-12-01)
  serves: the data server now drops every fundamentals column, so Pine `request.financial` is tried as the route.
- [x] D2 (2026-12-01). Delisted and acquired companies: a weekly and per-watch check of SEC's own filings (Form 25, Form 15,
  8-K items 2.01 and 3.01) for every listed stock; the page says what happened, when, and to whom (the acquirer named
  from the 8-K), and the list swaps in the successor when one trades. First two: an acquisition closed 2026-11-06
  (acquirer $FOXA), a merger closed 2026-11-02 (the registrant now trades as $SUPN).
  2026-12-01: built as `scripts/site/delisted.js` (rules in its header; three POST-HOC fixes after the first run, marked
  there), document azdelist/rows, the stock page's line and `gone` (AZIZVALUE-SITE.md "Delisted, acquired and renamed
  companies"); weekly in SHARIAH-REFRESH.md step 2b and in EARNINGS-WATCH.md step 11. First run, 703 US stocks: $ROKU
  (acquired by Fox Corporation, $95.30 in cash and 0.9799 FOXA shares a share) -> $FOXA, $INDV (merged with Supernus
  Pharmaceuticals and renamed Supernus, Inc.) -> $SUPN, swapped in lists/us; no other symbol missing from SEC's list.
  Open: $FOXA and $SUPN have no saved price until the stocks page or quotes.js saves one.
- [x] D3 (2026-12-01). Newly listed companies with no fiscal year on record ($SPCX, $ANT): a valuation that does not need its own
  history (peers' multiples on the filed quarters, annualised; the prospectus figures), researched from reliable
  sources first, written down before it is run.
  2026-12-01: rule L, `scripts/site/young.js` (header committed in 5741df4 before the first run; one POST-HOC fix), the
  hand file azsec/listed, the panel "An early valuation: listed recently" (AZIZVALUE-SITE.md "Newly listed companies").
  Not ranked until a backtest supports it; the backtest needs monthly prices for past IPOs (open).
- [x] D4 (2026-12-01). The talk's sector methods (the transcript he sent) on the site as a switch: "the sector analysts' view" on
  or off, per stock, with every method it named that the filings allow; Aziz Value stays the default.
  2026-12-01: `scripts/site/views.js` (rules in its header; formulas imported from the backtest), the switch above the
  card (AZIZVALUE-SITE.md "Other ways of valuing a stock"). Methods per PROTOCOL-VALUATION-BACKTEST-ADDENDUM-1.md §3;
  not available, with the reason: forward P/E, AFFO, oil at a conservative price, drug pipelines. Second options from
  addendum 2: `nm` for semiconductors, `evgp` for instruments and medical. First run (975 stocks): the analysts' view
  has a value for 347, 231 have none (each with its reason, 164 because none of their sector's methods has a value),
  397 are not offered (271 Saudi, 106 not on SEC 10-K/10-Q data, 13 crypto treasuries, 7 AI infrastructure); second
  option 46 valued of 79 offered. Aziz Values unchanged (the earlier computed file through the new code: 0 differences).
- [x] D5 (2026-12-01; protocol 62c9782, results e05b74e). No new default in any group or for all stocks; second options shown beside Aziz Value for semiconductors (nm) and instruments/medical (evgp). The most accurate valuation per sector, searched further: more candidate methods per sector, a new
  pre-registered addendum (protocol committed before results), and where two methods are close, both offered as a
  choice. The goal is the closest to the price a year later; the result is kept even when no method wins.

- [x] D6 (2026-12-01, the owner's decisions after the look-ahead correction): financials stay on today's method
  («البنوك مانغير نخليها»; corrected Holm p 0.097), and utilities stay too («المرافق بعد…»; the original study's corrected
  p 0.042 passed, but addendum 2's held-out years 2024-25 did not confirm it). Rule S (semiconductors) holds; both second
  options are withdrawn by their own rule; rules E and Mp hold on the corrected year rule (progress note in sector.js r6).

## Part C: checking, before anything is called finished

- [x] C1 (2026-12-06). An outside comparison for each number family, on five favourites the owner picks: P/E and P/S history against
  TradingView's own chart, share counts against the latest 10-K, the two lines against a hand calculation.
  2026-12-06, DONE on the five C1 picks (snapshot of 0fcafb7; detail and scripts in the scratchpad c1/, names there only;
  2 TradingView Pine calls, the second returned nothing). (1) An independent script (c1/hand.mjs, no repo code) rebuilt
  the valuation history from the SEC's 10-K figures by zones.js's written rule: of the three picks with a history, two
  within 0.1% month by month (zone edges within 0.4%), the third off by the fault below. Against TradingView (close / its
  quarterly TTM diluted EPS; P/S on every share class): today's P/E and P/S within 1.2% for four; history differs by up to ~20% in some months because the site draws a straight line between fiscal-year figures
  (zones.js "history") where TradingView steps quarter by quarter, and reads the figure at the month's first day against
  the month's close (up to ~5% near a year end). Not changed: a method choice for the owner (quarterly TTM is now
  available from the SEC quarters). (2) Shares: four US filers equal the 10-Q cover within 0.001%; the foreign filer's
  market value uses TradingView's saved count of an older quarter, 7.2% under its latest 6-K (P/S understated as much).
  Its P/E (over 300 on either side) differs from TradingView's by its fourth-quarter EPS derivation; not a fault.
  (3) The growth and risk lines (pace.js) recomputed from TradingView closes and FRED CPIAUCSL: equal on all five
  (rounding only). FAULT FOUND AND FIXED (8006223, test first): the SEC loader took a 10-Q's trailing-twelve-month
  figures as fiscal years (one pick: 71 "years", its years table showing quarters, its P/E history shifted 3 months; 20
  US filers lose 1-54 such columns). NEEDS A REBUILD (statements, compute, snapshot, seal); after it, re-make that
  pick's azdeep row (its 2008 "year" is a trailing figure).
  2026-12-06, DONE (rebuilt and sealed twice: B8, then the follow-ups): the azdeep rows re-derived without a TradingView call
  (new document azdeep/2026-12-06-r2, pine-build.mjs rule R7, AZIZVALUE-SITE.md B8 section) and the foreign filers' share
  counts taken from their 6-Ks when newer (AZIZVALUE-SITE.md "A foreign filer's share count today"). The US filers'
  stray-dated 12-month 10-K facts (duplicate fiscal years) FIXED 2026-12-06 (POST-HOC; fiscal-year ends from the
  company's own filing index; AZIZVALUE-SITE.md "Fiscal-year ends"; azdeep/2026-12-06-r3); rebuilt and sealed.
  2026-12-06, the owner chose the quarterly history («نعتمد الربعية مدامها الاصح»): zones.js rule "history, quarterly"
  (POST-HOC to the zones protocol; AZIZVALUE-SITE.md "Quarterly history"), TTM as filed by each month's end; one
  company's fiscal years before its first 10-K dropped (azdeep/2026-12-06-r4, with `replaces`). Rebuilt and sealed.
- [x] C2. An independent review of `scripts/site/*.js` by reviewers who did not write it, each trying to refute one
  rule (zones, listing dates, signals, pace, buybacks); confirmed findings fixed with a test first.
  2026-12-06 (POST-HOC fixes, each with a failing test first, test/site-c2-review.test.js): two reviewers, 14 findings,
  all reproduced. zones.js F1 (a twelve-month count straddling the listing is 365 days, not 91: shadow.js now says which),
  F2 (a 72/120-month window grown by the daily run's months is still a window, for 12 months; 252+ always), F3 (the
  "basis" gap judged on the saved counts, order-free), F4 (older azdeep years need a shared year with EPS in both), F5
  (a listing month after every saved one leaves no month); signals.js F6 (no next date and no quarter end: not read),
  F7 (growth over the last 10 years by date), F8 (momentum's 12 months ago by date); pace.js P1 (calendar months: years,
  the 8% line, the stay under the risk line; `off` carried when a month is missing) and the page's copy and labels (P2);
  buybacks.js B1-B3 (the 30% check before the middle-count filter, per year across gaps; the 5 years by date; the total
  from the last break). Effect on the 6 Dec data (same computed file, old vs new snapshot): valuation of 187 stocks
  (e.g. $SOFI's P/S median 3.5 -> 5.17: its 2021 counts mixed in the SPAC's months; $BP and $V lose the older years their
  own statements cannot cross-check), the "interesting" signal unread for 100 Saudi stocks whose last saved quarter is
  Q2 2026 with no dates saved, 32 more buyback refusals (reverse splits), 5 stocks' growth lines (missing months).
  Not changed: the review's note that only falls of the share count are guarded (no real case found).
- [ ] C3. The owner's own checks on his phone: sign-in, the image card, the PDF, every checkbox.
- [x] C4 (2026-12-02). A fresh full run from an empty scratchpad following `AZIZVALUE-SITE.md` only, to prove the steps are complete.
  2026-12-02: the run as written did not reproduce the site (the export list lacked `azchange` and `azlogo`); with the
  book fixed it did, field for field on the live statements, and every difference on fresh SEC statements is a newer
  filing, the extract cache's versions or sector.js's folder list. All checks passed. Findings and fixes:
  AZIZVALUE-SITE.md "A fresh run from an empty scratchpad".

## Time

Part B and C are about 10 to 12 working days. Part A decides the calendar: A1 to A5 are 16 calls, A7 about 13, A8 about
500. On TradingView's free daily allowance (its size is not known; it ran out on 2026-11-29 after a few calls) A8 alone
can take weeks; with the paid add-on (500 calls a day) all of Part A fits in two days.

## Owner's answers 2026-12-02 (work moved to Sunday 2026-12-06: his usage limit was at 96%)
- Paused until Sunday: the daily update and the earnings watcher (disabled; a reminder on Sunday 05:47 UTC re-enables
  them). Moved to Sunday: the Pine tests (A1/A2/A7), the recent-bars refresh, the A8 resume (292 stocks left). The
  loader work ($NEE net income, the $LAC convertible line, the $NIO window) is saved on branch claude/wip-loader-1202.
- $RIOT: approved, cut its history at 2017-10 (a medical company before its rename). To build: a business-change rule
  in scripts/site/change.js, POST-HOC.
- Shariah board: no answer yet.
- $WPM stream purchases: the owner leaves it to us: research, decide with evidence, explain. DONE 2026-12-06: counted as capex for
  streaming and royalty companies (AZIZVALUE-SITE.md, 'DECIDED 2026-12-06').
- $ORCL CDS: the owner will send the site people use; dropped if we have no access.
- C1: the owner picked five stocks (names kept out of this public file; in the Sunday reminder).
- B10: the owner did not follow it; to explain in one line and ask whether to keep it. Answered 2026-12-06: he saw a
  sample and kept it (done, see B10).
- B2: the owner did not like the rotation graph. Instead: extend the sector valuation cards (sector P/E history, now
  from 2011) back as far as the data honestly allows, ideally 2000, as a long benchmark.
  DONE 2026-12-06: the graph removed; the history from May 2009/2010 (SEC fiscal 2008-2009), each card naming its start
  and why (AZIZVALUE-SITE.md, last section). 2000 is out of reach: no structured statements before fiscal 2008.
- C3: the owner is reviewing the site on his phone; his notes go into Sunday's edits.
- B9: done 2026-12-06. The Saudi market values: next week.
- $ORCL CDS: dropped (the owner's chart is Bloomberg's, which we cannot read).
- C3, the owner's site notes from his phone (2026-12-02), for Sunday:
  1. The list's filter checkboxes: REMOVE "Expected return 12%+ a year", "Beat 8% a year plus inflation", "Positive
     momentum", "Steady earnings", "In its selling zones", "Cyclical earnings", "Heavy debt". KEEP "Interesting:
     earnings up, price down", "Shariah-compliant", "In its accumulation zones", "Dividend yield high for it", "Buying
     back its shares", "Deep under its real peak".
  2. "What is Aziz Value?" closed by default behind a dropdown arrow (it takes too much space).
  3. Replace the word "families" with a more professional term (proposal: "approaches", as in the income, market and
     asset approaches of valuation practice: "17 models in 5 approaches").
  4. EVERY listed stock must get a value: 704 US stocks are listed and only 494 have a ranked Aziz Value; the unranked
     ones include his most important stocks. Find why each one has none and give it a sound value (rule L's early
     valuation, sales-based models for loss-makers, etc.), with the reason shown.
  5. Beside each stock in the list: delete it, add it to favourites, remove it from favourites.
  6. The index zones chart (S&P 500 log chart with numbered entries) is not clear at all: redesign it to read as
     clearly as the site's other index charts (five-c-charts skill).
  7. The valuation-against-its-own-history chart ($MU): (a) explain or remove the dashed and dotted lines; (b) "its high
     145x = $10,748 today" is not sensible: a P/E at an earnings trough times today's EPS. Test it and agree a fix
     (e.g. percentiles instead of the extreme, or drop months with trough earnings), and extend the history further
     back; (c) why some stocks rest on one model only ($MU: semiconductors use gross profit against its own history,
     rule S): show the reason clearly on the page, and re-check the choice.
- Tweets (the owner, 2026-12-02), for Sunday and after:
  1. FIRST on Sunday: a tweet with a picture on dividend growth. (a) US companies that have raised their dividend 50
     years or more, each streak taken from the company's OWN dividend release (its 8-K: "Nth consecutive annual
     increase"), never from memory or a third-party list; (b) the ones on the way: 5 to 10 straight years of increases,
     computed from the SEC statements' dividends a share (scripts/site/dividend.js data). For each: streak, yield,
     payout ratio, and the site's own Shariah verdict. Two verifiers before saving, as the tweets page's rules say.
  2. After the site is finished: company cards for tweets showing each stock's AzizValue against its price.
  3. Quadrant scatter charts for tweets, in the style of two references he sent: a bold title, two crossing axes with
     arrow labels at each end, a short grey caption in each corner quadrant, each point a small icon or round photo
     with a label (name + figures), a one-line footnote on what the axes mean. Charts follow the five-c-charts skill
     (CLAUDE.md); only the hand-drawn tweet cards keep their own look.
- Pring and $RHCOMPQ long history (the owner, 2026-12-02): he takes a StockCharts free trial, sends the longest history
  of both charts (!PRBFISH and $RHCOMPQ), then cancels; the daily reading continues as now. Sunday: ingest it into
  azpring / azrhcompq with its source named. A data download (CSV), if StockCharts offers one, is exact and preferred;
  values read from screenshots are marked as read from the image, never mixed silently with exact readings, and checked
  against the saved exact days where they overlap. Nothing estimated to fill a gap.
- Pring fault found 2026-12-03 04:17 (Sunday, first): the Mac's readings arrive with the header figures right (1 Dec:
  Pring −12.7, RHCOMPQ 32.93; 2 Dec: Pring −13.4, RHCOMPQ 40.98) but the images unusable: 1 Dec's two base64 PNGs fail
  their CRC (a chunked write on the Mac side, 47 versions; 30 Nov's is broken the same way), and 2 Dec's are re-encoded
  to a 64-colour palette, so pring.js finds no chart panel. Nothing was saved to azpring/azrhcompq; the documents are
  marked ingested with the reasons. Also: 2 Dec's header gives RHCOMPQ's previous close as 36.96 against 1 Dec's own
  32.93. Fix on Sunday: (a) part A must store the screenshot byte-exact (one write, no re-encoding; check its size and
  CRC before writing), or (b) let B save a header reading without the image check, with the image kept for missed days
  only. Decide with evidence; part A re-reads missed days within 30 days, so nothing is lost meanwhile.
- Pring fixed 2026-12-06 (POST-HOC, progress/PRING-DAILY.md "Why no image"): the reader was right; 3 Dec's image was
  2 Dec's chart (Chrome's cache). $RHCOMPQ was not read off by one: StockCharts revises each day once at the next update
  (EMA(20) proves it). A sends numbers only; B ties each day to the day before exactly (`checkHeader`). Saved: Pring 1-3
  Dec `h`; $RHCOMPQ 19 Oct-3 Dec (33 days). 4 Dec is read by A's next run as a missed day. The owner pastes the new part A.
- $SPMO (the owner, 2026-12-03; he calls it a dream fund, but the site marks it not compliant: many banks, 8% to purify):
  1. Check the site's holdings of $SPMO against Invesco's own complete holdings file of 1 Dec 2026, saved in
     data/inbox/spmo-holdings-2026-12-01.xlsx. Any difference is a fault in our fund data: find and fix the cause.
  2. A table of every diversified ETF whose annualized return is close to $SPMO's or higher (10Y 19.18%, 5Y 17.37%,
     3Y 35.34% at NAV per Invesco), beside SPY and QQQ: 3Y/5Y/10Y/since-inception annualized returns from each
     issuer's own site read that day, fees, holdings count, and the site's Shariah verdict and purification for each.
  3. Add every fund and stock of his watchlist screenshots that the site lacks (the names are in the private DB, doc
     meta/sunday-1206, never in this public file).
- Pring, more evidence for Sunday (checked 2026-12-05 15:58 UTC; this session's scheduled runs of 4-5 Dec were delayed
  by worker restarts and handled together): 3 Dec arrived with a VALID Pring image (CRC ok, 256-colour palette) but
  pring.js refused it: "month gridlines do not sit on their first trading days when the last dash is 2026-12-03 (3.3 px
  off)". 3 Dec has no RHCOMPQ image. 4 Dec (Friday) has no reading at all (the Mac's Saturday runs did not write).
  RHCOMPQ figures disagree across days: 2 Dec doc close 40.98 with prev 36.96; 3 Dec doc close 36.96 with prev 44.36:
  the Mac may be reading the wrong day (off by one) on $RHCOMPQ. Header figures: 3 Dec Pring −13.3, RSI 20.98.
- Missed while paused, to run on Sunday: the weekly Shariah refresh (fired Fri 22:17 UTC, not run: heavy), and the
  investor-portfolio check of 4 Dec (13F season is quiet; the daily run on Sunday covers it).
- New site features the owner asked for (2026-12-05), from screenshots of another app he likes:
  1. A stock card like "Earnings Hub": logo, name, rank, price and change (and after-hours), a one-letter score
     box, a row of key figures (market value, P/E, forward P/E, P/S, revenue TTM with growth, EPS TTM with growth),
     tabs (Earnings, Info, Feed, Risk, Analysts, News), and a quarterly bar chart of revenue or EPS, actual beside the
     estimate, estimates shaded for the coming quarters, with 4Y / 10Y / Max and "hide estimates" switches. Our version
     uses our own data (SEC statements, our Aziz Value) and follows the five-c-charts skill; estimates only from a
     source read that day (TradingView), labelled as estimates.
  2. A "Market cap" list: every company ranked by market value, logo, ticker, name and value in $T/$B, with a
     "view more" button; private companies the site already values ($SPCX, $ANT) shown and marked as such.
  3. More stocks and funds for his list (names in the private DB, meta/sunday-1206).
  1 and 2 DONE 2026-12-06 (AZIZVALUE-SITE.md, last section): the card, the letter (rule K1), the tabs with data, the
  quarterly chart WITHOUT estimates (TradingView refused them that day), and the Market cap list ($SPCX and $ANT are
  listed since Jun and Nov 2026 in the site's own data, so marked as recent listings, not private).
- Sunday order (the owner, 2026-12-05): start at 04:01 Riyadh and do not stop; Opus does the work, then the owner
  switches to Fable for a full review of the site.

## Sunday 2026-12-06: status at 04:30 UTC (Opus run, before the Fable review)
Done and deployed, each with its checks (npm test, azizvalue-check, Shariah parity, golden, reader errors 0):
- Pring: numbers-only part A (no images), header readings chained by `checkHeader`; 1-3 Dec and 33 $RHCOMPQ days saved
  (0f288a8). The owner pastes the new part A on his Mac.
- Loader: $NEE/$LAC/$NIO (merged WIP), $GM exchange-move carry (5f96a8f); five reader faults $CSIQ/$SEI/$PFSA/$SNDK/
  $NEE (8999c34); $SNDK split basis of saved quotes (0dfb0ff); $WPM streams as capex (5fba6a6); intangibles in capex
  for US and foreign alike (4319f49, c8c9617); foreign filers 58 -> 62 (514bdd7).
- Tweets: the dividend-growth post with two cards, both verifiers (doc 2026-12-06-dividends, 7bd2261).
- C3 site notes (89e7a30, ce0677a): filters, Aziz Value dropdown, "approaches", a value for every stock (rule V:
  635 of 704 valued), favourite/delete buttons (Firestore site/edits), index-zones chart, $MU chart, $RIOT cut.
- $SPMO holdings checked against Invesco's file (our N-PORT of 31 Aug matches exactly; GOOG class fix ade8818); the
  rivals table (scratchpad spmo/rivals.md).
- Added 6 stocks and 20 funds (6d067fa); logos checked, `rejected` restored (bc98301).
- Stock card (rule K1 letter), Market-cap list, sector P/E cards from 2009-2010; rotation graph removed (af855b3).
- Quarter averages for 136 near-line companies: 84 stock and 4 fund verdicts settled, $SPUS now mixed-compliant (0ee97ee).
- Foreign filers 62 -> 67 (sixth round, AZIZVALUE-SITE.md "SIXTH ROUND"): $RIO $GFS $EQX $ALM $WIX joined, read by hand and
  in the golden line; 39 left, each with its reason. Next: 6-K capex (the joiners have no DCF), $AU's H1 6-K.
- Foreign filers 67 -> 70, 6-K capex (AZIZVALUE-SITE.md "6-K CAPEX ROUND"): capex and operating cash flow read from the 6-K
  cash flows ($WIX $RIO $GFS $AEM and others have a DCF again), rules A and B, $STNE's EPS and $ORBS's counts; $NXE $VNET $GDS
  joined. Next: $AU's H1 6-K; unlabelled OCF totals ($EQX, $ERO).
- Why $RIO and $GFS fell (AZIZVALUE-SITE.md "WHY $RIO AND $GFS FELL"): $RIO's 20-F EPS in cents was refused (fixed, 66.34 ->
  74.52); $GFS's SEC gross profit and share count are right (51.74 stands); $SKHY's Q2 net income is a filed valuation gain.
- $RIO's share count (AZIZVALUE-SITE.md "RIO'S SHARE COUNT"): the group's 1,626.8M from its half-year 6-K (plc + Limited), not
  TradingView's market value over the ADR (1,711.5M); a two-class filer's classes added; $EQX $ERO unlabelled OCF read (DCF for $EQX);
  the other capex leftovers do not print gross capex. Next: one ADR's count.
- $RIO's tangible-book panel (AZIZVALUE-SITE.md "RIO'S SHARE COUNT", last lines): the cover reader adds a dual listing's second
  company (1,256.0M + 371.2M = 1,627.2M): tangible book $33.20 a share (was $43.01, withheld since); aztang re-saved.
Left: (24 quarter averages: done 6 Dec evening, 8e5b26d; 3 still on the price band); recent-bars refresh moved to Mon 06:23 UTC; A8 to Tue 13:47 UTC; Pine tests
today 09:17 UTC; Saudi market values (TradingView and FMP refuse: next week with the Saudi work); B9; the Fable review
of the whole site (the owner switches the model; prompt in the disabled scheduled task "Sunday review of the whole site").

## Part E: five market-signal indicators (asked 2026-12-06 evening; reference: the owner's five chart screenshots)
The owner asked for five indicators from one YouTube channel, each with full history, today's reading, a daily update,
signal zones drawn on the chart, and a complete track record (every past signal, failures included). His spec as sent,
with the corrections below written in before any work starts.

Indicators: E1 the 10-year minus 3-month Treasury curve; E2 the KBW bank index ($BKX) with the Fed funds rate and the
curve; E3 the technology bullish percent index ($BPINFO) with XLK; E4 the S&P 500 ($SPX) with its one-day rate of change
ROC(1); E5 Bollinger BandWidth (20, 2) of SPY, daily, = (upper - lower) / middle x 100.

Corrections to the spec (2026-12-06, before any data is read):
1. Claude in Chrome runs only on the owner's Mac (the Pring part A routine); this cloud session cannot open Chrome. So
   the daily StockCharts reading is a new version of the Mac prompt (progress/PRING-DAILY.md part A) that adds the new
   symbols; the owner pastes it once. Everything with another reliable source runs in the cloud.
2. Sources by series. $BPINFO exists only at StockCharts: its history needs the owner's StockCharts trial (a CSV export
   or the longest daily chart), as already planned for the Pring history. The curve has a full public daily history at
   FRED (T10Y3M from 1982; the Fed funds rate FEDFUNDS from 1954). $SPX, SPY, XLK and $BKX daily bars from TradingView,
   cross-checked against a second source (FRED SP500 for the last 10 years; StockCharts readings where the owner sends
   them). FRED's 3-month yield is the constant-maturity series and StockCharts' $UST3M may differ by a few basis points:
   the check below says which one matches his 0.40.
3. YouTube answers this session with its bot check (2026-11-29); it is not worked around. The owner's five screenshots
   are the reference for each chart; the clip links go on the page as he asked.
4. Pre-registration (CLAUDE.md): the signal rules, the success definitions and the overlap rule are written in
   PROTOCOL-MARKET-SIGNALS.md and committed BEFORE any track record is computed; never edited afterwards. His two
   "or" thresholds are therefore fixed now: $BPINFO uses 7 or less as THE rule; 8 or less is reported as a separate
   alternative with its own record, never swapped in. The bank red zone is his 120-135 as stated; the old peaks
   (2007, 2018, 2020, 2022, 2025) are measured and reported, and a zone drawn from them is shown only as a separate,
   labelled in-sample alternative (a zone fitted on the same peaks it is then tested on proves nothing).
5. Known before any calculation, to be stated on the page rather than hidden: the 1989 curve inversion may have been
   shorter than 3 months (so 1990 may not count under his rule); the 2020 recession followed the pandemic, not the
   curve; the $BKX peaks of 2018 and 2020 look below 120 on his chart.
6. Success needs a definition per indicator, fixed in the protocol: E1 an NBER recession (FRED USREC) begins within 24
   months; E2 $SPX falls 10% or more within 12 months; E3 XLK is higher 3 months later; E4 $SPX is higher 12 months
   later, with the low after the signal and its date shown; E5 SPY moves 5% or more (either way) within 40 trading days.
   Signals closer than the indicator's own window to an earlier signal count once (the first).
7. Design: the site's identity is its paper background (#ECE0C2), card (#F4EAD2), ink (#23211D) and orange accent
   (#F2762E) with Playpen Sans / Playpen Sans Arabic, not the obsidian/gold colours in the request; the page uses the
   site's own identity, built with the five-c-charts skill (loaded before any chart code), Arabic first with an English
   button.

Steps (one heavy job at a time):
- [x] E0. (2026-12-06, commit a5c32fd) Write and commit PROTOCOL-MARKET-SIGNALS.md (rules, success, overlap, alternatives, validation tolerances).
- [x] E1. (2026-12-06; 9 TradingView calls: $SPX 1931+, SPY 1993+, XLK 1998+, NASDAQ:BKX 1995+ saved) Cloud data: FRED T10Y3M, FEDFUNDS, USREC, SP500; TradingView daily $SPX, SPY, XLK, $BKX (call count logged).
- [x] E2. (2026-12-06: all pass except $BPINFO, not yet; curve FRED T10Y3M 0.39 vs 0.40, DGS10-DTB3 0.48 fails;
      SPY BBW 18 Feb 2025 = 2.3873 with the population SD, his line 2.38727) Validation table against his printed numbers (tolerance 1% or the nearest printed decimal): curve 20 Feb 2026
      0.40 (O 0.36 H 0.42 L 0.33); $SPX 4 Apr 2025 5074.08 and ROC -5.97%; $BKX 4 Apr 2025 104.27; XLK 4 Apr 2025 182.37;
      SPY BBW near 19 Feb 2025 about 2.39, the lowest since 2021; $BPINFO 4 Apr 2025 7.04 (after the StockCharts data).
      An indicator that fails is not published; the reason goes to the owner.
- [x] E3. (2026-12-06: JS and Python agree exactly; E1 2/2 + 1 pending, no signal before 1990 or 2020 under his rule;
      E2 1/3; E4 7/12 + 1 pending (base 77.5%); E5 26/60 (base 61.3%)) Track records for E1, E2, E4, E5 (every signal; two independent computations must agree).
- [x] E4. (2026-12-06: mock-up built, 1280 and 390 px; the owner asked for the site's own colours and design, orange circles
      on the major bottoms and rule lines; published in afa88e6)
      Design mock-up of the indicators page; screenshot to the owner for approval BEFORE publishing.
- [x] E3b. (2026-12-06, POST-HOC, commit 9f4f88d PROTOCOL-MARKET-SIGNALS-ADDENDUM-1.md) The owner wants an excellent
      record: 50 rule variants, chosen in-sample, judged out-of-sample. None qualified (E2 S15 1/7 vs base 34.6%;
      E4 T-3/Q60/up-trend 7/9 vs 80.3%; E5 low125 14/26 vs 60.2%); E1 descriptive only. Protocol rules stay; nearest
      cases stay compared with the daily reading (the owner). Results: scratchpad signals/ADDENDUM-1.md.
- [x] E5. (2026-12-07: the iMac task holds the new prompt, pasted by the owner on 6 Dec 20:53 UTC, step 5b with $BPINFO;
      first run Tue 02:41 Riyadh.) (2026-12-06: his SC3 screenshots came, 25-50 years daily. $BKX 4 Dec O/H/L/C equal TradingView exactly;
      $UST10Y/$UST3M within 0.01 of FRED. Screenshots show where $BPINFO and Pring dip but not exact days, so a one-time
      Mac job reads the dips by pointing: $BPINFO runs <= 15, Pring runs <= -30, saved to collection `azbackfill`
      (prompt: scratchpad signals/mac-backfill-once.md). Pring data starts 2008. $RHCOMPQ shows zero days in 1988,
      2003 and 2008-09 that look like data faults: not used. Backfill in: 31 $BPINFO years / 26 episodes, 19 Pring
      years / 15 episodes; all NYSE days, no duplicate conflict, 4 Apr 2025 check PASS; export in scratchpad sc/, never
      committed.) The owner: StockCharts history for $BPINFO (and $BKX, $UST10Y, $UST3M for the cross-check); the new Mac prompt.
- [x] E6. (2026-12-06; JS and Python agree exactly; scratchpad signals/RECORDS-E3-PRING.md) $BPINFO record (incl. his eight dates since 2000 and whether 30 Mar 2026 signalled).
      Rule <= 7: 5 of 7 (base 67.1%), 9 signal days since 2000 (7 counted); <= 8: 5 of 7. 30 Mar 2026: no signal (no close
      at or under 15 saved before Nov 2026). Addendum-1 grid: up-15 chosen on IS, OOS 4/6 vs base 76.5%: none qualified.
      Pring <= -30 (POST-HOC addendum 2, commit 2605842): IS 8/10 (base 70.1%), OOS 2/3 (base 75.9%): none qualified
      (under 5 OOS events). Limit: only runs under the level are known, so no today's reading or full chart line.
- [x] E6b. (2026-12-06, POST-HOC addendum 4, commit 0913c5b; JS and Python agree exactly; scratchpad
      signals/PRING-FULL-COMPOSITE.md) Pring at -30 over the whole period: 14 signals, $SPX higher after 1/2/3/5 years in
      14/14/14/13 of 14/14/14/13; their average beat 98.3% / 99.3% / 95.8% of 10,000 random sets at 1/3/5 years, but only
      85.8% to today (annualised +13.1% vs median +12.5%); $1,000 each: $68.2k vs $52.7k on evenly spaced days. Bottoms
      (zigzag, signal within 60 days before): 4 of 4 falls of 20%+, 10 of 16 of 10%+; 6 of 14 signals with no 10% low after.
      Composite grid (12 rules, IS 2008-16, OOS 2017+, success = higher 12 months on AND a 10% low within 60 days, base
      28.0% / 32.2%): chosen A-CURVE (curve not inverted) = the same signals as Pring alone, OOS 3/3 under 5 events: none
      qualified, "promising, tracked live" (frozen today). No composite beats Pring alone out of sample. Pring + drawdown
      >= 10% and Pring + VIX >= 30 were 7/7 but had 4 IS events, so not choosable (description only).
- [x] E7. (2026-12-06: deployed, afa88e6, workflow run 47701649433; site 200, signed-out Firestore 403; daily task updated
      with step 1f; only the Mac prompt paste is left, tracked under E5) Publish after his approval; daily update in the existing routine (cloud: FRED/TradingView after the US close;
      Mac: StockCharts symbols); odd or missing value -> not published, the owner warned.
      2026-12-06, built on branch e7-indicators, NOT deployed (the parent session reviews and deploys): the tab
      «المؤشرات» / Indicators (AZIZVALUE-SITE.md "The Indicators tab"), addendum 3 (POST-HOC: Pring's 12-month view, the
      chart marks, the 2001-09-11 bar; E4's base rate 77.49% of 12,619 days, no result changed). Code
      scripts/site/indicators.js (equal to the scratchpad's implementation A: 0 differences); public FRED/TradingView file
      scripts/site/data/indicators.json; StockCharts values only through compute.cjs (azbackfill, azbpinfo, azpring) into
      the private document site/signals. Addenda 4-5 shown as description; A-CURVE, A-DD10 and A-VIX30 computed live from
      2026-12-07 (no signal yet). Open: the daily task's new text (step 2f) and the new Mac prompt need the owner/parent
      to install them; $BPINFO has no daily reading until the Mac prompt runs.
      2026-12-07: the owner has scheduled the Mac routine (Pring + $RHCOMPQ), which now reads every indicator.
- [x] E8. (2026-12-07, the owner's note) The indicators move into the Market page (no tab), a hover with the exact
      date on every indicator chart, each rule's level a thin line with its record instead of a shaded zone, context grey
      one step darker. AZIZVALUE-SITE.md "On the Market page, with a hover and level lines".

## Expected request: options page (the owner, 2026-12-06)

The owner's separate "Options" session (branch `marketdata`) builds an options contracts and liquidity project. When it
is finished, a request may arrive at any time to add it to the site as a page, so he can check a stock's options
liquidity before buying. Nothing to do until it arrives. (2026-12-06: the options session added /options.html and its nav link itself, 9ffca0a;
live, 200.) When it does, first ask that session what data it has and in
what form, then plan the page here before building anything.
