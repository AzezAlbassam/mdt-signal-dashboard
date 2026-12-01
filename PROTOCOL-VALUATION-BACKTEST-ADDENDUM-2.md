# Valuation backtest by sector, addendum 2: searching further for the most accurate valuation per sector — pre-registered

**Written 2026-12-01, before any result of this addendum exists.** Plan item D5 (`progress/AZIZVALUE-PLAN.md`). The owner,
2026-12-01: «بالنسبه للتقييم ابيك تتعمك اكثر ونطلع ادق شي لكل قطاع او لكل الاسهم نصير نختار بين خيارين مثلا يمدينا نبدل
بالنهايه نبي نوصل للادق او الاصح» — go deeper and find the most accurate valuation for each sector, or for all stocks; we
can choose between two options and switch; in the end we want the most accurate, the most correct one.

This file fixes in advance the question, the new candidates, the groups, the selection, the statistics, the decision
rule and what is reported. It is committed before the harness can compute any new candidate. It is never edited
afterwards. Anything changed after the first run goes in a later addendum marked POST-HOC, with its reason.
`PROTOCOL-VALUATION-BACKTEST.md` (the original, "the protocol") and `PROTOCOL-VALUATION-BACKTEST-ADDENDUM-1.md`
("addendum 1") are unchanged. Where this file says nothing, the protocol's rule applies.

## 0. What is known, and what has already been seen

Known from `RESULTS-VALUATION-BACKTEST.md` and `RESULTS-VALUATION-BACKTEST-ADDENDUM-1.md` (2010–2025, point in time):

- **Price beats every valuation.** In every group, no valuation was closer to the price a year later than today's price.
  Today's price was 0.08 to 0.21 log points closer than today's method.
- **Semiconductors switched.** Gross profit against its own history (`pgp`) beat the old method on accuracy (error
  −0.085 [−0.119, −0.053]). It has been live since 2026-12-01 as rule S (`scripts/site/sector.js`, `aziz.js`).
- **Today's method ranked semiconductors backwards.** Its IC there was −0.135 [−0.240, −0.025].
- **No IC selector passed in any group.**
- **The talk's sector methods passed nowhere.** Neither `TALK` nor `TALK50` passed in any group.

**What has been seen.** The original study scored today's method and its 48 candidates on every date from 2010-03 to
2025-09. So the held-out period below (§2) is not unseen for those. It is unseen for everything new here: the ten new
candidates and the selectors run over the larger pool. Before this commit, no code to compute any new candidate
existed. No value, error, IC or p-value of any new candidate was computed or looked at, on any stock.

## 1. The question, in two parts

For each sector group, and for all stocks together (§3), which valuation is best on each of two measures, out of sample?

- **(a) Accuracy:** the median |ln(value ÷ the close 12 months later)|, as in the protocol §6.
- **(b) Ranking:** the Spearman IC between ln(value ÷ price) and the next 12-month total return, within the group, as in
  the protocol §6.

The second question is whether the best method beats today's method by enough, with enough certainty, to change what
the site shows.

- **Accuracy picks the site's default.** The owner's aim, in his words and in plan D5, is "the closest to the price a
  year later". IC is reported beside it everywhere, and a method that is more accurate must not rank worse than today's
  (§8).
- **Ranking can earn a second option.** Ranking matters to an investor even when the level is off. So the best ranker can
  be offered as a switch (§8.2). It never becomes the default.
- **A second option is offered as a switch** in one of two cases, written in §8.2:
  - the best-ranking method passes the ranking test and differs from the default;
  - otherwise, the runner-up in accuracy is within 0.03 of the default, the study's own minimum effect.

## 2. Dates: development, a gap, and a held-out period

The evaluation dates are the protocol's 63 quarter ends, 2010-03 to 2025-09 (indices 0 to 62). The outcome is the
close 12 months later, and the horizon is H = 4 dates.

| period | evaluation dates | indices | outcomes end by | used for |
|---|---|---|---|---|
| **development** | 2010-03 … 2023-03 | 0–52 | 2024-03 | walk-forward selection, every test, the decision |
| **gap** | 2023-06, 2023-09, 2023-12 | 53–55 | 2024-12 | scored and reported only; no choice, no test |
| **held-out** | 2024-03 … 2025-09 (7 dates, outcomes 2025-03 … 2026-09) | 56–62 | 2026-09 | confirming the development choice only |

- **The held-out years** are evaluation dates in 2024 and 2025, with outcome prices from March 2025 to September 2026.
  - Nothing learned, chosen or tuned uses them. Every choice for the held-out dates is frozen with the development dates,
    whose outcomes were all known by 2024-03, the first held-out date.
  - Frozen choices include: the selectors' picks, the learned mixes, the shrinkage weights, and which candidate is the
    default and the second option.
- **The gap** stops held-out outcomes from overlapping the outcomes the decision was made on. Without it, they would
  share the same months of market moves.
- **Walk-forward, as in the protocol §2.**
  - At a development date d, anything learned uses only dates at or before d − 4, whose 12-month outcomes were known
    at d. That is data at least a year older.
  - The training window expands. At least 8 training dates are needed.
  - A training outcome never overlaps the outcome it is used for.
- **The development test period** of a group is the dates on which the walk-forward selector has a choice (the
  protocol's rule), cut at 2023-03.
- **Cost of the held-out period, stated now.** It takes 10 of the 63 dates out of the decision. From the protocol's §10
  counts and the original test periods, two groups are expected to fall under the minimum sizes in development:
  - instruments and medical: about 10 development test dates against the 12 required;
  - oil, gas and mining: about 3.

  They then keep today's method (§3). They are still scored, and they are inside the all-stocks run.

## 3. Universe, groups and the reference

- **Universe, stock-dates, point in time.** Exactly the protocol's §3 and §4. A stock-date enters when the pre-rule-S
  method `AZ0` (the protocol's `AZ`) gives a value. `AZG` is used for companies before profits. This keeps the sample
  of every group identical to the earlier studies.
- **Groups.** The protocol's 11 SIC groups and PIPE, with the same minimum sizes, applied to the development period:
  - at least 8 stock-dates for a date to count;
  - at least 15 distinct stocks;
  - at least 12 development test dates with an IC.

  A group under these sizes is "insufficient" and keeps today's method. PIPE is expected to be insufficient again: its
  dates start in 2021. It is reported but not decided.
- **ALL (new): all stocks together.** Every non-PIPE stock-date of the 11 groups, pooled.
  - Its IC at a date is the Spearman correlation across the whole cross-section.
  - Its error is the median over that cross-section.
  - It is decided like a group, with its own walk-forward selectors and its own tests. It answers "one method for all
    stocks".
  - In ALL only, one more tested candidate, `SECT`, values each stock-date by its own group's walk-forward error
    selector's pick at that date (§5.1). It answers "one method per sector". `SECT` against `ALL`'s own selector is
    reported.
- **The reference `REF` is today's method as live on 2026-12-01.**
  - In every group, it is `AZ0` with the sector rules (protocol §5), plus rule S in semiconductors.
  - In semiconductors (SIC 3670–3679, where `ruleOf` gives no other rule), `REF` is `pgp` where `pgp` has a value. Where
    it has none, `REF` is `AZ0`, so that every stock-date has a reference.
  - The share of stock-dates on that fall-back is reported.
  - In PIPE, `REF` is `AZG`.
  - Every candidate with no value of its own at a stock-date takes `REF`'s value, as in the protocol §5.

## 4. Point in time for the new inputs

Every new input is read under the protocol's §4: a figure is used only when it was public strictly before the date,
dated by the filing ledger.

- **New fields.** One field is added to what the harness reads, `total_assets` (already in the saved SEC statements).
  The yearly rows the own-history models read get operating income (EBIT), cash from operations, gross profit, total
  debt, total assets and total equity of that fiscal year.
- **Twelve-month figures.** Each of EBIT, gross profit, cash from operations, sales and net income to common is the last
  four public quarters, else the latest fiscal year (the protocol's rule).
- **Balances.** Debt, equity, assets and shares are the latest public balances.
- **Cross-sectional fits (§5.1: `wEVS`, `wPB`, `peerEVEBIT`)** use only figures and closes at the same date. A fit at
  date d reads no price after d's close.
- **Financial profile.** EV, cash-flow and gross-profit candidates (`evebit`, `evgp`, `pcfo`, `wEVS`, `peerEVEBIT`) give
  no value for a stock in the site's Financial profile (rule F). The site does the same for its cash-flow and
  gross-profit models: a lender's operating cash flow and gross profit do not mean what they mean elsewhere.

## 5. The candidates

### 5.1 New candidates (10, each tested; §7)

"Own history" means the site's own-history rule (`scripts/site/models.js` `ownMedian`):
- the median multiple over the stock's last 60 monthly closes;
- each month's figure taken from the latest fiscal year ending in the calendar year before that month;
- at least 12 months, each multiple at most 100, with rule H's history cut applied.

"EV" is the site's own convention (`engine/fairvalue.js` `multiplesAt`): market cap plus total debt.

| name | value per share | why it is a candidate | sources |
|---|---|---|---|
| `evebit` | (own-history median EV/EBIT × EBIT₁₂ − debt) ÷ shares; EBIT > 0 | the enterprise multiple on operating profit, the strongest valuation ratio for ranking returns in the horse-race studies; uses another base than the site's EV/EBITDA (`ev`) | Gray & Vogel 2012; Loughran & Wellman 2011 |
| `evgp` | (own-history median EV/gross profit × GP₁₂ − debt) ÷ shares; GP > 0 | gross profit is the cleanest profit line (Novy-Marx), and `pgp` (the price form) is what passed in semiconductors; the EV form counts debt | Novy-Marx 2013 |
| `pcfo` | own-history median P/CFO × CFO₁₂ ÷ shares; CFO > 0 | cash flow to price ranked returns in the classic contrarian evidence; cash-flow multiples sit between earnings and book in accuracy | Lakonishok, Shleifer & Vishny 1994; Liu, Nissim & Thomas 2002 |
| `mrm` | sales₁₂ per share × m̂ × own-history median P/E (on yearly net income), with m̂ = m̄ + 0.62 (m₁₂ − m̄): m₁₂ the 12-month net margin, m̄ the median net margin of the last 5 filed fiscal years (at least 3) | profitability reverts toward its mean at about 38% a year, so next year's margin is 62% of today's gap from the norm; values a depressed or peak margin as partly temporary | Fama & French 2000; Nissim & Penman 2001 |
| `ri` | B + ω·aᵉ ÷ (1 + r − ω) per share, with B the latest total equity, aᵉ = net income to common₁₂ − r·B₋₁ (B₋₁ = equity at the previous fiscal year end, else B), r = 9%, ω = 0.62; needs B > 0 and a positive result | residual income: book value plus excess return on equity, fading. ω = 1 − 0.38, the same Fama–French reversion rate, fixed here and not fitted. It is the textbook method for financials (excess return model) | Ohlson 1995; Dechow, Hutton & Sloan 1999; Damodaran 2013; Fama & French 2000 |
| `wEVS` | (exp(fitted ln EV/S) × sales₁₂ − debt) ÷ shares, from one OLS at each date across the universe (non-Financial, EV/S ≤ 100, every regressor present), of ln(EV/S) on group dummies, gross profit ÷ total assets, EBIT margin, 3-year sales CAGR (clamped to [−0.5, 1]) and total debt ÷ total assets; regressors winsorised at the date's 1st and 99th percentiles; needs at least 60 stocks | a "warranted multiple": peers' multiple adjusted for the stock's own growth, profitability and leverage. This one candidate covers three of the ideas: peers cross-sectionally, multiples relative to growth, and quality adjustment (gross profitability) | Bhojraj & Lee 2002; Novy-Marx 2013; Alford 1992 |
| `wPB` | exp(fitted ln P/B) × book a share, from an OLS at each date within the group of ln(P/B) on ROE (ROE₁₂ = net income to common₁₂ ÷ equity, winsorised to [−0.5, 0.6]); B > 0; needs at least 10 stocks in the group-date | price to book judged against return on equity, fitted to the sector's own prices at the date. It is the cross-sectional form of the talk's "P/TBV against ROTE" for banks, and it covers every group | Wilcox 1984; Penman 1996 |
| `peerEVEBIT` | (H × EBIT₁₂ − debt) ÷ shares, H the harmonic mean of EV/EBIT of the group's stocks at the date (EBIT > 0, EV/EBIT ≤ 100, at least 5) | a sector multiple applied cross-sectionally, on the base and with the averaging the multiples literature finds most accurate among trailing measures (the site's `peerPE`, `peerPS` use the median) | Liu, Nissim & Thomas 2002; Alford 1992 |
| `SHR_AZ` | P · exp(a + w · ln(REF ÷ P)) | a shrinkage blend: today's method pulled toward the price (with the group's drift), to the degree past outcomes say. Forecasts that beat "no change" are rare out of sample, and combining a model with the naive forecast is the standard remedy | Bates & Granger 1969; Welch & Goyal 2008; Campbell & Thompson 2008 |
| `SHR_IC` | the same, with the base being the method the IC selector `WF2_IC` picks at that date | the best-ranking method's ranks with a level near the price: an answer to both questions at once | as `SHR_AZ` |

**The shrinkage fit (`SHR_*`), walk-forward.**
- At each date, on the training stock-dates of the group (dates ≤ d − 4), w is chosen from the grid {0, 0.05, …, 1}.
  For each w, a(w) = the median of [ln(P₁₂ ÷ P) − w · ln(base ÷ P)].
- The pair kept is the one with the lowest mean, over training dates, of each date's median |ln(S ÷ P₁₂)|. On ties, the
  larger w wins.
- Within one date, a and w are the same for every stock. So the IC of `SHR_x` equals the IC of x whenever w > 0. With
  w = 0, it is `ND` (the price with drift) and ranks nothing.
- So shrinkage can improve accuracy, never ranking. It is tested on the accuracy arm only.

**The selectors (2, tested), and `SECT` (ALL only).**
- **`WF2_ERR` and `WF2_IC`.** The protocol's two walk-forward selectors (lowest mean training error; highest mean
  training IC), run over the larger pool: the protocol's 46 selectable candidates and the first 8 new candidates of
  the table.
  - `SHR_*` are not in the pool: each is itself built on a choice.
  - At each development date, the choice uses training dates ≤ d − 4. The choice for the held-out dates is the one made
    with every development date.
- **`SECT` (ALL only).** At each date, each stock-date takes the value of its own group's `WF2_ERR` pick. A group that
  is insufficient or has no pick that date takes `REF`.

### 5.2 Kept for comparison only (scored and reported; not tested, not in the pool)

- `TALK`, `TALK50` (addendum 1), with the talk's distinctive methods inside them:
  - justified P/TBV against ROTE for banks;
  - P/FFO against its own history for property trusts;
  - the dividend level against its own history for utilities.

  They failed addendum 1's rule in every group and reach 5 banks, 3 trusts and 7 utilities. `wPB` and `ri` are the
  tested descendants of the banks' method.
- The protocol's 48 candidates and the 2 benchmarks (`N`, `ND`): scored again, descriptive.

### 5.3 Ideas judged and dropped (stated now, with the reason)

- **PEG-like multiples on the stock's own growth (P/E ÷ growth against its own history; EV/S ÷ growth).** The PEG is a
  ranking device built on expected growth from analysts' forecasts (Easton 2004), which are not saved point in time.
  - Trailing growth is a weak stand-in. Dividing by it is unstable when growth is near zero.
  - The trailing PEG (`peg`, Lynch) was already among the 48 and reaches 38% of stock-dates.
  - Growth enters instead as a regressor in `wEVS`, where near-zero growth does no harm.
- **Forward multiples, analysts' residual income (Frankel & Lee 1998), the sales DCF.** These need forecasts as they
  stood at each date. Those are not saved (protocol §4.3).
- **A separate "quality-adjusted" multiple** (for example P/B or EV/S scaled by gross profitability, Novy-Marx 2013;
  Asness, Frazzini & Pedersen 2019). It is folded into `wEVS`, where gross profitability is a regressor. One candidate
  instead of two keeps the tested family smaller (§7).
- **Own-history EV/sales.** P/S against its own history is already a candidate. Sales is the weakest base in the
  multiples literature (Liu, Nissim & Thomas 2002).
- **Weights learned over many models** (a regression of the later price on every model, stacking). With a short sample,
  estimated combination weights lose to simple averages out of sample: the forecast-combination puzzle (Smith & Wallis
  2009). The equal-weight blends (`EW`, `MED`, `B50_*`) and the light learned mixes (`TOP2`, `TOP3`, `TOP5`, `IEW`) are
  already in the pool.
- **Reserve value, AFFO, pipeline value.** Not available point in time (addendum 1 §4, and its results: the reserve
  value never reached the scored sample).
- **A fitted ω or a fitted reversion rate.** One literature value (0.62 = 1 − 0.38) is used for both `mrm` and `ri`.
  Fitting it would add a parameter to choose.

## 6. Scores

The protocol's §6, unchanged, on the common stock-dates:
- accuracy: the pooled median, and the mean over dates of each date's median, the tested form;
- IC: the mean over dates;
- the hit rate and the coverage.

Each is computed separately for the development test period, the gap and the held-out period. `REF`, `N` and `ND` are
reported beside every candidate. Every chart or table that carries a message in the results is drawn with the owner's
`five-c-charts` skill (CLAUDE.md).

## 7. Statistics, and the many-candidates problem

- **Block bootstrap (development).** The protocol's §7: blocks of 4 consecutive date indices, resampled with replacement,
  seed 20261201, the same resamples for every series of a group, so differences are paired. Percentile 95% intervals.
  One-sided p = (1 + draws on the wrong side) ÷ (B + 1).
- **The tested family F, fixed now.** In every decided group and in ALL:
  - **Accuracy arm** (one-sided p for "error below `REF`"): the 10 new candidates and `WF2_ERR`.
  - **Ranking arm** (one-sided p for "IC above 0"): the 8 new candidates with ranks of their own (not `SHR_*`) and
    `WF2_IC`.
  - **`SECT`** in ALL: the accuracy arm.

  That is 20 tests per decided group, plus one. With 9 SIC groups decided, as expected, and ALL, about 201 tests.
- **The count.** The exact count is whatever is decided at run time. Holm's correction is applied once over all of F.
- **Bootstrap draws.** Holm's first threshold is then about 0.05 ÷ 201 ≈ 2.5 × 10⁻⁴. So the series of F are
  bootstrapped with B = 100,000 draws (smallest p ≈ 10⁻⁵), not 10,000. Descriptive series keep B = 10,000.
- **Many candidates, handled two ways.**
  1. **Holm across every candidate × group × arm in F.** Any test that passes holds with a family-wise error of at most
     5%, however many candidates were tried. The selectors' own choices among 54 methods are out of sample by
     construction, and they are in F as well.
  2. **The held-out period (§2), with every choice frozen.** It is not used for any choice. It checks that what passed
     in development still holds on 2024–2025.
- **The held-out check (no p-value; said now).** The 7 held-out dates overlap by 3 quarters each. That is about two
  independent years, and their block bootstrap would have 2 blocks. So the held-out check is a pre-set direction and
  size, not a significance test (§8).
  - Its intervals are reported from a bootstrap over stocks (each stock with all its held-out dates, 10,000 draws).
  - That interval measures cross-sectional noise only, not the luck of those two years, and is labelled so.
- **Thresholds**, as in the protocol §7 and §8:
  - accuracy: a mean per-date error at least 0.03 below `REF`'s;
  - ranking: a mean IC of at least 0.05;
  - certainty: Holm p < 0.05.

## 8. Decision rule

For each group that meets the minimum sizes in development, and for ALL:

### 8.1 The default (accuracy first)

**Step 1, development.** `WF2_ERR` passes the accuracy arm when all of these hold:
- its development mean per-date error is below `REF`'s with Holm p < 0.05 over F;
- the difference is at least 0.03;
- its development mean IC is at least `REF`'s.

**Step 2, held-out.** The choice `WF2_ERR` made with every development date (one named method, frozen with its
parameters) must also hold on the held-out dates:
- its mean per-date error is at least 0.015 below `REF`'s (half the minimum effect);
- its mean IC is not more than 0.05 below `REF`'s.

**Result.**
- If both steps hold, the site's default for the group becomes that frozen choice.
- If step 1 holds and step 2 fails, it is reported as "passed in development, not confirmed", and `REF` stays.
- Otherwise `REF` stays.

**A shrunk winner.** The frozen choice cannot be a `SHR_*`, because `SHR_*` are not in the pool. A `SHR_*` that passes
on its own, through F (§8.3), is reported with its frozen w.
- With w < 0.25 the price is doing most of the work. That result is reported as "today's price, with drift, is the
  better estimate here; valuations add little". It is not offered as a valuation.

### 8.2 The second option (a switch beside the default)

At most one per group, in this order:

1. **Best ranker.** `WF2_IC` passes the ranking arm in development:
   - its IC is above 0 with Holm p < 0.05;
   - its IC is at least 0.05 and at least `REF`'s;
   - its error is not above `REF`'s.

   Its frozen choice must also have a held-out mean IC of at least 0.025 that is at least the default's, and the choice
   must differ from the default. It is then offered as "best at ranking stocks against each other".
2. **Else, the runner-up.** The method ranked second by frozen development error, in the same ranking `WF2_ERR` uses,
   counting `REF` as one of the entries. It must not be the default, nor a form of it (`B50_` of the default, a `TOP`
   mix containing it, or `SHR_` of it). It is offered as "about as accurate" when:
   - its development mean per-date error is within 0.03 of the default's (closer than the study's own minimum effect,
     so the two cannot be told apart);
   - its held-out mean per-date error is also within 0.03 of the default's.
3. **Else** no second option.

### 8.3 Reported but not adopted by the rule

A new candidate that passes an arm on its own (Holm over F, the arm's thresholds) but is not the walk-forward choice is
listed for the owner as "passes on its own; not chosen walk-forward". Selection here is walk-forward only, so it is not
adopted.

The same applies to:
- `SECT` against `ALL`'s own selector (per sector against one method for all);
- every group's result on the gap dates.

**Nothing is applied to the site by this rule alone.** A default or a second option that passes is put to the owner,
then applied in its own commit. Where semiconductors' result differs from rule S, both are shown to him.

## 9. What is reported, whatever comes out

Including "nothing passes", which is a result.

**For every group and ALL:**
- stocks, stock-dates, development test dates and held-out dates;
- `REF`'s fall-back share (semiconductors).

**For every one of the 62 scored names** (the 48, the 10 new, the 2 new selectors, `SECT` and `REF`), the 2 benchmarks
and `TALK`, `TALK50`, in development, gap and held-out:
- the pooled and per-date error;
- the difference from `REF` [95% interval];
- the mean IC [interval];
- the hit rate and the coverage;
- for F's members, the raw and Holm p.

**Choices and decisions:**
- the walk-forward choices at each date;
- the frozen choices and the `SHR_*` parameters (a, w);
- the decision, the second option, and the reason for each.

**Comparisons:**
- `SECT` against ALL's selector;
- the comparison table of the talk's methods.

The output goes in `<out>/valuation-bt.json` and `<out>/report.txt`. A summary with no ticker goes in
`RESULTS-VALUATION-BACKTEST-ADDENDUM-2.md`, with the protocol's §4 limits printed beside it.
- The full tables name stocks of the owner's list. They stay outside the repository, which is public.
- Every number of the original candidates that differs from `RESULTS-VALUATION-BACKTEST.md` is listed with its cause:
  `REF` now carries rule S, and the saved statements may have been rebuilt since.

## 10. What the harness needs (the implementation commit, after this one)

In `scripts/backtest/valuation-bt.js`, with synthetic-data tests in `test/valuation-bt.test.js`:

1. **New fields.** `total_assets` in `FIELDS`. Per-year `ebit`, `cfo`, `ta`, `debt`, `eq` on the `hist` rows. The
   12-month EBIT, gross profit, CFO, sales, net income to common, and the previous year's equity on the rebuilt stock.
2. **An own-history EV multiple** (`ownMedian`'s rule with EV = close × shares + debt of the same fiscal row), for
   `evebit` and `evgp`. `ownMedian` itself for `pcfo` and `mrm`'s P/E.
3. **The single-stock formulas** `evebit`, `evgp`, `pcfo`, `mrm`, `ri` in `valuesOf`, with the Financial-profile
   exclusions.
4. **The cross-sectional fits** in `panel()`, after every stock of a date is rebuilt (as `peerMedians`):
   - `wEVS`: OLS with group dummies, solved by the normal equations;
   - `wPB`: a simple regression within each group;
   - `peerEVEBIT`: a harmonic mean within each group.
5. **`REF`**: `AZ0` plus rule S (`semiOf` where `ruleOf` gives no rule, as the site does). `AZ0` is kept for the sample
   filter.
6. **The ALL group and `SECT`.** `WF2_ERR` and `WF2_IC` over the larger pool. `SHR_AZ` and `SHR_IC` with their
   walk-forward (a, w) fit.
7. **The periods.** The development, gap and held-out split. Every learned object frozen at the end of development for
   the held-out dates. The stock-cluster bootstrap for the held-out intervals.
8. **The statistics and the rule.** Family F's Holm with B = 100,000 on F's series. The §8 rule. The report.

**Tests:**
- the OLS solver against a known fit;
- the residual-income and margin formulas against hand values;
- the shrinkage fit recovers a known w;
- **no look-ahead:** changing every held-out and gap outcome leaves every development number, every frozen choice and
  every development p-value unchanged;
- the protocol's and addendum 1's numbers on the test fixture stay identical when the new candidates are added.

## 11. The run, and the expected run time

From a clean git worktree of the implementation commit, as for addendum 1:

```
node scripts/backtest/valuation-bt.js run --stmt <secstmt>/out/stocks --px <export>/cache --change <export>/azchange/rows.json --facts <secstmt>/cache --out <dir>
```

- **Today's method is whatever is committed then.** The report states the commit.
- **Inputs.** The report also states the time stamps of the saved statements and of the export.

**Expected run time: about 2 to 4 minutes, at most 10.** The two earlier runs took 49–50 s.
- The added cost:
  - the cross-sectional fits (63 small regressions);
  - the shrinkage grid (21 values of w per date and group);
  - the larger selector pool;
  - the bootstrap of F's series at 100,000 draws (about 20 series × 12 groups).
- Memory stays under 2 GB.

**Not before the implementation is committed.** The run waits until no other heavy job is running.

## 12. Sources

Checked online on 2026-12-01 (title, journal and the claim used):
- Liu, J., Nissim, D. & Thomas, J. (2002). Equity valuation using multiples. *Journal of Accounting Research* 40(1),
  135–172. Forward earnings are the most accurate base. Historical earnings come next, then cash flow and book, with
  sales the worst. The harmonic mean beats the mean and the median.
- Gray, W. & Vogel, J. (2012). Analyzing valuation measures: a performance horse race over the past 40 years. *Journal
  of Portfolio Management* 39(1). EBITDA/TEV ranks returns best, and EBIT/TEV gives nearly identical results.
- Loughran, T. & Wellman, J. (2011). New evidence on the relation between the enterprise multiple and average stock
  returns. *Journal of Financial and Quantitative Analysis* 46(6), 1629–1650.
- Novy-Marx, R. (2013). The other side of value: the gross profitability premium. *Journal of Financial Economics*
  108(1), 1–28. Gross profits ÷ assets predicts returns about as well as book-to-market.
- Fama, E. & French, K. (2000). Forecasting profitability and earnings. *Journal of Business* 73(2), 161–175.
  Profitability reverts toward its mean at about 38% a year, faster below the mean and further from it.
- Dechow, P., Hutton, A. & Sloan, R. (1999). An empirical assessment of the residual income valuation model. *Journal
  of Accounting and Economics* 26(1–3), 1–34. Cited for the residual income method and its fading excess earnings.
  Its own persistence estimate was not checked and is not used: ω comes from Fama & French.
- Damodaran, A. (2013). Valuing financial service firms. *Journal of Financial Perspectives* 1(1), 59–74. For financial
  firms, the excess return model: equity = book value + the present value of expected excess equity returns.
- Bhojraj, S. & Lee, C. (2002). Who is my peer? A valuation-based approach to the selection of comparable firms.
  *Journal of Accounting Research* 40(2), 407–439. A warranted EV/S or P/B from cross-sectional regressions on
  profitability, growth and other drivers.
- Easton, P. (2004). PE ratios, PEG ratios, and estimating the implied expected rate of return on equity capital. *The
  Accounting Review* 79(1), 73–95. PEG is a parsimonious ranking device built on forecast growth.
- Frankel, R. & Lee, C. (1998). Accounting valuation, market expectation, and cross-sectional stock returns. *Journal
  of Accounting and Economics* 25(3), 283–319. V/P from analysts' forecasts predicts long-horizon returns.
- Smith, J. & Wallis, K. (2009). A simple explanation of the forecast combination puzzle. *Oxford Bulletin of Economics
  and Statistics* 71(3), 331–355. Estimated weights lose to equal weights through finite-sample estimation error.
- Harvey, C., Liu, Y. & Zhu, H. (2016). … and the cross-section of expected returns. *Review of Financial Studies*
  29(1), 5–68. Many tried signals call for multiple-testing corrections.

Standard references, cited for a definition or a method and not re-checked online for this file:
- Lakonishok, J., Shleifer, A. & Vishny, R. (1994). Contrarian investment, extrapolation, and risk. *Journal of
  Finance* 49(5), 1541–1578.
- Nissim, D. & Penman, S. (2001). Ratio analysis and equity valuation. *Review of Accounting Studies* 6, 109–154.
- Ohlson, J. (1995). Earnings, book values, and dividends in equity valuation. *Contemporary Accounting Research* 11(2),
  661–687.
- Wilcox, J. (1984). The P/B-ROE valuation model. *Financial Analysts Journal* 40(1), 58–66.
- Penman, S. (1996). The articulation of price-earnings ratios and market-to-book ratios and the evaluation of growth.
  *Journal of Accounting Research* 34(2), 235–259.
- Alford, A. (1992). The effect of the set of comparable firms on the accuracy of the price-earnings valuation method.
  *Journal of Accounting Research* 30(1), 94–108.
- Asness, C., Frazzini, A. & Pedersen, L. (2019). Quality minus junk. *Review of Accounting Studies* 24(1), 34–112.
- Bates, J. & Granger, C. (1969). The combination of forecasts. *Operational Research Quarterly* 20(4), 451–468.
- Welch, I. & Goyal, A. (2008). A comprehensive look at the empirical performance of equity premium prediction.
  *Review of Financial Studies* 21(4), 1455–1508.
- Campbell, J. & Thompson, S. (2008). Predicting excess stock returns out of sample: can anything beat the historical
  average? *Review of Financial Studies* 21(4), 1509–1531.
- Holm, S. (1979). A simple sequentially rejective multiple test procedure. *Scandinavian Journal of Statistics* 6(2),
  65–70.
- Künsch, H. (1989). The jackknife and the bootstrap for general stationary observations. *Annals of Statistics*
  17(3), 1217–1241.
