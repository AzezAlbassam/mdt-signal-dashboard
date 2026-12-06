# Market-signal indicators, addendum 2: Pring's Bottom Fisher at -30

**POST-HOC 2026-12-06: written after the owner's 20-year StockCharts screenshot of Pring's Bottom Fisher was seen, and
before any record of this rule was computed.** Plan Part E (`progress/AZIZVALUE-PLAN.md`). The Bottom Fisher is not in
`PROTOCOL-MARKET-SIGNALS.md` ("the protocol"); this file adds it as a separate indicator. It changes nothing in the
protocol or in addendum 1. Anything changed after this file's first run goes in a later addendum, marked POST-HOC, with
its reason, and this file's result is still reported next to it.

## 0. What has already been seen

- The owner's screenshot (daily, about 2008 to 2026): where the indicator dips under -30, not the exact days.
- The one-time Mac reading of StockCharts (collection `azbackfill`, documents `prbfish-<year>`): the closes of each run
  at or under -30 plus 3 trading days on each side. Its dates and values were listed once, to check the data (trading
  days, edges, duplicates), before this file was committed. No $SPX return, success, drawdown or base rate for any of
  these days was computed or looked at before this file was committed. No code to compute them existed.
- The main market falls of these years (2008, 2011, 2015-16, 2018, 2020, 2022) are public knowledge, so the history is
  not unseen in general. That is why the rule below has one fixed form and no grid, and why only its out-of-sample
  record can earn a label.

## 1. Data

- **!PRBFISH**: StockCharts only, read by pointing on the owner's Mac (SC3 daily). Known days: the runs at or under -30
  and 3 trading days before and after each. Every other NYSE trading day from the first data day (2008-06-09) is taken
  to close above -30 (the Mac was asked for every run; the page says so). A day present twice must have the same close,
  or the computation stops until explained. Never committed to the repository.
- **$SPX**: TradingView `SP:SPX` daily closes (the file already downloaded for the protocol). Trading days are $SPX's
  (the NYSE calendar).

## 2. The rule

- **Signal**: a close <= -30 when each of the 20 closes before it was > -30 (N = 20, the protocol's E2 entry rule, kept
  for consistency, not tuned). A day whose 20 earlier closes are not all in the history (before 2008-06-09) cannot
  signal.
- **Success**: $SPX's close 3 calendar months later is higher than its close on the signal day (the protocol's
  "N calendar months later", section 0).
- **Window** (overlap and pending): 3 calendar months. Overlap and pending rules: the protocol's section 0.
- **Also shown per signal, as description** (not part of success): the $SPX close; returns after 1 week (5 trading
  days), 1, 3, 6 and 12 calendar months; the protocol's drawdown (lowest close after the signal up to the 3-month
  close); and the **maximum drawdown before the rebound**: the lowest $SPX close after the signal day and before the
  first later close at or above the signal close (the rebound), % from the signal close, with the rebound's date and
  trading days to it. 0.00% if the next close is already at or above it. If no rebound happens within 12 calendar
  months, it is measured up to the 12-month close and marked "no rebound in 12 months"; if neither has happened at the
  last close, it is marked "so far".
- **Summary** (counted events; pending excluded from rates): events, successes, success rate, mean and median 3-month
  return, the worst 3-month return and the deepest drawdown before the rebound.
- **Base rate**: the same success test on every $SPX trading day of the same period (the protocol's section 8).

## 3. Split and labels

- **In-sample (IS)**: the first data day (2008-06-09) to 2016-12-31. **Out of sample (OOS)**: 2017-01-01 to the last
  close. Overlap applied separately in each period; IS embargo, base rates in each period, pending in OOS: exactly as
  addendum 1, section 1.
- There is one rule and no grid, so nothing is chosen; the rule is the one judged.
- **Labels**, as addendum 1: **better** = OOS has at least 5 decided events AND the OOS success rate is above the OOS
  base rate; **strong** (the only word the page may translate as an excellent record) = better AND the OOS rate is at
  least 10 points above the OOS base rate AND the one-sided exact binomial probability of at least that many OOS
  successes at the OOS base rate is at most 0.05 (events treated as independent; they are not quite). Otherwise:
  **none qualified**.
- Known before computing, from the dip list: the OOS period has only a few runs under -30, so it may have fewer than 5
  decided events, and then no label is possible. That is stated on the page; it is not a reason to move the split.

## 4. Computation and publication

Twice, by two programs that share no code (JavaScript, and Python run with `-I`); every date, count and number (rounded
to 4 decimals) must agree exactly. Results go to the owner first; StockCharts values never go into the repository (only
counts and rates). Nothing is published on the site without his approval.
