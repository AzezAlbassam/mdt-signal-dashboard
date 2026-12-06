# Protocol: five market-signal indicators (AzizValue plan Part E)

Written 2026-12-06, before any data for these indicators was downloaded or any track record computed, and committed
before the first track record is run. It is never edited afterwards. Anything changed after a result is seen goes in
an addendum (`PROTOCOL-MARKET-SIGNALS-ADDENDUM-<n>.md`) marked POST-HOC with the reason, and the original rule's
result is still reported next to the changed one.

The owner's request (2026-12-06): five indicators from one YouTube channel, each with its full history, today's
reading, a daily update, the signal zone drawn on the chart and a complete track record: every past signal, failures
included. His five screenshots are the reference for each chart. The corrections already decided are in
`progress/AZIZVALUE-PLAN.md`, Part E; this file fixes them as rules.

## 0. Words used below

- **Close**: a series' value for one trading day, as the source gives it. A day the source has no value for (a FRED
  "." or a missing bar) does not exist for that series; it is not filled.
- **Trading day**: a day that has a close in the series being tested. "N trading days" counts that series' closes.
- **N calendar months later** from date d: the same day number N months on (clamped to that month's last day), then
  the first day on or after it that has a close. "Within N months" means the closes after d up to and including that
  day.
- **Signal day**: the day the rule fires (on its close). Everything after it is measured from that close.
- **Event**: a signal day that is counted. **Overlap rule** (correction 6): a signal day that falls inside the success
  window of the last counted event (section 7) is listed in the table as "overlap" and not counted; the next signal
  day after that window ends is a new event. The first event in the history is counted.
- **Pending**: an event whose success window has not ended at the last available close AND whose success has not
  already happened. Pending events are listed, excluded from the success rate, and counted separately. An event whose
  success already happened inside an unfinished window is a success.

## 1. Data sources

| Series | Source | Use |
|---|---|---|
| 10y−3m curve | FRED `T10Y3M` (daily, 1982+); FRED `DGS10` minus `DTB3` (1962+); FRED `DGS10` minus `DGS3MO` (1981+) | E1, E2 panel |
| Fed funds rate | FRED `FEDFUNDS` (monthly average, 1954+) | E2 panel (context only) |
| Recessions | FRED `USREC` (NBER-based monthly indicator, current vintage) | E1 success |
| S&P 500 | TradingView `SP:SPX` daily bars; FRED `SP500` (about the last 10 years) as second source | E1, E2, E4 |
| SPY | TradingView `AMEX:SPY` daily bars | E5 |
| XLK | TradingView `AMEX:XLK` daily bars | E3 |
| KBW Bank Index | TradingView, the symbol its search gives for the KBW Nasdaq Bank Index (named in the results) | E2 |
| $BPINFO | StockCharts only, through the owner (his history export, then the Mac reading) | E3 |

FRED files are fetched as CSV from fred.stlouisfed.org (public). TradingView prices are split-adjusted and not
dividend-adjusted; StockCharts adjusts ETF prices for dividends, so SPY/XLK levels may differ slightly from his
screenshots; ratios (BBW, ROC) are compared directly. A TradingView daily bar's date is its exchange (New York) date.
YouTube and StockCharts are never reached from the cloud. Nothing is typed from memory.

## 2. Validation against his printed numbers (before any record is shown)

Pass when |got − expected| <= the larger of 1% of |expected| and one unit of the last decimal he printed.

| Check | Expected (his screenshot) |
|---|---|
| Curve, 20 Feb 2026 close | 0.40 (O 0.36 H 0.42 L 0.33; FRED has closes only) |
| $SPX, 4 Apr 2025 close | 5074.08 |
| $SPX ROC(1), 4 Apr 2025 | −5.97% |
| $BKX, 4 Apr 2025 close | 104.27 |
| XLK, 4 Apr 2025 close | 182.37 (on the basis he saw: a later split is undone before comparing, and said so) |
| SPY BBW(20,2), lowest close between 10 and 21 Feb 2025 | 2.387 (his line reads 2.38727) |
| SPY BBW, "lowest since 2021" | the last earlier day with BBW at or below that value is in 2021 |
| $BPINFO, 4 Apr 2025 | 7.04 (after the StockCharts history arrives) |

The curve is computed three ways (section 1). The one that passes is used; if more than one passes, the one closest
to 0.40; if none passes, FRED `T10Y3M` is used, the check is marked FAIL and the owner is told. ROC(1) and BBW are
also computed with both standard deviations (BBW: population and sample) and the one that matches is named.
An indicator that fails its check is not published; its record is still computed and the reason goes to the owner.

## 3. E1: the 10-year minus 3-month curve (recession warning)

- **Inversion run**: consecutive closes below 0 (< 0). A close of exactly 0.00 neither starts nor ends a run. The run
  ends at the first close above 0 (> 0).
- **Signal**: the first close above 0 that ends a run of MORE THAN 63 closes below 0 (that is, at least 64 trading
  days below 0; 63 trading days is about 3 months). The trading-day count is used, not calendar months.
- **Success**: an NBER recession begins within 24 calendar months: the first month of a `USREC` = 1 spell (after a 0
  month) is the signal's own month or one of the 24 months after it. A signal that falls inside a recession already
  under way is a failure ("already in recession"), shown as such.
- **Window for overlap and drawdown**: 24 calendar months.
- Also shown per event: the lead in months from the signal to the recession's first month; the run's length.
- Known before calculation and stated on the page: the 1989 inversion may be under 64 days (then 1990 is not a signal
  under his rule); the 2020 recession followed the pandemic, not the curve.
- Periods: main record on the curve chosen in section 2 over its full FRED history. If the chosen curve starts in
  1982, the 1962-1981 history of `DGS10 − DTB3` is a separate table ("before the main series"), not added to the
  main summary.

## 4. E2: the KBW Bank Index ($BKX) red zone 120-135

- **Zone**: 120 to 135, as he stated it. Drawn as a band on the chart.
- **Signal ("enters")**: a close >= 120 after at least 20 consecutive closes < 120.
- **Success**: $SPX falls 10% or more within 12 calendar months: the lowest $SPX close after the signal day, within
  the window, is <= 0.90 x the $SPX close on the signal day.
- **Window**: 12 calendar months.
- Also shown: $BKX's own lowest close in the window (% from the signal close).
- **The old peaks**: the highest $BKX close in each of: calendar 2007, calendar 2018, 1 Jan-31 Mar 2020, calendar
  2022, and 5 Apr 2024-4 Apr 2025 (the year to his screenshot). Each is reported with its date and whether it reached
  120.
- **In-sample alternative, labelled as such**: a zone from the lowest to the highest of those five peak closes, with
  the same entry rule and success test, reported in its own table with the warning that it was fitted on the same
  peaks it is tested on. It is never swapped in for his 120-135.
- Fed funds (`FEDFUNDS`) and the curve are drawn as context panels only; they are not part of the rule.
- Period: the full daily history TradingView gives for the index.

## 5. E3: the technology bullish percent index ($BPINFO) with XLK

- **Signal (THE rule)**: a close <= 7 when the previous close was > 7.
- **Alternative, reported separately with its own record**: the same with 8. Never swapped in.
- **Success**: XLK's close 3 calendar months later is higher than its close on the signal day.
- **Window**: 3 calendar months.
- Also: his eight dates since 2000 (as he marked them) and whether 30 Mar 2026 signalled, once the history is in.
- Not computed until the StockCharts history arrives; the page shows a placeholder until then.

## 6. E4: $SPX one-day rate of change ROC(1)

- ROC(1) = (close / previous close − 1) x 100.
- **Signal**: a day with ROC(1) <= −4.00 when none of the 60 trading days before it had ROC(1) <= −4.00. The first 60
  trading days of the history cannot signal.
- **Success**: $SPX's close 12 calendar months later is higher than its close on the signal day.
- **Window**: 12 calendar months. Also shown: the lowest close in the window and its date (% from the signal close).
- **The ±4% lines** are drawn at +4 and −4.
- **Volatility shading** (a display rule, not part of the signal, fixed here and not tuned to his boxes): a day is
  shaded when the population standard deviation of ROC(1) over the 63 trading days ending that day is >= 1.50.
  Shaded spans less than 21 trading days apart are joined; spans shorter than 5 trading days are dropped. How well the
  spans match his hand-drawn boxes (1982, 1987, 1997-2003, 2008-09, 2011, 2015, 2018, 2020, 2022) is reported, not
  forced.
- Periods: main record from 2 Jan 1976 (the start of his chart). Earlier daily history, if TradingView has it, is a
  separate table ("before his chart"), not added to the main summary.

## 7. E5: SPY Bollinger BandWidth (20, 2), daily

- Middle = 20-day simple average of the close; upper/lower = middle ± 2 standard deviations of the same 20 closes
  (the deviation that matches his 2.387 in section 2; population first). BBW = (upper − lower) / middle x 100.
- **Condition**: BBW is the lowest of the 250 trading days ending that day (equal counts) OR BBW <= 2.40. The 250-day
  part needs 250 BBW values.
- **Signal**: a day the condition holds when it did not hold the day before.
- **Success**: SPY moves 5% or more either way within 40 trading days: some close among the next 40 is >= 1.05 x or
  <= 0.95 x the signal close. The direction that came first is shown.
- **Window**: 40 trading days.
- Period: SPY's full daily history on TradingView.

## 8. What each record table shows

One row per signal day (overlaps included and marked):
date, the indicator's value that day, the price that day (E1/E2/E4: $SPX; E2 also $BKX; E3: XLK; E5: SPY), the
return after 1, 3, 6 and 12 calendar months (E1 also 24 months; E5 also 40 trading days), the maximum drawdown
(lowest close from the next day to the end of the success window, % from the signal close, and its date), and the
result: success / fail / pending / overlap.

Summary per indicator (counted events only; pending excluded from rates): number of events, successes, success rate,
mean and median return at the success horizon (E1: 24 months; E2: 12 months; E3: 3 months; E4: 12 months; E5: 40
trading days), and the worst case (the lowest return at that horizon and the deepest drawdown). The base rate is shown
next to it: the same success test applied to every trading day of the same period, so a 75% hit rate can be read
against how often the market does that anyway.

## 9. Today's reading and the live banner

- Today's reading: the last close of each series and its date.
- "Signal today": the rule fired on the last close. "Signal active": the last counted event is still pending.
- The banner names the three past counted events whose indicator value on their signal day is closest to today's
  (ties: the more recent), with their results.

## 10. Checks on the computation

- Every record is computed twice by two independent programs (one in JavaScript, one in Python run with `-I`) that
  share no code; their signal dates, results and numbers (rounded to 4 decimals) must agree exactly. A disagreement
  stops publication until explained.
- Every signal date is checked against a second source where one exists (E1: the other two curve definitions; E4:
  FRED `SP500` for its years). Where none exists the table says "single source".
- His screenshots are the visual reference; differences in vendor data (e.g. StockCharts' $UST3M against FRED's
  3-month yields) are reported, not hidden.
