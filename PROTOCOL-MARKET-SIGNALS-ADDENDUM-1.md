# Market-signal indicators, addendum 1: a separate search for rule variants with a better record

**POST-HOC 2026-12-06: written after the first records under `PROTOCOL-MARKET-SIGNALS.md` ("the protocol") were seen,
and before any result of any variant below was computed.** Plan Part E (`progress/AZIZVALUE-PLAN.md`). The protocol is
unchanged and stays THE rule for every indicator; its record is always shown first. Nothing here replaces it. Where this
file says nothing, the protocol's rule applies. Anything changed after this file's first run goes in a later addendum,
marked POST-HOC, with its reason.

## 0. Why, and what has already been seen

The owner (2026-12-06): what matters most to him is indicators with an excellent track record. His original spec allows
better thresholds only as a separate option, never in place of the stated rule. This file is that separate option, built
so that a good record cannot be manufactured by fitting the same history it is then shown on.

Seen before this file was written (the protocol's rules only, over their full periods):

- E1 curve: 2 of 2 decided signals followed by a recession (1 pending); signal days 2001-01-22, 2007-05-30, 2024-12-13;
  the 1962-1981 `DGS10 − DTB3` history: 1 of 4. Base rate 19.5%.
- E2 $BKX 120-135: 1 of 3 (base rate 34.9%); the protocol's own in-sample zone (114.12-147.56): 4 of 6.
- E4 $SPX ROC(1) <= −4%: 7 of 12 decided from 1976 (base rate 77.5%); 6 of 10 in 1931-1975 (base rate 64.7%); the list of
  days with ROC(1) <= −4% since Dec 2016.
- E5 SPY BBW: 26 of 60 (base rate 61.3%).

So the protocol's rule is not unseen in any period below, and the out-of-sample periods are not unseen history in
general: the inversion runs, the large down days and the main market falls of these years are public knowledge. What is
unseen: no record of any other variant below was computed or looked at, on any period, before this file was committed.
No code to compute them existed.

## 1. Rules common to every indicator

- **Success test, windows, overlap rule, pending rule, returns and drawdown**: the protocol's, unchanged, so every record
  here is comparable with the protocol's.
- **Signals** are found over the whole history of the series (a rule's lookback may reach back across a split date;
  lookbacks use prices before the signal, never outcomes). A day whose lookback is not complete cannot signal.
- **Split**: each indicator (except E1) has an in-sample period (IS) and an out-of-sample period (OOS), dates below.
  - The overlap rule is applied separately inside each period: the first signal of a period is counted, and a signal
    of one period never makes a signal of the other an overlap.
  - **Embargo**: IS counts only events whose success window ends on or before the IS end date. An IS signal whose
    window runs past the IS end is listed as "embargoed" and counted nowhere. So no IS result uses an OOS price.
  - OOS counts events with signal day on or after the OOS start, up to the last close; pending as in the protocol.
- **Base rate**, shown next to every rate: the same success test applied to every trading day of the same period, with
  the same embargo in IS and the protocol's pending rule in OOS (the protocol's section 8).
- **Choice**: on IS only. Among the variants with at least M decided IS events (M per indicator below), the one with the
  highest IS success rate; ties go to more decided IS events, then to the earlier variant in the grid's listed order.
  If no variant has M decided IS events, none is chosen. The choice is made by the program from IS numbers before the
  OOS columns are printed, and it is not revisited after the OOS is seen.
- **Labels** (only the IS-chosen variant can earn one):
  - **better**: OOS has at least 5 decided events AND the OOS success rate is above the OOS base rate.
  - **strong** (the only word the page may translate as an excellent record): better AND the OOS rate is at least 10
    percentage points above the OOS base rate AND the one-sided exact binomial probability of at least that many OOS
    successes, at the OOS base rate, is at most 0.05. The binomial treats events as independent; they are not quite,
    and the page says so.
  - Otherwise the page says: **no variant qualified**.
- Every variant's OOS record is printed too, as description. Picking the variant with the best OOS record after seeing
  them would fit the OOS as well; that variant earns no label.
- **Reported per variant and period**: decided events, successes, success rate, pending, embargoed (IS), the base rate,
  the mean and worst return at the protocol's horizon (counted events with that return available) and the deepest
  drawdown. Plus each variant's record over the protocol's main period without a split, as description.
- **Computation**: twice, by two programs that share no code (JavaScript, and Python run with `-I`); every date, count
  and number (rounded to 4 decimals) must agree exactly. Data: the files already downloaded for the protocol; no new
  data. Not published on the site without the owner's approval.

## 2. E1: the 10-year minus 3-month curve

No split is possible: the main series (FRED `T10Y3M`, 1982+) has 3 signals under the protocol and any variant will have
a handful. **No variant can be called better; the grid is descriptive only**, on the main series and, separately, on
the 1962-1981 `DGS10 − DTB3` history (that curve failed the 0.40 check by 0.08; the protocol's section 3 period).

Grid (8 variants), R = 21, 42, 63, 126 closes:

| Variant | Signal |
|---|---|
| exit-R | the first close above 0 that ends a run of more than R closes below 0 (exit-63 is the protocol) |
| entry-R | the close on which a run reaches R + 1 closes below 0 (the curve still inverted) |

Runs as in the protocol (a close of exactly 0 neither starts nor ends a run). Success, "already in recession", pending
and the 24-month overlap window are the protocol's.

## 3. E2: the KBW Bank Index ($BKX)

Split: IS 1995-02-02 (first close) to 2010-12-31; OOS 2011-01-01 to the last close. M = 5.

A fixed level can fire only once the index has grown to it, so most level variants will have few or no IS events; that
is a property of the rule, stated on the page, not a reason to change the split. Grid (8 variants); the entry rule in
every variant is the protocol's: a close >= X after at least 20 consecutive closes < X.

| Variant | X |
|---|---|
| L100, L110, L120, L130, L140 | that level (L120 is the protocol) |
| S10, S15, S20 | (1 + p) x the 200-day simple average of $BKX closes ending that day, p = 10%, 15%, 20%; the day and its 20 earlier days need the average |

Success: $SPX falls 10% or more within 12 calendar months (the protocol's). Overlap window 12 months.

## 4. E3: $BPINFO with XLK (grid defined now, computed when the StockCharts history arrives)

Split: IS from the first $BPINFO close that has an XLK close (XLK starts 1998-12-22) to 2012-12-31; OOS 2013-01-01 to
the last close. M = 5.

Grid (10 variants), T = 5, 7, 8, 10, 15:

| Variant | Signal |
|---|---|
| down-T | a close <= T when the previous close was > T (down-7 is the protocol; down-8 is its stated alternative) |
| up-T | a close > T when the previous close was <= T (the first close back above T) |

Success: XLK's close 3 calendar months later is higher (the protocol's). Overlap window 3 months.

## 5. E4: $SPX one-day rate of change ROC(1)

Split: IS 1931-07-10 (first close) to 1990-12-31; OOS 1991-01-01 to the last close. The IS uses the history before his
chart (the protocol keeps 1931-1975 as a separate table; here it is the choosing period, so nothing in 1991+ is used to
choose). Also shown: each variant over the protocol's main period, 1976-01-02 on, without a split. M = 8.

Grid (12 variants) = T x Q x F:

- T: ROC(1) <= −3.00, −4.00 or −5.00 on the signal day;
- Q: none of the Q trading days before had ROC(1) <= T (the same T), Q = 20 or 60;
- F: none, or "up-trend": the signal close is above the 200-day simple average of closes ending that day.

The protocol is T −4, Q 60, F none. A day cannot signal until its Q days of ROC (and, with F, its 200 closes) exist.
Success: $SPX's close 12 calendar months later is higher (the protocol's). Overlap window 12 months.

## 6. E5: SPY Bollinger BandWidth (20, 2)

BBW as in the protocol (population standard deviation). Split: IS 1993-01-29 (first close) to 2009-12-31; OOS
2010-01-01 to the last close. M = 8.

Grid (12 variants) = condition x K:

- condition: low125, low250, low500 (BBW is the lowest of the 125, 250 or 500 trading days ending that day, equal
  counts; needs that many BBW values, else the condition is false); abs2.0, abs2.4 (BBW <= 2.0 or <= 2.4); protocol
  (low250 OR BBW <= 2.40);
- K = 1 or 3: the signal is the day the condition has held for exactly K consecutive days, the day before those K
  days not holding it (K = 1 with "protocol" is the protocol's rule).

Success: SPY moves 5% or more either way within 40 trading days (the protocol's). Overlap window 40 trading days.
Known before computing: a success in either direction tells the reader a move is coming, not its direction; the page
shows the direction that came first.

## 7. What the page may say

Each indicator: the protocol's record first. Then, labelled as a separate option written after the first records were
seen: the IS-chosen variant with its IS and OOS records and base rates, and its label (better / strong), or "no variant
qualified". The whole grid is available below it. The number of variants tried (8 + 8 + 10 + 12 + 12 = 50) is stated:
with that many tries, one good-looking record is expected by chance, which is why only the OOS record of the one variant
chosen on IS can earn a label.
