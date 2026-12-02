# Results: index zones tested on past years (AzizValue plan B1)

Protocol: `PROTOCOL-INDEX-ZONES.md`, committed in 3d2f880 (2026-12-01) before any result on real data. Code and tests:
`scripts/site/zones-index.js`, `test/site-index-zones.test.js`, committed in f55027e and tested on synthetic data only.
This is the first run on real data, 2026-12-02. Nothing in the protocol or the rules (Z1-Z8) was changed after the
results were seen. One POST-HOC change to the page's wording, not to any number, is listed at the end.

## Data (read 2026-12-02)

- Three `mcp-tv-get-ohlcv` calls, interval 1M, format columns, count 8000, date_from 1871-01-01, each `has_more: false`:
  - `SP:SPX`: 1677 bars, 1676 finished months, 1871-02 to 2026-11 (with the holes before 1928 the protocol expected;
    none falls in a window used here, the first box is in 1957).
  - `NASDAQ:NDX`: 504 bars, 503 finished months, 1985-01 to 2026-11.
  - `NASDAQ:IXIC`: 671 bars, 670 finished months, 1971-02 to 2026-11.
  - The December 2026 bar (still forming) is left out, as section 1 says.
- FRED `CPIAUCSL` from 1947-01 to 2026-10 (October 2025 has no level and takes September's, as section 1 says).
- Written to `scripts/site/data/indexes.json` by `node scripts/site/zones-index.js ingest`; the tables below are the
  output of `node scripts/site/zones-index.js`.

First months with boxes: the S&P 500 1957-01 and the Nasdaq Composite 1981-02, as the protocol expected; the Nasdaq-100
1995-01, not "about 1995-10": TradingView's Nasdaq-100 history starts in 1985-01, not 1985-10 as the protocol guessed.
The rule (section 3) is unchanged; only the guess of its first month was off. Test periods: S&P 500 839 months
(1957-01 to 2026-11), Nasdaq-100 383 (1995-01 to 2026-11), Nasdaq Composite 550 (1981-02 to 2026-11).

## Today (the boxes of December 2026, from closes to November 2026)

| Index | November 2026 close | Zone | Accumulation top (close above it by) | Deep accumulation top | Risk bottom (above the close by) | High risk bottom |
|---|---|---|---|---|---|---|
| S&P 500 | 7,344.73 | between the zones | 6,210.5 (18.3%) | 4,657.9 | 9,100.2 (23.9%) | 10,920 |
| Nasdaq-100 | 27,065.43 | between the zones | 24,579 (10.1%) | 18,434 | 36,384 (34.4%) | 43,661 |
| Nasdaq Composite | 24,479.21 | between the zones | 21,804 (12.3%) | 16,353 | 31,573 (29.0%) | 37,887 |

The page's titles say the same, rounded: "The S&P 500 closed Nov 2026 between its zones, 18% above accumulation and 24% under
risk"; the Nasdaq-100 10% and 34%; the Nasdaq Composite 12% and 29%.

Readings in November 2026: S&P 500 5.1% under its real peak (7,736) and 1.9% over its 10-year growth path (7,204.6);
Nasdaq-100 11.6% under (30,616) and 6.0% under the path (28,803); Nasdaq Composite 9.9% under (27,160) and 2.1% under
the path (25,003).

## The tables

Returns are price only (no dividends), nominal, from the close of the month of entry. "Random" is the median over every
month of the index's test period with an outcome (S&P 500: 827 months at 12, 803 at 36; Nasdaq-100: 371 and 347;
Nasdaq Composite: 538 and 514). p: 10,000 random draws (section 7). "Better" means p <= 0.10.

### S&P 500

| Zone | Entries | Months in it | Now | 12 m: median (low, high) | random | p | reading | 36 m: median (low, high) | random | p | reading |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Accumulation | 28 | 178 | no | +15.1% (-30.8%, +53.7%) | +10.6% | 0.0375 | better | +47.5% (-17.0%, +92.7%) | +27.9% | 0.0002 | better |
| Deep accumulation | 3 | 27 | no | +8.6% (+7.0%, +11.9%) | +10.6% | 0.5852 | no better | +29.4% (+24.6%, +35.4%) | +27.9% | 0.4608 | no better |
| Risk | 8 | 23 | no | +11.9% (-1.6%, +28.1%) | +10.6% | 0.6169 | no better | +20.8% (-27.9%, +64.3%) | +27.9% | 0.2394 | no better |
| High risk | 0 | 0 | no | n/a | +10.6% | - | too few | n/a | +27.9% | - | too few |

### Nasdaq-100

| Zone | Entries | Months in it | Now | 12 m: median (low, high) | random | p | reading | 36 m: median (low, high) | random | p | reading |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Accumulation | 5 | 91 | no | +24.9% (-36.3%, +27.8%) | +19.6% | 0.3067 | no better | +68.9% (-43.2%, +76.8%) | +51.2% | 0.1807 | no better |
| Deep accumulation | 3 | 55 | no | -28.8% (-32.7%, +62.8%) | +19.6% | 0.9834 | no better | -22.9% (-37.3%, +134.8%) | +51.2% | 0.9756 | no better |
| Risk | 12 | 39 | no | +27.6% (-28.0%, +108.8%) | +19.6% | 0.9024 | no better | +32.9% (-31.0%, +255.7%) | +51.2% | 0.1040 | no better |
| High risk | 4 | 13 | no | +82.9% (+24.5%, +108.8%) | +19.6% | 0.9999 | no better | -42.6% (-62.5%, -14.1%) | +51.2% | 0.0016 | better |

### Nasdaq Composite

| Zone | Entries | Months in it | Now | 12 m: median (low, high) | random | p | reading | 36 m: median (low, high) | random | p | reading |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Accumulation | 15 | 119 | no | +22.0% (-25.7%, +86.0%) | +15.6% | 0.1073 | no better | +41.4% (-24.5%, +103.2%) | +43.2% | 0.5431 | no better |
| Deep accumulation | 4 | 50 | no | -1.9% (-25.7%, +39.7%) | +15.6% | 0.9146 | no better | +14.6% (-24.5%, +70.6%) | +43.2% | 0.9262 | no better |
| Risk | 13 | 25 | no | +13.6% (-24.6%, +85.8%) | +15.6% | 0.3786 | no better | +16.5% (-55.2%, +185.6%) | +43.2% | 0.0090 | better |
| High risk | 1 | 4 | no | -39.3% (one entry) | +15.6% | - | too few | -67.2% (one entry) | +43.2% | - | too few |

Every entry is old enough to have both outcomes (the newest, S&P 500 accumulation in 2023-02, reached 36 months in
2026-02), so there is no "not yet" in this run.

## Verdicts (section 7)

A zone WORKS when it is "better than a random month" at both 12 and 36 months in at least 2 of the 3 indexes.

| Zone | Indexes better at both horizons | Verdict |
|---|---|---|
| Accumulation | 1 of 3 (S&P 500) | MIXED |
| Deep accumulation | 0 of 3 | DOES NOT WORK |
| Risk | 0 of 3 (Nasdaq Composite better at 36 months only) | MIXED |
| High risk | 0 of 3 (Nasdaq-100 better at 36 months only; S&P 500 never entered it; Composite once) | MIXED |

No zone passes the protocol's "works" test. The one strong reading is accumulation on the S&P 500 (p 0.0375 at 12
months and 0.0002 at 36): on the longest history, a month that entered it did better than a random month at both
horizons, and the two Nasdaq indexes do not confirm it. The two risk readings that pass at 36 months both come from the
1999-2000 top (the Nasdaq-100's four high-risk entries are all from 1998-12 to 1999-10; nine of the Composite's 13 risk
entries are from 1995-1999), so they are largely one episode. As the protocol warned: the three indexes move together,
entries close in time share most of their 36-month outcome, and 24 readings at p <= 0.10 would give about 2 passes by
chance; this run has 4.

## The hand recount: accumulation on the S&P 500 (section 8)

Every entry, with the month's close, the top of that month's accumulation box and the two outcomes. The numbers match
the chart's numbered dots (1 to 28). They were also recounted by a separate script written from the protocol text only,
not from the JavaScript (`scratchpad/b1/recount.py`, Python): the same 28 entries, the same 178 months in the zone, the
same closes, box tops and outcomes to the decimal shown.

| # | Month | Close | Box top | 12 m | 36 m |
|---|---|---|---|---|---|
| 1 | 1957-12 | 39.99 | 41.00 | +38.1% | +45.3% |
| 2 | 1958-02 | 40.84 | 41.22 | +35.7% | +55.3% |
| 3 | 1962-06 | 54.75 | 57.62 | +26.7% | +53.6% |
| 4 | 1962-09 | 56.27 | 57.64 | +27.4% | +59.9% |
| 5 | 1970-01 | 85.02 | 91.84 | +12.8% | +36.5% |
| 6 | 1971-07 | 95.58 | 98.70 | +12.4% | -17.0% |
| 7 | 1973-05 | 104.95 | 106.29 | -16.8% | -4.5% |
| 8 | 1973-08 | 104.25 | 107.10 | -30.8% | -1.3% |
| 9 | 1973-11 | 95.96 | 107.33 | -27.1% | +6.4% |
| 10 | 1977-10 | 92.34 | 95.41 | +0.9% | +38.0% |
| 11 | 1978-10 | 93.15 | 95.26 | +9.3% | +30.9% |
| 12 | 1982-02 | 113.11 | 114.54 | +30.9% | +60.2% |
| 13 | 1982-05 | 111.00 | 116.05 | +46.3% | +70.8% |
| 14 | 1984-05 | 150.55 | 152.78 | +25.9% | +92.7% |
| 15 | 1987-10 | 251.79 | 261.18 | +10.8% | +20.7% |
| 16 | 1989-02 | 288.86 | 295.60 | +14.9% | +42.9% |
| 17 | 1990-09 | 306.05 | 319.60 | +26.7% | +50.0% |
| 18 | 2001-03 | 1160.34 | 1234.46 | -1.1% | -2.9% |
| 19 | 2001-06 | 1226.99 | 1240.08 | -19.4% | -7.0% |
| 20 | 2008-07 | 1267.38 | 1279.51 | -22.1% | +2.0% |
| 21 | 2008-09 | 1166.36 | 1276.91 | -9.4% | -3.0% |
| 22 | 2010-05 | 1089.41 | 1161.22 | +23.5% | +49.7% |
| 23 | 2011-08 | 1218.89 | 1240.66 | +15.4% | +64.4% |
| 24 | 2020-03 | 2584.59 | 2589.59 | +53.7% | +59.0% |
| 25 | 2022-06 | 3785.39 | 3917.71 | +17.6% | +63.9% |
| 26 | 2022-08 | 3954.99 | 4004.55 | +14.0% | +63.3% |
| 27 | 2022-12 | 3839.49 | 4045.96 | +24.2% | +78.3% |
| 28 | 2023-02 | 3970.16 | 4057.16 | +28.4% | +73.3% |

Median of the 28: +15.1% at 12 months (lowest -30.8%, highest +53.7%), +47.5% at 36 months (-17.0%, +92.7%),
as in the table.

## The other entries

- S&P 500, deep accumulation: 1974-07, 2002-07, 2008-10. Risk: 1997-06, 1997-09, 1998-02, 1998-12, 1999-03, 1999-06,
  2014-08, 2014-10. High risk: none.
- Nasdaq-100, accumulation: 2000-11, 2008-10, 2016-02, 2016-06, 2022-04. Deep accumulation: 2000-12, 2001-02, 2009-02.
  Risk: 1996-05, 1996-11, 1997-05, 1998-02, 1998-06, 1998-10, 1999-03, 2020-08, 2020-12, 2021-04, 2021-06, 2021-10.
  High risk: 1998-12, 1999-03, 1999-06, 1999-10.
- Nasdaq Composite, accumulation: 1982-06, 1984-02, 1987-10, 1988-05, 1988-11, 1990-08, 1998-08, 2000-11, 2006-07,
  2008-09, 2010-06, 2010-08, 2011-09, 2022-04, 2023-09. Deep accumulation: 2000-11, 2001-02, 2004-07, 2008-11. Risk:
  1983-05, 1995-08, 1996-04, 1997-01, 1997-07, 1997-09, 1999-01, 1999-03, 1999-06, 1999-10, 2020-12, 2021-04, 2021-08.
  High risk: 1999-12.

The full lines (close, box edge, both outcomes for every entry) are the output of `node scripts/site/zones-index.js`.

## Limits

As in section 7 of the protocol: prices without dividends; the current CPI vintage, not the one known at the time; the
three indexes overlap; entries close in time share their outcomes; 24 readings. Not a forecast and not a
recommendation: the page says how the zones behaved in the past.

## POST-HOC changes (after the results were seen)

1. 2026-12-02, the page only (`site/azizvalue.template.html`, the zones table): a zone that was never entered (high
   risk on the S&P 500) showed "not yet" under 12 and 36 months, which reads as if entries were waiting for their
   outcome. It now says "no entry"; "not yet" stays for entries whose 12 or 36 months have not passed. Found on the
   first real-data screenshot; the synthetic data had no zone without an entry. No number, rule or reading changed.
   A browser check was added (`test/pages/azizvalue-check.cjs`).
