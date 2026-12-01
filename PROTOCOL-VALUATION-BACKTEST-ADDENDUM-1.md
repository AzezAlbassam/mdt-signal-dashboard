# Valuation backtest by sector, addendum 1: the sector consensus of a talk — pre-registered

**Written 2026-12-01, before any result of this addendum.** It adds one candidate, and its 50/50 blend, to
`PROTOCOL-VALUATION-BACKTEST.md`. That protocol is unchanged. Its results were already public when this was written
(`RESULTS-VALUATION-BACKTEST.md`, commit 88d1fa6), and the single models this candidate is built from (own-history P/E,
EV/EBITDA, DCF) appear in those results. The candidate below is defined from the talk, method by method, not from those
numbers. Anything changed after the first run of this addendum is marked POST-HOC with its reason.

Before this commit the harness was run on real data only to count which stock-dates the candidate can value (§5). No
error, IC, hit rate or p-value of the new candidates on a real stock was computed or looked at.

## 1. Why

The owner sent a talk by a former sell-side and hedge-fund financials analyst. Its claim: each sector has a consensus
valuation method, set by its analysts, and that method is what moves its stocks. His list, in substance:

- Communications: P/E and EV/EBITDA. Consumer discretionary: mostly P/E. Consumer staples: P/E. Materials: P/E.
- Energy: P/E. For oil companies, the value of the oil and gas in the ground, at a conservative and consistent oil price
  (not today's).
- Financials: traditional banks on P/E and on price to tangible book, judged against ROE. His example: one large US bank
  at about 2.4 times tangible book with a high-teens ROE, another at about 0.7 times with an ROE under 10%. Payment
  networks, asset managers and alternative asset managers: P/E.
- Health care: P/E, sometimes EV/EBITDA. Pharma and biotech: the future profitability of the drug pipeline.
- Industrials: P/E and EV/EBITDA. Technology: P/E and EV/EBITDA; fast-growing companies without earnings: DCF.
- Real estate: FFO and AFFO (AFFO the most used). Utilities: P/E and dividend levels.
- Forward P/E, one to two years out, is the most used. He distrusts long DCFs. Valuation matters most in the long term;
  in good times, stories dominate.

The question: does valuing each sector this way beat today's Aziz Value method, by the original protocol's rule?

## 2. What stays exactly as in the original protocol

The universe and its point-in-time rules (§3, §4), the groups and their minimum sizes, the dates and the test period
(§2), the scores (§6), the bootstrap (§7) and the arms and thresholds of the decision rule (§8). The new candidates are
scored on the same test dates and stock-dates as every original candidate. Where they have no value, today's method's
value is used, as for every candidate (§5).

The new candidates are never in the walk-forward selectors' pool. The original study's numbers are therefore unchanged by
this addendum, and a test checks that (`test/valuation-bt.test.js`).

## 3. The candidate `TALK` (the talk's sector consensus), per company by its SIC code

"Own-history" means the site's own model: today's figure times the stock's median multiple over its last 60 monthly
closes, with at least 12 months and each multiple at most 100. "P/E" is the site's `pe` and "EV/EBITDA" its `ev`, after
the page's caps and rule H. When a method combines two models, the value is the plain mean of the ones that have a value.

| the talk's sector | SIC | value |
|---|---|---|
| Banks (traditional) | 6021–6036 | mean of P/E and justified price to tangible book |
| Real estate (property trusts) | 6798 | P/FFO against its own history |
| Oil and gas producers | 1311 | reserve value where tagged (point in time), else P/E |
| Utilities | 4900–4999 | mean of P/E and dividend level against its own history |
| Consumer, materials, energy other than producers, financials other than banks and REITs | 1000–1299, 1381–1499, 1520–1531, 2000–2699, 2800–2832, 2837–2999, 3020–3021, 3100–3399, 3630–3639, 3710–3716, 3940–3949, 5000–5999, 6000–6799, 7000–7299, 7800–7999 | P/E |
| Technology | 3570–3579, 3660–3679, 3820–3829, 7370–7379 | mean of P/E and EV/EBITDA; with no 12-month earnings (EPS ≤ 0), the DCF |
| Communications, industrials, health care (everything else) | all other codes | mean of P/E and EV/EBITDA |
| Any company today's method leaves without a value by rule B, D, N or M (before profits) | | no value (as rule B: the pipeline is not priced by its filings) |

The order of the table is the order of the test: the first matching row wins.

- **Justified price to tangible book** = TBV a share × min(4, (ROTE − g) ÷ (r − g)), with r = 9% and g = 2.5%. These are
  the site's own discount and growth rates and its cap for P/B from ROE, fixed here. A ratio of 0 or below gives no value.
  - TBV = total equity (the statements' figure) − preferred stock (PreferredStockValue) − goodwill (Goodwill) − other
    intangibles (IntangibleAssetsNetExcludingGoodwill, else FiniteLivedIntangibleAssetsNet). A missing tag counts 0.
  - ROTE = the last 12 months' net income to common ÷ TBV.
  - Check: an ROTE of 18% gives 2.38× tangible book and 7% gives 0.69×, the talk's two banks.
- **FFO** = a fiscal year's net income + depreciation and amortisation (the cash-flow statement's line) − gains on sales
  of real estate (GainsLossesOnSalesOfInvestmentRealEstate, else GainLossOnSaleOfRealEstateInvestmentProperty, else
  GainLossOnSaleOfProperties; 0 when none is tagged). The value is the latest year's FFO a share × the stock's
  own-history median price ÷ FFO a share.
- **Reserve value** = (the standardized measure of discounted future net cash flows of proved oil and gas reserves − net
  debt) ÷ shares. That is rule E's reserve value, which the site shows but does not count. It uses the latest 10-K figure
  public before the date and dated within 18 months, the net debt and shares at the date, and needs a positive result.
- **Dividend level** = the last 12 months' dividends a share × the stock's own-history median price ÷ dividends a share.
  That is the site's own-history method on dividends: it needs 12 or more months with a yield of at least 1%.
- **Company facts** (goodwill, intangibles, preferred stock, gains, the standardized measure) come from the SEC company
  facts already saved (`secstmt/cache`, no new request). Each figure is used only when filed strictly before the date
  (the version public then). A balance is used only when dated within 18 months of the date. Only banks, REITs and
  producers read them.

**`TALK50`** = 50% `TALK` + 50% today's method (`AZ`), where both have a value (the owner's 50/50, applied to this
candidate).

## 4. Where the talk cannot be followed point in time (stated now)

1. **Forward P/E** (the most used, he says) needs analysts' forecasts as they stood at each date. They are not saved.
   The stock's own-history P/E on the last 12 months stands in.
2. **AFFO** needs maintenance capital spending, which is not tagged. FFO stands in.
3. **Oil at a conservative, consistent price**: the only tagged reserve value is the SEC's standardized measure, at the
   year's average prices (not a fixed price) and discounted at 10%. Where a producer does not tag it, P/E stands in.
4. **Pharma pipelines** cannot be priced from filings. Companies before profits get no value (rule B). Profitable pharma
   follows health care: P/E and EV/EBITDA.
5. **"Sometimes EV/EBITDA"** in health care is always the mean of P/E and EV/EBITDA, since no rule says when.
   **"Fast-growing without earnings"** is any technology company with 12-month EPS ≤ 0. The engine's DCF needs positive
   free cash flow, so many get no value and fall back to today's method.
6. **The talk's sectors** are mapped from SIC codes, not from the index providers' sectors. A large internet company
   filed under 7370 is technology here, not communications. Both use the same method, so nothing changes.
7. **The horizon** stays 12 months, as in the original protocol. His point that valuation matters most in the long term
   is not tested by this addendum.

## 5. Coverage, measured before this was written (counts only)

On the original protocol's valued stock-dates with a 12-month outcome, the share where `TALK` has its own value:

| | AERO | CONS | FIN | HW | MED | OTHER | PHARMA | PIPE | RES | SEMI | SW | UTIL |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `TALK` own value | 72% | 68% | 65% | 70% | 68% | 65% | 71% | 0% | 60% | 63% | 46% | 79% |

The special methods reach few stocks:
- banks: 5 stocks, justified P/TBV on 247 rebuilt stock-dates;
- REITs: 3 stocks, P/FFO on 93;
- oil and gas producers: 3 stocks with a tagged reserve value, on 69;
- utilities: 8 stocks with a dividend level, on 277.

These are counts of rebuilt stock-dates, before the outcome filter. Their effect can only show inside their groups
(FIN, RES, UTIL), where they are a minority.

## 6. Decision rule (the original §8 arms, unchanged, applied to the two new candidates)

For each group the original protocol decides, against today's method (`AZ`):

1. Adopt the candidate (`TALK` or `TALK50`) on the **usefulness arm** if all hold:
   - its test-period mean IC is above 0 with Holm-corrected p < 0.05;
   - that mean IC is at least 0.05;
   - it is at least today's method's mean IC;
   - its mean per-date error is not above today's method's.

   If both candidates pass, the one with the higher IC is adopted.
2. Else adopt one on the **accuracy arm** if all hold:
   - its mean per-date error is below today's method's with Holm-corrected p < 0.05;
   - by at least 0.03;
   - its mean IC is at least today's method's.

   If both pass, the lower error wins.
3. Else **today's method stays**.

**Holm family**: this addendum's own tests only. In every decided group, each of the two candidates is tested on both
arms: one-sided bootstrap p for IC > 0, and for error below today's method. That makes 4 tests per decided group,
corrected together. The original study's family and decisions are not touched.

Where the original study already adopted a switch (semiconductors: gross profit against its own history), an addendum
adoption in the same group is reported beside it and the owner chooses. Nothing is applied to the site by this rule
alone.

## 7. What is reported

For every group: `TALK` and `TALK50` beside today's method, the price today and the original study's adopted choice.
Each with its pooled median error, mean per-date error and its difference from today's method [95% interval], mean IC
[interval], hit rate, coverage, the addendum's Holm p-values and decision. Also the special methods' own counts.

## 8. The run

From a clean git worktree of this addendum's commit, so that the code tested (the harness and today's method) is what
was committed with it:

```
node scripts/backtest/valuation-bt.js run --stmt <secstmt>/out/stocks --px <export>/cache --change <export>/azchange/rows.json --facts <secstmt>/cache --out <dir>
```

**Today's method is whatever is committed with this addendum.** Between the original protocol's commit (8f660cc) and the
writing of this addendum, `scripts/site/aziz.js` changed only in the wording of the reasons a model has no value (stocks
computed on SEC statements). That does not change any value the harness reads.

When this was written, a rule S for semiconductors (gross profit against its own history as their Aziz Value, the
original study's adopted switch) was being added to `aziz.js` and `sector.js` but was not committed. If it is in the
commit, the semiconductor group's reference is that new method, and the report says so. Every difference between today's
method's numbers here and in the original results is reported with its cause.
