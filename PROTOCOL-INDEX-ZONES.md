# Protocol: index zones tested on past years (AzizValue plan B1)

Written 2026-12-01, before any result on real data, and committed before the code is run on real data. It is never
edited afterwards. Anything changed after a result is seen goes in `RESULTS-INDEX-ZONES.md`, marked POST-HOC with the
reason.

The owner's request (his #10): «منطقة وتختبرها السنين الماضية اللي فاتت… وتحط وين كانت البوكسات بدون ما تغش طبعا،
ونشوف حنا كيف كان أداءها، هل دخل السعر ولا ما دخل، وكيف تفاعل يوم دخل السعر». A zone tested on past years, the boxes
placed where they really were at the time (no cheating), and for each one: did the price enter it, and what did the
price do after it entered. His #11: explain the risk zones and the accumulation zones.

Code: `scripts/site/zones-index.js` (the rules below are copied into its header). Tests:
`test/site-index-zones.test.js`. Data: `scripts/site/data/indexes.json` (public index prices and US consumer prices).

## 1. Data

- Indexes: the S&P 500 (TradingView `SP:SPX`), the Nasdaq-100 (`NASDAQ:NDX`) and the Nasdaq Composite
  (`NASDAQ:IXIC`). ONE `mcp-tv-get-ohlcv` call each: interval `1M`, format `columns`, `count` 8000, `date_from`
  1871-01-01. Each bar's month is the UTC month of its timestamp. The month in progress when the call is made is left
  out (its bar is still forming). Prices are split-adjusted index levels without dividends.
- Consumer prices: FRED `CPIAUCSL` (US CPI, all urban consumers, seasonally adjusted, monthly, from 1947-01), the
  series the site already uses (`scripts/site/market.js`). A month with no published level (October 2025, and the
  newest months) takes the last published level before it. The current vintage is used; real-time vintages (ALFRED)
  are not. This is a known limit: seasonal factors are revised a little each year.
- A month that has no bar (TradingView's early S&P 500 history has holes before 1928) is a gap. Section 3 says when a
  gap matters.

## 2. The two readings, each month, from the past only

Months are numbered in calendar order. `C(k)` is month k's close. The zone of month m is built at the START of month m,
so it may use only:
- the closes of months before m (k <= m - 1), and
- the consumer-price levels published by then: month m - 2 and earlier (each month's CPI comes out in the middle of
  the next month). Call `L(m)` the level of month m - 2.

**Reading 1, the real peak.** Each past close is put in the money of `L(m)`: `C(k) x L(m) / CPI(min(k, m - 2))`. The
real peak `PK(m)` is the largest of these over every month k from the first month with a CPI level (1947-01, or the
index's first month if later) to m - 1. Reading 1 is how far a price is under `PK(m)`.

**Reading 2, the 10-year growth path.** An ordinary least-squares line of `ln C(k)` on k, over the 120 months
k = m - 120 ... m - 1, carried one month on to m: `GP(m) = exp(a + b x m)`. Reading 2 is how far a price is from
`GP(m)`. The line is refitted each month on its own 120 months, so a month never sees a later close.

## 3. When a month has zones (the test period)

Month m has zones when (a) the 120 months m - 120 ... m - 1 all have a close (no gap), and (b) the real peak has been
tracked for at least 120 months, that is m - 120 is at or after the first month with a CPI level. Expected first
months with zones: the S&P 500 1957-01; the Nasdaq Composite 1981-02 (its history starts 1971-02); the Nasdaq-100
about 1995-10 (its history starts about 1985-10). The test period of an index runs from its first month with zones to
its last finished month. The month in progress also gets its boxes (from the finished months), shown as today's
position; it has no close and is not counted.

## 4. The zones (fixed now, not tuned)

Each zone is a band of PRICE for month m, built from section 2. Two accumulation zones below, two risk zones above;
the deeper one of each pair lies inside the other (nested).

| Zone | Month m's close is in it when | Top / bottom of its box |
|---|---|---|
| Accumulation | `C(m) <= min(0.80 x PK(m), 1.00 x GP(m))` | top `min(0.80 PK, GP)`, open below |
| Deep accumulation (inside it) | `C(m) <= min(0.60 x PK(m), 0.80 x GP(m))` | top `min(0.60 PK, 0.80 GP)`, open below |
| Risk | `C(m) >= max(0.95 x PK(m), 1.25 x GP(m))` | bottom `max(0.95 PK, 1.25 GP)`, open above |
| High risk (inside it) | `C(m) >= max(0.95 x PK(m), 1.50 x GP(m))` | bottom `max(0.95 PK, 1.50 GP)`, open above |

In words: accumulation needs BOTH readings to be low (at least 20% under the real peak AND at or under the growth
path); deep accumulation, at least 40% under the real peak AND at least 20% under the path. Risk needs BOTH to be high
(within 5% of the real peak, or above it, AND at least 25% over the path); high risk, 50% over the path. A price in
none of them is "between the zones". The accumulation and risk zones cannot overlap (`0.80 PK < 0.95 PK`).

Why these numbers (chosen before any test, from conventions, not from the data):
- 20% under the peak is the usual definition of a bear market; 40% under the real peak is the risk line the site
  already draws (Cory Cramer's "-40% real", `scripts/site/pace.js`).
- On the growth path, 20% under it and 25% over it are the same distance in growth terms (1 / 0.80 = 1.25); 50% over
  (about two such steps, 1.25² = 1.56, rounded down) marks the far end.
- "Within 5% of the real peak" for risk: the index is at or near its high in today's money, so the risk zone is a
  stretched market near its top, not a market that has already fallen.
- 120 months (10 years): the owner's wording ("its own 10-year growth path").

## 5. What counts as "entered"

Month m ENTERS zone Z when month m's close is in Z (built for month m) and month m - 1 is in the test period and its
close was not in Z (built for month m - 1). Closes are month-end closes, not intramonth highs or lows: the close is a
price one could actually act on once the box was known, and every outcome is measured from it. The first test month
is never an entry (the price started there, it did not enter). Because the zones are nested, an entry into deep
accumulation is also an entry into accumulation only if the month before was outside accumulation; moving down from
accumulation into deep accumulation is an entry into deep accumulation alone. The same holds for the risk pair.

Also reported for each zone: the months spent in it, and whether the index is in it now.

## 6. Outcomes

For each entry at month m and horizon h of 12 and 36 months: the price return `C(m + h) / C(m) - 1` (nominal, no
dividends). An entry whose month m + h is not finished yet has no outcome at that horizon; it is counted as an entry
and shown as "not yet". Per index, zone and horizon: the number of entries, the number with an outcome, the median
outcome, the lowest and the highest.

## 7. The fair benchmark and what "working" means

Benchmark: ANY month of the same index's test period that has an outcome at that horizon (a random month).
- The benchmark median: the median h-month return over all such months.
- Permutation test: draw, 10,000 times, as many months as the zone has entries with an outcome, at random without
  replacement from those months (seeded generator `seededRng(20261201)` from `engine/null-models.js`), and take each
  draw's median. For an accumulation zone, p = the share of draws whose median is AT LEAST the zone's median; for a
  risk zone, p = the share whose median is AT MOST the zone's median.

Per index, zone and horizon, the reading is one of:
- "too few": fewer than 3 entries with an outcome;
- "better than a random month": p <= 0.10 (accumulation: higher returns after it; risk: lower returns after it);
- "no better than a random month": otherwise.

A zone WORKS when it is "better than a random month" at BOTH 12 and 36 months in at least 2 of the 3 indexes. It is
"mixed" when it is better in at least one index at one horizon without meeting that bar, and it does NOT WORK
otherwise (including when too few). The verdict is stated for each of the four zones.

Known weaknesses, said in the results and on the page: the three indexes overlap (the Nasdaq-100 is inside the
Composite, and all three move together), so 2 of 3 is not three independent tests; entries close together share
much of their 36-month outcome; 4 zones x 3 indexes x 2 horizons = 24 readings, so at p <= 0.10 about 2 can pass by
chance, which is why one index alone is not enough. Prices without dividends understate returns by the dividend
yield, the same for the zone and the benchmark.

## 8. The hand recount

For one zone (accumulation on the S&P 500, or the zone with the most entries if that one has none), the results file
lists every entry month with its close, the box's top that month and the two outcomes, so the table's count can be
recounted from the chart, where each entry into the focus zone is a numbered dot.

## 9. The page (Market page)

One panel, switchable between the three indexes. The monthly close on a log scale; each zone drawn as a shaded box
following its edges month by month (deep inside accumulation, high risk inside risk); entries into the focus zone
numbered; today's position: the latest close and the boxes of the month in progress. The title is computed from the
data (which zone the latest close is in, and how far it is from the nearest box). The table: per zone, entries, the
median and range of the 12- and 36-month returns after entering, and the random-month median. Built with the owner's
five-C chart rules. No forecast and no recommendation: the page says how the zones behaved in the past.
