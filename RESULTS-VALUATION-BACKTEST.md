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
