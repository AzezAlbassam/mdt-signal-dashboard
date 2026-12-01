# Valuation backtest by sector (AzizValue) — pre-registered

**Written 2026-12-01, before any valuation in this study was compared with a later price.** The owner, 2026-12-01:
«backtesting all of the valuations and what is the most accurate for each sector … if it's not good, maybe 50% of this
valuation and 50% the other models … backtest our own methodology too … we need the most accurate one with backtesting
and numbers». This file fixes, in advance, the question, the data, the candidates, the scores, the statistics and the
decision rule. It is committed before the study is run and is never edited afterwards; anything changed after the first
run goes in an addendum marked POST-HOC, with its reason.

The harness is `scripts/backtest/valuation-bt.js`; its tests (`test/valuation-bt.test.js`) run on synthetic data only.
Before this commit the harness was run on the real data in its `coverage` mode only, which counts stocks and stock-dates
(§10) and reads no later price except to check that one exists. No error, IC, hit rate or p-value of any candidate on a
real stock was computed or looked at.

## 0. What came before, and why this is different

A quick check on 2026-12-01 (scratch, not a repository study: `sectors/test-plan.txt`, `backtest.cjs`,
`backtest-output.txt`) found that no model beat "today's price" as a forecast of the price 12 months later, and that none
ranked the next year's returns (per-origin Spearman between −0.2 and +0.1). Its limits, which this study is built to
remove: 9 origins only (2021-11 to 2025-11), because the saved monthly closes start in 2020-11; yearly statements read by
the "May of the next year" rule, not by their filing dates; a proxy for today's method (the mean of four own-history
models), not the site's code; groups of 3 to 6 stocks; ICs averaged over 8 origins with no interval and no control for
the number of methods tried; no blend and no weights learned out of sample; post-hoc additions after seeing results.

Here: prices back to 2006 for 186 of the stocks (the repository's daily bars); every statement used only after it was
filed; today's Aziz Value computed by the site's own code (`scripts/site/aziz.js`, `models.js`, `sector.js`,
`engine/fairvalue.js`); a fixed, finite list of candidates written below; walk-forward training; a block bootstrap and
Holm's correction; a decision rule written now.

## 1. The question

For each sector group: which valuation — a single model, a family, today's Aziz Value method, the sector rules, a simple
blend or a mix learned on past data — has, out of sample, (1) been closest to the price 12 months later (accuracy), and
(2) best ranked the stocks of the group by their next-12-month total return (usefulness)? And does it beat today's
method by enough, with enough certainty, for the site to switch that group to it?

## 2. Dates

- **Evaluation dates**: the last calendar day of March, June, September and December, from 2010-03 to 2025-09 (63
  dates). The price at a date is that month's last daily close.
- **Outcome**: the month-end close 12 months later (the last outcome month is 2026-09; the saved bars end in October
  2026), and the total return over those 12 months (§6).
- **Horizon** H = 4 dates. Outcomes of consecutive dates overlap; the statistics (§7) resample whole blocks of 4.
- **Walk-forward**: whatever is learned for date t (the best models, the weights, the selector's choice, the drift
  benchmark) uses only the dates t' ≤ t − 12 months, whose outcomes were known at t. The training window expands; at
  least 8 such dates (two years of outcomes) are needed, before which a learned candidate has no value. A training
  outcome window never overlaps the test outcome it is used for.
- **Test period** of a group: the dates on which the walk-forward selector (§5) has a choice. Every candidate of the
  group is scored on exactly those dates and stock-dates.

## 3. Universe and sector groups

- **Stocks**: the US domestic filers of the owner's list whose SEC statements are saved (`scripts/sec/load-statements.js`
  output, 596 stocks; the dashboard's stocks are in it only where they are also on the list): 585 have filed annual
  statements and a SIC code. Companies under rule P (AI infrastructure) or T (crypto treasury) of `scripts/site/change.js`
  are left out from their change month (all their dates when it has none): today's method does not value them by models
  (19 companies).
- **A stock-date enters** when: a month-end close exists at the date and 12 months later; at least one fiscal year was
  filed before the date and the latest one ended within 18 months; and today's method gives the stock a value then (for
  the PIPE group, today's generic method, §5).
- **Groups** by the company's SEC SIC code (first match):

  | group | SIC |
  |---|---|
  | SW software and IT services | 7370–7379 |
  | SEMI semiconductors and electronic components | 3670–3679 |
  | PHARMA pharma and biotech | 2833–2836, 8731 |
  | AERO aerospace, defense and vehicles | 3700–3799, 3812 |
  | HW machinery, electrical and computer hardware | 3500–3599, 3600–3669, 3680–3699 |
  | MED instruments, medical devices, health services | 3800–3899 (not 3812), 8000–8099 |
  | RES oil, gas, metals, mining and coal | 1000–1499, 2900–2999 |
  | FIN financials and real estate | 6000–6799 |
  | UTIL utilities and telecom | 4800–4999 |
  | CONS consumer | 2000–2399, 2840–2844, 3140–3199, 3940–3949, 5000–5999, 7000–7299, 7800–7999 |
  | OTHER everything else | |
  | PIPE companies before profits (any SIC) | the stock-dates today's method leaves without a value by rule B, D, N or M |

  Oil and gas (13 stocks) and mining (7) are one group because each alone is under the minimum of 15 (counted in §10
  before this was written). PIPE is scored against today's generic method: its question is whether any valuation of
  these companies has earned a place on the site at all.
- **Minimum sizes**: a date enters a group's scores only with at least 8 stock-dates; a group is decided only with at
  least 15 distinct stocks in its test period and at least 12 test dates with an IC. A group below that is reported as
  "insufficient" and keeps today's method.

## 4. Point in time

- **Filings**: a figure is used at date t only if it was public strictly before t's day (the last calendar day of the
  month). The saved statements keep, for a figure filed more than once with the same number, only the LATEST filing
  (each 10-K repeats the two years before), so the date it was first public is rebuilt from the company's own filing
  ledger: the earliest original 10-K (for a year's figure) or 10-Q/10-K (for a quarter's figure or a balance) filed after
  the period end whose latest period reaches it. A restated figure carries every version with its filing date; the
  version public at t is used. A figure derived from others (Q4 = year − nine months; FCF = CFO − capex; EBITDA) is public
  when its last input is; when its year was restated, its inputs' own filing dates are used, not back-dated. An EPS with
  no filing of its own is net income to common ÷ diluted shares. 8-K earnings releases count from their filing date.
- **Twelve months**: the last four consecutive quarters public at t, the newest ending within 9 months of t; else the
  latest fiscal year. Balance-sheet items: the latest public.
- **Prices**: the repository's daily bars (`data/us/bars`, `data/harmonic/bars`, 2006-11 to 2026-10), then its monthly
  bars, then the saved monthly closes of the export (`cache/<sym>.json` `px`, 2020-11 to 2026-10), each later source only
  filling months the earlier lack. All three are adjusted for splits only, not dividends (checked: they agree on every
  shared month for 204 stocks, and Coca-Cola's close of 2010-01-04 is 28.52, its pre-split 57.04 ÷ 2). A split that the
  statements put on today's share basis after the bars were saved is applied to the prices. The last month of the daily
  bars counts only when they reach the 26th; no price after 2026-09 is read.
- **Total return** = (close 12 months later + dividends per share) ÷ close, the dividends being each fiscal year's filed
  dividends per share prorated by the months of the year inside the 12 months.
- **The site's own rules at each date**: rule H (a history cut where the present business started: the change months of
  `change.js`, events dated by their SEC filings) applies from its change month on; rules B, D, N, E, M and F from the
  statements public at the date (the loss test on the fiscal years then filed; SIC; rule F's financials, plus SIC 6199,
  which the page keeps Financial through TradingView's sector). The hand files (the quantum, solar
  and gold lists) are not used: those companies follow their SIC alone. Rule E's reserve value is shown on the site, not
  counted, and is not reproduced.
- **What cannot be avoided**, stated here so that it is read beside every result:
  1. **Today's list.** The stocks are those on the owner's list now: no company that failed, was bought or delisted is in
     it, and many were added because they had risen. Levels (the median error, the hit rate) are biased by this; the
     comparisons between candidates on the same stock-dates much less.
  2. **Short price history.** 399 of the 585 stocks have prices only from 2020-11 and enter from about 2021-11. Before
     2020-11 a group holds 9 to 24 stocks per date (§10); the test period's composition changes in 2021.
  3. **No forecasts.** Analysts' forecasts and betas are not saved point in time: the forward P/E, forward P/S and the
     sales DCF (`fpe`, `fps`, `rdcf`) cannot be reproduced, and the DCF is the engine's (3-year growth, 9%), which is what
     the page uses when no forecast is saved. Today's method in this study is therefore today's method without those
     three models.
  4. **Industries.** The site's industry multiples (`peerPE`, `peerPS`) use TradingView's industry; here they use the SIC
     group, from the stocks of the universe priced at the date (at least 5 with a value).
  5. **Today's SIC**, not the SIC at each date. **Restatement by tag change**: a figure first filed under one tag and
     later under another with the same number is dated by the ledger as if it had always been there.

## 5. The candidates (fixed, 48, and 2 benchmarks)

All values are per share, at the date. When a candidate has no value for a stock-date, the value used is today's method
(its "as deployed" value: a sector using a mix would fall back to today's method where the mix has none). The reference
is **AZ**; in PIPE it is **AZG**.

- **Today's method**
  - `AZ` — today's Aziz Value: `azizValue()` of `scripts/site/aziz.js` on the stock rebuilt at the date (families of
    models, each the mean of its models; the 3× outlier rule; net cash and a bank's DCF not counted; the sector rules E
    and M's producers; rules B, D, N and M's developers without a value).
  - `AZG` — the same without the sector rules (every stock on the generic family mean).
- **Each model alone (16)**: `pe` P/E against its own history, `pen` P/E on 5-year average earnings, `peg` Lynch,
  `graham` Graham number, `epv` earnings power, `dcf`, `pfcf` P/FCF against its own history, `ev` EV/EBITDA against its
  own history, `ddm` dividend discount, `ps` P/S against its own history, `pgp` gross profit against its own history,
  `pbj` P/B justified by ROE, `peerPE` and `peerPS` its group's median P/E and P/S, `pen10` P/E on 10-year average
  earnings and `nm` 10-year average margin on today's sales (rule E's through-cycle models, computed for every stock).
  Each is the site's own function on the rebuilt stock.
- **Each family (5)**: `FAM_earn`, `FAM_cash`, `FAM_sales`, `FAM_assets`, `FAM_peers` — the family's value as AZG
  computes it.
- **The sector rule as a set**: `TC` — the mean of `pen10`, `nm`, `ps` (at least 2 of 3), rule E's set, for every stock.
- **Plain blends**: `EW` the mean of the single models that have a value (at least 3); `MED` their median (at least 3).
- **The owner's 50/50 (16)**: `B50_<model>` for each single model — 50% that model + 50% the mean of the other single
  models that have a value (at least 2).
- **Learned on the training window (4)**: `TOP2`, `TOP3`, `TOP5` — the equal-weight mean of the k single models with the
  highest mean training IC (each with an IC on at least 8 training dates); `IEW` — every single model weighted by 1 ÷ its
  mean training per-date median error², renormalised over those with a value.
- **Walk-forward selectors (2)**: `WF_IC` — at each date, the candidate (any of the 46 above) with the highest mean
  training IC (ties: lower error); `WF_ERR` — the one with the lowest mean training per-date median error (ties: higher
  IC). These are what the decision rule tests: the selection itself is out of sample.
- **Benchmarks (2, never selectable)**: `N` — today's price; `ND` — today's price × e^(median over the training dates of
  the group's median 12-month log price change). Both rank nothing (their IC is not defined); they bound the accuracy.

Not candidates: `fpe`, `fps`, `rdcf` (§4), net cash per share (a floor, never counted by the site), the reserve value.

## 6. Scores (per group, on the common stock-dates)

- **Accuracy**: the absolute log error |ln(value ÷ the close 12 months later)|. Reported as the median over all
  test-period stock-dates (pooled), and as the mean over test dates of each date's median (the form tested in §8).
- **Usefulness**: the information coefficient (IC) — at each date, the Spearman rank correlation, within the group,
  between ln(value ÷ price) and the next-12-month total return; summarised as the mean over test dates.
- **Hit rate**: at each date with at least 10 stocks, whether the cheapest fifth (highest value ÷ price) had a median
  total return above the group's median ("beat the sector"); summarised as the share of test dates.
- **Coverage**: the share of stock-dates where the candidate had its own value (not the fallback).
- **Benchmarks**: today's price (`N`) and price with drift (`ND`) for accuracy; the group's median return for the hit
  rate; today's method (`AZ`) for every comparison.

## 7. Statistics

- **Block bootstrap over dates**: the test dates are cut into blocks of 4 consecutive date indices (one horizon), counted
  from the group's first test date; 10,000 resamples of the blocks with replacement (seed 20261201), the same resamples
  for every candidate so that differences are paired. A mean is the mean over the dates drawn. Intervals: the 2.5% and
  97.5% percentiles. One-sided p-values: (1 + draws ≤ 0) ÷ (10,000 + 1) for "above 0", and the mirror for "below 0".
- **Minimum effect to call a winner**: a mean test IC of at least 0.05; or, for accuracy, a mean per-date error at
  least 0.03 (3 log points) below today's method.
- **Multiple comparisons**: the decisions (§8) test two selectors per group; Holm's correction is applied once over every
  decided group's two tests together. The table of all 48 candidates is descriptive: its IC p-values are Holm-corrected
  within the group (one test per candidate with an IC, up to 48), and no candidate is adopted from that table.

## 8. Decision rule (written now)

For each group that meets the minimum sizes (§3):

1. **Adopt the usefulness selector** (`WF_IC`) if all hold: its test-period mean IC is above 0 with Holm-corrected
   p < 0.05; that mean IC is at least 0.05; it is at least today's method's mean IC; and its mean per-date error is not
   above today's method's (difference ≤ 0).
2. Else **adopt the accuracy selector** (`WF_ERR`) if all hold: its mean per-date error is below today's method's with
   Holm-corrected p < 0.05; by at least 0.03; and its mean IC is at least today's method's.
3. Else **today's method stays** for the group.

What is adopted is the selector's choice made with every date of the group (the same rule run on all its known outcomes),
for example "`B50_ps`" or "`TOP3` = three named models"; the site change that applies it is a separate commit, after the
owner has seen the report. A group "insufficient" under §3 keeps today's method. PIPE adopting a candidate would mean its
companies get a value on the site again; that is put to the owner, not applied by the rule.

## 9. What is reported

For every group: its stocks, stock-dates and test dates; for each of the 50 names, the pooled median error, the mean
per-date error, the difference from today's method with its 95% interval, the mean IC with its interval and its
within-group Holm p-value, the IC difference from today's method, the hit rate with its interval, and the coverage; the
two selectors' choices at each test date; the decision and its reason; the adopted mix. Everything in
`<out>/valuation-bt.json` and `<out>/report.txt`, with this protocol's limits (§4) printed beside it. Nothing is left out
because it looks bad, including today's method losing to the price.

## 10. Data coverage, measured before this was written (counts only)

`node scripts/backtest/valuation-bt.js coverage` on 2026-12-01: stock-dates where today's method gives a value (AZG for
PIPE) and a close exists 12 months later.

| group | stocks | stock-dates | ≈ stock-years | dates with ≥ 8 stocks | of which stocks with prices before 2020-11 | stock-dates before 2020-11 |
|---|---|---|---|---|---|---|
| AERO | 18 | 542 | 136 | 42 (2012-03…2025-09) | 10 | 346 |
| CONS | 57 | 1,390 | 348 | 63 (2010-03…2025-09) | 22 | 713 |
| FIN | 52 | 1,157 | 289 | 63 | 21 | 656 |
| HW | 50 | 1,137 | 284 | 59 (2010-09…) | 24 | 593 |
| MED | 23 | 532 | 133 | 31 (2011-09…) | 9 | 288 |
| OTHER | 69 | 1,588 | 397 | 63 | 23 | 792 |
| PHARMA | 27 | 648 | 162 | 53 (2011-03…) | 12 | 385 |
| PIPE | 43 | 275 | 69 | 18 (2021-03…2025-06) | 7 | 42 |
| RES | 20 | 389 | 97 | 24 (2018-03…) | 11 | 181 |
| SEMI | 46 | 905 | 226 | 57 (2011-03…) | 17 | 471 |
| SW | 65 | 963 | 241 | 53 (2011-03…) | 18 | 441 |
| UTIL | 25 | 645 | 161 | 47 (2011-03…) | 11 | 347 |

About 10,170 stock-dates (≈ 2,540 stock-years) in all. Share of the non-PIPE stock-dates where each model has a value:
pe 60%, pen 63%, peg 38%, graham 72%, epv 59%, dcf 38%, pfcf 56%, ev 33%, ddm 28%, ps 87%, pgp 57%, pbj 36%, peerPE
77%, peerPS 95%, pen10 46%, nm 47%. PIPE is expected to be "insufficient" (its dates start in 2021, too late for 8
training dates and 12 test dates); RES is near the minimum.

## 11. Phase 2

```
node scripts/backtest/valuation-bt.js run --stmt <secstmt>/out/stocks --px <export>/cache --change <export>/azchange/rows.json --out <dir>
```

The bars default to `data/us/bars` and `data/harmonic/bars`. Any change to the harness after this commit is marked
POST-HOC in an addendum with its reason; a bug fix that changes a number is reported with the number before and after.
