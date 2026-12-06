# AzizValue: work orders for the week of 2026-11-30

Written 2026-11-30 at the owner's request: he is short of allowance on the model that built the site, so another model
does this week's work from this file, and the first model reviews the whole site on Sunday 2026-12-06. Read this file,
then `progress/AZIZVALUE-PLAN.md` (the full list, with a "Done when" per step), `progress/AZIZVALUE-SITE.md` (how the
site is built and updated) and `progress/FIVE-C-CHARTS.md` (the chart rule and what he decided). Work the orders below
in order. Report to him in Saudi dialect, short, tickers as `$TICKER`.

## How to work here without breaking anything

1. A push that touches `site/**` or `scripts/site/**` DEPLOYS to https://azizvalue.web.app. Never commit half-done
   site work. Commit only after `npm test` and `NODE_PATH=$(npm root -g) node test/pages/azizvalue-check.cjs`
   (1280px and 390px) pass with the counts in AZIZVALUE-SITE.md "Checks" (1,069 and 370 on 2026-12-02, growing),
   you have looked at real-data screenshots, and the snapshot is sealed. After the
   push, wait for the "azizvalue" workflow to succeed and check the live page; Firestore must still answer 403 to a
   visitor who is not signed in.
2. Update steps: AZIZVALUE-SITE.md "First data, and every update", steps 2 to 4, are the reference (the full list of
   collections, the statements folder of the day, the foreign filers, programmes, sector.js, the checks); this summary
   is older and shorter. Export the stocks artifact database to a scratchpad folder (a subagent;
   the collections of that step 2), `node scripts/site/market.js`,
   `node scripts/site/debt.js …` when statements changed, the SEC statements (`node scripts/sec/load-statements.js
   <export> <out> <cache> <export>/azsec/hand.json`, then `validate.js`), `compute.cjs --statements <out>` (the DEFAULT
   since 2026-12-01; `--statements none` is the way back to TradingView's saved statements), `snapshot.js`, `fwdlog.js`,
   `compute.cjs --statements <out> --shariah-check` (must report no difference), `seal.js`, commit, push.
3. The repository is PUBLIC. His stock list and anything that names his stocks stay in the scratchpad, in private
   artifact documents and in the sealed snapshot. Public market series (FRED, index and sector-fund prices) may be
   committed. His email is never written anywhere; SEC_USER_AGENT is never printed and goes to sec.gov hosts only.
4. Charts: load his `five-c-charts` skill BEFORE any chart, tile row or message table, and use the look already in
   the template (eyebrow, claim title computed from the data, grey definition, one orange accent, three computed
   tiles, source line). No invented causes, numbers or recommendations. The hand-drawn tweet cards are exempt and keep
   their look. If the skill is not available, tell him before drawing.
5. Every rule is written in the code's header before its first run on the real list; a change after seeing results
   is marked POST-HOC with the reason. A value that cannot be shown shows its reason. No history before a company's
   own listing. Every figure from a source read that day and named; nothing from memory.
6. The Shariah results are never re-implemented: they come from the stocks page's own functions through
   `compute.cjs`. «ما ينحكم» stays «ما ينحكم».
7. Practical traps met so far: a shell heredoc containing JavaScript template text can be refused by the safety check;
   write the patch as a file with the Write tool and run it. TradingView's connection serves prices only (no
   statements, estimates, earnings or dividends) and has a small daily allowance: stop at the first refusal. FRED
   monthly closes need `fam=eop`. YouTube, web.archive.org and stooq.com cannot be reached; do not work around them.
   Large or multi-file builds went well when given to one subagent with a full brief (the rules above, the files, the
   acceptance checks, "do not commit") and reviewed afterwards: screenshots read, both checks re-run.

## Orders, in this order

**W1. DONE 2026-11-30. The share card (he asked: why "Its industry (2)", what does it mean?).** The card image lists each model family
with the number of models in brackets and the family's value. Make it readable without explanation: a small heading
such as "Value by family of models", rows like "Compared with its industry · 2 models", and no bare brackets. Same
wording wherever families are listed. Done when: a card for $ORCL reads clearly to someone who never saw the site.

**W2. DONE 2026-11-30. "What if it goes back?" on the valuation chart (his request).** A control on the valuation panel: choose a
target (the middle value, or the edge of each zone above or below today) and see the price that target means on today's
earnings or sales, and the gain or loss from today's price in per cent. Pure arithmetic on numbers the panel already
holds (`val.levels`, `val.median`, today's per-share figure); no forecast, no time horizon unless he gives one. Say on
the panel that it assumes today's earnings stay the same. Unit-test the arithmetic by hand; add a browser check.

**W3. PARTLY DONE 2026-11-30 (see the note at the end of this order). Correction indicators on the Market page, updated daily (his request, with his post
https://x.com/AzizzUnited/status/2124493752731361330).** First find out exactly which indicators that post used: read
the tweets database (artifact https://claude.ai/artifact/HxfJc8duiX3H6fcVbp6HNY, the document whose perf.url or links
hold that status id) and the card data in `scripts/cards/` (the "bottom-indicators" and "annotate-chart" cards cite
StockCharts readings). Then find a source for each that can be reached from here every day; if none can, tell him
which and ask where he reads it. Build them as Market panels in the site's look, each with its reading stated as the
title and its source and date. Do not draw an indicator from numbers typed by hand.
  2026-11-30: the post is tweets/2026-11-22-bottoms and used two StockCharts readings. (1) Nasdaq Record High
  Percent ($RHCOMPQ): rebuilt from TradingView's own daily counts INDEX:MAHQ and INDEX:MALQ (2 price calls), saved from
  2016 in the public `scripts/site/data/breadth.json` by `scripts/site/breadth.js`, drawn on the Market page with the
  owner's 20 line. The two vendors count differently (20 Nov 2026: StockCharts 2.88, TradingView 1.29); the page says
  so. To keep it daily: call mcp-tv-get-ohlcv for INDEX:MAHQ and INDEX:MALQ (1D, format columns, from a few days back),
  save both results, `node scripts/site/breadth.js <highs> <lows>`, then snapshot, seal, push. (2) Pring Bottom Fisher
  (!PRBFISH): NOT built. StockCharts' Chart School says it compares the Dow stocks whose short-term daily KST is in its
  "winter" phase with those in "spring"; the phase definitions are not published there, and rebuilding it needs daily
  bars of the 30 Dow stocks (30 TradingView calls a day). Put to the owner.
  2026-11-30, the owner: rebuild it only if a test shows it matches the real one; if the gap is large, drop it.
  First test (scratchpad pring/, files results.json, pring.py, digitize.py): 16 of the 30 Dow members had bars (NVDA
  fetched, 15 from bars already in data/harmonic and data/swing, ending in October); TradingView refused after 8 calls.
  Verdict NEAR, history only: Pring's seasons on the zero line and the signal line (spring minus winter, as a share of
  the stocks, smoothed 10 days) puts all five big lows of the screenshot (late 2018, Mar 2020, May and Oct 2022, Apr
  2025) in the same months, but its scale was fitted to the picture (x0.46) and the five exact numbers of 20 Nov 2026
  (-6.80, -6.05, EMA20 -0.95, MA50 -1.49, MA200 -1.23) could not be tested. Also: -6.80 is not a count or share of 30
  stocks on one day, so StockCharts smooths or rescales. To finish: daily bars from 2016-06 to today for all 30 members
  (29 get_ohlcv calls; FMP's chart endpoint is refused on the owner's plan), then the five-number test. MATCH needs
  about 1 point on all five and the same months for the lows; otherwise it is dropped.
  2026-12-01, second test (scratchpad pring/: membership.json, digitize2.py, pring2.py, results2.json): the owner's
  StockCharts screenshot of !PRBFISH Jan 2017 to 30 Nov 2026 digitized (checks: 30 Nov -11.48 vs -11.50, 20 Nov -6.89 vs
  -6.80); Dow membership since 2016 from S&P DJI press releases and two reports each; all 32 definitions on point-in-time
  members. Best (seasons, spring minus winter, 10-day mean): weekly correlation 0.95, the four big lows within 1-5
  points after a POST-HOC scale x0.49, but the months under -20 disagree in five months (March 2023: -15.2 against
  -23.0, which the two members without bars cannot close). VERDICT: NO MATCH under the rule set beforehand; DROPPED
  (the owner: «اذا الفرق كبير لا … ما نتفلسف»). The five-number test was not run (22 bar refreshes, about 3 days of the
  free TradingView allowance); it could not turn the lows result into a match.

**W4. Keep the site fresh.** Today the site changes only when someone runs the update steps. He expects it to keep
updating (Shariah weekly, market series and the W3 indicators daily). Propose to him ONE scheduled task that runs the
update steps (daily for market.js and prices that still work; after the weekly Shariah refresh for the verdicts) and
create it only on his yes; a daily task was refused once because he had not asked for it in so many words.

**W5. DONE 2026-12-01. Small faults already known.** (2026-11-30: the PDF blank sheet is gone with the PDF redesign below. 2026-12-01: key numbers wrap a long industry name and print a minus sign; under 24 months the growth panel gives the total change, not a yearly rate; rough.js removed.) The PDF of a stock with a debt panel has a blank sheet before it; on a phone the
Key numbers panel scrolls sideways on a long industry name; key numbers print a hyphen for negative percentages; a
stock listed under two years is still annualised ("fell 58.5% a year"): do not annualise under 24 months, say the
total change instead; rough.js is still loaded but unused (needs `scripts/site/build.js`).

**W6. Checks that need an answer, not a guess.** $ORCL's market value on the site ($379B) against the share count in
its filings (about 3.11 billion shares, about $323B at $103.88): find which is right and why; if the data source is
stale, say so on the page. The debt panel hides net debt when the filed total differs from the data source by over
10% (17 stocks): look at five of them by hand and report which side was right.

**W7. The rest of AZIZVALUE-PLAN.md Part B and A,** in the plan's order, skipping what is blocked: index zones with
their test on past years (B1), the sector rotation graph (B2; needs 12 TradingView price calls, A5), each stock's
share of the S&P 500's gain (B3), dividend-yield valuation (B4), announced buybacks from SEC 8-Ks (B5), a choice of
starting date for the two lines (B7), gold for "This year so far" (A4), the staged quote refresh (A6), deeper prices
(A8). A1, A7, B6, B8 waited for a statements source: since 2026-12-01 the site's statements are the SEC's
(AZIZVALUE-SITE.md "Statements from the SEC"), so they can be built on `<out>/stocks` now.

## Done outside the orders, 2026-11-30 (his requests)

- "Interesting: earnings up, price down" signal (`interesting()` in `scripts/site/signals.js`, rules in its header):
  last 4 quarters' EPS each positive and above a year earlier, latest quarter's sales up, price >=20% under its 52-week
  high and below 6 months ago; not read when a newer quarter was reported than the one saved. 59 stocks on the first run.
  Limit: quarters come from TradingView saves, which no longer refresh; a statements source (SEC) would keep it fresh.
- Stock PDF redesigned: cover with the wordmark and the stock's claim, running head (AzizValue, ticker, price date) and
  foot (site, sources, @AzizzUnited, page number) as @page margin boxes, one panel per sheet, quieter table text.

- Logos (2026-11-30, his request): TradingView's logo files, loaded by the browser from s3-symbol-logo.tradingview.com;
  which file belongs to which stock is the document azlogo/map in the stocks database (it names his stocks, so never in
  the repo), built by `NODE_USE_ENV_PROXY=1 node scripts/site/logos.js <computed.json>` (exact company-name match, 517
  of 701 quoted stocks). Re-run it when stocks are added and write the result to azlogo/map. Better: TradingView's own
  logo id per symbol, when its connection's allowance permits (it was spent on 2026-11-30).
- Colours (his request): page #ECE0C2, cards #F4EAD2 (a darker cream); the PDF prints on the card colour.

- SEC statements source (2026-11-30, his go-ahead «أبدا إلان»), BUILT AND MEASURED; SWITCHED ON 2026-12-01 for the site
  (AZIZVALUE-SITE.md "Statements from the SEC": US 10-K/10-Q filers on SEC filings, foreign filers and Saudi stocks on
  TradingView's saves; reasons shown where the SEC data has no value; capex hand list `azsec/hand`; the stocks page is not
  switched). The history: `scripts/sec/statements.js`,
  `load-statements.js <export> <out> [cache]`, `validate.js <out> <export> [golden]`, `fetch.js` (cached, 4/s, contact on
  stdin). Output (names his stocks) only in the scratchpad (secstmt/out). Golden: 15 companies' cash-flow lines read
  from the filings, 180/180 to the dollar. FCF = CFO − (PP&E + software + equipment for operating leases); banks none.
  Against TradingView within 1%: revenue 84.5%, net income 88.7%, EPS 78.5%, FCF 74.1% (causes in the EPS research,
  scratchpad epsdiff/). Open: extension-tag gaps (capex in 176 stocks, revenue 151, EPS 219) need each filing's own
  XBRL; our quarter labels (histFromBatch) are calendar, not fiscal. Next: the per-stock Aziz Value comparison for him.
  Capitalised software stays IN capex (the owner, 2026-12-01: «خذ المعلومه من مصدر موثوق وتاكد من اكثر من واحد»):
  the companies' own definitions in their 10-Ks subtract it: Snowflake FY2026 («purchases of property and equipment
  and capitalized software development costs»), FactSet FY2026 («PPE and capitalized internal-use software»),
  Broadridge FY2025 («Capital expenditures as well as Software purchases and capitalized internal use software»).
  It is a cash investment in a long-lived asset; leaving it out would favour companies that capitalise over those that
  expense the same work. TradingView is inconsistent (534 of 994 periods without it, 423 with it).

- Foreign filers (20-F/40-F/6-K; 105 of his US-listed stocks): `scripts/sec/foreign.js` reads the quarterly numbers
  from the HTML tables of their 6-K results exhibits (company's own figures; currency kept; FX would be FRED H.10
  quarterly averages). Prototype exact on TSM, ASML, PDD, CCJ, SPOT (quarters = 9M and = annual; EPS = NI / shares;
  net income = TradingView at its FX). Not yet general: ~half of 26 untuned companies complete; half-year reporters
  stay semiannual. Remaining work (~3-5 days): label pass over all 105, currency and ADS ratio from the 20-F, a reader
  for the 7 that tag quarterly XBRL, and the same checks per company. Evidence in the scratchpad secforeign/.

## Waiting for his answer (ask once, do not decide for him)

- (Answered: the SEC is the site's statements source since 2026-12-01.) Whether his own stocks page should switch too
  (what it takes: AZIZVALUE-SITE.md "Statements from the SEC").
- (Answered 2026-11-30, «وسع قائمة SEC ويكون مواكب اي شي نضيفه»: the weekly run now also loads the US stocks of his
  list outside data/fq into the stocks page's database, `secx`; progress/SHARIAH-REFRESH.md step 3b.)
- (Done 2026-12-06: the site panel, the file's page 5 and the stocks page's method note.) Add "not a fatwa" wording to the Shariah panel (the original plan asks for it; neither page has it).
- (Done 2026-12-01: the $288B tile "Leases signed, not yet begun" in studies.json.) Add Oracle's "leases not yet
  commenced" ($288B, from the text of its 10-Q) to its debt panel by hand.
- The paid TradingView add-on (500 calls a day) or the slow free allowance for A5 and A8.
- Al Rajhi Capital has not answered his email on the open Shariah questions (`progress/SHARIAH-PLAN.md` lists them).
  Until it does: keep the cautious reading the screen already applies, show those points as awaiting their answer,
  and offer him a second follow-up by another route (their customer service line or their X account, sent by him).

## Sunday 2026-12-06: the review

The first model reviews the whole site: every panel on ten stocks he picks (and on $NVDA, $ORCL, $RKLB, one Saudi
stock, one stock with no verdict), each number traced to its source, both checks and the Shariah parity check re-run,
the week's commits read one by one, and each order above marked done, partly done or not done with the evidence.
