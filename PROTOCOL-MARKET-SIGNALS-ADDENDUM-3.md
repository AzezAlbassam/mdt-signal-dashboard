# Market-signal indicators, addendum 3: Pring's 12-month view, the chart annotations, and one bad $SPX bar

**POST-HOC 2026-12-06: written AFTER the numbers in section 1 were computed and seen.** So section 1 is a description
of what happened, not a tested claim: nothing in it was fixed before the data was looked at, and no label from addendum
1 or 2 ("better", "strong") can come from it. Plan Part E, step E7 (`progress/AZIZVALUE-PLAN.md`). The protocol
(`PROTOCOL-MARKET-SIGNALS.md`) and addenda 1 and 2 are unchanged; their records are still shown first, and their results
stand: Pring at −30 under addendum 2 is **none qualified** (out of sample 2 of 3 against a 75.9% base rate, under 5
events). Anything changed after this file's first run goes in a later addendum, marked POST-HOC, with its reason.

## 0. Why

The owner (2026-12-06): Pring's Bottom Fisher, when it reaches its lows, has marked historical buy zones; it should not
be called weak. For the other indicators: test them and mark zones; the charts in the site's own design, specific: the
2022, 2020 and 2008 bottoms circled (orange), each indicator's support line drawn, and so on.

Addendum 2 judges Pring on $SPX three months later, where its three failures were small misses. The owner reads it on
a longer horizon. That view was computed once, on 2026-12-06, before this file was written (section 1). Section 2 fixes
how every chart of the Indicators page is annotated, the same way for every chart, so the marks cannot be placed by eye.

## 1. Pring at −30: what $SPX did 12 months later (descriptive)

- **Signal days**: addendum 2's rule (a close <= −30 when each of the 20 closes before it was > −30) over its full
  period, 2008-06-09 to the last close, every signal day listed, including the one addendum 2 counts as an overlap.
- **12 months later**: the protocol's "N calendar months later" (section 0). A signal day without that close yet is
  "pending" and left out of the figures below.
- Shown: each signal day's 12-month $SPX return; how many were higher; the mean, median and worst return. Also the same
  with a 12-month overlap window (a signal inside the 12 months of the last counted one is not counted), so that close
  signals of one fall are not counted twice.
- **Base rate**: every $SPX trading day from 2008-06-09 that has a close 12 months later: the share higher, the mean, the
  median and the worst 12-month return.
- **Seen on 2026-12-06** (closes to 2026-12-04, with the bar of section 3 removed): 14 signal days, all 14 higher 12
  months later; mean +20.65%, median +21.50%, worst +4.00% (2014-10-21). With a 12-month overlap window: 9 counted, all
  higher. Base rate: 4,402 days, 85.76% higher, mean +12.93%, median +13.90%, worst −32.95% (from 2008-06-16).
- **What the page may say**: these numbers, beside the base rate, called a description of the past ("وصف لما حدث، ليس
  اختباراً" / "a description of what happened, not a tested rule"). It may say that every signal since 2008 was followed by
  a higher $SPX a year later. It may not call the record strong or excellent, and it says that the 12-month view was
  chosen after the results were seen and that a typical day was also higher a year later 85.8% of the time.

## 2. Chart annotations, the same for every chart

**(a) Major bottoms.** From $SPX's daily closes (TradingView `SP:SPX`, the protocol's file, with the bar of section 3
removed), from its first close: a **record close** is a close above every earlier close of the series. Between one record
close and the next, the lowest close is a **major bottom** when it is at or below 0.80 times that record (a fall of 20%
or more from the prior high). Equal lows: the first. While no new record has come, a fall of 20% or more that is still
open is drawn as "lowest so far" (hollow, grey), not as a bottom. Bottoms are recomputed at every build, never typed.
Drawn on every chart whose period contains them as an orange circle, larger than a signal dot, open in the middle, on
the chart's main line at that date (the line's last point on or before it), with the year beside it. A computed list
on 2026-12-06 is given here only as a check of the rule, not as an input: 1932-06-01, 1942-04-28, 1949-06-13,
1957-10-22, 1962-06-26, 1966-10-07, 1970-05-26, 1974-10-03, 1982-08-12, 1987-12-04, 2002-10-09, 2009-03-09,
2020-03-23, 2022-10-12 (the series starts 1931-07-10, so its first "high" is not the 1929 peak).

**(b) Threshold and support lines**, a dashed line with its label (a band for a zone), the rule's own numbers:
curve 0 (E1); the $BKX zone 120–135 (E2, a band); $BPINFO 7 (E3); ROC(1) −4% and +4% (E4); BandWidth 2.40 (E5); Pring
−30 (addendum 2). No other line is drawn as a "support": none is fitted to the chart.

**(c) Signal dots**, the protocol's records: a counted success filled orange; a counted failure an orange ring; pending
filled black (ink); an overlap small and grey. Every signal is drawn, failures included; each opens its row.

**(d) Where the indicator's own daily history is not available** ($BPINFO and Pring: only the runs at or under their
levels were read from StockCharts, `azbackfill`, plus the exact daily readings saved from now on), the main panel is the
market line the success test uses (XLK for $BPINFO, $SPX for Pring) with the signal dots and the bottoms on it, and a
small panel under it shows only the indicator's known values, with its line from (b). One line under the chart says so.

**(e) Titles** are one sentence computed from the data at each build (the protocol's records and section 1), never
typed; a branch for "no signal" exists for each.

## 3. The $SPX bar dated 2001-09-11

The NYSE was closed from 11 to 14 September 2001. TradingView's `SP:SPX` file has a bar dated 2001-09-11 with open = high
= low = close = 1092.54 (the 10 September close was 1092.56). It is not a trading day: it is removed wherever $SPX
records are computed (it was already removed in the addendum 2 computation). SPY, XLK and $BKX have no such bar.

Effect on the protocol's records, computed before this file was written by both programs (JavaScript and Python, `-I`),
which agree exactly: E4's 2001-09-17 signal reads ROC(1) −4.9215% instead of −4.9197% (against 10 September's close);
its returns, drawdown and result (fail) are unchanged; E4's base rate is 77.4863% of 12,619 days instead of 77.4802% of
12,620; E2's base rate 34.9269% of 7,802 days instead of 34.9353% of 7,803. No signal date, count, success or other
number of E1-E5 changes.
