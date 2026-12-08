# AzizValue: the owner's fair-value site on Firebase

2026-11-29. The owner asked for his stock-valuation page as a real site with its own link, private to him, that does
not load his own computer; then for the hand-drawn paper look of his tweet cards with a live wheel like the dashboard in
https://x.com/RetroValix/status/2126065685079949412; then for English and a smoother wheel. First version: the site's
shell and its home view. «نسوي الموقع مبدئيا، بعدين نفصل في كل سهم».

Preview (claude.ai, private): https://claude.ai/artifact/CiqJM3drJsBnDxyUuWDoKM. It is built from the same template
with the data inlined: `site/azizvalue.template.html` with `/*DATA*/[]` replaced by the snapshot's `stocks`.

## How it is put together

- `site/azizvalue.template.html`: the whole page (paper style, stock wheel, fair-value card, lists). No data in it.
- `scripts/site/build.js` → `site/public/` (not committed): the hosted page. It shows a sign-in gate (Google, Firebase
  Auth), then reads ONE Firestore document, `site/snapshot`, and starts the page with it. The Firebase SDK and its
  configuration come from Hosting's reserved URLs (`/__/firebase/8.10.1/...`, `/__/firebase/init.js`), so no project
  key is in this repository.
- `site/firestore.rules.template`: only the owner's verified Google account reads `site/*`; no browser writes. The
  deploy workflow fills in the address from the secret `OWNER_EMAIL` (this repository is public; the address is not in it).
- `.github/workflows/azizvalue.yml`: on a push that touches `site/` or `scripts/site/` (and by hand): tests, build,
  deploy Hosting and the rules, then upload the snapshot. Without the two secrets it deploys nothing and says so.
- The data: this repository is PUBLIC and the numbers are TradingView's, for the owner's own use. So the snapshot
  passes through it sealed (`scripts/site/crypto.js`: AES-256-GCM, the key wrapped with RSA-OAEP for the service
  account's public key). Only the workflow, which holds the service account key as a secret, can open it
  (`scripts/site/upload.js`) and write it to Firestore. The service account key never passes through a Claude session.

## What the owner does once (all in the browser)

1. console.firebase.google.com → Add project (no Analytics needed; the free Spark plan).
2. In the project: the `</>` icon (add a web app), any nickname, tick "Also set up Firebase Hosting". Register.
3. Build → Authentication → Get started → Sign-in method → Google → Enable.
4. Build → Firestore Database → Create database → Production mode.
5. ⚙ Project settings → Service accounts → Generate new private key (a JSON file downloads). Never paste it in a chat.
6. GitHub → the repository → Settings → Secrets and variables → Actions → New repository secret, twice:
   `FIREBASE_SERVICE_ACCOUNT` = the whole content of that JSON file; `OWNER_EMAIL` = the Google address he signs in with.
   Then delete the JSON file.
7. Tell Claude it is done (or: Actions → "Deploy AzizValue to Firebase" → Run workflow, on the branch
   `claude/tradingview-analysis-indicator-oc7eqv`).

The default `firebase-adminsdk` service account may NOT deploy rules or Hosting (2026-11-29: 403 from
firebaserules.googleapis.com). The owner gave it the role "Firebase Admin" (console.cloud.google.com → IAM → the
`firebase-adminsdk-...` row → Edit → Add another role); the role took about a minute to apply, then the deploy passed.

## Aziz Value, all stocks, a page per stock (2026-11-29)

The owner: all his stocks on the first page and the favourites on a second; «نغير الفير فاليو نخليها العزيز فاليو …
ناخذ الافرج حق كل الموديلات»; a page per stock with its details; «إذا ما في بيانات للسهم تكتب ليش … مو داش ولا
صفر»; the card saved as an image, with or without his X account @AzizzUnited; and the site in English.

- `scripts/site/compute.cjs`: runs the real stocks page (pages/stocks.html) headless over an export of its database,
  TradingView answering "quota spent", and dumps what the page computed for every stock (each model's value, the
  inputs, the quote). No valuation code is re-implemented.
- `scripts/site/aziz.js`: Aziz Value = the plain average of the models with a value. Two guards, each named on the
  stock's page: a model that does not fit the company (a bank's DCF; net cash, a floor) is not counted, and a model
  over 3 times, or under a third of, the models' median is left out (the stocks page's own outlier rule). Every model
  without a value says why (`whyMissing`). 9 models are shown: `pb` has no value for any stock yet.
- `scripts/site/snapshot.js`: version 2: `stocks` (a short row per stock) and `details` in 64 buckets since 2026-12-08 (plan A4d; 32 before) (models, key
  numbers each with a value or a reason, yearly sales and profit). An Aziz Value over 3 times the price or under a
  third of it is shown but not ranked (`sus`): nearly always a split the statements have not caught up with.
- `scripts/site/upload.js`: Firestore `site/snapshot` (the list) and `site/d-b00 … d-b63` (details, read on opening
  a stock). The sealed file is gzipped first. Since 2026-12-08 (plan A4d) `pring` and `izones` are their own document,
  `site/market`, read when the Market page opens (as `site/signals` is); the snapshot file itself still carries both.
  `dbBucketOf` (snapshot.js) stays the stocks database's 32 buckets (qsnap, fvlog, azdebt, aztang).
- The page: `#all` (US / Saudi, filters, search, sort), `#favourites`, `#s-<EXCHANGE>-<TICKER>`; the image is drawn
  on a 1080 x 1350 canvas and saved by the browser (the share sheet on a phone).

First run: 974 stocks; 701 US stocks valued from quotes saved to 2026-11-27 (632 with an Aziz Value, 74 of them not
ranked); the 271 Saudi stocks have no saved quote in the page's database, so they say so until a run with fresh quotes.

## 17 models in 5 families (2026-11-29, later)

The owner asked whether P/S is really the only model for a company that is not yet profitable, and for more models
for the others («كل ما كثرنا موديلات كل ما صار أفضل»). Research (a subagent, 16 web searches; no page could be
opened from this environment, so "confirmed" means the search tool's summary of the source):
- P/S is not the only one, and sales is the weakest value driver in the best-known accuracy study (Liu, Nissim and
  Thomas 2002: forward earnings first, then historical earnings, cash flow and book value, sales last). For
  loss-makers practitioners also use EV/Sales, EV/gross profit (Trueman, Wong and Zhang 2000: gross profit, not
  earnings, explained internet stock prices), forward sales multiples, peer multiples, and Damodaran's revenue DCF
  with a target margin; reverse DCF, cash runway and analysts' targets describe, they do not value (Bradshaw, Brown
  and Huang 2013: targets met 38% of the time at 12 months, mean absolute error 45%).
- Averaging helps only while the models carry different information (Yee 2004; Cheng and McNamara 2000; the caveat:
  correlated errors). Six models on the same earnings are one opinion repeated.
So: `scripts/site/models.js` adds 8 models computable from what is saved (P/E and P/S on next year's consensus at the
stock's usual multiple; P/FCF and gross profit against the stock's own 5-year history; its industry's median P/E and
P/S over the US list, 5 companies at least; Greenwald's earnings power with no growth at 21% tax and the engine's 9%
rate; Gordon's dividend discount for payouts of 30-100%; the page's own revenue DCF for loss-makers), and
`scripts/site/aziz.js` averages by family (Earnings, Cash flow, Sales, Assets, Its industry): Aziz Value = the mean
of the families' means. The 8 added models are NOT backtested (the page says so in its footer); the weights were
fixed before looking at any result: equal within a family, equal across families.
Left out on purpose: EV/EBIT, "ten cap", Graham's revised formula (duplicates), rNPV for biotech (needs pipeline
data), residual income (the multi-period form of P/B by ROE), analysts' target (shown as a key number only).

## Fresh quotes without spending TradingView's allowance (2026-11-29)

The owner: no need for daily prices on an analysis site; favourites first, the rest in stages, the whole site every
3 to 5 days, never draining the TradingView allowance. `scripts/site/quotes.js plan` asks for the favourites and the
quarter of the other stocks whose saved quote is oldest (never-quoted ones first): 6 calls of 50 stocks. What a run
fetches is saved as new documents `azq/<date>-<nn>` in the stocks page's database (the page ignores them) and
`compute.cjs` reads them as saved quotes. A run TradingView cuts short is made up by the next one.
2026-11-29: the first try was refused at call 1 (the daily allowance was already spent; the news task and this
session share it), so nothing was fetched and no schedule is set yet.
2026-12-01 (plan A6): REPLACED by a daily refresh of every stock, now that the owner's TradingView subscription allows
500 calls a day: `quotes.js plan <export> <us|sa> <w>` after one reference call, one batch call per 50 stocks (US 15,
Tadawul 6), `quotes.js ingest <w>`, saved as ONE document per market and session, `azq/<session>-us` or
`azq/<session>-sa`. `compute.cjs` (quotes.js `layQuotes`) lays each row over the stock's newest saved quote, so the
fundamentals stay (the batch serves prices only). The exact steps, the timing of both markets and the first run:
`progress/DAILY-QUOTES.md`. Step 2b below.

## Cheap or expensive against its own history (2026-11-29)

The owner's most wanted panel: a chart of the multiple that fits each stock, with its accumulation and selling zones,
and never history from before the company itself was listed (his test: RKLB).

- `scripts/site/zones.js` (the rules are in its header): P/S for a loss-maker, P/E otherwise, falling back to P/FCF
  then P/S under 36 usable months; one point a month (close over the 12-month figure AS FILED by the month's end, below);
  the zones are fifths of those points, shown as prices on today's figure.
- Quarterly history (the owner's decision of 2026-12-06, «نعتمد الربعية مدامها الاصح»; POST-HOC to the zones protocol,
  rule "history, quarterly" in zones.js): each month's close over the trailing twelve months of the latest 10-Q / 10-K
  (20-F, 40-F, 6-K) FILED on or before the month's last day: the sum of the last four quarters (Q4 = the year less Q1-Q3),
  the same `secTtm` (shadow.js) as today's twelve months, stepped by `ttmSteps` into computed.json as `ttmq` (not in the
  snapshot: zones.js runs in snapshot.js). A quarter's filing day is the earliest results filing holding a figure for it
  (statements.js `firstFiled`, written by load-statements.js / foreign-statements.js as `fq.filed` and `fin.filed`); with
  none, its end + 45 days (+ 75 for a fiscal year's last quarter). Where only annual figures exist (the older Pine years in
  `azdeep`, half-year reporters, TradingView's saves, the Saudi stocks) each fiscal year is a STEP from its end + 75 days.
  P/S and P/FCF take the share count the same way (a quarter's diluted count, a year's average). Today's month (not ended)
  keeps today's figure. It replaced the straight line between fiscal-year figures, which used part of a fiscal year not
  yet published and smoothed quarterly jumps (C1: up to 16-23% from TradingView's quarterly P/E on some months).
  Tests: test/zones-quarterly.test.js (a hand-worked quarterly jump, the no-look-ahead month, the fallbacks). A
  statements folder built before 2026-12-06 has no `fq.filed`: every quarter then falls back to end + 45 / + 75, so
  re-run load-statements.js and foreign-statements.js before compute.cjs. The snapshot carries it as
  `val` in each stock's details; the page draws it (`drawVal`).
  Two clauses added after the first run on the list, POST-HOC in the header: (a) a figure whose period ended over 15
  months (456 days) before the month's end is a gap, not carried (one company's 2008 EPS was read to 2020 across years
  whose EPS is refused); (b) a period's share count is its twelve months' net income / EPS when the EPS is 0.05 or more
  (a few filers tag quarterly diluted counts in thousands), the diluted count only when that quarter has an EPS.
  After the review of that list, two more (POST-HOC, header "basis" and "metric"): (c) a step whose share count is
  under a fifth of the nearest counts on both sides is another per-share basis (an ADS ratio or a split not restated,
  a misread 6-K EPS) and is a gap until the next step; (d) today's multiple over 200 is no reading, as a month over
  200 is a gap: the next measure is read, or no chart with the reason. 21 stocks moved with (c) and (d) (four large
  ones off a P/E over 200 onto P/S or P/FCF; one foreign filer to "too few months").
  First build (2026-12-06, 981 stocks): 137 changed zone (54 cheaper, 73 dearer, 10 gained or lost a chart); median
  shift of the middle value 5.7%; no letter grade and no Aziz Value moved (they do not read zones.js). Hand check
  against the 10-Q TTM on three large filers at seven dates: within 0.31%; against TradingView's figure for the quarter
  filed by then, within 0.2% (TradingView's own bars date a quarter from its end, not its filing).
- Two rules were changed the same day after the first run on the real list, and are marked POST-HOC in the header: the
  zone no longer mixes a forecast P/E with trailing history, and the 12-month figure is no longer held flat for a year
  (that made 39% of stocks "very cheap").
- `scripts/site/listing.js` reads, from each company's own SEC record, the month it began trading as itself: a shell
  name that ended, an 8-K with item 5.06, or a registrant born through a merger filing that then filed 8-A12B. Run on
  2026-11-29: 701 US companies checked, 68 came through a shell (RKLB: 2021-08, 9 shell months cut). It needs
  SEC_USER_AGENT. The result holds tickers, so it is the artifact document `meta/azlisted`, never a committed file;
  `compute.cjs` reads it from the export. Re-run it when stocks are added:
  `node scripts/site/listing.js <scratchpad>/computed.json <scratchpad>/sdb <scratchpad>/sec`, then set `meta/azlisted`
  from `<scratchpad>/sdb/meta/azlisted.json`.
- Limits, told to the owner: he asked for history from 2000, but the saved monthly prices start in 2020-11 for most
  stocks (2016-11 for 126, 2005-12 for 25) and the yearly statements in 2010; the page says on each chart how far its
  history goes. Deeper prices need one TradingView call a stock. A history of forecast (forward) multiples exists
  nowhere we can reach. A company that changed its business without a shell (Nebius, once Yandex) is not caught.
- "Save the whole page as a PDF" prints the stock's page, one panel a sheet (print styles). A first version of the
  presentation he asked for; he is sending more examples.

## Forward P/E and deeper history (2026-11-29, later): open work

The owner asked for a Forward P/E chart "the correct way" (sites differ), and for the history to be deepened in stages,
favourites first.

- Forward P/E. Sites differ on three things: which earnings (the next fiscal year, or a blend of the next twelve
  months), adjusted or GAAP EPS, and, the one that matters, whether a past date uses the forecast as it stood THEN.
  Checked 2026-11-29: FMP (`analyst` financial-estimates) and TradingView hold one final consensus per fiscal year, and
  FMP's earnings history on this plan is five quarters; neither has forecasts as of past dates. A line rebuilt from
  final forecasts carries hindsight, so it is not built.
  - From now on: `scripts/site/fwdlog.js` writes each update's reading (price over next fiscal year's consensus EPS,
    finviz's definition) into the artifact documents `azfwd/m<YYYY>_<MM>`. Run it at every update, after compute, and
    set the month's document from `<scratchpad>/sdb/azfwd/`. First readings: 466 stocks, 2026-11.
  - For the past: the Internet Archive keeps dated copies of finviz's quote pages, each with the Forward P/E of its day.
    web.archive.org is not allowed in the environment "Dream Indicator" (the proxy refused it, and the request to add
    it was rejected by the environments service on 2026-11-29). The owner was told to add it under Allowed domains.
    NOT built or tested: the reader for those copies (list the copies, take one a month, read "Forward P/E").
  - Not drawn yet: the page still shows the forward multiple as a side number. Draw the line once readings exist.
- Which forward earnings? (the owner, 2026-11-29: «وش أفضل واحد… سوي عليها باك تيست… لازم نعرف وش قاعدين نستخدم بالضبط»)
  - What the world uses (search summaries of 2026-11-29; the pages themselves were not reachable): FactSet and Yardeni
    (I/B/E/S) use the forward 12 months, a time-weighted average of the consensus for the current and the next year, on
    operating (adjusted) EPS; TIKR describes the same blend. Retail pages use one fiscal year: Seeking Alpha the next
    report's fiscal year (FY1), TradingView "the upcoming fiscal year".
  - What we hold: TradingView's `earnings_per_share_forecast_next_fy` is the fiscal year IN PROGRESS. Checked on nine
    stocks against FMP's fiscal-year rows: it equals the first fiscal year ending after today (AAPL 9.438 against
    9.439 for the year ending 2027-09; AMZN 12.82 against 12.83 for 2026-12). For a December year end in late
    November that is eleven months of past and one of future.
  - The test (`scripts/site/forward-definition-test.py <scratchpad>`): actual results stand in for perfect forecasts,
    so only the definition is tested. 388 US stocks, 2,890 quarter-end dates, TradingView GAAP EPS; the truth is the
    EPS actually earned in the following four quarters. Median miss: 12-month blend 4.4%, fiscal year in progress 8.6%
    (20.6% with three months left in the year), the fiscal year after it 18.9%. Within 10% of the truth: 68%, 53%, 32%.
    At a fiscal-year roll the earnings under a fiscal-year P/E change by a median 33% with no move in the price.
  - Adjusted against GAAP, nine large stocks, 42 stock-years (FMP consensus over TradingView GAAP): median +3%, but
    AMD +50% to +405% and UNH 2024 +78%. A forward P/E on consensus EPS and a trailing P/E on GAAP EPS are different
    scales for such companies.
  - Decision to put to the owner: the 12-month blend on consensus EPS. It needs the consensus for the fiscal year AFTER
    the one in progress, for every stock: TradingView's quote gives only the one in progress (look for a column with
    the following year when its allowance is back), and FMP's plan answers `financial-estimates` for some symbols only
    (10 of 18 tried; the rest "requires a higher plan"). Until then the page names the number for what it is.
  - The archive of past readings stays out of reach: after the owner allowed web.archive.org, the connection is reset
    during the TLS handshake and the fetch tool refuses the host, so the block is the platform's, not the environment's.
- Deeper history. For the favourites the saved prices already go as far as the page keeps (2005-12, or the stock's own
  first trade); what stops their charts at 2011 is the yearly statements (16 years kept, TradingView has 20). The fix
  needs ONE TradingView batch call: the favourites whose first price bar is before 2010-07 and whose statements start
  in 2010 or later (31 on 2026-11-29), columns `fiscal_period_fy`, `total_revenue_fy_h`, `net_income_fy_h`,
  `earnings_per_share_diluted_fy_h`, `free_cash_flow_fy_h` (newest first; index i is fiscal year `fiscal_period_fy - i`).
  Write the years before the saved ones, PLUS the first saved year as the check, to an artifact document
  `azdeep/<date>`: `{ rows: { SYM: { "2006": [sales, net income, EPS, free cash flow], ... } } }`. `compute.cjs` attaches
  it as `deep`; `fullHist` in zones.js adds the older years only when the shared year agrees within 2%.
  The call was refused on 2026-11-29: TradingView's daily limit was reached (the paid AI add-on raises it to 500 a day).
  Before 2006 TradingView has no statements, so 2000 is out of reach with it.
- Next stages after the favourites: the other stocks keep only 72 months of prices (one `mcp-tv-get-ohlcv` call a
  stock, 1M bars, about 500 stocks); store as artifact documents and merge like `azq`. Not built.

## The owner's list after the Cory Cramer channel (2026-11-29, evening)

He sent https://www.youtube.com/@CoryCramerCC and asked which of its analyses are worth adding. Claude could not watch
any video (YouTube answers with its bot check; not worked around): the 607 titles were listed with yt-dlp and the method
read from search summaries of his Seeking Alpha articles. The owner then decided, item by item:

| # | Idea | His decision | State |
|---|---|---|---|
| 1 | Expected 10-year return (sentiment + business returns), buy over 12%, sell under 4% | did not understand it: explain again | explained in chat; awaiting his yes |
| 2 | Mean reversion is not enough (Coca-Cola video) | liked it | DONE 2026-12-06: growth beside the zones (`scripts/site/recession.js` G1-G4) |
| 3 | Cyclicality and a recession buy price | add | DONE 2026-12-06: the 2008-2009 record and a recession buy price (`scripts/site/recession.js` RC1-RC8) |
| 4 | Buybacks: share count over the years, a filter for companies that buy back, and announced programmes | add, and he stressed announced programmes | share count and filter DONE (`scripts/site/buybacks.js`, 129 stocks buying back); announced programmes NOT done (SEC 8-K search, efts.sec.gov is allowed) |
| 5 | Debt in the valuation | good, but when is it used? | explained in chat; to do with EV-based multiples |
| 6 | Track record of past picks | no use | dropped |
| 7 | Positive momentum before buying | good, how do we get it? | from the saved monthly closes; to do |
| 8 | Buying in stages | no | dropped |
| 9 | Dividend-yield valuation | nice | to do |
| 10 | Market risk for the indexes (S&P 500, Nasdaq): expected zones, drawn large, tested on past years without cheating, with how price reacted | wants it | to do; needs index price and earnings history |
| 11 | When to sell: risk zones and accumulation zones explained | do it | to do, on the zones panel |
| 12 | Quick sifting of stocks | did not understand | explained in chat |
| 13 | "The two most important metrics" (https://youtu.be/fSaowyD21_U) | the most important one to him: apply it exactly, reverse-engineer it | DONE 2026-11-29 (night), see below |

Later the same evening he approved 1, 5, 7, 12, 10 and 11, and asked for every indicator to be explained, written on
every stock it applies to, and offered as CHECKBOXES in the list («أضغط ويطلع لي المؤشر على طول مع الشرط حق السهم»),
with everything checked for accuracy. Built: `scripts/site/signals.js` (the rules are in its header) and, on the page,
eight checkboxes over the list (ticked signals must all apply; each row then shows the stock's own numbers) and a
"Its signals, one by one" panel on each stock (applies / does not apply / cannot be read with the reason, the rule, what
it means). Signals: expected 10-year return 12%+ (#1, OUR build of the full-cycle idea, formula on the page), positive
momentum (#7), heavy debt (#5), steady earnings and cyclical earnings (#12, #3), accumulation zones and selling zones
(#11), buybacks (#4). First run, 974 stocks: expected return applies to 39 (48 before the P/E-over-40 guard), momentum 153,
heavy debt 128, steady 48, cyclical 549, accumulation 277, selling 201, buybacks 129.
Still open from his list: #10 (index zones for the S&P 500 and the Nasdaq, with the test on past years), #9
(dividend-yield valuation) and announced buyback programmes.

#13, the two metrics. Claude still could not watch the video (the bot check; an attempt to try other players was
refused by the permission system, rightly). The owner sent Gemini's summary of it and four frames of the video's own
sheet, which was enough: growth = "8% CAGR plus inflation", risk = "-40% real" from the peak, not to be under it for
more than 12 quarters. Built in `scripts/site/pace.js` (two deliberate differences from his sheet are in its header:
compounded instead of added, and 40% of the VALUE at the peak instead of 40% of the gain since day one; both told to the
owner). Consumer prices and index levels come from FRED through `scripts/site/market.js` into the committed
`scripts/site/data/market.json` (public figures; re-run it at each update). Saudi stocks (plan B9, 2026-12-06) use
Saudi consumer prices instead: GASTAT's index through TradingView (step 2d2 of the update), joined across GASTAT's base
changes of January 2018 and July 2025 by `chainCpi` in market.js, which finds each base change as 12 months whose change
on a year is more than 2 points off GASTAT's published yearly rate and scales the older months by the median ratio (6 Dec:
the 12 ratios agreed within 0.5% at both; after joining, every month's change on a year is within 1 point of the
published rate, the largest gap 0.98 in Feb 2016, in TradingView's levels before any join). 1999-01 to 2026-09: 58.39 to
105.8, about 2.3% a year. GASTAT's own site and the World Bank are not reachable from the cloud session, so the cross-check
is the published yearly rate, a second TradingView series. On the site: a panel with the three lines
on every US stock, two more checkboxes ("Beat 8% a year plus inflation": 222 stocks; "Deep under its real peak": 408),
and a new Indexes page with the S&P 500 (FRED only gives it from 2016-12), the Nasdaq-100 and the Nasdaq Composite
(both from 2000-01). Open: the S&P 500 back to 2000 (one TradingView call for SP:SPX), a choice of starting date (from
January 2000, the top of a bubble, the Nasdaq is behind the line; from other dates it is not), and the index ZONES of
his #10 with their test on past years.

Four more ideas, sent as pictures late on 2026-11-29 (a deck by @wajahat and a StockCharts RRG video,
https://youtu.be/cCHtdxUaHMs, which Claude cannot watch):
- Forecast P/E against the profit analysts expect: DONE on the Market page (the 14 favourites with the largest expected
  profit; a forecast P/E under 2 or a suspect value is left off, which removed one split-broken stock on the first run).
- This year so far, each series from 100: DONE for the S&P 500, the Nasdaq-100 and Bitcoin (FRED daily closes). Gold is
  NOT there: FRED dropped its gold series and stooq.com resets the connection; one TradingView call would give it.
- Each stock's share of the S&P 500's gain this year: NOT done. It needs the index's members with their weights at the
  start of the year (the SPY fund's N-PORT filings at SEC give them, with scripts/shariah/fund-load.js as a model) and
  each member's change this year (only the members in the owner's list have saved prices).
- RRG (relative rotation of the sector funds against the S&P 500): NOT done. It needs weekly closes of the 11 sector
  funds and SPY (12 TradingView calls; no other reachable source has them). The exact JdK RS-Ratio and RS-Momentum
  formulas are StockCharts' own and not published, so ours would be a stated approximation.
- Found while doing this: market.js first asked FRED for month-end levels with a parameter FRED ignores and got monthly
  AVERAGES under that name; fixed to `fam=eop`, with a check against the newest daily close. The index numbers on the
  page changed a little (Nasdaq-100's longest stay under the line: 159 months, not 162).

He also said: no invented history (a stock listed in 2016 has no 2015), and the chart of an old stock must be long.

## Debt and cash, for the stocks with the heavy-debt signal (2026-11-30)

The owner approved a preview for Oracle and asked for accuracy: every number from the company's own SEC filings, nothing
from memory, a reason wherever a number is missing. On a stock's page, after its signals and only when its heavy-debt
signal applies (128 US stocks on 2026-11-30), a panel "Debt and cash": the claim is what it spent on capital expenditures
for every $1 of operating cash in its latest fiscal year, against two years earlier (or that its operations used cash);
a pair of bars per fiscal year, up to 8; three tiles: interest cover, net debt with leases and its date, and remaining
performance obligations when tagged, else free cash flow. A tile without its number says why.

- `scripts/site/debt.js`: the rules are in its header (those fixed before the first run, and the POST-HOC ones with what
  the run showed). `extract` reads one company's SEC company facts; `debtPanel` makes what the page draws.
  `compute.cjs` attaches `s.debtFacts`; `snapshot.js` adds `debt` to a stock's details only when the signal applies.
- First run: 100 of 128 with a panel; 28 with a reason (7 file under IFRS, 2 in another currency, 17 without capital
  expenditures under the two tags read, 1 with no annual cash flow tagged, 1 whose latest year at the SEC is too old).
  Of the 100: interest cover for 43 (37 had an operating loss, 20 do not tag interest expense on its own or operating
  income); net debt for 70 (17 fail the cross-check against the data source's total debt, 13 tag their borrowings in
  ways not read); remaining performance obligations for 34.
- Open, for the owner: capital expenditures and interest under other tags (listed at the end of the header), and adding
  convertible notes shown apart to the borrowings (today those companies fail the cross-check and show a reason).
- To refresh (the SEC files are cached; delete `<scratchpad>/sec-facts` to fetch them again; SEC_USER_AGENT must be set):
  1. `node scripts/site/debt.js <scratchpad>/computed.json <scratchpad>/sdb` writes `<scratchpad>/sdb/azdebt/b00.json … b31.json`.
  2. `NODE_PATH=$(npm root -g) node scripts/site/compute.cjs <scratchpad>/sdb <scratchpad>/computed.json`
  3. `node scripts/site/snapshot.js <scratchpad>/computed.json > <scratchpad>/snapshot.json`, then seal as below.
  Step 1 reads the heavy-debt list from the computed file, so after new quotes: compute, debt.js, compute again.
- POST-HOC 2026-12-01 (sixth round, debt.js header): the panel reads `LongTermNotesAndLoans` as debt due after a year,
  after `LongTermNotesPayable` (only `extract` does; the statements, sector.js and change.js are unchanged). Oracle's
  panel now reads its 10-Q of 31 Aug 2026 ($125,337M); one other stock's panel changed (borrowings now read, but they
  fail the cross-check, so it still shows a reason). Its two `azdebt` documents (b02, b24) were set from the re-read rows.
- A study's key figures on a stock's page (2026-12-01): `scripts/site/data/studies.json`, by symbol (public filings and
  quotes, read by hand, each tile with its source and date), attached by snapshot.js as `study`, drawn after the debt
  panel. First: Oracle's debt and contracts (plan B11; the study is in the scratchpad, orcl/STUDY.md).
- The `azdebt` documents name stocks of the private list: they stay in the scratchpad and are saved with ArtifactData
  as the documents `azdebt/b00 … b31` of the stocks page's database (set each from its file), never committed. They
  exist since 2026-11-30 (version 1), so a later write needs each document's version. A new export must include the
  collection `azdebt`.
- Seen while checking, not changed: on a phone the Key numbers panel scrolls sideways for a long industry name ("Wireless
  Telecommunications"); and in the PDF a blank sheet can come before a panel when the signals table ends flush with the
  sheet (Oracle): `@media print{#sigPanel{padding-bottom:0;margin-bottom:0}}` removed it in a trial.

## The Shariah screen and the funds, carried from the stocks page (2026-11-30)

The owner, upset that it was missing from the new site: «حنا سوينا اول حاسبه الشرعية للاسهم كلها ليش شلتها من الموقع». Nothing
had been deleted: the screen lives on the stocks page (`pages/stocks.app.js` part 7b and 7c, `engine/shariah.js`,
`scripts/shariah/`, progress/SHARIAH-*.md). It is now shown on AzizValue exactly as that page computes it. No rule,
threshold or reason is written a second time in `scripts/site/` or in the template.

- Where the results come from. `scripts/site/compute.cjs` exposes the page's own `shIn`, `shJudge`, `shBlock`, `shChip`,
  `fundCard`, `fundOld`, `wd`, `renderFunds`, `SHARIAH` and `FUNDS` through `window.__az` (no line of `pages/stocks.*`
  is changed). For each stock it draws the page's own block, `shBlock(sym)`, and reads it back: the verdict word, the
  sentence of reasons, the four readings (the page's mark ✓ ✕ ؟ —, the value, the limit, the line of figures), the
  calculator's own inputs (`data-pps`, `data-floor`), the line of dates and flags, the notes; `shJudge(sym)` gives the
  same result as numbers (failed and missing codes, the price basis). It stops if the two disagree or if the block's
  layout changes. Funds the same way from `fundCard(f)`, opened, and the page's funds view.
- The inputs are not in the database export: the page carries them (`/*SHARIAH*/`, `/*FUNDS*/`, built from
  `data/shariah/` by `scripts/build-stocks-page.js`), except for his US stocks outside `data/fq`: since 2026-11-30 their
  SEC inputs are the documents `secx/b0 … b7` (written weekly by `scripts/shariah/sec-extra.js`, progress/SHARIAH-REFRESH.md
  step 3b; private, never committed), which the page reads at load and uses as the built-in ones, so the export must
  include `secx`. The other collection the page reads for the screen is `sh` (a
  quarter's average price saved by an earlier visit with TradingView answering). It was empty on 2026-11-30; a new
  export must include it (`sh`, with the others listed below), or a verdict settled by such a saved average would differ.
- So the snapshot holds what the stocks page shows on a day TradingView does not answer: the verdict on the quarter's
  average from the daily bars saved with the page, else on what the 52-week low and high prove. With TradingView
  answering, the stocks page can settle a stock that is «ما ينحكم» for want of a price; the site then follows at its
  next update.
- `scripts/site/snapshot.js`: `details.<bucket>.<symbol>.shariah` is that result word for word; the list row carries `sh`
  (p pure, m compliant with purification, x not compliant, u cannot be judged, null when the stocks page shows no
  block); `funds` at the top level is each fund's verdict, weights, dates and calculator inputs, and a fund's holdings
  (its non-compliant ones and its 30 largest, as the card shows them) wait in the details under `fund:<symbol>`, read
  when the fund is opened (with them the list document would be 740 KB). `upload.js` passes `funds` and `shAt`.
- `scripts/site/signals.js`: the eleventh signal, `sh` "Shariah-compliant": applies on «مختلط جائز» or «حلال (نقي)»,
  does not apply on «غير جائز», cannot be read on «ما ينحكم» (the page's own sentence) or with no block. A verdict word
  this site does not know reads as "cannot be judged", never as a pass.
- Saudi stocks (plan N2, 2026-12-06): read from Al Rajhi Capital's own list (`data/shariah/alrajhi-saudi.json`, carried
  by the stocks page as `SHARIAH.saudi`). A listed compliant stock gets «متوافق (قائمة الراجحي)» (code `r`, a pass, the
  signal applies) with no purification amount (none is published); a listed non-compliant one «غير جائز»; one not on the
  list «ما ينحكم». Each quarter, re-read the list, update `period` and `read`, then rebuild (progress/SHARIAH-PLAN.md N2).
- The page: a "Shariah screen and purification" panel on every stock (after the signals and the debt panel): the claim
  is the verdict in English with the Arabic word beside it and the reading that decided it; the readings as a light
  table; the page's Arabic sentences under the English, right to left; the dates; the calculator (shares in, the amount
  out: shares × the page's amount per share, rounded as the page's `fmt` does). A "Funds" tab: every fund with its
  verdict, weights, purification and holdings date; opened, its reason, its calculator (an amount in) and its holdings.
  One accent, on the compliant side. English labels and the glosses of the reason codes are written in the template;
  they are translations beside the original, and the original is always shown.
- First run on the real list (974 stocks): «مختلط جائز» 172, «غير جائز» 112, «ما ينحكم» 506 (235 US, 271 Saudi), no
  block on the stocks page 184, «حلال (نقي)» none. The 184 are US stocks the weekly SEC loader never reads: it takes its
  tickers from `data/fq` (519 files), not from the owner's list. Funds: 40 read («غير جائز» 18, «ما ينحكم» 22, none
  compliant), 8 the method does not apply to.
- The acceptance test, to run after every compute and snapshot:
  `NODE_PATH=$(npm root -g) node scripts/site/compute.cjs --shariah-check <scratchpad>/sdb <scratchpad>/snapshot.json`.
  It uses the stocks page by hand (every stock's row clicked open, the verdict read off the screen, a number of shares
  typed into its calculator; every fund's card the same way), then opens the site's page on the snapshot and does the
  same, and compares: the verdict of every stock and fund on the stocks page, in the snapshot and on the site, and the
  calculator's amount (the number and whether it is a minimum). It prints the count per verdict and every difference,
  and exits 1 on any. 2026-11-30: 974 stocks and 40 funds, 337 stock calculators and 27 fund calculators, no
  difference; a snapshot altered by hand in five places (two verdicts, two amounts, one minimum) was caught five times.
- Checks: `test/site.test.js` (each verdict state keeps its state, readings, reasons and calculator inputs; the signal's
  three answers; the funds and the upload) and `test/pages/azizvalue-check.cjs` (the checkbox, the panel for each kind
  of verdict, the calculator, the funds page; 154 checks).
- Not done, for the owner: a stock's calculator takes shares only, as on the stocks page (no amount in a currency for a
  stock); a fund's holdings that cannot be judged are counted, not listed, beyond its 30 largest; the reasons of the
  funds the method does not apply to are shown in Arabic only.

## First data, and every update

1. (Done once.) The workflow prints the service account's PUBLIC key; it is saved as `site/data/public-key.pem`.
2. Export the stocks page's database (https://claude.ai/artifact/TUkdHCEyfRfBorus6K5MDa) with ArtifactData `list`,
   query {limit: 1000} and every `next_cursor`, `out_dir` <scratchpad>/sdb, for the collections `cache`, `q`, `qsnap`,
   `lists`, `meta` (it holds `azlisted`, the listing months), `fvlog`, `azq`, `azdebt`, `sh` (the Shariah screen's saved quarter
   averages; empty so far), `secx` (the SEC inputs of his US stocks outside data/fq; without it those stocks get no
   Shariah verdict), `azpring` (the Pring Bottom Fisher, below), `azsector` (the sector rules' hand file and rows, below), `aztang` (each US stock's latest SEC balance sheet, below), `azsec` (the capex hand list of the SEC statements, below), `azdelist` (delisted, acquired and renamed companies, below),
   `azchange` (rules H, P and T, below), `azlogo` (the logo map), `azfwd` (the forward P/E log that fwdlog.js merges
   into), `azdeep` (older fiscal years; empty so far) and `azrhcompq` (StockCharts' $RHCOMPQ, PRING-DAILY.md; empty so
   far), `azbackfill` (StockCharts' $BPINFO and Pring dips, read once; the Indicators tab) and `azbpinfo` ($BPINFO's
   daily readings, PRING-DAILY.md). compute.cjs reads every one of them from the folder; a missing one is not an error, it silently drops what it
   carries (C4, 2026-12-02: an export of the list as it stood before `azchange` and `azlogo` were added gave 694 stocks
   no logo and lost rules H, P and T on 84 stocks, 22 Aziz Values changed; with them the export reproduced the live
   snapshot exactly). A collection with no documents gives no folder: that is fine. A `list` page stops at about
   1,000 documents OR a size cap (cache came in two pages, 579 and 398): follow `next_cursor` until it is absent. Give
   this to a subagent: the listings are long.
2b. Fresh quotes (plan A6, 2026-12-01): for `us` after the US close and `sa` after the Tadawul close, the steps 2-6 of
   `progress/DAILY-QUOTES.md` (one reference call, then 15 or 6 batch calls; 0 calls when that session is already saved);
   the new `azq/<session>-<us|sa>` file goes into <scratchpad>/sdb/azq/ before compute.cjs.
   Month bars (POST-HOC 2026-12-01): compute.cjs (quotes.js `fillMonths`) gives each stock's monthly closes the month
   that a saved `azq` session ENDED (the month's last NYSE or Tadawul session), so the growth and risk lines, the
   dividend panel and momentum stop refusing stocks whose page was not opened; after the first `azq` of a new month,
   write those bars back to the database: DAILY-QUOTES.md step 9.
2c. Gold, DAILY (plan A4, 2026-12-01): ONE TradingView call a day, after 22:00 UTC (17:00 New York, when the day's gold
   bar is finished; the 02:23 Riyadh daily update is after it): `mcp-tv-get-ohlcv` symbol `TVC:GOLD`, interval `1D`,
   `date_from` the 20th of December of last year, format `columns`. Save the answer verbatim as
   <scratchpad>/gold/gold.json, then `node scripts/site/market.js --gold <scratchpad>/gold/gold.json` (prints the first and
   last day and the count). It writes `ytd.gold` in `scripts/site/data/market.json` (public, committed): last year's final
   close, then this year's FINISHED days; a bar still forming is never saved (a day counts once 22:00 UTC has passed).
   A refused call: stop, the page keeps the last saved gold. The FRED run (`node scripts/site/market.js`) keeps
   `ytd.gold` as it is.
2d. (REMOVED 2026-12-06 with the sector rotation graph: the owner did not like it. No sector-fund calls any more; the
   rotation code, `scripts/site/rrg.js`, and its data, `scripts/site/data/sectors.json`, are deleted.)
2d2. Saudi consumer prices (plan B9, 2026-12-06), on the MONDAY update only (GASTAT publishes once a month, mid-month):
   TWO TradingView calls, `mcp-tv-get-economic-data` symbol `ECONOMICS:SACPI` and symbol `ECONOMICS:SAIRYY`, both
   `date_from` 1999-01-01. Save them as <scratchpad>/cpisa/sa.json = { "level": <the SACPI answer>, "yoy": <the SAIRYY
   answer> }, then `node scripts/site/market.js --cpi-sa <scratchpad>/cpisa/sa.json` (prints the months and each base
   change it joined: 2018-01 x0.9315 and 2025-07 x0.9111 on 6 Dec). It writes `cpiSa` and `cpiSaSrc` in market.json; the
   FRED run keeps them. It STOPS, writing nothing, when the level jumps in a way that is not a base change (a run of months
   off the published yearly rate by more than 2 points that does not last 12 months, or whose ratios differ by more than
   1%): then read the two series by eye and tell the owner; never patch a month by hand. A refused call: skip, the saved
   series stays (the lines use the last published level for the newest months, as for the US).
2e. FRED, at every update (no TradingView): `node scripts/site/market.js` (consumer prices, index month-ends, this year's
   daily closes; writes the committed `scripts/site/data/market.json`; keeps `ytd.gold`). It is part of the update, not
   only of the Market page's history: on 2 Dec 02:00 the committed file still held November's index closes of mid-month.
   Without TradingView (its allowance spent, or a dry run): skip 2b-2d. The site then uses the newest `azq` documents of
   the export, `ytd.gold` in market.json, `scripts/site/data/sectors.json`, `breadth.json` and `spx-members.json` as
   committed (the S&P 500 contribution panel loses the TradingView closes of non-list members and says it covers part of
   the index). Nothing else in steps 3-4 calls TradingView.
3. The statements, from the SEC (the DEFAULT since 2026-12-01; section "Statements from the SEC" below). THE FOLDER, from
   2026-12-02 (Job B: the fresh extract cache of C4, version 4 and 5 extracts, and the co-registrant fixes), latest:
   `<scratchpad>/secstmt/out-6` (before it out-foreign5 from the foreign filers' fourth round, out-foreign4 from the third, out-foreign3 from the second, out-foreign2 from 2026-12-01), the US 10-K/10-Q
   filers AND the foreign filers in one `stocks/` folder; every command of this step and `--statements` name it (the old
   `<scratchpad>/secstmt/out` holds the US filers only: the way back for the foreign ones is `--statements` that folder).
   `node scripts/sec/load-statements.js <scratchpad>/sdb <scratchpad>/secstmt/out-6 <scratchpad>/secstmt/cache
   <scratchpad>/sdb/azsec/hand.json` (SEC_USER_AGENT in the environment, never printed; at most 3 requests a second;
   about 600 US stocks: from the cache in a few minutes, after new 10-Qs and 10-Ks an hour or more of SEC reading), then
   the foreign filers (20-F/40-F/6-K, since 2026-12-01), ALWAYS, on the same folder, after the US loader:
   `node scripts/sec/foreign-statements.js <scratchpad>/secstmt/out-6 <scratchpad>/secstmt/cache` (SEC_USER_AGENT;
   FRED's daily rates; about 30 minutes from an empty cache, a few minutes from the cache). It must end with
   "golden: TSM 7/7, ASML 8/8, BABA 7/7, NVO 8/8, SPOT 9/9, GLOB 2/2, DQ 4/4, HIMX 3/3, SKM 3/3, PBR 5/5, B 4/4, GRAB 11/11, DLO 8/8, ONON 8/8, DNN 6/6, TIMB 6/6, FUFU 6/6, BP 6/6, VIST 4/4, RIO 8/8, GFS 10/10, EQX 7/7, ALM 7/7, WIX 9/9, BIDU 3/3, AEM 3/3, AGI 3/3, CSIQ 3/3, NBIS 3/3, NXE 4/4, VNET 5/5, GDS 5/5, STNE 6/6" (the hand-read figures of
   test/fixtures/sec-foreign/golden-statements.json); a golden miss: stop and report, and delete the foreign files from
   `<out>/stocks` (`<out>/foreign.json` lists them under `site: true`) so the site keeps TradingView's saves for them.
   The golden line does NOT catch a timeout: a FRED or SEC fetch that fails for one company is kept as that company's
   "reader error" and the company silently leaves the site (C4: one company, one FRED timeout; the golden line was full). So
   also `grep -c "reader error" <out>/foreign.json` must print 0, and "on the site" must not fall below the previous run;
   otherwise run foreign-statements.js again (from the cache: about 4 minutes).
   Then `node scripts/sec/validate.js <scratchpad>/secstmt/out-6 <scratchpad>/sdb` (read its summary: the golden companies
   must still match to the dollar).
   Then the announced buyback programmes (plan B5, since 2026-12-02), on the same folder: `node scripts/sec/programmes.js
   <scratchpad>/secstmt/out-6 <scratchpad>/secstmt/cache` (SEC_USER_AGENT; it writes `<out>/buybacks.json`, which
   compute.cjs reads; about 45 minutes the first time of a day, seconds from that day's cache). Without that file every
   US filer's page says its filings have not been read for programmes yet. A new statements folder needs it run again.
   Then `node scripts/build-stocks-page.js`, then `NODE_PATH=$(npm root -g) node scripts/site/compute.cjs --statements
   <scratchpad>/secstmt/out-6 <scratchpad>/sdb <scratchpad>/computed.json` (it prints how many stocks are on the SEC; the
   way back to TradingView's saved statements for every stock is `--statements none`; without the flag it stops), then `node scripts/site/sector.js <scratchpad>/computed.json <scratchpad>/sdb
   <scratchpad>/sdb/azsector/hand.json <scratchpad>/sectors-run <scratchpad>/secstmt/out-6` (SEC_USER_AGENT; set the document azsector/rows from <scratchpad>/sdb/azsector/rows.json),
   then `node scripts/site/snapshot.js <scratchpad>/computed.json <scratchpad>/sdb/azsector/rows.json > <scratchpad>/snapshot.json`
   (stderr: "975 stocks, N with an Aziz Value ..."), then `node scripts/site/fwdlog.js <scratchpad>/computed.json
   <scratchpad>/sdb` (merges today's forward P/E readings into `<scratchpad>/sdb/azfwd/m<YYYY>_<MM>.json`; set that
   document from it; it needs `azfwd` in the export, or it starts the month's document from empty).
   sector.js's fifth argument is the statements folder: always the same as compute.cjs's `--statements` (since
   2026-12-02; without it, it falls back to a list written in its code, which went stale once already: C4 on 25f8b86,
   whose list stopped at out-foreign3, read several of rule L's peers as having no debt and moved $SPCX's early value
   $21.09 -> $20.11). foreign-statements.js now stops the whole run when FRED does not answer three tries (before, the
   company was dropped quietly as a "reader error"); run it again. No step needs NODE_USE_ENV_PROXY: every SEC and FRED read goes through curl (scripts/sec/fetch.js).
   The plain files stay in the scratchpad: never commit them.
   New filings (POST-HOC 2026-12-02, Job A): load-statements.js and foreign-statements.js read a company's submissions
   again when the cached record is over 3 hours old (SEC_SUBMISSIONS_MAX_AGE_H), and its company facts when they lack a
   results filing with XBRL of the last 120 days; each statements file lists the filings it read (`src.filings`). Before,
   the cache kept both for ever and a rebuild never saw a 10-Q filed after the first run (five 10-Qs and a 10-K of 30 Nov
   and 1 Dec missed the site). So every run reads about 810 submissions records (about 5 minutes at 3 a second).
   One heavy job at a time; to see whether one is running use ONLY `pgrep -f '^node .*(compute\.cjs|load-statements|refresh\.js|foreign-statements|azizvalue-check)'`:
   an unanchored 'compute.cjs|load-statements' inside a `bash -c 'while pgrep …'` wait loop matches the loop's own
   shell and never ends (2026-12-02: two agents waited on each other with no build running).
   From an EMPTY scratchpad (C4, 2026-12-02, one heavy job at a time): the US loader took about 1 h 50 min (2,178
   filing extracts at 3 requests a second), the foreign filers 1 h 25 min, programmes.js 26 min, sector.js seconds (23
   SEC requests), compute.cjs and snapshot.js under a minute each, the Shariah check about a minute. The scripts also read,
   when they exist, caches beside the ones named here: `<scratchpad>/secforeign/cache` and `<scratchpad>/secarchive`
   (load-statements.js, foreign-statements.js), `<scratchpad>/sec`, `<scratchpad>/sec-facts` and
   `<scratchpad>/sectors-run` (sector.js), `<cache>-daily/<date>` (programmes.js). They only save requests; a fresh run
   without them gives the same figures, except for the extract cache below.
   The extract cache is versioned and keeps old extracts: load-statements.js accepts `xbrlx_*.json` of version 5, of
   version 4 or 3 without a borrowing line filed per member only (format 5 adds up a company's own such line; version 3
   also without share-class members), and of version 2 without a class. Since 2026-12-02 (Job B) the working cache IS the
   fresh one of C4 (versions 4 and 5 only); the old one was deleted. A fresh cache holds version 4 only; the
   working cache held 1,317 of version 2 and 910 of version 3 on 2 Dec. So a fresh build differs from the working one
   for 32 US stocks with no newer filing (a quarter's EPS or a company's borrowings now read; one stock gains its debt
   panel; their industries' medians move with them; the tickers are in the scratchpad, c4/). The fresh build is the current code's reading.
   Decided 2026-12-02 (Job B): the site switched to the fresh cache (out-6) once the co-registrant, balance-date and
   own-line fixes were in (xbrl.js header) and every Aziz Value move over 1% was checked against the filings.
   Then the Shariah acceptance test, on the same statements: `NODE_PATH=$(npm root -g) node scripts/site/compute.cjs
   --statements <scratchpad>/secstmt/out-6 --shariah-check <scratchpad>/sdb <scratchpad>/snapshot.json` must end with
   "No difference".
4. `node scripts/site/seal.js site/data/public-key.pem <scratchpad>/snapshot.json > site/data/snapshot.enc.json`,
   commit, push. The workflow uploads it; the site shows it on the next visit.

Known limits: quotes are as fresh as the last step 2b or the stocks page's last visit (since 2026-12-01 the Saudi
stocks have prices too); each update adds about 1 MB to this repository's history (a data branch without history would fix
that). Next: fresh quotes in a daily run; the page's other analyses (projection, Shariah verdict) on the stock's page.

2f. The Indicators tab (plan E7, 2026-12-06), after 2e: `node scripts/site/indicators.js fred` (T10Y3M, DGS10, DGS3MO,
   DTB3, FEDFUNDS, USREC, SP500, VIXCLS; refused, writing nothing, on a value out of range, a shorter series or a saved
   value older than 10 days that moved), then FOUR TradingView calls, `mcp-tv-get-ohlcv` for `SP:SPX`, `AMEX:SPY`,
   `AMEX:XLK` and `NASDAQ:BKX`, interval `1D`, format `columns`, `date_from` 10 days back, each saved verbatim, then
   `node scripts/site/indicators.js tv <the 4 files>` (refused, writing nothing, on a gap, a non-NYSE day, a saved close
   revised by more than 0.5%, a 25% day, or an $SPX close more than 0.05% off FRED's SP500). Both write the committed
   `scripts/site/data/indicators.json` (public prices and FRED only). After snapshot.js: `node scripts/site/indicators.js
   show <scratchpad>/sdb` prints each indicator's reading and record and `SIGNAL:` (a signal today), `LIVE:` (a frozen
   composite of addenda 4-5 fired: write `azlive/<rule>-<date>` once, PRING-DAILY.md B6) and `WARN:` lines; send a push
   notification for each. A refused step keeps the last saved file; the tab then shows the older date.

## Checks

Every update and every fresh run, all in the repository folder that builds the snapshot (C4 counts, 25f8b86):
- The golden checks: validate.js's line "golden: 30 stocks (30 all pass), 300 facts: 300 pass, 0 fail"; the foreign
  line "golden: ..." of step 3 in full; the line before it ends in "reader errors 0" (= `grep -c "reader error" <out>/foreign.json`).
- The Shariah parity check of step 3: "No difference" (975 stocks, 486 stock calculators, 40 funds, 27 fund calculators).
- `npm test` (1,242 tests on 2026-12-06), and `NODE_PATH=$(npm root -g) node test/pages/azizvalue-check.cjs` (524 checks,
  every line ending ": ok"; it builds its own fixture page, so it does not need the snapshot).
- `npm test` (test/site.test.js: sealing, the snapshot rules, the build marks, the rules template).
- `NODE_PATH=$(npm root -g) node test/pages/azizvalue-check.cjs`: the hosted page in Chromium with a fake Firebase:
  the owner signs in and sees the notebook (desktop and phone), another account is refused, no data yet.
  2026-11-29: it caught the notebook showing before sign-in (`hidden` lost to `display:flex`); fixed in the build.

## Live since 2026-11-29

https://azizvalue.web.app (project `azizvalue`, Spark plan). Checked from outside after the first deploy: the page,
`/__/firebase/init.json` (full web config), the three SDK files and rough.js are served; Firestore refuses a visitor
who is not signed in (403 PERMISSION_DENIED on reading `site/snapshot`, on listing `site`, and on a write). The first
snapshot (70 favourites; prices to 2026-11-27, fair values logged 2026-11-10) was uploaded by the workflow.
Not checked by Claude: the real Google sign-in in a browser (the owner does that), and a second Google account being
refused in the live site (the rules and the fake-Firebase check cover it).
The environment "Dream Indicator" allows azizvalue.web.app and firestore.googleapis.com for these checks.

## A change of business, AI infrastructure and crypto treasuries (2026-12-01)

The owner, on the neocloud stocks: «لازم نشوف لها حل لتقييمها بالطريقه الصحيحه» (decide from reliable sources). The rules
are in the header of `scripts/site/change.js`, written before the first run on the list (a six-stock dry run came first;
every fix after the full run is marked POST-HOC there with what the run showed):
- Rule H: a stock's history starts when its present business does (a listing through a shell, also via a re-domiciled
  company's predecessor; a reverse merger; the sale of most of the business; the first quarter with AI/HPC revenue at
  half of sales; a crypto-treasury pivot). Under 36 months since, no valuation verdict and the own-history models say
  why, with the evidence. `compute.cjs` runs the page's engine again on the cut history.
- Rule P: "AI infrastructure" (entry from the company's own revenue lines, or one line, or stated contracts, each read
  by hand): no Aziz Value, "valued on contracts", not ranked; a panel with backlog, EV/backlog, net debt, capex against
  operating cash and the members side by side.
- Rule T: crypto treasuries valued on net asset value (mNAV), coins from the latest 10-Q/10-K, prices from FRED
  (`node scripts/site/market.js --coins`); a coin without a FRED price gives the reason.
- Data: `node scripts/site/change.js <computed.json> <export> <hand.json> [work]` writes `<export>/azchange/rows.json`,
  saved as the artifact document `azchange/rows` (private; a new export must include `azchange`). `hand.json` (the
  reads by hand, each with its filing) stays in the scratchpad (`change/hand.json`). Re-run after new filings.

## Pring Bottom Fisher, every trading day (2026-12-01)

The Market page's panel of StockCharts' Pring Bottom Fisher (!PRBFISH), read from StockCharts' own chart, because our
rebuild from the Dow stocks failed its test (AZIZVALUE-HANDOFF.md, W3). The rules are in the header of
`scripts/site/pring.js`. The series is StockCharts' data: it lives only in the stocks database (collection `azpring`:
`y2017` … `y2026`, one document a year, each day `{ v, s }` with `s` = `h` read from the chart's header, `d1` digitized
from the one-year image, `d10` digitized from the owner's ten-year screenshot; `meta` holds the ten-year reading's
measured error) and in the sealed snapshot. Never write it to a file in this repository.
- History (done once, 2026-12-01): `node scripts/site/pring.js seed <scratchpad>/pring/image2.json <one-year png> <out>
  date=2026-11-30 close=-11.50 ma50=-1.33 ma200=-1.30 macd=-3.605 signal=-2.711 hist=-0.894 rsi=23.04`: 2,472 days from
  4 Jan 2017; the ten-year reading came within 0.75 points of the one-year one on half of 239 shared days, 3.16 on nine in
  ten, 7.35 at worst; the 50- and 200-day averages worked out from the series: -1.32 and -1.30 on 30 Nov (StockCharts
  printed -1.33 and -1.30), -1.47 and -1.22 on 20 Nov (printed -1.49 and -1.23).
- BLOCKED 2026-12-01: StockCharts' chart server answers a plain request (curl's own client name) with 404; it answered
  one request that called itself "Mozilla/5.0". That is a filter of non-browser clients, so the daily fetch does not
  get around it and stops; the owner decides how the image is fetched (a real browser, e.g. Claude in Chrome opening the
  same URL and saving the PNG, is not a workaround). Until then step 1 fails and the run stops there.

The daily step, for the daily scheduled task (W4; not created: the owner's yes is needed). Run it on US trading days after
StockCharts' end-of-day update (about 23:30 UTC), after `market.js` and the breadth step and before `compute.cjs`. An
unattended run follows these steps exactly and stops at the first refusal:
1. `node scripts/site/pring.js fetch <scratchpad>/pring/daily`: prints the saved image's path. Exit 2 = StockCharts
   refused or the image is not 700x530: stop and report; do not retry another way, never log in. At most a few fetches a day.
2. Read that PNG with the Read tool. From its header and legends write down: the date (top left, e.g. 30-Nov-2026), Close,
   MA(50), MA(200), RSI(14), MACD(12,26,9) line, signal, histogram (the three numbers after "MACD(12,26,9)").
3. Export `azpring` to <export> (ArtifactData `list`, collection `azpring`, `out_dir` <export>; note each document's version).
(Superseded 2026-12-06: the daily reading is progress/PRING-DAILY.md, and `add` takes no image: `add <export> <out> …`.)
4. `node scripts/site/pring.js add <png> <export> <scratchpad>/pring/out date=YYYY-MM-DD close=… ma50=… ma200=… macd=…
   signal=… hist=… rsi=…`. It refuses (exit 1, "REFUSED, nothing written") when the date is not an NYSE trading day or not
   newer than the last header reading (the image has not moved on: stop, try the next day), when the image's last dash
   differs from the close by over 1 point (a misread: read the header again once, then stop), when the gridlines do not
   sit on their months (the date is wrong or the image is not the day's), or when the re-read days disagree with an earlier
   header reading by over 1 point. Otherwise it prints the documents that changed (usually `y<year>`).
5. Write each printed file with ArtifactData `set` on `azpring/<doc>` with `file_path` and `if_version` = the version from
   step 3 (a new year's document is created without it). Copy the files into <export>/azpring/ too.
6. Then the usual update: `compute.cjs`, `snapshot.js` (the snapshot's market part carries `pring`), the Shariah check,
   `seal.js`, commit, push (AZIZVALUE-HANDOFF.md, rules 1-2).

## Sectors valued unfairly: rules B, D, N, E, M and F (2026-12-01)

The owner asked whether other sectors are valued unfairly like the neoclouds were, and to fix the ones that are, deciding
from the evidence. The research (test plan written before it ran, the history check, a dry run) is in the scratchpad
`sectors/`; the rules as decided are the header of `scripts/site/sector.js`, written before the first run on his list.
- B (drug developers before profits), D (deep tech before profits, with a quoted hand list of quantum companies), N
  (new-energy hardware before profits), and M's mine developers: no Aziz Value, not ranked, a "cash and runway" panel.
- E (oil and gas producers and refiners) and M's base-metal, battery-metal and uranium producers: the mean of three
  through-cycle models; the reserve value per share shown, not counted. Gold and silver producers keep today's method.
- F: the engine's Financial profile by SEC SIC code (engine/fairvalue.js `financialSic`; the stocks page reads the code
  from each stock's SEC record).
- S (2026-12-01, from the pre-registered valuation backtest, RESULTS-VALUATION-BACKTEST.md; the owner's «موافق بدل»):
  semiconductors and electronic components (SEC SIC 3670-3679, the backtest's SEMI group) are valued on gross profit
  against their own history alone (`pgp`); the other models are shown, not counted; no pgp value, no Aziz Value. The
  stock page says so in one line under the card. Last in precedence; the evidence and order are in sector.js's header.
- Data: the hand file (quotes of the companies' own descriptions) is the artifact document `azsector/hand`; the rows,
  `azsector/rows`. Both name his stocks: never in the repository. Re-read the hand file's companies when stocks are added.
- ADOPTION TEST (rule 8, for E and M's producers), every update in a new month: `node scripts/site/sector.js --adopt
  <computed.json> <rows.json>` and save its output as the document `azsector/a<YYYY>_<MM>`. From 2027-12, compare each
  month's readings with the close 12 months later (`adoptionMiss` in sector.js: median |ln(value / close)| of each
  method on the same stock-months). If the through-cycle set misses by more than today's method, revert rules E and M's
  producer arm, marked POST-HOC with the numbers.

## If it were wound up: tangible book, net current assets, liquidation value (2026-12-01)

The owner: «نبي نضيف القيمة الملموسة لكل سهم … لو السهم أفلس وش بيكون سعره». Rules in the header of
`scripts/site/tangible.js` (written before the first run; two POST-HOC changes there with what the run showed). Each US
stock's latest balance sheet at the SEC, per common share on the filing's cover count: tangible book, net current assets
(Graham's net-net) and a liquidation value at Graham & Dodd's rates (Security Analysis, 1934, chapter 43), built line by
line. Banks and insurers: tangible book only. A panel "If it were wound up" after the debt panel, two key numbers, and the
list's sort "Lowest price to tangible book" (`ptb` on the list row).
- Data: `node scripts/site/tangible.js <computed.json> <export> <SEC cache> [cover dir]` (SEC_USER_AGENT; at most 2
  requests a second; company facts and submissions from the cache, a filing's instance only for a multi-class cover)
  writes `<export>/aztang/b00 … b31`, saved as the artifact documents `aztang/bNN` (private: they name his stocks).
  `compute.cjs` attaches them as `s.tangFacts`; re-run after new 10-Qs/10-Ks, before `compute.cjs`.

## Statements from the SEC: the site's default (2026-12-01)

The site's statements (revenue, gross profit, net income, diluted EPS, free cash flow, EBITDA, debt) and the twelve-month
figures of each quote come from the companies' own 10-K and 10-Q filings at the SEC for every US 10-K/10-Q filer, instead
of TradingView's saved statements, which no longer refresh. Built by `scripts/sec/statements.js`, `load-statements.js`,
`xbrl.js` (rules and every POST-HOC change in their headers), put in place of TradingView's by `scripts/site/shadow.js`
(rules in its header) inside `compute.cjs --statements <dir>`. Measured before the switch on the comparison of the owner's
list (scratchpad secswitch3/, then the final run in secswitch6/): every stock whose Aziz Value moved over 10% is a newer
filing, a decided definition, or a value missing in the SEC data that the page now explains; none is a wrong SEC value.
- Who is on it: every symbol with a file in `<out>/stocks`: the domestic 10-K/10-Q filers, and (2026-12-01) the foreign
  filers (20-F/40-F/6-K) that report QUARTERS on 6-K and pass every check of `scripts/sec/foreign-statements.js` (rules
  in its header: the annual report's XBRL, the 6-K quarters from XBRL or the exhibits' tables, each figure with its
  exhibit, table and line; dollars at FRED's H.10 rates, flows and EPS at the period's AVERAGE rate and the balance sheet
  at the closing rate since 2026-12-01 (IAS 21.39-40; before, every figure at the rate of the period's last day), the
  reporting currency kept in `local`; EPS per ADS).
  POST-HOC fixes of 2026-12-01 after the independent check of the first foreign run (`scripts/sec/foreign-statements.js`
  header, tests in `test/sec-foreign-posthoc.test.js`; site switched to them the same day, build-rev9 in the scratchpad):
  Spotify's diluted EPS on its printed diluted numerator (Q4 2025 €4.43 from its Q4 deck, Q3 2025 €3.28 accepted), Sea's
  Shariah interest test open while its lending (Monee) is inside revenue, Globant's D&A summed over its two lines and its
  "Capital expenditures" read, Wheaton's depletion as D&A, Nu's Managerial P&L kept out of revenue, flows at the average
  rate, 6-K share counts checked against net income / EPS, Sohu's quarterly discontinued operations.
  SECOND ROUND, 2026-12-02 (`scripts/sec/foreign-statements.js` header items 8-15, foreign.js and foreign-shariah.js
  inline POST-HOC notes, tests in `test/sec-foreign-round2.test.js`; three more companies in the golden fixture, DQ, HIMX
  and SKM, read by hand): 42 of the 105 foreign filers on their SEC statements (27 before), folder out-foreign3, built as
  build-rev10 in the scratchpad. What changed: the ADS ratio read from the 20-F's own document where its cover XBRL
  omits it (all 11 refused for that now have one); a printed EPS whose numerator is not net income stands when a second
  print confirms it; the table reader's misreads found per company (losses printed positive, a nine-month block inside
  a quarter's table, month-span headers, share counts in ADSs, note numbers, dilutive-share rows, summaries rounded to
  billions); arithmetic breaks ties between documents; half-year reporters can go on the site on their last two half
  years (scripts/site/shadow.js halfTtm: no quarters, the twelve months labelled as two halves; one does today). Each
  company still left out keeps its reason in `<out>/foreign.json`. KSPI stays out: the tenge is not on FRED H.10, and the
  National Bank of Kazakhstan, the IMF and the BIS cannot be reached from this environment (the proxy refuses them).
  THIRD ROUND, 2026-12-02 (`scripts/sec/foreign-statements.js` header items 16-24, foreign.js inline POST-HOC notes, tests
  in `test/sec-foreign-round3.test.js`; Petrobras and Barrick added to the golden fixture, read by hand): 57 of the 105 on
  their SEC statements (42 before), folder out-foreign4, built as build-rev11 in the scratchpad. What changed: each
  document's currency and units read from the document itself (reais against dollars, an except clause's unit, a title not
  taken from the table above, dots as thousands separators, a statement with no unit anchored on other 6-Ks' figures);
  more header shapes (one duration over shifted columns, a 'Notes' column that pushes figures a column off, quarter
  summaries, 'Q1-Q3', month-only columns, 'from ... through'); statements cut in two tables; pro forma, parent-company and
  'as previously reported' columns left out, 'as corrected' figures winning; prospectuses and business acquisition
  reports (another entity's statements) not read; the annual report's own income-statement revenue line over a sub-line
  tagged Revenues; restatements (a later annual report or a later year's 6-Ks re-presenting a year) taken as the latest
  figures with a note, quarters across two bases left empty; fourth-quarter EPS only on consistent share counts (the
  year's EPS less the nine months' where the EPS numerator is not net income; a quarter of loss on its basic count).
  Still out with their reasons in `<out>/foreign.json`, among those looked at this round: a telecom maker (its statements
  are one text cell with spaces as thousands separators and a note column: the columns cannot be split without
  guessing), a carmaker (share counts printed only for the half year and the year, falling with buybacks), a Brazilian
  telecom (its EPS notes give the counts under year-to-date headers that do not say basic or diluted), an oil sands
  company (segment tables), a renewables partnership (EPS per LP unit against net income of all unitholders), a gold
  miner after two acquisitions (its 2025 quarters on two bases), a solar company, a drone maker (share counts
  inconsistent within the year), a German machine maker (no second half year 2025). Two companies newly on it lose
  their Aziz Value: their SEC annual history is too short for the through-cycle models (rule E); the page says so.
  OPEN, the owner's decision: Wheaton's mineral stream purchases ("Mineral stream interests" in investing) are NOT read
  as capex, so its free cash flow stays empty; TradingView counts them (its FCF is negative). Say yes to count them and
  the reader adds that line for streaming and royalty companies.
  DECIDED 2026-12-06 (the owner left it to us; POST-HOC rule and quoted evidence in scripts/sec/statements.js's header,
  tests in test/sec-streams.test.js): at a streaming or royalty company (statements.js STREAMERS, by CIK) the payments for
  stream and royalty interests ARE capex, each period's own (no averaging). Wheaton's TTM to Q3 2026: cash from operations
  2,806M less 5,296M of stream payments (the $4.3B Antamina stream in Q2) = FCF -2,490M, so its DCF and P/FCF say "free
  cash flow is negative" and its Aziz Value is unchanged ($144.34 on the 2026-12-06 data); averaging over 2021-2025 would have
  given FCF 2,139M and $159.23. Texas Pacific Land: royalty purchases join its 2020-2022 capex; 2023-2025 stay empty because
  its PP&E line (tpl_PaymentsToAcquireEquipmentAndOtherAcquisitionOfRealEstate, 'Purchase of fixed assets') is not read: a
  hand-list entry (azsec/hand) would fix that. Uranium Royalty's line is its own element (not read). For the next build.
  FOURTH ROUND, 2026-12-02 (`scripts/sec/foreign-statements.js` header items 25-32, foreign.js, foreign-shariah.js, statements.js,
  engine/fairvalue.js and shadow.js inline POST-HOC notes, tests in `test/sec-foreign-round4.test.js`, each from the filings'
  quoted lines; Grab, dLocal and On added to the golden fixture, read by hand), after an independent check of the third round
  (scratchpad f4-verify.md): folder out-foreign5, built as build-rev13 in the scratchpad; still 57 of the 105 on their SEC statements (none joined or left; 23 quarterly not on the site, 10 half-year, 16 none: a silver developer moved from 'no four consecutive quarters' to 'no recent quarter', its 2026 6-Ks being in US dollars against its Canadian-dollar annual report), golden 14 companies all passing. What changed: a cost
  printed in brackets is an expense (gross profit had been revenue PLUS cost for every company that prints '(509)': the gross
  margins of a ride-hailing company, three Chinese platforms and others were over 100%); an IFRS element wins over a stray US
  GAAP tag of the same line in an IFRS annual report; the 6-K balance sheet read across a statement cut in two tables, with
  the section heading in its header, figures a column off a 'Notes' header, totals without 'Total', and 'Financial
  liabilities' as borrowings where the document's own note says they are; the statements' cash = cash and CURRENT
  investments (no non-current investments, prepayments or 'other financial assets'); purchases or additions of intangible
  assets are capex beside PP&E for the foreign filers (as capitalised software is for a US filer; a US filer's capex is
  unchanged), which lowers the free cash flow of companies that capitalise development or buy licences; two share classes of different economic rights put in the listed class's
  equivalents (On: Class B earns a tenth); 'Operating result', 'Cash inflow from operating activities', 'Purchase of tangible
  assets', D&A from its cash-flow parts; a numerator tagged in thousands (statements.js epsAgrees); the history's share count
  from the filed weighted diluted shares where net income / EPS gives none (engine/fairvalue.js parseFundamentals; the SEC
  statements carry `diluted_shares`, TradingView's saves do not, so nothing changes for them); a change of presentation
  currency (Sigma Lithium, CAD to USD on 1 January 2025): CAD documents and the CAD annual figures tagged as USD are left out
  with the reason in `foreign.notes`, never converted or paired with USD; IFRS's one 'basic and diluted' EPS and weighted count
  (Petrobras 2015-2020, Vale 2015-2022), and a 20-F's weighted count tagged in thousands put back by its 6-K/As' net income /
  EPS (statements.js fixShareScale). Rule E for Petrobras and Vale: with EPS and share counts for 2015-2025 both now have enough consecutive years: Petrobras 20.86 (P/E on 10-year average earnings 20.03, normalised margin 24.93), Vale 17.15 (16.08, 20.69); both had none. No TradingView fill was added.
  EPS: the site's EPS is DILUTED for every stock, also where diluted EPS only removes a derivative's fair-value gain: Grab's
  convertible notes make its diluted EPS 0.00 / (0.01) / 0.06 / (0.00) over its last four quarters against basic 0.04 /
  0.03 / 0.06 / 0.01 (its 6-Ks, note '** ... diluted earnings per share included the impact of the convertible notes
  conversion'), so its earnings models read a TTM EPS of about 0.05, not 0.14. That is the standard, not an error.
  Known limit of the cash rule: 'Other financial assets' are left out of cash whatever they hold (On's are credit-card receivables
  and deposits, its 20-F note 4.2; a chip foundry's include time deposits over three months, about 2% of its cash). The Shariah
  inputs of the foreign filers (foreign-shariah.js, read by the weekly refresh) change with the balance-sheet fixes at the next
  refresh: five of 72 move (Grab's and dLocal's 6-K debt, which their screen does not use; On and two others now with a balance sheet).
  FIFTH ROUND, 2026-12-06 (`scripts/sec/foreign-statements.js` header items 34-38, foreign.js inline POST-HOC notes, tests in
  `test/sec-foreign-round5.test.js` from the filings' quoted lines; DNN, TIMB, FUFU, BP and VIST added to the golden fixture, read by
  hand): 62 of the 106 on their SEC statements (58 before), the same folder out-6, built as build-fx1206 in the scratchpad. Joined:
  Denison (an investee's quarter to 28 February in a note made a second Q1 2026; two years in one quarterly table), TIM (its
  balance sheet's equity line 'Profit for the period 597,622' was read as Q1 2025 net income, 797,622; month-only year-to-date
  columns beside '3Q25'; its parent company's own statements printed before the consolidated ones since 2026: revenue 7,007,333
  for the group's 7,069,367), BitFuFu (EPS lines 'Ordinary shares – diluted ($)' read as share counts; one line for net income and
  comprehensive income) and BP ('Third quarter 2026' / 'Nine months 2026' headers; EPS 'Per ordinary share (cents)'). Also: a weighted
  count in a table whose only EPS line is diluted is the diluted count (Vista now has its quarters' counts), a text layer's dot
  leaders and note numbers (Klarna's statements now read; its Q4 2025 EPS is still missing: that release is an image), 'ATTRIBUTABLE
  FINANCIAL' blocks are not revenue (Pan American). Side effect: Pan American's Q4 2022 (the oldest of its 16 quarters) lost its
  EPS: its Q4 2023 release's newly read results block now gives that document's revenue first, so the statement table below it
  no longer fills the old quarter (verifyExtra). The 44 still off, by cause: 12 with no quarter or half year read from their 6-Ks
  since 20 May (most file annual and half-year reports only; AngloGold and Vizsla print quarters in a form not read); 9 half-year
  reporters with a gap (two of them a split between the halves); 13 quarterly with a quarter's EPS empty (a numerator the 6-K does
  not print: Honda, GFL, GDS, VNET, NexGen; counts not consistent: ZenaTech, Equinox, Almonty, Toyo; a renewables partnership's EPS
  per LP unit; Klarna's image release; GlobalFoundries' statements whose cells sit off their header; Wix's misread counts); 6
  quarterly with revenue or net income missing (Nokia's one-cell statements, SK hynix with no annual report yet, Lufax, three small
  ones); 3 refused because their quarters do not add up to the annual report (Bitdeer, Bullish, Suncor's segment tables); 1 currency
  FRED lacks (Kaspi, tenge).
  SIXTH ROUND, 2026-12-06 (`scripts/sec/foreign-statements.js` header items 39-44, foreign.js inline POST-HOC notes, tests in
  `test/sec-foreign-round6.test.js` from the filings' quoted lines, each failing on the code before; RIO, GFS, EQX, ALM and WIX
  added to the golden fixture, read by hand; `checkGolden` reads half years 'H1 2026'): 67 of the 106 on their SEC statements
  (62 before), the same folder out-6, built as build-fz1206b in the scratchpad. Joined: Rio Tinto (half years: '<td />' empty
  cells had moved its figures a column, EPS '406.3 c', no diluted count in the half's report: count = net income / EPS), GlobalFoundries
  ('<td colspan="3" />'), Equinox Gold (a 'Unit' column 'M$ / M'; profit lines of the continuing or discontinued operations alone
  are not the net income; its Q4 2025 re-presented 197.5 with the discontinued operations, the older reports' 82.3 continuing only),
  Almonty ('($ | 0.50 | )', the bracket and currency in a cell of their own) and Wix (durations not over their years; its share-count
  window 200 days after buying back a quarter of its shares). Also corrected on the site: dLocal's diluted counts (Q3 2026
  294,565,426, its statement's three-months column; 301.65M was the nine months'), GlobalFoundries' cash (current marketable
  securities only, no longer the non-current 957), Grab's debt kept at the statement's 2,033 (a table with the grand totals takes a
  date from an MD&A detail table, foreign-shariah.js), Nebius's Q4 2024 net income -133.2 (re-presented). A half year's cells are
  named by their own form (6-K, not 10-Q). The joiners' Aziz Value lost its DCF: their 6-K capex is not read in most quarters, so no
  12-month free cash flow (as for 47 of the 67): Wix -18.5%, Rio Tinto -16.4%, GlobalFoundries -9.5%; the gold miners +1% (Equinox in
  their medians). The 39 still off (33 after the seventh round, 2026-12-07, below): 12 with no quarter or half year read since 20 May (AngloGold's H1 6-K: its 'Six months / ended
  / June / 2026' header gives no duration, 'US Dollar millions', 'Revenue from product sales', an obligor-group table read as the
  group's: next round); 8 half-year reporters with a gap (two a split between the halves); 9 quarterly with a quarter's diluted EPS
  empty (a numerator the 6-K does not print or a diluted EPS that removes a fair-value gain: Honda, GFL, GDS, VNET, NexGen; a
  renewables partnership's EPS per LP unit; Klarna's image release; ZenaTech's and Toyo's inconsistent prints); 6 with revenue or net
  income missing (Nokia's one-cell statements, SK hynix with no annual report yet, Lufax, three small ones); 3 refused (Bitdeer, Bullish,
  Suncor); Kaspi (tenge).
  6-K CAPEX ROUND, 2026-12-06 (`scripts/sec/foreign-statements.js` header items 45-52, statements.js `countBounds`, tests in
  `test/sec-foreign-capex.test.js` from trimmed real filings, each failing on the code before; BIDU, AEM, AGI, CSIQ, NBIS, NXE, VNET,
  GDS and STNE added to the golden fixture and WIX, GFS and RIO given their cash-flow lines, read by hand): 70 of the 106 on their SEC
  statements (67 before; joined $NXE and $VNET by rule A, $GDS by 'available to ... ordinary shareholders'), own folder
  `<scratchpad>/secstmt/out-fcf` (a copy of out-6), built as build-fcf1206. The 6-K investing lines are read (PP&E under the miners',
  shippers' and makers' names, PP&E and intangibles in one line = PaymentsToAcquireProductiveAssets, capitalised software), so a
  12-month free cash flow now exists for Wix, GlobalFoundries, Rio Tinto (halves), Agnico Eagle, Alamos, Pan American, Vale, Petrobras,
  Vista, Nomad, Opera, Frontline, Canadian Solar, Nebius, Baidu (its company column, no longer 'Baidu excl. iQIYI') and more. A quarter
  worked out by subtraction is refused when its capex is not positive or the annual report's figure is another line than the 6-K's
  (Daqo's Q4 2025: 173.0 in the 20-F, 179.5 on the 6-K; its TTM free cash flow is empty with that reason). Rule A (owner informed):
  a printed diluted EPS stands when printed alike twice and a fair-value gain or preferred dividends explain its gap. Rule B: Q1 = H1 -
  Q2 before the first annual report (SK hynix gains Q1 2026 but stays off: no Q4 2025 EPS). StoneCo: 'Numerator of diluted EPS'
  372,981 was read as an EPS, and its Q1 2025 notes head Q1 2025/2024 figures '2024 | 2023' (Q1 2023's net income is 226,639, its own
  statement's). ORBS (US filer): its 10-K of 2025-04-15 re-filed the 2023 count and EPS unadjusted for the 1-for-5 reverse split of
  2024, so Q4 2022/2023 counts worked out by subtraction were -5.8M and 10.0M: refused now (the filer's inconsistency; its FY 2023
  EPS -23.63 stays on the pre-split basis, as filed). Aziz Value moves: $AEM +13.0%, $WIX +11.4% (DCF back), $PAAS +5.4%, $NOMD +4.5%,
  $BP +3.8%, $OPRA +1.5%; $AGI -8.0% (its DCF now in, 23.62); $STNE -5.6% (intangibles in its capex); joiners $GDS -8.6%, $VNET +5.4%.
  Rio Tinto and GlobalFoundries get their DCF back (69.62 and 6.69) but their Aziz Value does not move: the heavy/cyclical profile
  gives DCF no weight, and GlobalFoundries' value is set by its widely spread methods. Still no capex: companies whose 6-K nets
  proceeds (JD, Tower), mixes in investments (ZIM), prints an FCF bridge with exclusions (Alibaba) or no investing lines (PDD, Qifu,
  Kanzhun, Sea, GDS's 'land use rights'); Equinox and Ero print their operating cash flow total unlabelled (not read).
  WHY $RIO AND $GFS FELL, 2026-12-06 (checked model by model, build-fy1206 against build-fcf1206; corrects the sentence above:
  neither is on the heavy/cyclical blend, and DCF was never the cause). $RIO is under sector rule M (metal miners): Aziz Value
  = the mean of P/E on 10-year average earnings, the 10-year average net margin on today's sales and P/S. Its latest figures
  agree with TradingView's (FY2025 EPS 6.084 vs 6.099, sales 57.6B vs 57.8B, P/S 68.81 vs 68.86), but its 20-Fs of 2018-2020
  tag EPS in US cents as USD/shares (2015 -47.5, 2016 255.3, 2017 486.919), which epsAgrees refused, so 2015-2017 had no EPS
  or share count and the two 10-year models stood on 8 years (2018-2025) and 45 months: 84.51 -> 63.75 and 84.64 -> 66.46.
  A READER FAULT, fixed (statements.js "EPS in cents", POST-HOC; test/sec-eps-cents-1206.test.js): 77.10 and 77.65, Aziz Value
  66.34 -> 74.52 (TradingView's 79.34), the only Aziz Value the fix moves (build-rio1206, own folder out-rio). The gap left
  is real: Rio's SEC XBRL starts with its FY2017 20-F (comparatives from 2015), so the multiples of the older months average
  fewer years than TradingView's 2010-2014. $GFS is under rule S (semiconductors): Aziz Value = gross profit against its own
  history alone. Its twelve-month gross profit is the same in both (2,035M, 28.5% of 7,149M); TradingView's yearly gross profit
  was about 140M too low (2025 1,550 vs 1,690; 2024 1,513 vs 1,651; 2023 1,970 vs 2,101: the 20-F's ifrs-full:GrossProfit and
  the Q4 2025 release 'Gross profit $ 1,690 $ 1,651'), so its usual multiple fell 15.41 -> 14.13 (-8.3%), and the share
  count is the 6-K's '555,888,455 shares issued and outstanding as of September 30, 2026' instead of TradingView's 548.75M
  (-1.3%): 57.16 -> 51.74, the SEC figures right, no fault. Its DCF of 6.69 (not counted under rule S) is real on the
  site's definition: twelve-month CFO 1,662M less PP&E and intangibles 1,232M (Q3 2026 341 and 301, its 6-K) = 430M, as
  TradingView's; the company's own adjusted free cash flow adds back government grants (Q3 96M).
  Side notes: $SKHY's Q2 2026 net income (KRW 93.8T) above its sales (79.3T) is as filed: finance income 65.9T, of which a
  valuation gain on financial instruments of 53.2T and dividends of 10.0T (its 6-K of 2026-08-18, note 24), partly reversed
  in Q3 (-22.9T); not a reader fault. $RIO's quoted market value over its ADR close gave 1,711.5M shares against 1,638M
  weighted diluted in its 20-F: fixed in the round below.
  RIO'S SHARE COUNT AND TWO UNLABELLED OCF TOTALS, 2026-12-06 (POST-HOC; foreign-statements.js header items 53-54, quotes.js
  newerCount; tests test/foreign-count-dlc-1206.test.js and test/sec-foreign-ocf-unlabelled-1206.test.js, each failing on the code
  before; own folder `<scratchpad>/secstmt/out-rs`, export sdb-rs, built as build-rs1206). Cause: Rio Tinto is a dual-listed company
  (one ADR = one Rio Tinto plc share) and TradingView's market value prices the Rio Tinto Limited shares at their own ASX price:
  1,255.0M x $82.95 (the ADR on 13 Nov 2026, the price its ratios were computed at) + 371.8M x A$149.52 x 0.6775 (ASX close, FRED
  DEXUSAL) = $141.8B against its saved $141.97B; the Limited traded about 22% over the plc. Its saved count (1,254.8M) is the plc's
  alone. The group's count, from its own filings: 1,626.8M at 30 June 2026 (half-year 6-K of 29 Jul 2026, note (a): 'Rio Tinto plc
  had 1,255.0 million ordinary shares in issue and held by the public, and Rio Tinto Limited had 371.8 million', no cross holdings;
  XBRL NumberOfSharesOutstanding 1,255,000,000 and the Limited's 371,800,000), 1,627,112,587 at 31 Oct 2026 (6-K of 1 Dec 2026,
  'Total Voting Rights': 1,255,291,373 plc voting rights + 371,821,214 publicly held Limited shares), 1,627,226,528 on its 20-F cover
  at 31 Dec 2025; 2025 weighted basic 1,624.0M, diluted 1,638M. The site now reads the half-year note (a half-year filer's count was
  not read at all; a quote with no quarter is compared by its fiscal year): count 1,626.8M, market value $130.6B at $80.27, Aziz
  Value $74.52 -> $75.87 (+1.8%: the margin-on-sales model 77.65 -> 81.69; its P/S model uses the filed history's counts and does
  not move). Same family checked on every foreign filer (filed count against the site's): no other dual-listed company among the foreign filers;
  a half-year two-class filer's count was 73.2M from its market value against 113,135,941 Class A + Class B at 30 June 2026 (now
  read, both classes added: Aziz Value -6.6%, its tangible-book panel now shown); an ADR whose market value counts its Class A
  ordinary shares at the ADS price (111.7M 'ADS' against 75.95M weighted, 47% high) prints no dated count in its 6-K, so it keeps
  TradingView's: open (ticker in the scratchpad, rioshares/). Not fixed here: $RIO's tangible-book panel used the 20-F
  cover's plc count alone (1,256.0M, so about 30% high on the live site); it is now withheld with its reason, and needs the cover
  reader (tangible.js coverOf) to add the Limited's 371,216,214 (tagged on rio:RioTintoLimitedMember) and a new aztang save.
  FIXED the same day (POST-HOC, tangible.js header and readCover/groupCover, test/site-tangible-cover-dlc-1206.test.js on a trimmed
  copy of its 20-F instance): when company facts' cover count fails the share check, the filing's own instance is read and a
  co-registrant's count on the legal-entity axis is added when the filing tags no balance sheet of its own for it (one group, one
  balance sheet: a dual listing; a utility's subsidiaries in a combined 10-K have their own and are not added); treasury and
  depositary-share members never. IFRS's class axis stays unread: on three 20-F covers it holds warrants, preferred units and
  preference shares beside the ordinary shares. $RIO by hand from the 20-F balance sheet: (62,203 - 2,949 goodwill - 5,227
  intangibles) / 1,627.226528M = $33.20 a share (P/TB 2.42 at $80.27; the plc count alone gave $43.01). aztang re-run on the
  whole list (own cover folder `<scratchpad>/tang-cover-1206`, read fresh) and saved: in the same filings only $RIO's count
  changed; 22 stocks moved to a 10-Q/10-K filed since the 1 Dec save (counts from those covers), 10 stocks added to the list
  since got their first row. Built as build-tb1206 (folder out-tb, export sdb-tang): only tangible-book panels, their two key
  numbers and the P/TB sort moved; npm test 1,235, page check 504 ok, Shariah "No difference", golden 30/30 and the foreign
  line in full, reader errors 0.
  The capex leftovers, each 6-K read: $EQX and $ERO print their operating cash flow total as an unlabelled row above the investing
  heading: now read (item 54); TTM free cash flow hand-checked: Equinox 390.150 + 236.842 + 203.449 + 278.278 - (267.080 + 184.842 +
  204.793 + 230.118) = $221.9M (Q4 2025 = its 40-F's 818,345 - the 9M 428,195), Ero 129.127 + 421.852 - (70.353 + 203.080) =
  $277.5M; Aziz Value $EQX -8.8% (its DCF 8.42 joins), $ERO unchanged (DCF not counted for a miner under rule M). Side effect:
  Pan American's older statements' unlabelled totals are read too, and its Q4 2025 operating cash flow follows its Q3 2026 report's
  re-presented 558 (was 554). Still no capex, by the filings themselves: $JD ('Capital expenditures, net of related sales proceeds',
  a free-cash-flow bridge line that also holds land use rights and asset acquisitions; condensed cash flows), $TSEM ('Investments in
  property and equipment, net'), $GDS ('Purchase of property and equipment and land use rights, net of proceeds from disposals'),
  $ZIM ('Acquisition and capitalized expenditures of tangible assets, intangible assets and interest in investees', the same line
  in its interim statements, exhibit 99.2), $BABA (its bridge line excludes office-campus land use rights and construction; the
  total capex is in prose only, intangibles not stated), $PDD, $QFIN, $BZ (cash flows as three totals only), $SE (totals only; its
  PP&E purchases in prose for nine months only).
  FOREIGN FILERS, SEVENTH ROUND, 2026-12-07 (POST-HOC; foreign-statements.js header items 55-60, tests in
  test/sec-foreign-round7.test.js from trimmed real filings, each failing on the code before; AU added to the golden fixture, read
  by hand; folders `<scratchpad>/secstmt/out-r7` (AU) and `out-r7b` (the rest), out-tb the before): 73 of the 106 on their SEC
  statements (70 before), reader errors 0, golden 34 companies in full. $AU: its columns 'Quarter / ended / Sep / 2026' and 'Six
  months / ended / June / 2026' are read (the month's last day; the duration in words wins), an 'Obligor Group' table (S-X 13-01) no
  longer read as the group's, 'Revenue from product sales', 'Dilutive weighted average number of ordinary shares', 'Capital
  expenditure on tangible and intangible assets'; by hand, revenue / net income to shareholders / EPS / OCF / capex in $M: Q3 2026
  2,619 / 787 / 1.54 / 1,380 / 497, Q2 3,104 / 1,002 / 1.96 / 1,432 / 487, Q1 3,236 / 1,281 / 2.51 / 1,709 / 428, Q4 2025 3,068 /
  855 / 1.68 / 1,622 / 454 (2025's revenue 9,893 and capex 1,449 are the sums of its quarters); no quarterly count is printed, so no
  dated count for the market value. $HMC (item 59): where a period of a company printing one EPS, basic and diluted, has no count,
  the count is net income to the parent / EPS when the EPS's rounding is within 0.5% (its quarterly reports print no count): Q3 2026
  EPS 16.91 yen = 132.75 - 115.84 as printed. $BEP: 'Basic and diluted loss per LP unit' is its EPS (Q1-Q3 2026 -0.40, -0.37,
  -0.52, summing to the printed nine months' -1.29). $BTQ: 'Net loss and comprehensive loss for the period' is read (Q1-Q3 2026),
  but it stays off: its 2025 annual report (40-F of 31 Mar 2026 and the 40-F/A of 30 Apr 2026) gives no figures in SEC's company
  facts (404 when fetched fresh), so no Q4 2025. Side effects, checked: dLocal's 'Three months ended 31 of December' read (Q4 2022
  added; Q2/Q3 2023 net income to owners 44,697 / 40,308, was the group profit), Frontline's 2022 Q4 and 2023 Q2 counts filled by
  item 59 (223.4M and 221.8M, within the 0.5% bound of its 222.6M). The ADR count left open in the RIO paragraph ($EH): its 20-F
  prints 150,242,174 ordinary shares at 31 Dec 2025 (111,215,614 Class A + 39,026,560 Class B = 75,121,087 ADS-equivalents at two
  shares an ADS; TradingView's 111.7M is the Class A issued count taken as ADSs); none of its 2026 6-Ks prints a count, and a 2025
  count is older than the quote's quarter (quotes.js newerCount), so it stays open with that reason. The 33 still off: 11 with no
  quarter or half year since 20 May (VZLA, ARQQ, BLRX, BSP, CLIK, CRML, DKI, HUBC, IPX, LNKS, RZLV); 8 half-year reporters with a
  gap (TMDE, ANL, SHMD: no two consecutive halves; AIXI, SMX: revenue; LAES: EPS; RAYA, UCAR: counts that differ between halves);
  SK hynix (no 2025 diluted EPS or count: its summary prints basic only), Toyo and ZenaTech (inconsistent prints), Klarna (image
  release, quarters' net income to common -275 against the year's -294): each a Q4 2025 EPS; GFL (2025 comparatives revised in 2026
  for an associate, the year printed on the old basis only, so Q4 2025 would mix bases); Lufax ('Total income' not read, quarters
  missing); Nokia (net income not read, its one-cell statements; not re-examined this round); Webull (BULL: revenue and net income
  of three quarters not read; not examined this round); ADUR (its year to 31 May 2026 has no figures in company facts; the MD&A
  summary has no unit); BTQ (above); 3 refused (Bitdeer, Bullish, Suncor); Kaspi (tenge).
  CAPEX, ONE RULE (POST-HOC 2026-12-06, scripts/sec/statements.js header, test/sec-capex-1206.test.js): purchases of intangible
  assets are capex for EVERY filer, beside PP&E and software, each line its own. Before, only the foreign reader counted them (and
  only the first of software and intangibles); a US filer's never: a CDN company's 'Capitalized internal-use software' tagged as
  intangible assets was left out against the owner's software rule. Evidence quoted in the header: the US GAAP taxonomy's
  PaymentsToAcquireProductiveAssets ('property, plant and equipment (capital expenditures), software, and other intangible
  assets'), IAS 7.16(a), ASML's and Zillow's own free-cash-flow definitions, Comcast's 'Cash paid for intangible assets' (software
  development). Not capex: a line the company's own label names a business acquisition ('Acquisitions, net of cash acquired', a
  chip-design software company's $16.7B), allowances bought to be surrendered ('Purchases of environmental allowances', a power
  producer's $1.19B), and anything at a company that holds crypto assets (a bitcoin treasury's $22.1B of 2024). 152 US filers'
  capex moved in some year, 58 of them in the latest year or four quarters; the largest TTM free-cash-flow moves: Verizon -20%
  (wireless licences; its own FCF leaves them out), Comcast -13%, Zillow -12%, Cloudflare -10%, Campbell's -8%, CrowdStrike -7%,
  SLB -6%, T-Mobile -5% (spectrum). Aziz Value moved for 51 stocks (scratchpad fxw/azcmp.txt), mostly under 2%; Cloudflare +69%,
  Globalstar +29%, BlackBerry +17% and Zillow +10% because their lower DCF or P/FCF fell under a third of their models' median and
  is left out (aziz.js's outlier guard), CrowdStrike -6%; BP +13%, BitFuFu, TIM and Denison by joining their SEC statements.
  The foreign filers not on it keep TradingView's saved statements, each with its reason in `<out>/foreign.json`:
  half-year reporters (their half years are in `<out>/foreign/<sym>.json` `fh`; shadow.js reads quarters only), and the
  ones whose tables could not be read reliably. Saudi stocks keep TradingView's too. Prices, market value, P/B, ROE, dividends, forecasts and the EV/EBITDA key number stay the
  quote's (TradingView's saved quote).
- What the page says: the models list names its source ("Statements: SEC filings (10-K and 10-Q), read through the SEC's
  XBRL on …. The latest: Form 10-Q for the quarter ended …, filed …" and the EBITDA definition) or "the data source
  (TradingView), as saved". A model or key number that has no value because its input is missing in the SEC data says
  the SEC's reason instead of the generic one ("In its SEC filings, diluted EPS for the quarter ended 31 Dec 2025 is left
  empty: Q4 diluted shares derived as … below the … shares outstanding"; aziz.js `secWhy`, snapshot.js `keyNumbers`,
  shadow.js `secInfo`); a model whose usual multiple has too little history says the empty fiscal year, or that its SEC
  statements give only N fiscal years (they start at its first annual report as a listed company); a stock read as
  having no sales because its revenue is missing says so in its note. A bank, broker or insurer has no free cash flow by
  rule and its models that do not apply keep that reason. Measured on the final run (secswitch6/lostwhy.json): every
  one of the 39 stocks that lost a value to the SEC data shows the SEC's reason, or a fact of the SEC numbers
  ("free cash flow is negative"), where the value was.
- The capex hand list (document `azsec/hand` in the stocks database, private: it names his stocks; a copy in the export):
  per company (by CIK) the company's own XBRL elements that ARE capital expenditure where no label rule can read them,
  each with the quote from the company's own filing that says so. First entry 2026-12-01: a satellite operator's payments
  under its service and procurement agreements (five elements over the years, quotes from its 10-Ks); its free cash flow
  now adds up as its own cash-flow statements do. Add an entry
  only with such a quote; no generic rule. Older years whose 10-Ks link their cash-flow statement in no calculation
  role take the same company's PP&E lines from company facts, from one 10-K each (load-statements.js `olderYears`).
- The way back: `compute.cjs --statements none` (every stock on TradingView's saved statements, as before the switch).
  Use it if the SEC cannot be read (403s, an outage) or the loader breaks; say so in the commit.
- The stocks page (pages/stocks.app.js, the owner's own page) is NOT switched: it still reads its own database
  (documents `cache/` and `q/`, saved from TradingView). The switch covers the site only. To switch the stocks page too:
  write the SEC series into those documents in the page's shape (shadow.js `secDocs` already makes exactly that shape;
  a script would set `cache/<sym>` and `q/<sym>` from `<out>/stocks` through ArtifactData, about 1,200 documents, with the
  TradingView ones kept under another name as the way back), teach the page not to overwrite them with a TradingView
  save, and show the SEC reasons on the page; the Shariah screen reads its own SEC inputs and is not affected. Not done:
  it changes his own tool and needs his yes.
- A foreign filer's share count today (POST-HOC 2026-12-06, the C1 outside check; `scripts/sec/foreign-statements.js`
  sharesNowOf/outstandingIn, `scripts/site/quotes.js` newerCount, test `test/foreign-count.test.js`): the market value
  used TradingView's saved count, a quarter behind a 6-K filer's (one read its count of the quarter before, 7% under the
  6-K's; market value and P/S as much too low). Now the count of all outstanding shares that the
  latest quarter's results exhibit prints with its date (sentence forms only, divided by the shares per ADS, within 25% of
  that quarter's weighted diluted count) is written as `sharesNow`, and compute.cjs lays it over the saved quote when it is
  dated on or after the quote's latest fiscal period (8 days' grace for 52/53-week quarters): share count and market value
  (at the quote's own ratio price). First run: 10 of the 62 foreign filers on the SEC statements print such a count; 4
  move over 1% (+7.8%, +2.5%, +1.5%, −1.0%), the rest by under 0.5%; the other 52 print none in a form read and keep
  TradingView's (`sharesNowWhy` in the file).
- Fiscal-year ends (POST-HOC 2026-12-06; `fiscalYearEnds()` and `annualReports()` in `scripts/sec/statements.js`, header
  note there; tests `test/sec-fiscal-year-end.test.js`, written failing first): a column is a fiscal year only if it ends
  (within 8 days, for 52/53-week years) on a fiscal-year end the company itself states: the period of report of each of
  its 10-K/20-F/40-F filings in the SEC filing index (recent list and older pages), else its annual XBRL; a 10-KT, or an
  annual report whose year-end day differs from the one before and has no 12-month statement figure, is a transition
  period, not a year; the year before a year-end change (from the 12-month comparative columns) and a first year from
  inception stay. Before it, 12-month facts on another day of the year in 10-Ks became duplicate years. Measured on all
  US stocks of out-6: 11 lose such columns (all removals; no kept year's figure, no quarter changes), each checked
  against its 10-K covers; three real two-basis cases stay (a 10-KT pair and two reverse acquisitions' old and new
  years). One Aziz Value moved over 1% (+2.7%); Shariah verdicts unchanged.
- Share counts (POST-HOC 2026-12-02): a fiscal year's shares are the filed weighted diluted count (`diluted_shares`), a twelve months' the mean of its four quarters' filed counts (when within 2x of each other); net income / EPS only as the fallback (TradingView's saves, a year's count over 3x from every neighbouring year's, or a count shadow.js marks as not the filed EPS's denominator, e.g. one class's count of a two-class company); engine/fairvalue.js, test/filed-shares.test.js.


## Delisted, acquired and renamed companies (2026-12-01, plan D2)

The owner: «ايه بدلهم مدام تم الاستحواذ عليهم او احذفهم وتسوي مع اي سهم يصير كذا تكتب وش صارله او تم الاستحواذ عليه من
الشركه الثانيه». `scripts/site/delisted.js` (rules R1-R9 in its header, written before the first run; three POST-HOC
fixes after it, marked there) reads each US stock of his lists against SEC's company_tickers.json and its submissions
record: an 8-K with items 2.01 and 3.01 or 5.01 for a ticker gone from SEC's list is an acquisition (the acquirer and
what holders received read from the 8-K's text), a new ticker on the same company after a former name ended is a
rename (the merger's 8-K read for the other company and the terms), a Form 25 or 15 alone is a delisting. The successor
(the acquirer's ticker when holders got its shares, or the new ticker) takes the stock's place in lists/us; the old
symbol stays in the document azdelist/rows (private; a new export must include it). `compute.cjs` carries it: a stock
still on the lists with an event gets `delist`, one already swapped out goes to `gone`; `snapshot.js` gives the first no
Aziz Value and no signals with the reason as its note, and the second a row in `gone` with its explanation only; the
stock's page opens on the line saying what happened, a link to the filing and to the successor, and the card alone. Runs:
weekly (progress/SHARIAH-REFRESH.md step 2b) and before compute in each earnings watch that rebuilds the site
(progress/EARNINGS-WATCH.md step 11). First run (703 US stocks): $ROKU acquired by Fox Corporation (8-K of 6 Nov 2026)
-> $FOXA, $INDV merged with Supernus Pharmaceuticals and renamed (8-K of 2 Nov 2026) -> $SUPN; no other symbol of the
list is missing from SEC's ticker list.

POST-HOC 2026-12-01, rules R10 and R11 (in the header), for two cases R1-R9 missed because both stocks are still on
SEC's ticker list: a MOVE between exchanges (R10: the ticker's exchange in SEC's submissions record differs from the
list's prefix; between AMEX and NYSE only with an item-3.01 8-K that names the new exchange, since SEC writes NYSE
American as "NYSE" for 14 AMEX symbols that never moved) swaps the prefix in lists/us and is kept in azdelist/rows
`moves` under the old symbol (date, the 8-K, from, to, `line`); it is not a delisting, the stock keeps its value and
signals. A stock now OVER THE COUNTER (R11) gets a row of kind `otc` in azdelist/rows `rows`, the delisted treatment
(no Aziz Value, no signals, its line on its page) and stays in the list; its line gives the reason read from the
item-3.01 8-K. First run: $GM moved from the NYSE to Nasdaq on 17 Nov 2026 (8-K of 27 Oct 2026, accession
0001193125-26-432602; Form 25 of 16 Nov 2026) -> NASDAQ:GM; $DVLT suspended by Nasdaq on 17 Nov 2026 (bid price; 8-K of
13 Nov 2026, accession 0001104659-26-127230; the company is seeking a hearing), now over the counter; its quotes may
no longer come from TradingView's NASDAQ symbol. Done 2026-12-01: compute.cjs attaches each move to the stock under its
new symbol (`s.moved`, matched on `to`), snapshot.js carries it on the stock's row as `mv` (the line, the date and the
8-K's link), and the stock's page shows the line under the card with "Read the filing"; the stock keeps its value and
signals. POST-HOC (the first build showed NASDAQ:GM with no saved price and no value: every save of the stocks database
is still under NYSE:GM): until the new symbol has saves of its own, compute.cjs reads the old symbol's saves for it
(delisted.js `carryMoves`: cache, q, qsnap, fvlog, azdebt, aztang, azfwd, azlogo, meta/azlisted). $GM's Aziz Value came
out as before ($76.46, 9 models, 5 families, the same signals), its page reading "Moved its listing from the NYSE to
Nasdaq on 17 Nov 2026 (8-K of 27 Oct 2026). Read the filing." Its price stays the 16 Nov save until a quote under
NASDAQ:GM is saved (step 2b asks for the list's symbol, so the next daily quotes bring it).

## Newly listed companies: rule L (2026-12-01, plan D3)

The owner: a valuation for $SPCX and $ANT, which have no fiscal year on record, researched first and written down before
it is run. The research (Damodaran, McKinsey, the CFA curriculum, Kim and Ritter 1999, Purnanandam and Swaminathan 2004,
Liu, Nissim and Thomas 2002; the filings; the peer lists) is in the scratchpad `d3/RESULT.md`. The rule is the header of
`scripts/site/young.js`, committed (5741df4) before its first run on real data; one POST-HOC change after it, marked there.
- Who: a US stock whose SEC statements hold fewer than 2 fiscal years, counting the comparative year of its first 10-K
  (shadow.js `secInfo` carries `young`); or one with no SEC statements whose figures are in the hand file. After P and T,
  before B ... S. Inside it, a company on B, D, N or M's lists that loses money on its quarters takes that rule.
- Value: the plain mean of two legs against a frozen hand list of listed peers (5 at least, a reason each, per segment
  when the 10-Q reports segments): the last four quarters' sales x the peers' median EV/sales, and the latest quarter x 4
  x their median EV/forecast sales; plus cash, less borrowings and finance leases (the site's SEC statements; the
  prospectus's pro forma until the first 10-Q), over every share class with economic rights. Shown as "an early
  valuation", not ranked (`sus`), until a backtest supports it (prices for past IPOs are not available here). Shown, not
  counted: the sales the price needs at the peers' multiple.
- Data: the hand file is the artifact document `azsec/listed` (prospectus quarters with filing and page, segment sales,
  ANT's post-IPO cash, debt and shares, the peer lists with reasons, the disclosure line for ANT). Private: never
  committed. `sector.js` reads it from `<export>/azsec/listed.json` and writes the L rows with its own (azsector/rows);
  `aziz.js` values them; `snapshot.js` carries `ly`; the page draws the panel "An early valuation: listed recently".
  `sector.js` reads peers' borrowings from `<scratchpad>/secstmt/out-6/stocks` (the same folder as `--statements`;
  out-foreign2, then `secstmt/out/stocks` when that folder is missing).
- To add a company to L's valued list: read its prospectus figures and pick its peers by hand, with a reason each, into
  `azsec/listed` BEFORE its first run. Without a peer list it shows its reason and no value.
- First run, 2026-12-01 (prices of 1 Dec, 14:06 UTC, i.e. the 30 Nov close; peers' saved quotes of 27 Nov): $SPCX $18.86
  (trailing $14.30, forward $23.41; its price needs 12.7 times its last four quarters' sales); $ANT $39.59 (trailing
  $31.78, forward $47.39; 4.4 times). Four other companies in L have no peer list yet; five took B or D inside L.
  $ANT was added to lists/us for this (document lists/us, version 11), and the prices of $SPCX, $ANT, $FOXA and $SUPN
  were saved as azq/2026-12-01-01 (one TradingView call; price columns only).


## Other ways of valuing a stock: the switch beside the card (2026-12-01, plan D4)

The owner: «نخلي فيه تك مارك نغير للتحليل هذا … اقدر افعله واقدر اطفيه» (for the talk on sector methods he sent). On each
stock's page, above the card, a switch: "Aziz Value" (the default), "Sector analysts' view" and, where the backtest found
one, "Second option". It changes the card's value, its claim ("priced X% below/above"), the gauge's benchmark and gap, and
lists the view's methods under the card, each with its value or its reason and its inputs with their filings, and a
one-line result of the test for the stock's group. Ranks, lists, signals and the image card stay on Aziz Value (the page
says so beside the switch). The choice is the viewer's own, in localStorage (`azv.view`), read and written in try/catch.
- Rules: the header of `scripts/site/views.js`. The formulas are the backtest's own functions, imported from
  `scripts/backtest/valuation-bt.js` (talkKind, talkIn, talkValue, a2Values, ownEV, cfInstant, cfAnnual, factsFor) and
  `sector.js` (throughCycle, reserveValue); nothing of them is written a second time. Two additive changes there:
  `factsFor` is exported, and `cfInstant` also returns the tag and filing of the figure it read (for the page).
- The talk's methods by SIC (PROTOCOL-VALUATION-BACKTEST-ADDENDUM-1.md §3): banks 6021-6036 the mean of P/E and the
  justified price to tangible book (TBV × min(4, (ROTE − 2.5%) ÷ 6.5%)); property trusts 6798 P/FFO against its own
  history; oil and gas producers 1311 rule E's reserve value where the 10-K tags it, else P/E; utilities 4900-4999 the mean
  of P/E and the dividend level against its own history; technology the mean of P/E and EV/EBITDA, the DCF without
  earnings; consumer, materials, other energy and other financials P/E; everything else the mean of P/E and EV/EBITDA.
  Shown as "not available" with the reason: forward P/E (no history of forecasts; the consensus saved is the fiscal year
  in progress), AFFO (maintenance capex not tagged), oil at a conservative, consistent price (only the standardized
  measure is tagged), the drug pipeline (not priced by filings). Before profits (rules B, D, N, M): no value, with the
  rule's reason. Not offered for AI-infrastructure and crypto-treasury companies, or Saudi stocks (no SEC SIC), each
  with its reason; a delisted company has no switch.
- Second options (RESULTS-VALUATION-BACKTEST-ADDENDUM-2.md): semiconductors (SIC 3670-3679) `nm`, the 10-year average
  net margin on today's sales; instruments and medical (3800-3899, 8000-8099) `evgp`, EV ÷ gross profit against its own
  history. No other group has one.
- Data: `compute.cjs --statements <out>` attaches `s.vf` (views.js `viewFacts`) from the same SEC statements and, for
  banks and property trusts, the SEC company facts in `<out>/../cache` (the loader's own cache; the log says which folder
  it read, or that banks get no price to tangible book without it). `snapshot.js` puts `vw` in each stock's details.
- Checks: `test/site-views.test.js` (hand-worked values for each kind; the list rows are the same with and without the
  views) and `test/pages/azizvalue-check.cjs` (the switch at 1280 and 390px: default, each view's claim and gap, inputs,
  "not available", the test line, persistence across stocks and a reload, a missing value's reason, no sideways scroll).

## Gold and the sector rotation graph on the Market page (2026-12-01, plan A4, A5, B2)

The rotation graph (B2) was REMOVED on 2026-12-06 (the owner did not like it): the page, the snapshot's `rrg`, rrg.js, sectors.json,
its tests and the sector cards' rotation line. Gold stays.

- Gold (A4): `ytd.gold` in `scripts/site/data/market.json`, from TradingView TVC:GOLD daily closes (`market.js --gold`,
  step 2c). "This year so far" draws it with the S&P 500, the Nasdaq-100 and Bitcoin, in grey unless it moved most (the
  focus is the series that moved most); four tiles; its source in the source line. First fill: the TVC:GOLD answer
  saved on 2026-12-01 at 17:08 UTC; the 1 Dec bar was still forming and is left out (2025-12-31 to 2026-11-30, 230
  closes; 4,317.95 to 3,626.32, -16.0% this year).
- The sector rotation graph (B2): `scripts/site/rrg.js`, rules G1-G6 in its header, committed (f90d36f) before its first
  run on the funds. NOT StockCharts' RRG: the JdK RS-Ratio and RS-Momentum are RRG Research's and unpublished. Ours:
  RS = 100 x fund / SPY (weekly closes); RS-Ratio = 100 x RS / its 26-week mean; RS-Momentum = 100 x RS-Ratio / its value
  8 weeks earlier; a 6-week tail; quadrants leading (both >= 100), weakening, lagging, improving. Windows from the
  open-source rotation_observatory (github.com/semidebahar/rotation_observatory, observatory.py: WINDOW 26, MOM_WINDOW 8,
  TRAIL 6, its momentum 100 + the 8-week difference) and weekly bars against SPY as in RRG-Lite
  (github.com/BennyThadikaran/RRG-Lite). StockCharts' own pages (chartschool, help, articles) could not be reached from
  this session's network, so nothing is quoted from them. The page states the formula, the windows, the sources and that
  it is our computation; the title names the leading sectors (G5); the leaders take the accent; three tiles; a table of
  all 11 under the graph. Data: `scripts/site/data/sectors.json` (A5, public), refreshed weekly (step 2d); the snapshot's
  `rrg`. First reading, the week of 23 Nov 2026: 9 of 11 lead (Health Care the longest, 16 weeks); Technology lags (RS-Ratio
  91.1, 7 weeks); Industrials improving. Prices are split-adjusted only, not for dividends (the page says so).
- Checks: `test/site-market.test.js` (hand-worked numbers for both), `test/site-delisted.test.js` (the moved stock and
  `carryMoves`), `test/pages/azizvalue-check.cjs` (gold, the graph's title, tails, tiles, formula and table, the moved
  stock's line, at 1280 and 390px).


## Each stock's share of the S&P 500's move this year (2026-12-01, plan B3)

- `scripts/site/contrib.js`, rules C1-C7 in its header, committed (9dc80c2) before the first run on saved prices. The
  Market page's panel "Who made the S&P 500's move this year", under "This year so far".
- Members and their 31 Dec 2025 weights: SPY's NPORT-P for 2025-12-31 (accession 0001410368-26-020131, filed 26 Feb 2026),
  read once with `SEC_USER_AGENT=… node scripts/site/contrib.js fetch <scratchpad>/b3/cache data/us/bars/AMEX_SPY.json.gz
  <daily-quotes work dir>/ref.json` into `scripts/site/data/spx-members.json` (public: membership and weights, and SPY's
  daily closes; a bar dated today is never kept). 503 members; 12 (0.6% of the weight) are not matched to a ticker
  (bought or renamed since, so SEC's company list no longer names them): left out, not guessed.
- Prices: each member's saved December 2025 monthly close (px), checked against the N-PORT's own price that day, and its
  close in the newest US session of the daily quotes (azq; `compute.cjs` passes it on as `usClose` before folding it
  into the quotes). Members not on the site's lists have no saved price and are left out; the page says what share of the
  index's weight is covered and, under 90%, that it shows the covered part only.
- To keep it current: after each daily US quote run (step 2b), re-run the `fetch` line above with that run's `ref.json`
  (no SEC call once cached), so SPY has a close on the quotes' day; without it the panel says the sum cannot be checked.
- 2026-12-02, rules C8-C9 (POST-HOC, committed in f82eec7 before their first run): the members missing from the site's
  lists take their 31 Dec 2025 price from the N-PORT itself (value / shares) and their close from ONE TradingView round
  of the same session as the newest azq; the 12 holdings C2 left unmatched are matched by CUSIP to an SEC CIK checked in
  SEC's submissions (current or former name; Fox's two classes by SEC's 13F list), and those since delisted stay out
  with their Form 25 date. Steps, after `fetch` (which rewrites the members file, so they follow it every time):
  `SEC_USER_AGENT=… node scripts/site/contrib.js plan <scratchpad>/b3/cache <export>/azq/<session>-us.json <work dir>`
  (C9 into the members file; batch-NN.json, about 6 of 50, the first with AMEX:SPY and 5 azq stocks as session anchors),
  one `mcp-tv-get-symbol-data-batch` per batch with columns close, volume, price_52_week_high, price_52_week_low, each
  answer saved as resp-NN.json, then `node scripts/site/contrib.js tv <export>/azq/<session>-us.json <work dir>/resp-*.json`
  (refuses a round whose SPY or anchors differ from that session). The file keeps every member's close of the session,
  from the round or the daily quotes alike, so it does not tell which members are on the owner's list. When the site's
  newest US session moves on, the round no longer applies (C8) and the panel falls back to the covered part until the
  three steps are run again (6 calls).
- Check: `test/site-contrib.test.js` (synthetic, worked by hand), `test/pages/azizvalue-check.cjs` (the panel at 1280 and
  390px: title, covered-part line, accent bars, tiles, source line, table).
- First reading (31 Dec 2025 to 30 Nov 2026): 82.1% of the weight covered; at most 4 stocks made half of SPY's +7.5%.
- With C8-C9 (31 Dec 2025 to 1 Dec 2026): 98.3% of the index's weight priced (485 of 503 members;
  268 of them by C8); their contributions add to +8.45 points against SPY's +8.38% (681.92 to 739.05): a gap of 0.07
  points, inside the 2-point test. At most 5 stocks made half of the rise: Apple +2.01 points (24% of it), Micron +0.86,
  AMD +0.70, Amazon +0.53, Eli Lilly +0.41; the 10 largest gave 68%. Largest drags: Nvidia -1.24, Oracle -0.25, Netflix
  -0.24, Intuit -0.19, Alphabet C -0.14. Left out (counts only; which ones would tell the owner's list): 6 bought or
  delisted during 2026 (C9, 0.33% of the weight), 5 price check failed (1.08%), 3 split check failed (0.14%), 3 without a
  close that day (0.12%), 1 a split may lie between the saved prices (0.06%). C9 matched 6 of the 12: Equity Residential
  (now Vivmark Residential, VMRK), Franklin Resources (Franklin Templeton, BEN), Paramount Skydance (Skydance Corp, SKYD),
  US Bancorp (USB), Fox Corp class A (FOXA) and class B (FOX); out with their Form 25 date: AvalonBay, Coterra, Dayforce,
  Electronic Arts, Hologic, Warner Bros. Discovery.

## Dividend yield and the starting month of the two lines (2026-12-01, plan B4 and B7)

- B4: `scripts/site/dividend.js` (rules Y1-Y7 in its header, committed in d41381b before the first run). Each US stock on
  SEC statements: its monthly yield, the last 12 months of dividends a share (the four quarters ended by that month, else
  the fiscal year ended by then; `s.vf.dq` and `s.vf.years`, views.js viewFacts) over that month's close; a panel
  "Dividend yield against its own history" after the valuation panel only for 5+ fiscal years in a row of dividends; the
  price at its usual yield (the backtest's dividend level, models.js medianMultiple); the 13th checkbox "Dividend yield
  high for it" (today's yield beats 80% of the other months in its last 60 with a yield of 1% or more). Not backtested.
  Saudi stocks and foreign filers say why there is none. snapshot.js carries `dy` in the details (steady record only).
- B7: a "Start both lines from" menu on each growth panel (stocks and indexes). The template carries pace.js's `pace`
  word for word (test/site-pace-start.test.js), the snapshot each line's closes `c` and `cpi` from 2000 (upload.js passes
  `cpi`). The list's signals still read from the first month.
- Checks: test/site-dividend.test.js and test/site-pace-start.test.js (hand-worked), test/pages/azizvalue-check.cjs (the
  fixture stock NYSE:DIVZ; the panel, its tiles, source and signal; the menu on a stock and an index; 1280 and 390px).

## Announced buyback programmes (2026-12-02, plan B5)

- `scripts/sec/programmes.js` (rules P1-P7 in its header, committed in 54b9db8 before the first run on real filings; every
  change after it is listed there as POST-HOC with the filing shape that caused it, and has a test in
  `test/sec-programmes.test.js`). For each US 10-K/10-Q filer: its newest 10-Q or 10-K (P1); what remains of its
  authorisations from the issuer-purchases table, the "approximate dollar value that may yet be purchased" column, which is
  the authority (P2), else the sentence of that Item that states it (P3); a units check against the filing's own XBRL tag
  (P4); the latest authorised programme, its amount, date and expiry, from its 8-K press releases (exhibits EX-99*, found
  with the SEC's full-text search, efts.sec.gov, the last five years) and the 10-Q/10-K itself (P5, P6). Each figure keeps
  its accession, its link and the quoted line. Nothing from news (P7).
- `scripts/site/buybacks.js` `programmePanel` (P8): what remains as a share of the quote's market value (a count of shares
  at the quote's close); more than the whole market value is not shown. What was actually bought is the share-count panel
  above it (the last fiscal year against the one before). Not a signal and not backtested: no rule reads it.
- The page: the panel "Announced buyback programme" after "Its own shares", only for US 10-K/10-Q filers; the claim is
  computed (what remains and its share of market value; or the authorisation and why no remaining amount is read; or that
  no programme is stated, with the filing read); three tiles; a source line with both filings' links, accessions and
  quotes. `test/pages/azizvalue-check.cjs` checks it on the fixtures NYSE:DIVZ (full), NASDAQ:SECZ (nothing found),
  NASDAQ:CHPZ (a unit refused) and a stock not read (no panel), at 1280 and 390px.
- First reading (2026-12-02, 598 US filers): an authorised programme for 326, an amount remaining for 282 (253 from the
  table, 29 from the Item's text), 11 refused for their units, nothing stated for 225 (no repurchase item and no 8-K).
  Known limits: a programme authorised only in shares (a count, not dollars) has no dollar amount in P5; a programme whose
  only statement is undated in the 10-Q loses to an older dated 8-K; the share count of each fiscal year, not a trailing
  twelve months, stands for what was bought.

## The Sectors page (2026-12-02)

- The tab "Sectors" (`#sectors`), after "All stocks". Rules R1-R7 in the header of `scripts/site/sectors.js`, written
  before its first run on the list. Groups: the valuation backtest's 12 (the 10 SIC groups, OTHER, and PIPE for the
  companies rules B, D, N, M leave without a value), read from each company's SEC SIC; `sector.js` now writes every US
  stock's SIC beside the rows (`rows.json` `sic`), so every US stock is grouped. Saudi stocks have no SIC and are in no
  group; the page says so. Nothing is fetched: the stocks, the rotation graph (`rrg`) and the stocks page's sector P/E
  series (`pages/sector-pe.json`, TradingView sectors and industries, to Oct 2026) are what the snapshot already holds.
- Four sections, each titled from the data: the middle stock's price against Aziz Value per sector (a group needs 5
  ranked stocks); each sector's P/E against its own history (a group takes the TradingView industry, else sector, holding
  at least half of its stocks; 5 of 12 match); the sectors one by one (tap for the readings: its stocks, its P/E, its
  SPDR fund(s) in the rotation graph, its valuation rules linked to their one-line reasons, the analysts' view and its
  test line; then its stocks with logos, sorted as the main list); the rules, one line each (`#sectors-rule-<code>`).
- Data: `gp` on each stock row, `sectors` in the snapshot and in the `site/snapshot` document (about 12 KB).
- First reading (2 Dec 2026, prices of 1 Dec): Consumer is the cheapest sector against Aziz Value (middle stock 11%
  below); every matched sector's P/E is above the middle of its history, Software lowest (higher than in 60% of its
  months); 243 of the 704 US stocks are under a sector rule.
- Checks: `test/site-sectors.test.js` (hand-worked panel and titles, neutral branches), `test/pages/azizvalue-check.cjs`
  (titles, bars and accents, a tapped sector's rows and order, a rule's link, nothing unformatted, no sideways scroll, at
  1280 and 390px).

## A fresh run from an empty scratchpad (2026-12-02, plan C4)

A dry rebuild in a new folder and a clean worktree of 25f8b86, following only "First data, and every update": a fresh
export, a fresh SEC cache, no TradingView call, nothing written to the database, nothing sealed. All checks passed
(golden 30/30 and the foreign golden line, Shariah parity "No difference", npm test 1,069, the page check 370).
- With the export of step 2 as it then read, the run did not reproduce the site: `azchange` and `azlogo` were missing
  (step 2 now lists every collection compute.cjs reads). With them, and the live statements folder, the snapshot was
  identical to the live one, field for field.
- With its own fresh SEC statements, the snapshot differed from the live build (build-rev11, prices of 1 Dec) on 29
  stocks' rows or pages (21 Aziz Values), all explained: 7 newer filings read the same morning, 32 statement
  files (10 of them without a visible change) read from version-4 filing extracts where the working cache keeps older ones (step 3), the industry medians and
  sector page that move with them, and rule L's peers (sector.js's folder list, step 3). Four more files differ only in
  the company's name as SEC now spells it.
- Found and fixed in this book: the export list, FRED and fwdlog.js missing from the update, the run without TradingView,
  the foreign readers' silent "reader error", the hidden caches, the extract-cache versions, sector.js's folder list,
  the times from an empty cache, and the checks with their counts. The handoff's counts now point here.
- The statements folder's name changes with each foreign round (out-foreign3, 4, 5 in one day); every command of step 3,
  EARNINGS-WATCH.md step 11 and sector.js's list must change with it in the same commit.

## The owner's phone notes, C3 (2026-12-06)

- Filters: the list offers six signals (Interesting, Shariah, accumulation zones, dividend yield high for it, buying back,
  deep under its real peak); a stock's own page still reads all thirteen.
- "What is Aziz Value?" is a `<details>`, closed by default. "Families" became "approaches" in every page text.
- Rule V (POST-HOC, `scripts/site/every.js`, tests `test/site-every.test.js`): a value for every stock the rules leave
  without one. V1: a value over 3 times or under a third of the price is held back only when its share counts disagree
  (market value against net income ÷ EPS, over 25%) or no industry multiple confirms it; otherwise it is ranked. V2: rule
  S or E with no value of its own takes the general method. V3: B, D, N, M's developers and P with sales are valued on
  their sales models alone. V4: rule L with no peer list takes its industry's P/S (latest quarter × 4 when 12 months do
  not add up). V5: the rest keep their reason. Each step's sentence (`fb`) is under the card on the stock's page.
- Rule S's one-model reason (the line under the card, `#sfvNote`, with the backtest's figures) is now a highlighted box.
- Beside each stock in the list: add to or remove from favourites, delete (asks first; put back from under the list).
  The hosted site cannot reach the stocks page's artifact database (`lists/us`, `meta/favorites`: only the claude.ai
  runtime reaches it), so the owner's edits are ONE Firestore document, `site/edits` ({ ops: [{ s, fav?, del? }], at }),
  the only document the rules let his account write; the page lays it over the snapshot on every load. Not yet copied
  into `lists/us` / `meta/favorites`: nothing outside his browser can read `site/edits` (Firestore refuses everyone else).
- Index zones chart: two thin lines (accumulation in the accent, risk dashed grey), the index in ink, unnumbered entry
  dots, the last 25 years by default with "All years".
- Valuation chart: the dotted lines are gone; the dashed line is named; an extreme month on trough earnings is dated,
  not priced on today's figure (`zones.js` hiLo; the pre-registered test chose to keep the extremes: scratchpad
  notes/hilo/PLAN.md).
- Rule H f (`change.js`): a rename read by hand as a change of business, its month from the SEC former names; $RIOT from
  2017-10 (hand entry in `change/hand.json`; row saved to `azchange/rows` version 3). `change.js ... only=T1,T2` redoes
  only those stocks and keeps the other rows.

## The stock card, the Market cap list and the longer sector P/E history (2026-12-06, the owner's notes of 2026-12-05)

POST-HOC: built after the site's results existed. Rules K1-K6 in `scripts/site/card.js` and Y1-Y4 in `scripts/lib/sec-years.js`,
written before their first run on the list; tests `test/site-card.test.js`; browser checks in `test/pages/azizvalue-check.cjs`.
- The card at the top of every stock's page (`#hubPanel`): logo, ticker, name and exchange; its RANK BY MARKET VALUE among
  the stocks of its market that have one (K5); price and the day's change; the letter box; six key figures (market value,
  P/E, forward P/E, P/S, sales and EPS of the latest four quarters in a row with their growth on the four before, K4);
  tabs only for what the site holds: Earnings (the quarterly chart), Info, Risk (beta, debt to equity, 52-week range,
  cash runway), Analysts (the sector analysts' view of views.js and TradingView's saved 1-year target). No News tab: the
  site keeps no news source, and the card says so. No after-hours price: none is saved.
- The letter (K1): price against the ranked Aziz Value, d = price / Aziz Value - 1: A <= -30%, B -30% to -10%, C within
  10%, D +10% to +30%, F >= +30%; none without a ranked Aziz Value (the card gives the stock's note). A valuation
  reading, not a forecast (the page says why). First reading (prices of 2 Dec): A 283, B 172, C 120, D 106, F 147, none 147.
- The quarterly chart: revenue or EPS, 4Y / 10Y / Max (10Y over 16 quarters, Max over 40), bars placed by calendar
  quarter so a quarter the filings leave out is an empty slot; the latest quarter in the accent, the same quarter a year
  earlier dark grey as the benchmark; the claim is the latest quarter against a year earlier; three tiles. Actuals: every
  SEC quarter (compute.cjs now attaches `s.qall` from shadow.js applyStatements, cut by rule H like the rest), else
  TradingView's saved quarters, else rule L's quarterly sales from its own filings (each named). ESTIMATES: none. On
  6 Dec 2026 TradingView's connection refused every quarterly estimate column (2 calls: "cannot be offered"), so there
  is no "hide estimates" switch and no shaded future quarters; the chart says so (card.js EST_NOTE, the snapshot's `est`).
- The Market cap list (`#caps`, a tab): every company by market value, 25 at a time with "View more", logo, rank,
  ticker, name, value ($T/$B), US and Saudi. Market value (K2): TradingView's; else, for rule L, price times the shares
  its filing states. Saudi: TradingView's saved Saudi quotes carry no market value (271 of 271), so the Saudi list says
  so. Tried 6 Dec 2026 (1 call): the daily-quote batch refuses `market_cap_basic` and `total_shares_outstanding` for
  Tadawul ("cannot be offered within TradingView"), and FMP's share counts for .SR symbols need a higher plan; no source
  read that day gives the shares, so the Saudi tab keeps its explanation and the daily-quote columns are unchanged. $SPCX and $ANT are NOT private in the site's data: both listed on NASDAQ (12 Jun and 19 Nov 2026, their 424B4s);
  they are marked "Recently listed: private until it listed on ...", with the source of their value ($SPCX TradingView's,
  $ANT price × 13.37B shares from its prospectus and 8-K).
- The sector P/E history (the Sectors page) now reads `scripts/site/data/sector-pe.json` (public: aggregates and the same
  `top` names as pages/sector-pe.json), built by `node scripts/sector-pe.js --sec <scratchpad>/secstmt/out-6 --out
  scripts/site/data/sector-pe.json` (seconds; no network). The SEC's fiscal years before 2010 are put before
  TradingView's for a stock whose first TradingView year is 2010 and whose SEC 2010 EPS matches within 5% (Y2; 197 of
  818 stocks; of the 575 with TradingView from 2010, 327 have an SEC file, 262 hold 2010, 209 match). From May 2011 the
  series is the stocks page's exactly (checked: 8,742 group-months, 0 differences). Starts: one group May 2009 (fiscal
  2008), most May 2010 (fiscal 2009), the rest May 2011 or later; each card and P/E bar names its start and the reason.
  Not 2000: no structured statements reach before fiscal 2008 (the SEC's XBRL) or 2010 (TradingView's saves). pages/
  sector-pe.json and the stocks page are unchanged. Re-run it when out-N changes.
  Since 2026-12-06 (plan A7, rules Y5-Y6 in scripts/lib/sec-years.js) the command is `node scripts/sector-pe.js --sec
  <scratchpad>/secstmt/out-6 --deep <export>/azdeep --out scripts/site/data/sector-pe.json`: the azdeep documents' older
  years (TradingView's through Pine, A1 and A7) go before the first year held when that year's EPS matches within 5%, an
  unbroken run back. 149 of 818 stocks gain years; the series starts May 2007 (fiscal 2006). From May 2011 the series is
  unchanged (8,742 group-months, 0 differences). Sectors now from May 2007: Consumer Non-Durables, Consumer Services,
  Electronic Technology, Finance, Health Technology, Non-Energy Minerals, Producer Manufacturing, Retail Trade,
  Technology Services; Transportation May 2008; Process Industries May 2010 (was 2011); seven industries earlier too. The
  start reason names both sources. compute.cjs reads azdeep for `fullHist` (all 187 stocks with a document accepted on
  6 Dec): 144 valuation charts start earlier, 121 of them in 2007. The Aziz Value itself does not read these years: no
  stock's value moved; the zone bands and the zone signals of those stocks are now read on the longer history.
- Size: every SEC quarter of every stock (`qs`, 5 significant digits) brings the largest details document to 853 KB on
  6 Dec (upload.js refuses over 900 KB). If more stocks push a bucket over, drop `qs` quarters older than 10 years first.
- First build (6 Dec, 981 stocks, the merged reader fixes of 8999c34): npm test 1,136; azizvalue-check 424 ok (1280 and
  390px); Shariah parity "No difference"; golden 30/30, the foreign golden line in full, reader errors 0.
- Split basis (POST-HOC 2026-12-06, `scripts/site/quotes.js` header "split basis", `splitBasis`; tests
  `test/site-split-basis.test.js`): a saved TradingView quote can keep its share count and per-share figures on the
  basis before a split while its close is on the new one (a flash-memory maker's 8-for-1 of 19 Nov: 142.3M shares beside
  a post-split close, so its market value read $14.6B and its Aziz Value 21 times the price, unranked by V1). compute.cjs,
  after the SEC statements are read, puts every saved quote of a stock with a split of its SEC ledger dated after the
  quote's quarter end on today's basis when its share count times the split ratio is within 25% of the SEC's latest
  diluted count and nearer than the count itself (it prints "split basis: N saved quotes ..."; the names stay in the
  scratchpad). On 6 Dec only that stock; the other 8 ledger splits since September (3 forward, 5 reverse) were already on
  the new basis in TradingView's saves. The tangible-book panel's cover count (aztang) of a filing made before a ledger
  split is put on today's basis the same way (`tangible.js` sharesOnToday): the same stock's 10-Q cover of 26 Oct gave
  price to tangible book 1.11 for 8.88. Result: market value $116.6B, Aziz Value $376.20 (3.7 times the price); still
  not ranked, now by V1's other leg (no industry multiple confirms a value over 3 times the price), not by its shares.
  Rebuild of 6 Dec: only that stock's row and page changed; npm test 1,143; azizvalue-check 424 ok; Shariah parity "No
  difference"; golden 30/30, the foreign golden line in full, reader errors 0.

## Growth and the 2008-2009 recession beside the zones (2026-12-06, plan B8, the owner's #2 and #3)

Rules RC1-RC8 (the recession) and G1-G4 (the growth) are in the header of `scripts/site/recession.js`, written before its
first run on the list (one POST-HOC wording fix of RC2, marked there); test `test/site-recession.test.js` (a synthetic stock
worked by hand); browser check "the growth block and the 2008-2009 block" in `test/pages/azizvalue-check.cjs`.
- How it is built: `snapshot.js` adds `gw: growth(s)` and `rc: recession(s)` to each stock's details (after rule H's cut,
  like the zones). Both read `zones.js` fullHist (the SEC's fiscal years, with the older azdeep years of plan A1/A7 where
  fullHist accepts them), the saved month-end closes (`s.px`) and zones.js multipleHistory/listing; nothing new is
  fetched at build time. The page draws them in the valuation panel under the zones table (`drawB8`): text and numbers
  only, each with a claim computed from the data (five-c-charts skill loaded before the code), and the reason word for
  word when something cannot be read.
- Growth (G1-G4): sales, EPS and free cash flow a share, a rate a year over 5 and 10 fiscal years back from the last
  saved one, only when both ends are above zero (else the direction and the reason). The claim joins it to the zone:
  cheap and growing, cheap but shrinking ("a return to its usual multiple is not enough to count on"), and so on.
- Recession (RC1-RC8): the NBER's dates, Dec 2007 to Jun 2009, read on 6 Dec 2026 from FRED's USREC (nber.org cannot be
  reached from here; FRED's series is the NBER-based indicator). US stocks trading as themselves by Jan 2007, with a
  fiscal year ending in 2007 and every year to Jun 2010 saved, and every month-end close Jan 2007 to Jun 2009. Shown:
  EPS peak to low, price high to low, the P/E (or P/S) in the month of the price low. A recession buy price only when
  EPS fell 10% or more: today's 12-month EPS x (1 + that fall) x its own middle P/E (P/S on today's sales a share when
  the low year or today is a loss; none for a bank or insurer then).
- First build (6 Dec, on the statements chain with the 10-Q trailing-twelve-month fix of 8006223): a recession buy price
  for 72 stocks (8 favourites), 46 held up, 4 fell with no price, 859 "cannot be read" with the reason (counts by reason
  in AZIZVALUE-PLAN.md B8). Growth readable for 800. Details documents grow by about 30 KB (largest 838 KB of 900).
- Limits: the US stocks whose saved prices start in 2016 or 2020 (plan A8) and those whose older years were not kept by
  A1/A7 (R3) cannot be read; the SEC's structured data holds no fiscal year ending in 2007 for any of them (checked 6 Dec).
  A fiscal year as first filed beside a later restated one can sit in the same comparison (one favourite's 2008 EPS as
  filed against its 2009 EPS as restated for a change in revenue accounting): the verdict there held either way. One
  favourite's azdeep "2008" row is a trailing twelve months to March 2009 with no EPS (the C1 finding), so its 2008-2009
  record says "cannot be read" until its fiscal years are re-read from its 10-Ks.
  FIXED the same day (POST-HOC 2026-12-06): every stock of both azdeep documents re-derived from the saved Pine answers
  (no TradingView call) and the fixed statements; `scripts/deep/pine-build.mjs` rule R7 now takes an SEC year only by its
  period end, never by its label (test `test/deep-ttm.test.js` fails if a trailing-twelve-month column reaches the
  document). Two rows changed and are saved as a NEW document, `azdeep/2026-12-06-r2` (the old ones kept; it records each
  replaced row under `replaces`; compute.cjs and sector-pe.js merge azdeep documents by id, this one last): that favourite
  (its 2008 and 2009 now the fiscal years of its 10-Ks; its record now reads "held up") and one A7 stock whose 2009 was a 12-month column with a
  stray date (31 Dec against its March year end). The 9 other A7 stocks whose statements had trailing-twelve-month columns
  re-derive identically. The loader fault left open here (10-K 12-month facts dated on another day of the year, e.g. a
  June year end with December columns, let in as duplicate fiscal years) was FIXED the same day (POST-HOC 2026-12-06,
  section "Statements from the SEC", bullet "Fiscal-year ends"); that A7 stock's 2010 row then re-derived to its fiscal
  year ended March 2011 and is saved as a NEW document, `azdeep/2026-12-06-r3` (the only row of the A1/A7/r2 documents
  that changed; the site's numbers did not move with it). The retail sector's P/E from 2007 to 2010 moves with the restored years.
- Checks of that build: npm test (all pass), azizvalue-check 426 ok (1280 and 390px), Shariah parity "No difference",
  golden 30/30, the foreign golden line in full, reader errors 0; real-data screenshots of three favourites' panels.


## The stock file: five pages as a PDF, Arabic or English (2026-12-06, plan B10)

- What the owner sees: on every stock's page, under "Save the card as an image", "The stock file, five pages, as a PDF:"
  with two buttons, «عربي» and "English". A tap opens the browser's print dialog with the file laid out as five 16:9
  slides; "Save as PDF" (computer) or Share > Save to Files (phone) keeps it. Hidden on a delisted stock's page. Funds
  have no stock page (they live in the Funds tab), so there is no fund file.
- The pages: 1 cover (ticker and name, the claim: price against Aziz Value, the zone and the Shariah verdict verbatim;
  cards for price, Aziz Value, grade, zone and Shariah with the purification line; the A-F scale); 2 valuation (the
  P/E or P/S history with its zones and today's what-if prices, or the reason and the measures); 3 growth (5 and 10
  year rates, B8); 4 the 2008-2009 recession (B8, with the recession buy price when there is one); 5 Shariah and debt
  (activity, the two ratios against their limits, the purification box). A footer on each: source line and
  "Page i of 5". No numbered contents line (the owner did not follow it).
- Everything comes from what the stock's page already holds (the snapshot row and its details document); nothing is
  computed afresh. The Shariah verdict, its sentence and the purification are the stocks page's own: the amount is
  the `pur` row's value, and the ratio is the "% من سعر السهم" read from that row's own Arabic line. The big orange
  amount and ratio appear only on a compliant verdict («مختلط جائز»); «حلال (نقي)» says no purification is needed;
  «غير جائز» says purification does not make it permissible (the quarter's amount as a plain line, with Al Rajhi's
  sell rule); «ما ينحكم» stays «ما ينحكم» and any amount is "for reference". A page with no data says why in the
  site's words. English reasons with no Arabic wording yet (`AR_WHY` in the template) are shown in English in the
  Arabic file, marked «(بالإنجليزي كما في الموقع)».
- How: `printFile(lang)` in `site/azizvalue.template.html` writes the five `section.sfp` into `#sfile`, sets its `dir`,
  swaps the `@page` rule to 1280x720 with no margin, adds `html.sfile` (print shows only `#sfile`) and calls
  `window.print()`; `afterprint` puts the page back (the card's own print keeps its own `@page`). Arabic uses Playpen
  Sans Arabic (Google Fonts); Latin numbers and tickers inside Arabic sit in `<bdi dir="ltr">`. The charts follow the
  owner's five-c-charts rule (one orange accent, grey context, dashed benchmark, direct labels, claim titles computed
  from the data, three tiles, a source line).
- Limits: iPhone Safari ignores the `@page` size and fits the slides onto its paper size (still five pages, smaller).
  New reasons added to the site in English read in English in the Arabic file until `AR_WHY` gets their wording.
- Checks: `test/pages/azizvalue-check.cjs` prints the file of five fixture stocks (a full one, a Saudi one, one with no
  2008-2009 record, one not permissible, a foreign filer on a 6-K) in both languages at 1280 and 390 px: five pages of
  1280x720, the right direction, no text out of its page or cut by its box, nothing unformatted, price, Aziz Value,
  purification amount and ratio, recession buy price and what-if price equal to the stock's page, a real 5-page PDF
  from Chromium, the page put back after printing, no page error. A scratchpad harness did the same on the real
  snapshot for eight varied stocks and the pages were looked at.

## The Indicators tab (2026-12-06, plan E7)

Tab «المؤشرات» / Indicators (`#indicators`): Arabic first, its own English switch (remembered in the browser,
`azSigLang`), the nav label follows it. The six market signals of PROTOCOL-MARKET-SIGNALS.md: E1 the 10y-3m curve, E2
$BKX, E3 $BPINFO, E4 $SPX ROC(1), E5 SPY BandWidth, and Pring's Bottom Fisher. Each: a computed claim, the rule and
success test, today's reading, the chart, a tap-able result card, three tiles (record against its base rate), notes,
every signal in a table (failures included) and the summary (count, success rate, mean, median, worst, deepest drawdown,
base rate). A banner on top names any signal live at the last close. Charts follow five-c-charts in the site's colours;
the marks are addendum 3's, the same on every chart: orange rings on the major $SPX bottoms (a close 20% or more under
the record before it, lowest before the next record: 1982, 1987, 2002, 2009, 2020, 2022), each rule's dashed line with
its label, dots filled orange (success), orange ring (failure), black (pending), small grey (overlap). $BPINFO and Pring
have no full daily history (StockCharts: only their dips were read), so their main line is the market (XLK, $SPX) and a
strip under it shows the known values only; one line under each chart says so. Pring's section adds addendum 3's
12-month view, addendum 4's whole-period study (fixed numbers to 4 Dec 2026) and the three composites tracked live from
2026-12-07 (addenda 4-5), all worded as description written after the results were seen.

Data: `scripts/site/indicators.js` (records ported from the scratchpad's implementation A and checked equal to it);
FRED and TradingView closes in the public `scripts/site/data/indicators.json` (step 2f); StockCharts values (azbackfill,
azbpinfo, azpring) only through compute.cjs into the snapshot. The tab's data is the snapshot's `signals`, uploaded as
its own Firestore document `site/signals` (about 0.5 MB) and read the first time the tab opens; the preview inlines it.
The $SPX bar of 2001-09-11 (NYSE closed) is dropped (`CLOSED`). Tests: test/site-indicators.test.js and the tab's checks
in test/pages/azizvalue-check.cjs (Arabic and English, rings, lines, every signal listed, no sideways scroll at 390 px).

### On the Market page, with a hover and level lines (2026-12-07, the owner's note)

The owner: the Market page is the glance at the market, Pring is already there, so the indicators go there; the mouse
must give the exact date and move smoothly; the wide shaded zones said nothing, a thin exact line does. Done:
- No tab of their own. `#sigView` is now a block inside `#idxView`, after the Pring panel (Pring's daily line since 2017
  stays there; the indicators' Pring section is its signal record, and its note now points up the page). `drawIdx()`
  calls `sigTab.show()`, so `site/signals` is read the first time the Market page opens. An old `#indicators` link opens
  the Market page scrolled to the indicators; the banner's links stay on `#indexes` and scroll within it.
- The indicators' chart engine has a hover: a vertical line at the saved day nearest the pointer (weekly closes for
  $SPX, $BKX, the curve and XLK; daily for BBW and Pring's known values), that day's exact date and each panel's value
  on it, a dot on each panel's line. Found by halving the sorted days, drawn once per animation frame; a horizontal
  finger drag moves it on a phone (`touch-action: pan-y`), a vertical one still scrolls. E4's ROC panel reads the week's
  lowest and highest day.
- Each rule's level is one thin orange line (1.4 px), and the rule's own record is a line right under the chart
  (HTML, so Arabic and numbers read in order and no mark is covered; drawn inside the SVG they came out reordered and
  on top of the dots), from the summary the table already shows: E1 0, E2 120 (135 a thin dashed mark), E3 7, E4 −4% (+4% dashed), E5 2.40 (or a 250-day low), Pring
  −30. The shaded bands under them are gone. A display change only: no rule, window or count changed.
- Context grey `--ctx` one step darker (#A8A291 to #948E7C), still lighter than the benchmark grey: the growth charts'
  "40% under its real peak" line and every other grey line were too faint on the card.
