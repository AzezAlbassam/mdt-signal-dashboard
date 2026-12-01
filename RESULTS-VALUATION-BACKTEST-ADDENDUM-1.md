# Valuation backtest, addendum 1: results (the talk's sector consensus)

Results of `PROTOCOL-VALUATION-BACKTEST-ADDENDUM-1.md` (committed in bb8091c before any result), run on 2026-12-01
exactly as its §8 says. The full tables name stocks of the owner's list and are kept outside the repository; this summary
names no stock.

**In one line:** valuing each sector the way the talk says its analysts do (`TALK`), or 50/50 with today's method
(`TALK50`), passes the pre-set rule in **no** group. Neither ranks next-year returns reliably anywhere. Neither is more
accurate than today's method by the required margin, with the required certainty. Today's price stays a better forecast
of the price a year later than any of them.

## Per group (against today's method)

Error = the mean over test dates of each date's median |ln(value ÷ the close 12 months later)|. dErr = the candidate's
error minus today's method's: below 0 is better. IC = the mean over test dates of the within-group Spearman correlation
between value ÷ price and the next 12-month total return. Brackets: 95% block-bootstrap intervals. Holm p is over the
addendum's own tests: 2 candidates × 2 arms × 11 groups = 44.

| group | today's method: error, IC [CI] | `TALK`: dErr [CI], IC [CI] | `TALK50`: dErr [CI], IC [CI] | price today: error | lowest Holm p | passes? |
|---|---|---|---|---|---|---|
| Software | 0.492, −0.014 [−0.108, 0.094] | −0.038 [−0.087, 0.009], 0.045 [−0.063, 0.143] | −0.022 [−0.048, 0.006], 0.029 [−0.074, 0.129] | 0.328 | 1.000 | no |
| Semiconductors | 0.536, −0.135 [−0.240, −0.025] | −0.036 [−0.078, 0.001], −0.104 [−0.231, 0.011] | −0.027 [−0.056, 0.002], −0.135 [−0.257, −0.015] | 0.328 | 1.000 | no |
| Pharma, biotech | 0.349, −0.018 [−0.217, 0.177] | +0.095 [0.057, 0.143], 0.041 [−0.133, 0.205] | +0.018 [−0.007, 0.043], 0.041 [−0.144, 0.218] | 0.177 | 1.000 | no |
| Aerospace, defense, vehicles | 0.407, 0.073 [−0.076, 0.241] | −0.055 [−0.126, 0.008], 0.060 [−0.128, 0.262] | −0.018 [−0.071, 0.021], 0.090 [−0.062, 0.257] | 0.225 | 1.000 | no |
| Machinery, electrical, hardware | 0.414, 0.023 [−0.070, 0.113] | +0.024 [−0.010, 0.060], 0.068 [−0.016, 0.160] | −0.004 [−0.020, 0.014], 0.061 [−0.018, 0.148] | 0.277 | 1.000 | no |
| Instruments, medical | 0.506, 0.050 [−0.136, 0.298] | +0.014 [−0.055, 0.060], −0.073 [−0.218, 0.128] | +0.014 [−0.030, 0.050], −0.004 [−0.163, 0.229] | 0.324 | 1.000 | no |
| Oil, gas, mining | 0.325, 0.034 [−0.149, 0.249] | +0.116 [0.057, 0.211], 0.109 [−0.153, 0.414] | +0.054 [−0.017, 0.143], 0.033 [−0.243, 0.356] | 0.242 | 1.000 | no |
| Financials, real estate | 0.420, 0.003 [−0.116, 0.122] | +0.018 [−0.028, 0.065], 0.033 [−0.087, 0.149] | +0.006 [−0.015, 0.027], 0.011 [−0.111, 0.130] | 0.237 | 1.000 | no |
| Utilities, telecom | 0.342, 0.003 [−0.123, 0.134] | +0.026 [−0.050, 0.118], 0.005 [−0.195, 0.213] | −0.009 [−0.047, 0.032], −0.023 [−0.214, 0.162] | 0.184 | 1.000 | no |
| Consumer | 0.332, 0.004 [−0.095, 0.110] | −0.027 [−0.053, 0.001], −0.046 [−0.160, 0.074] | −0.015 [−0.032, 0.003], −0.040 [−0.146, 0.072] | 0.182 | 1.000 | no |
| Other | 0.446, −0.003 [−0.113, 0.099] | −0.012 [−0.034, 0.011], −0.020 [−0.099, 0.060] | −0.024 [−0.045, −0.007], −0.009 [−0.104, 0.081] | 0.248 | 0.084 (`TALK50`, error) | no |

The companies before profits were not decided: under the minimum sizes, as in the original study. `TALK` gives them no
value by design.

Nothing comes close to the rule's thresholds:
- **Best IC:** 0.109, in oil, gas and mining, with an interval from −0.153 to 0.414 and only 13 test dates. Its error
  there is 0.116 worse than today's method's.
- **Largest error gain:** −0.055, in aerospace, with an interval that crosses 0.
- **The only interval below 0 for error:** `TALK50` in "Other", −0.024. That is under the 0.03 minimum effect, and its
  Holm p is 0.084.

The original study's numbers came out identical in this run, candidate for candidate. Semiconductors' adopted switch
(gross profit against its own history: error −0.096 against today's method) stays better than both talk candidates
there.

## The talk's distinctive methods on their own stock-dates (descriptive, POST-HOC)

The coordinator asked for this after the run. It decides nothing. The figures are the median absolute log error on the
same test stock-dates, and a pooled rank correlation between value ÷ price and the return in excess of the group's
median that date. That correlation is pooled over dates: it is not the protocol's IC and has no interval.

| method (where) | stocks, stock-dates | its error | today's method | P/E | price today | closer than today's method | pooled correlation: method, today's, P/E |
|---|---|---|---|---|---|---|---|
| justified price to tangible book (banks) | 5, 179 | 0.311 | 0.201 | 0.288 | 0.214 | 31% | 0.172, 0.176, 0.071 |
| P/FFO against its own history (property trusts) | 3, 54 | 0.247 | 0.338 | 0.303 | 0.135 | 63% | 0.044, 0.065, −0.124 |
| dividend level against its own history (utilities) | 7, 171 | 0.277 | 0.341 | 0.319 | 0.144 | 53% | −0.091, 0.112, −0.069 |
| reserve value (oil and gas producers) | 0 | — | — | — | — | — | — |

- **Banks:** price to tangible book judged against return on tangible equity was further from the later price than
  today's method (0.311 against 0.201). It ranked about as well as today's method on these few banks. It ranked better
  than P/E alone.
- **Property trusts and utilities:** P/FFO and the dividend level were nearer the later price than today's method on
  these stocks. They did not rank returns better. Today's price was nearer than either.
- **Reserve value never reached the scored sample.** The SEC company facts carry the standardized measure for three
  producers, and only for 2012–2019. The group's test period is 2022–2025. So in oil and gas, `TALK` was P/E throughout.

All of these rest on 3 to 7 companies.

## What this says about the talk

At a 12-month horizon, on this list, valuing each sector by its analysts' consensus method did not identify the stocks
that would do better, and it was not reliably closer to the later price than today's method. Two of the talk's points
are untested here:
- **Forward P/E:** no history of analysts' forecasts is saved, so the stock's own-history trailing P/E stood in.
- **The long term:** the horizon is 12 months, as fixed by the protocol.

The talk itself said stories dominate in good times. Most of the test period (2014–2025) was a rising market.

## Addendum: how the run was made

- **Code tested.** Run from a clean git worktree of bb8091c (the addendum's commit). Today's method there equals its
  values at 8f660cc. The semiconductor rule then being written was not in that commit.
- **Inputs outside the repository.** The same as for the original run, plus the SEC company facts already saved
  (`secstmt/cache`). No new SEC request was made.
- **Command.** `node scripts/backtest/valuation-bt.js run --stmt <secstmt>/out/stocks --px <export>/cache --change
  <export>/azchange/rows.json --facts <secstmt>/cache --out <scratchpad>/results-a1` (49 s).
- **Deviations from the addendum: none.** The descriptive table of the distinctive methods is an extra analysis, marked
  POST-HOC above. It was requested after the run, and it changes no decision.

## POST-HOC fix, 2026-12-01 (after these results)

A bank that tags its preferred stock only as `PreferredStockLiquidationPreferenceValue` (JPMorgan, for one, since
2009) had no preferred deducted from equity in the talk's price-to-tangible-book method, so its tangible book was
overstated. `TAGS.preferred` in scripts/backtest/valuation-bt.js now also reads that tag. Rerun on the same inputs:
TALK and TALK50 moved by at most 0.001 in an IC or an interval bound; every other number is identical and no decision
changes.

## POST-HOC correction, 2026-12-01: look-ahead removed

**What was wrong.** The independent code review of 2026-12-01 (finding 6) found a look-ahead in the own-history
medians (`ownMedian`, `scripts/site/models.js`). In each month of the 60-month window they read the fiscal year
*labelled* "that calendar year − 1", and some years are labelled by the year they start (Oracle's "2025" ends 31 May
2026). So a month could read a year not yet ended or filed. This touched today's method and the talk's
own-history methods (P/FFO, the dividend level), through `ownMedian`. It was fixed in adb1795 (a year is read from 3
months after its own end), and the harness's `ownEV` in faaeb15. The addendum is unchanged.

**The rerun.** Same inputs, on the statements written at 13:46 UTC; the first run's 09:10 statements were overwritten
(see the same section in `RESULTS-VALUATION-BACKTEST.md`). The code before the fix (f06b8cf) reproduces the last
published numbers byte for byte on these inputs. The fixed code is faaeb15. The command is the original study's with
`--facts <secstmt>/cache`. One run gives the three studies (2 min 41 s to 2 min 45 s).

**Decisions: no change.** `TALK` and `TALK50` pass the rule in no group, before and after. The numbers that came
closest:
- Consumer, `TALK` by error: Holm p 0.047 → 0.112, dErr −0.034 → −0.031. Its IC (−0.036 → −0.038) is below today's
  method's (0.014 → 0.015), so it failed before and fails after.
- Other, `TALK50` by error: Holm p 0.009 → 0.040, dErr −0.030 → −0.027. Before, its IC (−0.045) was below today's
  (−0.041). After, the gain is also under the 0.03 minimum effect. (On the first run's 09:10 inputs this p was 0.084.)
- Every other lowest Holm p stays 1.000, apart from machinery's `TALK` IC (1.000 → 0.951).

Semiconductors' adopted switch (gross profit against its own history) stays better than both talk candidates: dErr
−0.098 against today's method, after, where `TALK` is −0.026 and `TALK50` −0.024. Today's method itself moved by at
most 0.012 in error (utilities) and 0.010 in IC (machinery). Every group's figures before and after are in
`RESULTS-VALUATION-BACKTEST.md`'s correction section. Today's price is still closer to the later price than any
method, in every group.

## Second POST-HOC correction, 2026-12-01: the through-cycle models' look-ahead removed

Rule E's `pen10` and `nm` (`scripts/site/sector.js` `throughCycle`) read each month's fiscal year by its label; they now
read it from 3 months after its end, as `ownMedian` (efa5110; `RESULTS-VALUATION-BACKTEST.md`, the second correction,
has the details and the command). Same inputs, rerun from a clean worktree of efa5110.

**Decisions: no change.** `TALK` and `TALK50` pass the rule in no group, before and after. Only oil, gas and mining
moved, where today's method is rule E's set: `TALK` dErr +0.138 → +0.114, IC 0.194 → 0.206; `TALK50` dErr +0.057 →
+0.033; lowest Holm p 1.000 → 0.808, and machinery's 0.951 → 0.928. Every other figure is identical.
