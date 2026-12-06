# Market-signal indicators, addendum 4: Pring's Bottom Fisher over the whole period, and a composite built on it

**POST-HOC 2026-12-06: written after the Pring Bottom Fisher records under addendum 2 were seen, and before any result
below was computed.** Plan Part E (`progress/AZIZVALUE-PLAN.md`). `PROTOCOL-MARKET-SIGNALS.md` ("the protocol"),
addendum 1 and addendum 2 are unchanged; addendum 2's rule and record stay first wherever Pring is shown. Where this
file says nothing, the protocol's words (section 0) apply. Anything changed after this file's first run goes in a later
addendum, marked POST-HOC, with its reason, and this file's result is still reported next to it.

## 0. Why, and what has already been seen

The owner (2026-12-06): a track record is measured over years, not one; were Pring's signals actually impactful over
the whole period; and could another indicator, combined with Pring, raise its accuracy into "our own indicator", built
on confluence.

Seen before this file was written:

- Addendum 2's full Pring record: the 14 signal days since 2008 (first close <= -30 after 20 closes above), their $SPX
  closes, returns after 1 week and 1, 3, 6 and 12 months, the 3-month drawdown and the drawdown before the rebound;
  every one of the 14 had $SPX higher 12 months later; 10 of 13 counted events higher 3 months later (IS 8/10, OOS 2/3).
- Addendum 3 (written the same day by another session, not yet merged when this was written): the 12-month view of the
  same 14 signals (all higher; mean +20.65%, median +21.50%, worst +4.00%; 9 counted with a 12-month overlap window,
  all higher; base rate 85.76% of 4,402 days) and its list of major bottoms (falls of 20% or more from a record close:
  since 2008, 2009-03-09, 2020-03-23, 2022-10-12).
- The $BPINFO record and grid (E3), the $SPX -4% day record (E4, with its list of days), the SPY BBW record (E5), the
  curve record (E1) and addendum 1's grids.
- The main market falls and lows of 2008-2026 are public knowledge and known to the writer in rough terms.

Not seen: no list of $SPX lows by the zigzag definition below (which also finds falls of 10% or more and falls that
start below a record close), no 2-, 3- or 5-year or to-today return of any signal, no random-date comparison, and no
record of any composite below, in any period. No VIX data had been downloaded. No code to
compute any of it existed.

Because the history is known in rough terms, the composite grid is small and fixed here, the choice is made on the
in-sample period only, and only its out-of-sample record can earn a label. **Known before computing: the out-of-sample
period (2017 on) has few Pring episodes (3 counted under addendum 2), and the 12-month success window below makes the
overlap rule merge close signals, so the out-of-sample record will very likely have fewer than 5 decided events. Then no
label is possible, and the honest verdict can at best be "promising, tracked live from today" (section 6).**

## 1. Data and words

- **Pring**: the backfill already used for addendum 2 (StockCharts, read on the owner's Mac; complete for days <= -30;
  any other NYSE day from 2008-06-09 is above -30). **Pring signal**: addendum 2's rule, unchanged.
- **$SPX**: TradingView `SP:SPX` daily closes already saved, without the bogus 2001-09-11 bar (NYSE closed). Trading days
  are $SPX's. **Last close**: the last $SPX close in the file ("today" below).
- **SPY**: TradingView `AMEX:SPY` daily closes already saved. **BBW**: the protocol's (20, 2, population SD).
- **VIX**: FRED `VIXCLS`, downloaded once after this file is committed. **Curve**: FRED `T10Y3M` already saved. For both,
  the value on an $SPX trading day is that day's FRED close, or if FRED has none that day, the latest earlier FRED close
  at most 5 calendar days old; otherwise the condition using it is false that day.
- **$BPINFO**: the backfill already used for E3 (complete for days <= 15; any day not in it is above 15).
- **N years later**: the protocol's "N calendar months later" with N x 12 months. **Return to today**: to the last close.
  All returns are price returns (no dividends), on both sides of every comparison.
- **First possible signal day (F)**: the 21st $SPX trading day from 2008-06-09 (the first day addendum 2's rule can fire).

## 2. Market lows (the yardstick for bottoms)

Addendum 3's major bottoms (falls from a record close) stay the chart annotation. For coverage here a zigzag is used,
because the owner asks about falls of 10% as well as 20%, and some falls start below a record close (2010, 2011).
Lows are found by a zigzag on $SPX closes, run once over the whole file (from 1931) with threshold X = 10% and, separately,
X = 20%:

- Start in an up-swing at the first close. In an up-swing, track the highest close (the candidate peak). When a close is
  <= (1 - X) x the candidate peak, that peak is confirmed and a down-swing starts from that close. In a down-swing, track
  the lowest close (the candidate low; ties keep the earlier day). When a close is >= (1 + X) x the candidate low, that
  low is confirmed and an up-swing starts from that close (ties for peaks also keep the earlier day).
- **An X% low** is a confirmed low. Its **fall** = low / the preceding confirmed peak - 1 (always <= -X). Its
  **confirmation day** is the close that confirmed it.
- A candidate low not yet confirmed at the last close is listed as "unconfirmed" and is not a low.
- Lows dated before F + 60 trading days are listed as "not coverable" (Pring could not yet have signalled 60 days ahead)
  and are left out of every coverage rate.

## 3. Pring over the whole period (description; no grid, no choice)

Period: F to the last close. Every signal day is used (14 known) (no overlap rule; close signals are not independent, and the
page says so).

- **Per signal**: date, $SPX close; return after 1, 2, 3 and 5 years and to today ("not yet" when the date is beyond the
  last close); the nearest 10% low within 60 trading days before or after the signal (nearest by trading days; ties go to
  the later low): its date, the fall from the signal close to that low (%; >= 0 when the low came first), the trading
  days from signal to low (negative = the low came first), and "before the low", "on the low day" or "after the low". If
  no 10% low lies within 60 trading days either side: the lowest close of the next 60 trading days (% and days) and "no
  10% low near".
- **Coverage of bottoms**, for X = 20% and X = 10% separately: each coverable X% low is a **hit** when a Pring signal day
  falls on it or within the 60 trading days before it, else a **miss** (a miss with a signal within 60 trading days after
  the low is marked "late"). Hits / coverable lows is reported, with both lists.
- **False alarms**, for X = 20% and X = 10% separately: signal days with no X% low on the signal day or in the 60 trading
  days after it. A signal whose 60-day window is not complete, or contains an unconfirmed candidate low, is "pending".
- **Impact against random dates** (Monte Carlo): for each horizon H in 1, 3, 5 years: the signals whose H-year close
  exists, k of them, and their average H-year return; the random universe is every trading day from F to the last day
  whose H-year close exists. For **to today**, the compared figure is the annualised return to the last close
  ((last / close)^(365.25 / calendar days) - 1), over all k signals, and the universe is every trading day from F to the
  last day at least 12 calendar months before the last close (shorter holds make annualised figures meaningless).
  - 10,000 draws per horizon; each draw takes k days from the universe independently (with replacement): index =
    floor(u x n), u from **mulberry32** (the standard 32-bit generator, code in the results file) seeded with 20261206,
    a fresh generator for each horizon in the order 1y, 3y, 5y, today, k consecutive numbers per draw.
  - Reported: the signals' average; the draws' 5th, 50th and 95th percentiles (nearest rank: sorted value at
    ceil(q x 10000) - 1, 0-based); and the **percentile of the signals' average** = 100 x (draws below it + half the draws
    equal to it) / 10,000. Read: 95 or more = better than 19 random sets in 20.
- **$1,000 on each signal**: $1,000 invested at the close of each of the k signal days, held to the last close (value
  and total). Against: $1,000 on each of k evenly spaced trading days of the to-today universe above (n days, day index
  floor((j + 0.5) x n / k), j = 0..k-1), held to the last close.

## 4. The composite: Pring plus one confluence filter (12 rules, fixed here)

**Base event**: a Pring signal day d. **AND form** (precision): the composite fires on d if the filter held on d or any
of the 10 trading days before d; otherwise on the first of the 10 trading days after d on which the filter holds;
otherwise not at all. (So both events lie within 10 trading days of each other, and the composite never uses a later
day than its own.) **OR form** (coverage): every Pring signal day, plus every signal day of a second event; a day
present in both counts once.

| # | Name | Form | Filter / second event (on $SPX trading day t, using data up to t) |
|---|---|---|---|
| 1 | A-DD10 | AND | $SPX close <= 0.90 x its highest close of the 252 trading days ending t |
| 2 | A-DD20 | AND | the same with 0.80 |
| 3 | A-MA200 | AND | $SPX close < its 200-day simple average (200 closes ending t) |
| 4 | A-ROC4 | AND | some day among the 20 ending t had $SPX ROC(1) <= -4.00% |
| 5 | A-VIX30 | AND | VIX >= 30 |
| 6 | A-BBW | AND | SPY BBW is the highest of the 125 BBW values ending t (equal counts) |
| 7 | A-CURVE | AND | T10Y3M > 0 (curve not inverted) |
| 8 | A-BP15 | AND | $BPINFO <= 15 |
| 9 | A-BP10 | AND | $BPINFO <= 10 |
| 10 | A-BP7 | AND | $BPINFO <= 7 |
| 11 | O-BP10 | OR | $BPINFO: a close <= 10 when each of the 20 closes before it was > 10 |
| 12 | O-VIX40 | OR | VIX: a value >= 40 when each of the 20 trading days before it had VIX < 40 (a day with no VIX value breaks nothing and fires nothing) |

Lookbacks that are not complete on a day make the filter false that day. **Pring alone** (addendum 2's rule) is shown as
row 0, the reference; it is not one of the 12 and cannot be chosen.

**Success test (fixed here; the "full-period" test)**: a composite signal on day t succeeds when BOTH (i) $SPX's close 12
calendar months later is higher than its close on t, AND (ii) a confirmed 10% low (section 2) lies within 60 trading days
before or after t (inclusive). Pending: the 12-month close does not exist yet, or (ii) is false so far while t's 60-day
window is not complete or contains an unconfirmed candidate low. Window for overlap: 12 calendar months (the protocol's
overlap rule: a signal inside the 12-month window of the last counted event is "overlap", not counted).

Also reported for every rule, as description: the protocol's 3-month test (addendum 2's: $SPX higher 3 months later,
3-month overlap window) with its own base rates; the number of signal days; the coverage of coverable 10% and 20% lows
(section 3's hit rule, with the rule's signal days, overlaps included); false alarms at 10%.

**Base rate**: the same success test applied to every $SPX trading day of the same period (IS with the embargo; OOS with
pending excluded), as addendum 1 section 1.

**Split, embargo, choice** (as addendum 1 section 1 and addendum 2 section 3): IS = signal days 2008-06-09 to 2016-12-31,
OOS = 2017-01-01 to the last close; overlap applied separately in each; IS counts only events whose 12-month close is on or
before 2016-12-31 (others "embargoed"). Lows are found once on the whole file; any low within 60 trading days of an IS
event whose confirmation day is after 2016-12-31 is reported (it would mean the IS test used a later price).
The program chooses on IS only: among the 12 rules with at least **M = 5** decided IS events, the highest IS success rate;
ties go to more coverable 10% lows hit in IS, then more decided IS events, then the lower grid number. If none has 5
decided IS events, none is chosen. The choice is printed before the OOS columns and not revisited.

## 5. Labels

Only the IS-chosen rule can earn one, exactly as addendum 1: **better** = OOS has at least 5 decided events AND its OOS
success rate is above the OOS base rate; **strong** = better AND at least 10 points above it AND the one-sided exact
binomial probability of at least that many OOS successes at the OOS base rate is at most 0.05 (events treated as
independent; they are not quite). Otherwise **none qualified**. Every rule's OOS record is printed as description; a rule
picked for its OOS record earns nothing.

**Against Pring alone** (description, not a label): the chosen rule's OOS decided events, successes and rate next to Pring
alone's under the same test, and the coverable 10%/20% lows each hits OOS. "Beats Pring alone out of sample" may be said
only if the chosen rule is labelled better or strong AND its OOS rate is above Pring alone's.

## 6. Verdict wording and the live-tracking rule

- If the chosen rule earns **better** or **strong**: that label, with its numbers.
- If it has fewer than 5 decided OOS events AND its OOS rate (at least 1 decided event) is at least the OOS base rate AND
  its IS rate is at least 10 points above the IS base rate: **"promising, tracked live from today"**; it is not called
  better or strong.
- Otherwise: **none qualified**.
- **Frozen today (2026-12-06)**: the chosen rule (if none is chosen: Pring alone, addendum 2's rule), with every parameter
  as written above, the success test of section 4 and the data sources of section 1. It is never re-tuned. From the next
  trading day (2026-12-07) each of its signals is recorded on its day, with the $SPX close, from the daily readings (Pring
  and $BPINFO from the owner's Mac routine; VIX, curve, $SPX and SPY from FRED/TradingView), before any outcome is known.
  The log stays outside the public repository with the StockCharts data; the repository gets counts and rates only. Each
  live event is judged by the section 4 test when its 12-month close exists; live events are added to the OOS record, and
  the label is re-assessed with section 5 once OOS plus live has at least 5 decided events.

## 7. Computation and publication

Twice, by two programs that share no code (JavaScript, and Python run with `-I`); every date, count and number (rounded to
4 decimals) must agree exactly. Data: the files already saved plus FRED `VIXCLS`; no StockCharts or YouTube access; at most
5 TradingView calls (none planned). StockCharts values (Pring, $BPINFO) and the signal dates derived from them stay in the
scratchpad results; the repository gets only rules, counts and rates. Nothing is published on the site without the
owner's approval.
