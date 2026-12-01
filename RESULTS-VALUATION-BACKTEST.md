# Valuation backtest by sector: results

Results of `PROTOCOL-VALUATION-BACKTEST.md` (committed in 8f660cc before any result), run on 2026-12-01 exactly as its
§11 says. The full tables (every candidate in every group, with each stock-date) name stocks of the owner's list and are
kept outside the repository. This summary uses no ticker.

**In one line:** under the pre-set rule, one group switches. Semiconductors move to "gross profit against its own
history" because it is closer to the later price than today's method (it does not rank returns better). Every other group keeps today's
method. No model, family, blend or learned mix ranks future returns reliably in any group that passed the minimum sizes,
except P/S in oil, gas and mining (descriptive only, on 13 test dates). In every group, today's price is a better
forecast of the price a year later than any valuation.

## Per group

Error = the mean, over test dates, of each date's median |ln(value ÷ the close 12 months later)| (0.30 ≈ 30% off).
IC = the mean, over test dates, of the Spearman rank correlation between value ÷ price and the next 12-month total
return within the group. Brackets: 95% block-bootstrap intervals. Holm p: the decision tests, corrected over all groups.

| group | stocks / test dates | decision | today's method: IC [95% CI] | today's method: error | price today: error | Holm p (IC selector, error selector) |
|---|---|---|---|---|---|---|
| Software | 65 / 42 | today's method stays | −0.014 [−0.108, 0.094] | 0.492 | 0.328 | 0.685, 0.112 |
| Semiconductors | 46 / 46 | **switch: gross profit against its own history** (accuracy rule) | **−0.135 [−0.240, −0.025]** | 0.536 | 0.328 | 1.000, **0.002** |
| Pharma and biotech | 27 / 42 | today's method stays | −0.018 [−0.217, 0.177] | 0.349 | 0.177 | 1.000, 1.000 |
| Aerospace, defense, vehicles | 18 / 31 | today's method stays | 0.073 [−0.076, 0.241] | 0.407 | 0.225 | 1.000, 1.000 |
| Machinery, electrical, hardware | 50 / 48 | today's method stays | 0.023 [−0.070, 0.113] | 0.414 | 0.277 | 1.000, 1.000 |
| Instruments, medical | 23 / 20 | today's method stays | 0.050 [−0.136, 0.298] | 0.506 | 0.324 | 1.000, 1.000 |
| Oil, gas, mining | 18 / 13 | today's method stays | 0.034 [−0.149, 0.249] | 0.325 | 0.242 | 0.853, 1.000 |
| Financials, real estate | 52 / 52 | today's method stays | 0.003 [−0.116, 0.122] | 0.420 | 0.237 | 1.000, 0.078 |
| Utilities, telecom | 25 / 36 | today's method stays | 0.003 [−0.123, 0.134] | 0.342 | 0.184 | 1.000, 0.643 |
| Consumer | 57 / 52 | today's method stays | 0.004 [−0.095, 0.110] | 0.332 | 0.182 | 1.000, 1.000 |
| Other | 69 / 52 | today's method stays | −0.003 [−0.113, 0.099] | 0.446 | 0.248 | 1.000, **0.002** |
| Before profits (pipeline) | 28 / 7 | not decided: under the minimum sizes | — | — | — | — |

**Semiconductors.** The error selector's test-period error was 0.451 against today's method's 0.536 (difference −0.085
[−0.119, −0.053]). Its IC, −0.067 [−0.151, 0.022], was not below today's method's −0.135. Run on every date, the rule
picks gross profit against the stock's own history (error 0.440, IC −0.051 [−0.137, 0.039]). This value is more
accurate than today's method, but it does not rank the stocks, and it is still further from the later price than the
price itself (0.328). Today's method in this group ranked stocks backwards: the ones it called cheapest did worse, and
the interval excludes 0.

**Other.** The error selector passed the accuracy test (−0.047 [−0.066, −0.026], Holm p 0.002), but its IC, −0.006,
was below today's method's −0.003. The rule requires an IC at least equal to today's, so today's method stays, by that
pre-set condition. The gap is tiny; a different rule would have switched.

**Financials.** The error selector was 0.039 more accurate, but its Holm p was 0.078, above 0.05. The best IC was the
learned 5-model mix (0.099 [0.003, 0.194]), which is not significant after correction.

**Oil, gas, mining.** P/S against its own history had an IC of 0.149 [0.092, 0.220] (within-group Holm p 0.005). This is
the only candidate in any decided group whose IC stands after correction. The protocol makes that table descriptive, and
the IC selector did not choose P/S out of sample: it chose its industry's P/S, whose error was 0.32 worse. There are only
13 test dates and 18 stocks (4 bootstrap blocks), so the result is fragile. The sector rule's through-cycle set (TC)
scored IC 0.008 and error +0.028 against today's method.

## What these numbers say

1. **Usefulness:** no valuation reliably ranked the next year's returns. Of 11 decided groups, the IC selector passed in
   none. Today's method's IC sits between −0.135 and +0.073, and only semiconductors' interval excludes 0, on the
   negative side.
2. **Accuracy:** in every group, today's price (and today's price with the group's past drift) is 0.08 to 0.21 closer to
   the price a year later than today's method. That matches the earlier quick check, now on 2010–2025, point in time, with
   the site's own code.
3. **The owner's 50/50 blends** (one model + the average of the rest) were among the 48 candidates in every group. None
   was chosen by the walk-forward rule as a better ranker. In the "Other" group, the 50/50 on P/S was the error
   selector's most frequent pick.

## Limits (protocol §4, read beside every number)

The list is today's list (no failed or delisted company). 399 of the 585 stocks have prices only from 2020-11. Before
2020-11 a group holds 9 to 24 stocks per date. Forward P/E, forward P/S and the sales DCF cannot be rebuilt by date, so
today's method here is the method without those three models. Industry multiples use the SIC group. First-filing dates
are rebuilt from each company's filing ledger. Oil, gas and mining (13 test dates) and instruments and medical (20) have
few test dates.

## Addendum: how the run was made (no POST-HOC change)

- **Code tested.** Run from a clean git worktree of commit 8f660cc (`git worktree add <scratchpad>/bt-8f660cc
  8f660cc`), so "today's method" is the Aziz Value code AS COMMITTED with the protocol. Later edits in the working tree
  (e.g. a new model file in progress) could not enter. At run time, the harness, `aziz.js`, `models.js`, `sector.js`,
  `change.js` and `engine/fairvalue.js` were also byte-identical in the working tree.
- **Inputs outside the repository** (the same as for the protocol's §10 coverage count): the saved SEC statements
  (written 2026-12-01 09:10–09:11 UTC), the export's monthly closes and rule-H change months (2026-12-01 01:04 UTC). The
  repository's daily and monthly bars come from the commit.
- **Command:** `node scripts/backtest/valuation-bt.js run --stmt <secstmt>/out/stocks --px <export>/cache --change
  <export>/azchange/rows.json --out <scratchpad>/results` (50 s).
- **Deviations from the protocol: none.** No parameter, candidate, group or rule was changed. The decision rule is applied
  as written. The pipeline group was "insufficient", as §10 foresaw: its dates start in 2021, leaving 7 test dates.
- **Applying the result** (switching semiconductors to gross profit against its own history) is a separate change, put
  to the owner first, per §8.

## POST-HOC correction, 2026-12-01: look-ahead removed

**What was wrong.** The independent code review of 2026-12-01 (finding 6) found a look-ahead in `ownMedian`
(`scripts/site/models.js`), which this harness imports. In each month of its 60-month window it read the fiscal year
*labelled* "that calendar year − 1". The statements label some fiscal years by the year they start (Oracle's "2025"
ends 31 May 2026). So a month could read a year that had not yet ended or been filed: a year ending in May was read
from the January before, and a December year in January and February. Each date's own figures were point in time; the
leak was inside the 60-month history that sets the stock's "usual" multiple. It touched today's method and every
own-history model (P/FCF, P/GP and the others). It was fixed in adb1795: a year is read only from 3 months after its own
end. The harness's `ownEV` (addendum 2 only) was fixed the same way in faaeb15, with a test that changing a fiscal year
changes no value at a date before its end plus 3 months. This protocol is unchanged.

**The rerun.** It used the same inputs, with one exception. The statements of the first run (written 09:10 UTC) were
overwritten later that day. So the rerun uses the copy written at 13:46 UTC, the inputs of addendum 2, on which this
study was already rerun (`RESULTS-VALUATION-BACKTEST-ADDENDUM-2.md`, "The earlier studies, rerun"). On those inputs the
code before the fix (f06b8cf) reproduces the last published numbers byte for byte. The "before" column below is that
run; the "after" column is faaeb15. Command, from a clean worktree of each commit: `node
scripts/backtest/valuation-bt.js run --stmt <scratchpad>/d5/in/stocks --px <export>/cache --change
<export>/azchange/rows.json --facts <secstmt>/cache --out <dir>`. Each run took 2 min 41 s to 2 min 45 s, with no
other heavy job running. All of the change here comes from `ownMedian`: the `ownEV` fix leaves this study's numbers
byte-identical.

| group | decision, before → after | Holm p (IC, error selector) | today's method: error | IC |
|---|---|---|---|---|
| Software | stays → stays | 1.000, 0.853 → 1.000, 1.000 | 0.485 → 0.477 | −0.010 → −0.014 |
| Semiconductors | **gross profit against its own history → the same** | 1.000, 0.002 → 1.000, 0.002 | 0.535 → 0.536 | −0.170 → −0.169 |
| Pharma, biotech | stays → stays | 1.000, 1.000 → same | 0.330 → 0.334 | −0.014 → −0.023 |
| Aerospace | stays → stays | 1.000, 1.000 → same | 0.409 → 0.410 | 0.061 → 0.064 |
| Machinery, hardware | stays → stays | 1.000, 1.000 → same | 0.416 → 0.416 | 0.025 → 0.035 |
| Instruments, medical | stays → stays | 1.000, 1.000 → same | 0.505 → 0.509 | 0.050 → 0.058 |
| Oil, gas, mining | stays → stays | 1.000, 1.000 → same | 0.298 → 0.298 | 0.114 → 0.118 |
| Financials, real estate | **stays → switch: 10-year average margin on today's sales (`nm`)** | 1.000, 0.080 → 1.000, **0.044** | 0.415 → 0.414 | 0.004 → 0.005 |
| Utilities, telecom | stays → stays | 1.000, 1.000 → 1.000, 0.882 | 0.347 → 0.359 | 0.033 → 0.033 |
| Consumer | stays → stays | 1.000, 1.000 → same | 0.333 → 0.330 | 0.014 → 0.015 |
| Other | stays → stays | 1.000, 0.002 → same | 0.451 → 0.449 | −0.041 → −0.038 |
| Before profits | not decided → not decided | — | — | — |

**Semiconductors: the switch holds.** The error selector's test-period error was 0.469 before and is 0.452 after
(about 60% and 57% off the price a year later), against today's method's 0.535 and 0.536 (71%). The difference is
−0.066 [−0.099, −0.033] before and −0.084 [−0.120, −0.049] after. Holm p is 0.002 in both, the smallest attainable.
The selector's IC, −0.118 before and −0.084 [−0.209, 0.054] after, stays at least today's (−0.169). Gross profit against
its own history on every date: error 0.451 → 0.438 (57% → 55%), IC −0.095 → −0.090 [−0.199, 0.022]. The look-ahead had
made the case for it slightly weaker, not stronger. As first published (09:10 inputs), the figures were 0.451 against
0.536, Holm p 0.002. Everything said above still holds: it is more accurate than today's method, it does not rank the
stocks, and today's price (0.326) is closer than either.

**Financials: a new switch by the pre-set rule, on the edge.** The error selector's gain barely moved: −0.040
[−0.068, −0.011] before, −0.041 [−0.069, −0.013] after (error 0.373 against today's 0.414; IC 0.031, above today's
0.005). Its Holm p went from 0.080 to 0.044, under 0.05, so the rule now picks its frozen choice, `nm` (error 0.350, IC
0.029). Read it with three cautions:
- it crosses the line by 0.006 of p, and on the first run's 09:10 inputs the same test gave 0.078;
- `nm` is rule E's through-cycle model (`scripts/site/sector.js` `throughCycle`). That code keeps its own label
  look-ahead (`ufy`, review finding 6, noted in `sector.js` and left for the owner). These statements label some years
  by their start too, so `nm`'s 60-month history can still read a year not yet ended. It was not changed here;
- §8 applies: nothing is applied to the site. The owner decides.

**Every other decision holds.** "Other" still stays by the IC condition (the selector's IC −0.055 is below today's
−0.038). No IC selector passes in any group (every Holm p 1.000). Oil, gas and mining's P/S IC is 0.171 [0.136, 0.206],
within-group Holm p 0.005, before and after (descriptive only). In every group, today's price is still closer to the
price a year later than any valuation, before and after.

## Second POST-HOC correction, 2026-12-01: the through-cycle models' look-ahead removed

**What was wrong.** The first correction above left one look-ahead of review finding 6 in place: rule E's through-cycle
models `pen10` and `nm` (`scripts/site/sector.js` `throughCycle`, which this harness imports). In each month of their
60-month window they read the fiscal year *labelled* with that month's calendar year from May on (`ufy`), by its label,
not its end. A December year was read from the May of its own year; a year labelled by its start (ending in May of the
next calendar year) a year earlier still. They now read the latest year usable that month, from 3 months after its own
end (`models.js` `yearAt`, the rule `ownMedian` and `ownEV` already use). Fixed in efa5110, test written first (changing
a fiscal year changes no month's multiple before its end plus 3 months; it failed on the label rule). The change reaches
`nm`, `pen10`, `TC` (their mean with `ps`) and today's method in oil, gas and mining (rule E). This protocol is unchanged.

**The rerun.** Exactly the inputs of the first correction (the statements copied at 13:46 UTC, the export's closes and
change months, the saved company facts), the same command, from a clean worktree of efa5110, 162 s, with no other heavy
job running. "Before" is the faaeb15 run of the first correction; "after" is efa5110.

**Decisions that changed, before → after.**

| group | decision | Holm p (error selector) | the selector's error, dErr [95%], IC; today's method |
|---|---|---|---|
| Financials, real estate | **switch to `nm` → stays** | 0.044 → **0.097** | 0.373 → 0.373, −0.041 [−0.069, −0.013] → −0.042 [−0.073, −0.010], IC 0.031 → 0.036; today's 0.414, IC 0.005 |
| Utilities, telecom | **stays → switch: the through-cycle set (`TC`)** | 0.882 → **0.042** | 0.299 → 0.297, −0.060 [−0.108, 0.010] → −0.062 [−0.100, −0.020], IC 0.048 → 0.039; today's 0.359, IC 0.033 |

- **Financials.** The gain barely moved; its certainty did. The frozen choice is now `B50_ps` (50/50 of P/S against its
  own history and today's method), not `nm`. `nm` itself: error 0.350 → 0.374, IC 0.029 → 0.050. On the first run's
  09:10 inputs this p was 0.078, on these inputs 0.080 with both look-aheads, 0.044 with one, 0.097 with none. The
  result swings with small changes to the inputs and the code; it is not a stable finding either way.
- **Utilities.** New by the pre-set rule: Holm p 0.042, gain 0.062 (more than 0.03), the selector's IC 0.039 at least
  today's 0.033. Its frozen choice is `TC` (error 0.298, IC 0.017: as a single method it ranks worse than today's).
  Addendum 2's stricter test of the same group still says "passed in development, not confirmed": on 2024–25 its frozen
  `TC` is 0.047 further from the later price than today's method (`RESULTS-VALUATION-BACKTEST-ADDENDUM-2.md`). It
  crosses 0.05 by 0.008.
- §8 applies to both: nothing is applied to the site. The owner decides.

**Semiconductors: the switch holds, unchanged.** Gross profit against its own history: Holm p 0.002, the selector's
error 0.452 against today's method's 0.536, dErr −0.084 [−0.120, −0.049], IC −0.084 (today's −0.169): every figure as in
the first correction (the walk-forward picks `pgp` throughout). `nm` alone moved from 0.458 to 0.432 by error and is now
below `pgp`'s 0.438, but it is not the walk-forward choice.

**Every other decision holds.** Oil, gas and mining (today's method there is rule E's set): 18 stocks on 13 test dates
(was 14), today's method's error 0.298 → 0.314, IC 0.118 → 0.157; the price 0.245 → 0.248. Frozen choices that changed
without changing a decision: aerospace `nm` → `ps`, instruments `pfcf` → `nm`, pharma `nm` → `B50_peerPS`. No IC selector
passes (every Holm p 1.000 or 0.959). In every group, today's price is still closer to the price a year later than any
valuation.
