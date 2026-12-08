# Daily quotes for every AzizValue stock (plan A6, 2026-12-01)

Every stock on the site gets its close, change, volume and 52-week range once a trading day: about 704 US stocks
(15 calls) and 271 Tadawul stocks (6 calls), plus one reference call per market. The owner's TradingView subscription
allows 500 calls a day, 50 a minute (https://www.tradingview.com/mcp/docs, read 2026-12-01). The rules are in the header
of `scripts/site/quotes.js`; the quotes land where `compute.cjs` reads them (`layQuotes`).

What is stored: one document per market and session in the stocks database
(https://claude.ai/artifact/TUkdHCEyfRfBorus6K5MDa), `azq/<session date>-us` or `azq/<session date>-sa`,
`{ at, date, market, rows: { "EXCHANGE:TICKER": { close, change, volume, ... } } }`. Two writes a day, about 40 KB (US)
and 50 KB (Tadawul). It names the owner's stocks: never in the repository.

## When

- US: after 16:15 New York, Monday to Friday sessions. 02:23 Riyadh (the daily market update) is after it all year.
- Tadawul: after 15:20 Riyadh, Sunday to Thursday sessions.
- A run before a market's close does not store today's price: it keeps the previous session's close (close minus
  `change_abs`), dated that session, with change and volume unknown. A run on a weekend or holiday gets the last session.
  A session already saved is not asked again (0 calls).

## Steps (for each market, `m` = `us` or `sa`; `W` = <scratchpad>/quotes-m, `E` = the export folder)

1. Export the collections `lists` and `azq` of the stocks database into `E` (ArtifactData `list`, `out_dir` E). For a
   full site rebuild the whole export of AZIZVALUE-SITE.md "First data, and every update" step 2 already holds them.
2. One `mcp-tv-get-ohlcv` call: symbol `AMEX:SPY` (us) or `TADAWUL:TASI` (sa), interval `1D`, `date_from` 10 days
   before today, format `columns`. Save the answer as `W/ref.json`.
3. `node scripts/site/quotes.js plan E m W`. It prints the session and the number of calls, or "already saved:
   nothing to call" (then stop for this market).
4. For each `W/batch-NN.json`, one `mcp-tv-get-symbol-data-batch` call with its `symbols` and `columns`; save the answer
   verbatim as `W/resp-NN.json`. At the first refusal (quota, 429), stop calling; the missing batches are reported.
5. `node scripts/site/quotes.js ingest W`. It prints the quotes stored and, by reason, every symbol not stored
   ("TradingView: Quote data not found", "no trade that session (volume 0)", "no answer saved", ...). Nothing is ever
   zero-filled: those stocks keep their older saved quote.
6. ArtifactData `set`, collection `azq`, doc_id `<session>-m`, `file_path` `W/azq/<session>-m.json` (a new document;
   if it exists, pin `if_version`). Copy the file into `E/azq/`.
7. Gold, once a day, not per market (plan A4): ONE `mcp-tv-get-ohlcv` call, symbol `TVC:GOLD`, interval `1D`, `date_from`
   the 20th of December of last year, format `columns`, after 22:00 UTC; save it as <scratchpad>/gold/gold.json and run
   `node scripts/site/market.js --gold <scratchpad>/gold/gold.json` (AZIZVALUE-SITE.md step 2c). Commit
   `scripts/site/data/market.json` with the site's update. Saturdays also the 12 sector-fund calls (step 2d there).
8. To show them on the site: `compute.cjs` and the rest of AZIZVALUE-SITE.md step 3, then seal and push (step 4).
9. Month bars (POST-HOC 2026-12-01), on the first run after a month's LAST session is saved (US: its last NYSE trading
   day, pring.js `tradingDays`; Tadawul: its last Sunday to Thursday): `compute.cjs` already adds that month's bar from
   the session's close to every stock whose `cache/<sym>.px` ends the month before (quotes.js `fillMonths`; it prints
   how many, and how many saved bars of that month differ by over 0.5%: those are kept and only reported). To write the
   bars into the database too, so the stocks page and later exports have them:
   a. ArtifactData `query` on `cache`, `where [["sym","in",[...]]]` (at most 30 symbols a query), `out_dir`
      <scratchpad>/pxfill/live, noting each document's version; the symbols are the keys of `added` in step b's report.
   b. `node scripts/site/quotes.js months E <scratchpad>/pxfill/wb <scratchpad>/pxfill/live/cache` writes one
      `{ px: { t, c } }` file per stock that gains a month (built on the fresh read, so older months another job
      prepended stay) and `report.json` (`added`, `differ`, `gap`).
   c. One ArtifactData `batch` of `update` writes per query (`collection` cache, the file as `file_path`, `if_version`
      the version from a). A refused pin means the document changed: read it again and redo b for it. Never in the
      A8 rounds' window (progress/A8-RESUME.md): they write `px` too.
   The current month is never written: until its last session, today's quote stands for it.
   First run 2026-12-01: November 2026 for 620 US stocks (617 written, 3 refreshed by the stocks page that day and
   already holding November). Checked first: the 30 Nov closes against TradingView's final November 1M bars (3 in the
   A8 answers, 3 in the page's 1 Dec refresh): 6 of 6 exact. 77 stocks hold a November bar saved while November was
   still forming (pages opened 3-14 Nov), 0.55% to 91% off the 30 Nov close: reported, not changed.
   POST-HOC 2026-12-01b: a month's bar saved before its last session (`pxAt` earlier than that session's close, or no
   `pxAt`) is now REPLACED by that session's close (`replaced` in the report; `months` writes those stocks too), unless
   the split guard holds it (`basis`: a close outside the saved quote's 52-week range; the page's next price call
   fetches the series again). Written the same day: 51 of the 77 plus one more under 0.5%; 25 had been refreshed by the
   page on 1 Dec (TradingView's final bar, equal to the close); 1 held by the split guard. The stocks page no longer
   saves the forming month as a bar (`loadPx`), so from December the forming bars stop; those saved before stay until
   their month's last session replaces them.

A quote of a newer `qsnap` save (the stocks page opened by the owner) wins over an older `azq` row; an `azq` row
newer than the stock's saved quote is laid over it, so the saved fundamentals stay and the ratios are moved to the new
close by the page's own `freshQuote`.

Not available (6 Dec 2026, one call tried): the batch answers no market value or share count for Tadawul
(`market_cap_basic`, `total_shares_outstanding`: "cannot be offered within TradingView"), so the columns stay prices only.
   POST-HOC 2026-12-08 (progress/REMAINING-PLAN.md step B1; written before any write of step B3): a saved bar of a
   closed month, June to November 2026, of a US stock that differs from TradingView's final 1M bar by more than 0.1% is
   replaced by that bar (same source, split-adjusted); the current month is never stored; a stock whose every shared
   month differs by one constant ratio is not patched month by month: the rule of progress/A8-RESUME.md applies (the
   ratio must equal a split or stock dividend in the company's own filing, then the whole series is replaced; anything
   else is skipped and listed). Saudi series: postponed with the Saudi market.
   Found the same day (step B2): 88 US series end in a December bar. All were written by the stocks page's own `loadPx`
   (millisecond `pxAt`, `pxTried`, `rebase`; none by the A8 rounds) in three bursts, 1 Dec 15:54, 2 Dec 10:54 and 6 Dec
   18:45 UTC, 26 to 31 stocks a minute: the page's refresh on opening. The fix that stops it was committed 1 Dec 21:46,
   so the writers were copies of the page loaded before it (a tab or a phone left open). Harmless meanwhile: the page
   and compute.cjs lay today's quote over the current month (`closesOf`), and step 9 replaces each such bar with the
   month's last close. Nothing written for them.

## First run, 2026-12-01 (16:40-16:50 UTC; 23 TradingView calls: 2 reference, 6 Tadawul, 15 US)

- Tadawul: session 2026-12-01 (closed), 271 of 271 stored as `azq/2026-12-01-sa`: the Saudi stocks' first prices.
- US: the session was open (11:40 New York), so the 30 Nov closes were kept: 701 of 704 stored as `azq/2026-11-30-us`
  (change and volume null). All 701 agree within 0.2% with the previous close implied by the stocks page's own save of
  15:53 UTC (close / (1 + change)), and the 4 saved by hand that morning match to the cent. 3 symbols: "Quote data not
  found" from TradingView (names in the scratchpad, not here). Those 701 do not show yet: the page's own save of 15:53
  UTC is newer than the 30 Nov close. The first after-close US run replaces them.
