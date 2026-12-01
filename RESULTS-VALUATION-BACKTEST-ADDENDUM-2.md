# Valuation backtest, addendum 2: results (searching further for the most accurate valuation per sector)

Results of `PROTOCOL-VALUATION-BACKTEST-ADDENDUM-2.md` (committed in 62c9782 before any result), run on 2026-12-01 from a
clean worktree of the implementation commit 4b647d1, exactly as its §11 says. The full tables (all 62 names, three
periods, every group, the choices at each date) name stocks of the owner's list and are kept outside the repository. This
summary names no stock.

**In one line:** nothing changes. In no group, and not for all stocks together, did a new default pass both the
development test (2010–2023 dates) and the held-out check (2024–2025 dates). One group passed development: utilities and
telecom, with the through-cycle set (`TC`), 0.106 closer to the later price than today's method. It then did 0.111
*worse* than today's method in 2024–25, so it is "passed in development, not confirmed" and today's method stays. Two
groups get a second option under the "about as accurate" rule: instruments and medical (`evgp`, new) and semiconductors
(`nm`, one of the original 48). No ranking selector passed anywhere. Today's price, with the group's drift, was again
closer to the price a year later than today's method in every group and in both periods.

## The decision, per group

Error = the mean over dates of each date's median |ln(value ÷ the close 12 months later)|. dErr = a method's error minus
`REF`'s (below 0 is closer). IC = the mean over dates of the within-group Spearman correlation between ln(value ÷ price)
and the next 12-month total return. Development brackets: 95% block-bootstrap intervals over dates. Held-out brackets: 95%
bootstrap over stocks (cross-sectional noise only, not the luck of those two years; §7). Holm p is over all 221 tests of
F (§7). With 100,000 draws the smallest attainable p is 1/100,001, so the smallest Holm p is 221 × 10⁻⁵ ≈ 0.0022.

`REF` is today's method as live: the pre-rule-S method with the sector rules, plus rule S (`pgp`) in semiconductors.

| group | stocks / dev test dates / held-out dates | `REF` dev: error, IC [CI] | accuracy selector `WF2_ERR`: frozen choice; dev dErr [CI], IC; Holm p | its held-out dErr [CI], IC | ranking selector `WF2_IC`: frozen choice; dev IC [CI]; Holm p; held-out IC | default | second option |
|---|---|---|---|---|---|---|---|
| Software | 56 / 32 / 7 | 0.488, −0.017 [−0.118, 0.112] | `pcfo`; −0.041 [−0.074, −0.004], −0.038; 1.000 | +0.061 [−0.124, 0.192], 0.048 | `pgp`; 0.040 [−0.052, 0.139]; 1.000; −0.008 | `REF` | none |
| Semiconductors | 42 / 35 / 7 | 0.404, −0.059 [−0.184, 0.066] | `nm`; +0.016 [−0.002, 0.035], −0.034; 1.000 | +0.028 [−0.005, 0.082], −0.152 | `peerPS`; −0.197 [−0.351, −0.039]; 1.000; 0.083 | `REF` (rule S) | **`nm`, about as accurate** |
| Pharma, biotech | 24 / 34 / 5 | 0.313, 0.045 [−0.190, 0.259] | `B50_peerPS`; −0.046 [−0.126, 0.042], 0.065; 1.000 | +0.063 [−0.119, 0.654], −0.378 | `FAM_sales`; −0.041 [−0.251, 0.166]; 1.000; 0.021 | `REF` | none |
| Aerospace, defense, vehicles | 15 / 25 / 6 | 0.349, 0.059 [−0.138, 0.264] | `nm`; +0.008 [−0.033, 0.062], 0.030; 1.000 | −0.169 [−0.211, −0.006], 0.127 | `epv`; 0.071 [−0.038, 0.205]; 1.000; −0.126 | `REF` | none |
| Machinery, hardware | 47 / 38 / 7 | 0.358, 0.022 [−0.097, 0.145] | `pgp`; −0.026 [−0.051, −0.004], 0.037; 1.000 | +0.062 [−0.084, 0.280], −0.011 | `FAM_cash`; −0.059 [−0.189, 0.070]; 1.000; −0.011 | `REF` | none |
| Instruments, medical | 22 / 13 / 6 | 0.452, 0.085 [−0.083, 0.405] | `evgp`; +0.124 [−0.013, 0.313], 0.045; 1.000 | −0.030 [−0.151, 0.221], 0.109 | `FAM_cash`; 0.047 [−0.110, 0.289]; 1.000; 0.076 | `REF` | **`evgp`, about as accurate** |
| Financials, real estate | 40 / 42 / 7 | 0.386, 0.006 [−0.134, 0.141] | `B50_ps`; −0.049 [−0.080, −0.017], 0.042; 0.303 | +0.037 [−0.086, 0.202], 0.026 | `TOP5`; 0.045 [−0.042, 0.138]; 1.000; 0.020 | `REF` | none |
| Utilities, telecom | 24 / 21 / 7 | 0.353, 0.049 [−0.001, 0.107] | `TC`; **−0.106 [−0.131, −0.079]**, 0.088; **0.002** | **+0.111 [−0.026, 0.153]**, −0.061 | `evebit`; −0.010 [−0.202, 0.183]; 1.000; −0.050 | `REF` (`TC` passed in development, not confirmed) | none |
| Consumer | 52 / 42 / 7 | 0.323, 0.049 [−0.056, 0.164] | `ps`; +0.002 [−0.035, 0.049], −0.003; 1.000 | +0.041 [−0.067, 0.159], −0.215 | `ddm`; 0.072 [−0.039, 0.174]; 1.000; −0.040 | `REF` | none |
| Other | 66 / 42 / 7 | 0.438, −0.026 [−0.181, 0.118] | `pen`; −0.055 [−0.081, −0.029], −0.044; **0.002** | +0.012 [−0.077, 0.111], −0.120 | `epv`; 0.004 [−0.086, 0.094]; 1.000; −0.104 | `REF` | none |
| **All stocks together** | 406 / 42 / 7 | 0.371, 0.022 [−0.045, 0.090] | `nm`; −0.026 [−0.040, −0.011], 0.025; 0.049 | −0.013 [−0.043, 0.023], −0.060 | `peerPS`; 0.009 [−0.049, 0.067]; 1.000; −0.015 | `REF` | none |
| Oil, gas, mining | 16 / 5 / 7 | — | — | — | — | not decided: under the minimum sizes | — |
| Before profits (pipeline) | 0 / 0 / 7 | — | — | — | — | not decided: under the minimum sizes | — |

"Frozen choice" is the method the selector picks with every development date: the one used on the held-out dates. The
development dErr and IC are the walk-forward series (each date's own choice), which is what step 1 tests.

### Why, group by group

- **Utilities and telecom.** Step 1 passed: the accuracy selector's error was 0.106 below `REF`'s (Holm p 0.002), more
  than 0.03, and its IC (0.088) was above `REF`'s (0.049). It chose the through-cycle set 16 times out of 21 and froze on
  it. Step 2 failed: on 2024–25 the frozen `TC` was 0.111 *further* from the later price than today's method (0.406
  against 0.296), where the rule needed 0.015 closer. So `REF` stays, reported as **"passed in development, not
  confirmed"**. No second option: the best other method by development error, `TC`, is 0.120 from `REF`, not within 0.03.
- **Other.** The selector was 0.055 more accurate (Holm p 0.002, frozen on P/E on 5-year earnings), but its IC (−0.044)
  was below `REF`'s (−0.026), which step 1 forbids. On 2024–25, P/E on 5-year earnings was 0.012 worse than `REF`.
- **All stocks together.** The selector was 0.026 more accurate (Holm p 0.049): certain enough, under the 0.03 minimum
  effect. Its frozen choice, 10-year average margin on today's sales (`nm`), was 0.013 closer on 2024–25, interval
  [−0.043, 0.023]. No second option: `nm` is 0.033 from `REF` by development error, just outside 0.03.
- **Semiconductors.** `REF` here is rule S (`pgp`, live since 2026-12-01). No selector beat it in development. The second
  option is **`nm`**, by §8.2.2: it is first in the frozen development ranking (0.372 against `REF`'s 0.382) and 0.028 from
  `REF` on 2024–25 (0.699 against 0.670), both within 0.03. It does not rank better: IC −0.033 in development, −0.152 on
  2024–25. It is the "about as accurate" switch, not a better one. Rule S and this result agree: the default stays `pgp`.
- **Instruments and medical.** The second option is **`evgp`** (EV ÷ gross profit against its own history, new): first in
  the frozen development ranking (0.403 against `REF`'s 0.423), and 0.0300 closer than `REF` on 2024–25 (0.596 against
  0.626; the unrounded difference is just under 0.03). The walk-forward selector itself did badly here (dErr +0.124) because it chose other models in
  earlier years. Only 13 development test dates, 22 stocks and 6 held-out dates with 12 stocks: thin.
- **Aerospace.** The frozen choice (`nm`) was 0.169 closer on 2024–25, but its development record was +0.008, so step 1
  failed. A held-out gain alone does not adopt anything.
- **Software, pharma, machinery, financials, consumer.** The selector's development gain was under 0.03 or not
  certain (financials −0.049 with Holm p 0.303; software −0.041 and machinery −0.026 with Holm p 1.000), and each frozen
  choice was further from the later price than `REF` on 2024–25 (+0.037 to +0.063). No second option: the runner-up was
  0.041 to 0.082 from `REF` by development error.
- **Not decided.** Oil, gas and mining had 5 development test dates (12 needed), as §2 foresaw (it expected about 3).
  The pipeline group's dates start in 2021, too late for 8 training dates before 2023-03. Instruments and medical, which
  §2 expected to fall short (about 10), reached 13 and was decided.

## The ranking arm: no second option from ranking

`WF2_IC` passed the ranking test in no group (every Holm p 1.000). Its development IC was between −0.197 and 0.072.

One new candidate passes the ranking arm on its own (§8.3): **`evebit` in utilities**, IC 0.167 [0.089, 0.249], Holm p
0.002. It is listed for the owner as "passes on its own; not chosen walk-forward": the walk-forward selector froze on it
only at the end, and its walk-forward record was IC −0.010. On 2024–25 its IC was −0.050 [−0.320, 0.286], and its error
was 0.389 worse than `REF`'s. It did not hold.

## All stocks together, and one method per sector (`SECT`)

- **One method for all stocks** (`ALL`): see the table. No default, no second option.
- **One method per sector** (`SECT`, each stock-date valued by its own group's accuracy-selector pick): development error
  0.027 below `REF`'s [−0.036, −0.018], Holm p 0.002. That is certain, but under the 0.03 minimum effect, so `SECT` does not
  pass on its own. Its IC was 0.022, equal to `REF`'s.
- **`SECT` against `ALL`'s own selector:** development error −0.001 [−0.012, 0.011], IC −0.003 [−0.024, 0.015]. Per
  sector and one-for-all are indistinguishable.
- **On 2024–25:** `SECT` was 0.014 *further* than `REF` [−0.019, 0.052], while `ALL`'s frozen `nm` was 0.013 closer.

## Shrinking toward the price (`SHR_AZ`, `SHR_IC`)

The fitted weight on the valuation, frozen at the end of development, was below 0.25 in every decided group and in
`ALL`. For `SHR_AZ` it was w = 0 in aerospace, consumer, financials, software, utilities and `ALL`, and 0.05 to 0.15 elsewhere;
`SHR_IC`'s was 0 to 0.10. With
w = 0 the "blend" is the price with drift (`ND`).

Both pass the accuracy arm on their own in 8 of the 11, with errors 0.12 to 0.23 below `REF`'s (Holm p 0.002). The three
where they do not are aerospace, instruments and software. On 2024–25 they were 0.09 to 0.44 closer than `REF`.

By §8.1's rule for a shrunk winner, this reads: **today's price, with drift, is the better estimate of the price a year
later in every group; the valuations add little.** It is not offered as a valuation.

## The new candidates on their own (descriptive)

Development dErr against `REF`, by group. The detailed IC and the held-out values are in the full tables.

- **`pcfo`** (P/CFO against its own history) was the best new candidate by development error in 5 of the 11. It passes
  the accuracy arm on its own in three groups (§8.3):
  - software −0.068, Holm 0.002, but its IC is below `REF`'s;
  - consumer −0.034, Holm 0.002, its IC also below `REF`'s;
  - "Other" −0.062, Holm 0.002, with its IC above `REF`'s.

  None held on 2024–25: +0.061, +0.066 and +0.028.
- **`evebit`, `evgp`, `mrm`:** within about ±0.05 of `REF` in most groups. None passes an arm on its own, apart from
  `evebit`'s IC in utilities (above).
- **`wEVS`, `wPB`, `peerEVEBIT`** (the cross-sectional fits): further from the later price than `REF` almost everywhere,
  by up to +0.31. Financials' `wEVS` was −0.02 (Holm 0.037), under the minimum effect.
- **`ri`** (residual income): far below the market everywhere, with dErr +0.17 (financials) to +1.44 (consumer). Book
  value plus a fading excess return values these companies at a fraction of their prices.
- **Talk's methods** (`TALK`, `TALK50`, comparison only): no better than in addendum 1. In semiconductors, for example,
  their development dErr against rule S was +0.062 and +0.076.

## The gap dates (2023-06 to 2023-12; reported only)

On the 3 gap dates the walk-forward accuracy selector was closer than `REF` in 7 of the 10 decided entries with gap
dates (`ALL` counted), from −0.116 (Other) to −0.009 (consumer). It was further in pharma (+0.157), software (+0.079)
and semiconductors (+0.002). Aerospace had no gap date with 8 stocks; instruments had one. Price with drift was closer than `REF` in every group. These dates decide nothing (§2).

## What was seen already, and what is clean

- **Seen before this addendum.** The original study and addendum 1 scored today's method and the 48 original candidates
  on every date to 2025-09, so on the held-out years too. Rule S was adopted from those results.
  - So the held-out check is **not clean** for any frozen choice that is one of the 48. That covers utilities' `TC`,
    semiconductors' second option `nm`, and every `WF2_IC` pick except utilities' `evebit`.
  - It is not clean for `REF` in semiconductors either.
  - What is new for these is only that a development-only selector chose them.
  - The protocol's author knew the earlier results when writing it (protocol §0).
- **Clean.** The 10 new candidates, the two selectors over the larger pool, `SECT` and `ALL`: no number of these existed
  before this run.
  - The held-out result for instruments' second option `evgp` is therefore clean.
  - So is utilities' `evebit` failure on 2024–25.
  - So is `SECT`'s held-out +0.014.
- **Partly seen.** The 2024–25 years were inside the full-period numbers already seen for `TC`, but how `TC` did on
  those years alone, and that a development-only selector would choose it, had not been computed before.

## The earlier studies, rerun

- **Unchanged by the new code.** On the same inputs, the original study and addendum 1 give byte-identical numbers under
  the implementation commit and under 62c9782 (the protocol's commit): every candidate, every group, every p-value and
  every decision. A test checks the same on synthetic data.
- **Changed by the rebuilt statements.** The SEC statements were rebuilt at 13:46 UTC, after the earlier runs (09:10).
  Every decision of the original study and of addendum 1 is the same: semiconductors still adopt `pgp` by the accuracy
  rule, every other group keeps today's method, and no talk candidate passes. Headline numbers moved:

| group | stocks / test dates | today's method: error | IC | Holm p (IC, error selector) |
|---|---|---|---|---|
| Software | 65/42 → 62/42 | 0.492 → 0.485 | −0.014 → −0.010 | 0.685, 0.112 → 1.000, 0.853 |
| Semiconductors | 46/46 → 45/45 | 0.536 → 0.535 | −0.135 → −0.170 | 1.000, 0.002 → same |
| Pharma, biotech | 27/42 → 24/42 | 0.349 → 0.330 | −0.018 → −0.014 | 1.000, 1.000 → same |
| Aerospace | 18/31 → same | 0.407 → 0.409 | 0.073 → 0.061 | same |
| Machinery, hardware | 50/48 → 49/48 | 0.414 → 0.416 | 0.023 → 0.025 | same |
| Instruments, medical | 23/20 → same | 0.506 → 0.505 | 0.050 → 0.050 | same |
| Oil, gas, mining | 18/13 → 18/14 | 0.325 → 0.298 | 0.034 → 0.114 | 0.853, 1.000 → 1.000, 1.000 |
| Financials | 52/52 → 51/52 | 0.420 → 0.415 | 0.003 → 0.004 | 1.000, 0.078 → 1.000, 0.080 |
| Utilities, telecom | 25/36 → 25/31 | 0.342 → 0.347 | 0.003 → 0.033 | 1.000, 0.643 → 1.000, 1.000 |
| Consumer | 57/52 → 56/52 | 0.332 → 0.333 | 0.004 → 0.014 | same |
| Other | 69/52 → same | 0.446 → 0.451 | −0.003 → −0.041 | 1.000, 0.002 → same |

  Nearly every candidate-level number moved a little, for the same cause. The full before-and-after tables are kept with
  the run, outside the repository.
- **Why this addendum's numbers differ from the original results.** None of them compares one to one with
  `RESULTS-VALUATION-BACKTEST.md`, for two reasons:
  - `REF` carries rule S, so in semiconductors and `ALL` every candidate falls back to `pgp`, not the old method;
  - the decision period ends at 2023-03.

## Limits (the protocol's §4, read beside every number)

- **The list is today's list.** No failed or delisted company is in it.
- **Short price histories.** 399 of the 585 stocks have prices only from 2020-11. Development groups before 2021 hold
  9 to 24 stocks a date.
- **No forecasts.** Forward P/E, forward P/S and the sales DCF cannot be rebuilt by date.
- **Industries.** Industry multiples, `peerEVEBIT`, `wPB` and `wEVS`'s dummies use the SIC group, not TradingView's
  industry.
- **Today's SIC**, not the SIC at each date.
- **The held-out check is two years.** It is 7 overlapping dates, with outcomes from 2025-03 to 2026-09. Its intervals are
  over stocks only and say nothing about whether 2024–25 was a typical market.
- **Thin groups.** Aerospace had 25 development test dates and 15 stocks; instruments and medical had 13 and 22.

## Addendum: how the run was made

- **Code.** From a clean worktree of 4b647d1, the implementation commit. It changes only
  `scripts/backtest/valuation-bt.js` and its tests over 62c9782. `npm test` passed in the repository (912 tests) and in
  the worktree (`test/valuation-bt.test.js`, 22). Today's method is the site code committed at 4b647d1. Uncommitted edits
  by other sessions to `scripts/site/*` could not enter.
- **Inputs, outside the repository.** These are the same sources as the earlier runs:
  - the saved SEC statements, copied before the run (written 2026-12-01 13:46–13:47 UTC);
  - the export's monthly closes (written 2026-11-29) and rule H's change months (written 2026-12-01 01:04 UTC);
  - the SEC company facts already saved (no new SEC request);
  - the repository's daily and monthly bars.
- **Command:** `node scripts/backtest/valuation-bt.js run --stmt <copy of secstmt/out/stocks> --px <export>/cache --change
  <export>/azchange/rows.json --facts <secstmt>/cache --out <scratchpad>/results`.
- **Run time: 2 min 49 s.** That is 21 s to rebuild the stock-dates and 145 s for the analyses (the original study,
  addendum 1 and addendum 2), inside the protocol's 2–4 minutes. The baseline rerun of 62c9782 took 48 s. Both ran with
  no other heavy job running.
- **Readings of the protocol, fixed in the implementation commit before the run.** These are not POST-HOC; stated so they
  can be checked.
  1. `ri`'s B₋₁ is the total equity of the fiscal year before the latest filed one (the beginning of the 12-month
     window), else B.
  2. EV counts a missing debt as 0, as the engine's EV does. `wEVS` needs debt present, because debt ÷ assets is a
     regressor.
  3. The 3-year sales CAGR uses filed fiscal years: the latest year with sales against three years before.
  4. Every same-date fit uses all stocks rebuilt at that date, grouped by the SIC groups. `peerEVEBIT`'s harmonic mean
     leaves out Financial-profile stocks, which it does not value.
  5. The new own-history candidates give no value under rule H3's cut, as `aziz.js` does for its own-history models.
  6. The gap dates use walk-forward choices trained on development dates only (≤ d − 4).
  7. §8.2.2's runner-up is the best-ranked entry of the frozen development ranking (`REF` included) that is neither the
     default nor a form of it. The forms of `REF` are `AZ`, or `pgp` in semiconductors, with their 50/50s and the `TOP`
     mixes that hold them. "Within 0.03" means an absolute difference under 0.03, on the ranking's mean error and on the
     held-out mean per-date error.
  8. `TALK50` is 50% `TALK` + 50% the pre-rule-S method, as in addendum 1.
  9. `SHR_IC`'s IC exists only on dates where w > 0. At w = 0 it ranks nothing.
- **Deviations from the protocol: none.** No code, parameter, candidate, group or rule was changed after the run, and no
  number here is POST-HOC.
- **Nothing is applied to the site.** The two second options (`nm` for semiconductors, `evgp` for instruments and
  medical), utilities' unconfirmed `TC` and utilities' `evebit` ranking result go to the owner first (§8.3).

## POST-HOC fix, 2026-12-01 (after these results)

A bank that tags its preferred stock only as `PreferredStockLiquidationPreferenceValue` (JPMorgan, for one, since
2009) had no preferred deducted from equity in the talk's price-to-tangible-book method, so its tangible book was
overstated. `TAGS.preferred` in scripts/backtest/valuation-bt.js now also reads that tag. Rerun on the same inputs:
TALK and TALK50 moved by at most 0.001 in an IC or an interval bound; every other number is identical and no decision
changes.

## POST-HOC correction, 2026-12-01: look-ahead removed

**What was wrong.** The independent code review of 2026-12-01 (finding 6) found a look-ahead in the own-history
medians. In each month of their 60-month window, `ownMedian` (`scripts/site/models.js`) and this harness's `ownEV` read
the fiscal year *labelled* "that calendar year − 1". Some years are labelled by the year they start (Oracle's "2025" ends
31 May 2026), so a month could read a year not yet ended or filed.
- `ownMedian` feeds `REF`, every own-history model, `pcfo` and `mrm`. It was fixed in adb1795: a year is read from 3
  months after its own end.
- `ownEV` feeds `evebit` and `evgp`. It now uses the same rule (faaeb15, test written first: changing a fiscal year
  changes no value at a date before its end plus 3 months).

The protocol is unchanged.

**The rerun.** Exactly this addendum's inputs: the statements copied at 13:46 UTC, the export's closes and rule H's
change months, and the saved company facts. Command as above, `--out` a new directory. The code before the fix
(f06b8cf) reproduces every published number of this file byte for byte. The fixed code is faaeb15. Run time: 2 min 41
s (23 s for the stock-dates, 135 s for the analyses), with no other heavy job running.

**Decisions, before → after.**

| group | default | second option | the closest numbers, before → after |
|---|---|---|---|
| Software | `REF` → `REF` | none → none | `WF2_ERR` (`pcfo`) dErr −0.041 → −0.043, Holm 1.000 → 0.320; held-out +0.061 → +0.025 |
| Semiconductors | `REF` (rule S) → `REF` (rule S) | **`nm` → none** | `nm` against `REF`: development 0.372 vs 0.382 → 0.377 vs 0.378; held-out 0.699 vs 0.670 → 0.672 vs 0.630 |
| Pharma, biotech | `REF` → `REF` | none → none | `WF2_ERR` dErr −0.046 → −0.052, Holm 1.000 |
| Aerospace | `REF` → `REF` | none → none | `WF2_ERR` (`nm`) dErr +0.008 → +0.016; held-out −0.169 → −0.170 |
| Machinery, hardware | `REF` → `REF` | none → none | `WF2_ERR` (`pgp`) dErr −0.026 → −0.018, Holm 1.000 |
| Instruments, medical | `REF` → `REF` | **`evgp` → `evgp`** | `evgp` against `REF`: development 0.403 vs 0.423 → 0.398 vs 0.424; held-out 0.596 vs 0.626 → 0.613 vs 0.641 |
| Financials | `REF` → `REF` | none → none | `WF2_ERR` (`B50_ps`) dErr −0.049 → −0.051, Holm 0.303 → 0.199 |
| Utilities, telecom | `REF`, `TC` passed in development, not confirmed → the same | none → none | `TC` dErr −0.106 → −0.101, Holm 0.002; held-out +0.111 → +0.112 |
| Consumer | `REF` → `REF` | none → none | `WF2_ERR` (`ps`) dErr +0.002 → +0.003 |
| Other | `REF` → `REF` | none → none | `WF2_ERR` (`pen`) dErr −0.055 → −0.045, Holm 0.002 → 0.008; IC −0.044 → −0.030, still below `REF`'s −0.021 |
| All stocks | `REF` → `REF` | none → none | `WF2_ERR` (`nm`) dErr −0.026 → −0.023, Holm 0.049 → 0.661 |
| Oil, gas, mining; before profits | not decided → not decided | — | — |

- **Semiconductors: rule S holds; the second option `nm` falls.** No selector beats `REF` in development, before or
  after. `REF`'s own held-out error improved with the fix (0.670 → 0.630), so `nm` is now 0.042 behind it on 2024–25,
  outside the 0.03 of §8.2.2. Semiconductors have no second option. `nm` also keeps rule E's own label look-ahead
  (`throughCycle`'s `ufy` in `sector.js`, review finding 6, not changed here).
- **Instruments and medical: `evgp` holds, thinly.** It is still first in the frozen development ranking, and 0.0288
  closer than `REF` on 2024–25 (within 0.03). Its lead over the next entry, `pfcf`, is 0.001 (0.398 against 0.399). With
  only `ownMedian` fixed and `ownEV` not yet (commit 9b318d2), the second option here was `pfcf`; it is `evgp` again
  only with both fixed. It rests on 13 development dates, and now 21 stocks (was 22).
- **Unchanged:** no ranking selector passes (every `WF2_IC` Holm p 1.000). `evebit` in utilities still passes the
  ranking arm on its own: IC 0.167 → 0.169 [0.092, 0.248], Holm 0.002. `pcfo` still passes the accuracy arm on its own
  in software (−0.068 → −0.063), consumer (−0.034 → −0.039) and "Other" (−0.062 → −0.069), all Holm 0.002. `SECT`:
  −0.027 → −0.023, Holm 0.002, still under 0.03; held-out +0.014 → +0.015. `SHR_AZ` and `SHR_IC` still pass the
  accuracy arm in 8 of 11 with weights of 0 to 0.15: today's price with drift is closer to the price a year later than
  `REF` in every group and both periods, and no method is closer than it, before and after.
- **Fewer stock-dates.** A year is now read up to a year later, so some early dates lose the 12 months a median needs:
  software 56 → 54 stocks, instruments 22 → 21, all stocks 406 → 403.

**Nothing is applied to the site.** Rule S stays. The second options shown on the site (`nm` for semiconductors,
`evgp` for instruments and medical) are unchanged in code. Whether to drop semiconductors' `nm` is the owner's call.

## Second POST-HOC correction, 2026-12-01: the through-cycle models' look-ahead removed

**What was wrong.** The section above left rule E's own look-ahead in place: `nm` and `pen10` (`scripts/site/sector.js`
`throughCycle`) read each month's fiscal year by its label (`ufy`: the year labelled with the month's calendar year from
May on), so a December year was read from the May of its own year. They now read the latest year usable that month,
from 3 months after its own end (`models.js` `yearAt`), as `ownMedian` and `ownEV` do (efa5110, test first). This
reaches `nm`, `pen10`, `TC`, `B50_nm` and the `TOP` mixes that hold them. The protocol is unchanged.

**The rerun.** Exactly the inputs of the section above, the same command, from a clean worktree of efa5110: 162 s, with
no other heavy job running. "Before" is that section's faaeb15 run.

**Decisions that changed, before → after.**

| group | second option | the numbers (mean per-date error; "within" = absolute difference under 0.03) |
|---|---|---|
| Semiconductors | none → none | runner-up `nm`: development 0.377 → **0.350** against `REF`'s 0.378 (within); held-out 0.672 → **0.660** against 0.630: **0.0305 behind**, outside 0.03 |
| Instruments, medical | **`evgp` → none** | the runner-up is now `nm`: development **0.391** against `REF`'s 0.424 (0.033 apart), held-out 0.604 against 0.641 (0.038 apart): not within 0.03. `evgp` itself is unchanged (0.398, 0.613) but now ranks second to `nm` |
| All stocks | **none → `nm`** | `nm`: development 0.328 against `REF`'s 0.358 (**0.0299**, within by 0.0001), held-out 0.474 against 0.483 (within) |

- **Semiconductors.** `nm` improved in development but stays outside 0.03 on 2024–25, by 0.0005. No second option, as in
  the section above. Rule S (`REF` = `pgp`) holds.
- **Instruments and medical.** By reading 7 (fixed before the first run), the runner-up is the best-ranked entry that is
  not the default. `nm` overtook `evgp`. It is too far from `REF` to be "about as accurate", and step 1 did not pass
  (the walk-forward selector's dErr +0.130, Holm 1.000), so there is no second option. The protocol's own words ("the
  method ranked second … counting `REF` as one of the entries") would name `evgp` here, which is within 0.03 on both
  (0.026 and 0.029). The rule as implemented and used for every published decision is applied.
- **All stocks.** `nm` is now "about as accurate" as `REF` over the pool, by 0.0001. The site has no all-stocks second
  option. Under §8.2, nothing is applied by this rule alone. The owner decides.

**Unchanged decisions, numbers that moved.**
- Utilities: still "passed in development, not confirmed": `TC` dErr −0.101 → −0.095, Holm 0.002; on 2024–25 +0.112 →
  +0.047 further than `REF`.
- Aerospace: frozen `WF2_ERR` `nm` → `TC`, dErr +0.016 → −0.003; held-out −0.170 → −0.136. Step 1 still fails.
- Financials: `WF2_ERR` (`B50_ps`) Holm 0.199 → 0.162; frozen `WF2_IC` `TOP5` → `TOP3`.
- "Other": `WF2_ERR` (`pen`) Holm 0.008 → 0.006, IC still below `REF`'s.
- `SECT`: −0.023 → −0.026, Holm 0.002, still under 0.03; held-out +0.015 → +0.011; against `ALL`'s selector 0.000 →
  −0.009 [−0.019, 0.001].
- No ranking selector passes. `SHR_AZ` and `SHR_IC` pass the accuracy arm in the same groups with the same weights.

**Applied to the site (the instruction for this rerun: apply §8.2 mechanically to the two second options already on the site): both withdrawn.**
`scripts/site/views.js` `SECOND` is empty, with semiconductors' `nm` and instruments' `evgp` kept as `WITHDRAWN`. The
stock page's switch offers Aziz Value and the sector analysts' view only, and says: "No second option: since the test
was corrected for a look-ahead (1 Dec 2026), no method passes its rule for one in any sector." Rule E and rule M's
producers on the site now use the corrected `pen10` and `nm` (`sector.js` r6).
