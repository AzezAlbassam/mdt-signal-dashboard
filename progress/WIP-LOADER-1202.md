# WIP: three SEC loader items of 2026-12-02 (stopped at the owner's usage limit, resume Sunday)

Branch `claude/wip-loader-1202` holds the code and tests (`test/sec-loader-1202b.test.js`, 4 tests; `npm test` 1,106 pass on
this branch). Not merged, not deployed. The live site and `<scratchpad>/secstmt/out-6` are as at 476f704 (out-6 was put
back to its state before these builds).

## $NEE: Q2 and Q3 2026 net income empty
- Found: SEC's company facts for CIK 753308, read 2 Dec 09:14, hold NO fact of the 10-Qs 0000753308-26-000060 (June) and
  -000081 (September). EPS came in through the gaps' XBRL reading, but that reading injects only revenue, capex, EPS and
  borrowing tags (`OWN` in load-statements.js); net income is not one, so it stayed empty.
- Filing lines: "NET INCOME ATTRIBUTABLE TO NEE | $ | 4,775 | $ | 2,438 | $ | 10,102 | $ | 5,300" (Q3 10-Q) and
  "NET INCOME ATTRIBUTABLE TO NEE | $ | 3,144 | $ | 2,028 | $ | 5,326 | $ | 2,862" (Q2 10-Q).
- Done (5187267): `filingsNotInFacts` - a 10-Q/10-K with XBRL of the window that company facts lack altogether is read
  whole (every TAGS line, `OWN_ALL`); `ext.notInFacts` lists them. Built once: NEE Q2 3,144 and Q3 4,775 filled. Also read
  for CEG, HTZ, STI, C, D, DLR, DOW, PCG, SPGI, WMB: only empty cells filled, no value of D or DLR changed.
- Left: diluted shares of those quarters stay empty (the extract keeps no weighted shares). The earnings watcher still
  sees `src.filings[].facts: false` for such a filing and retries it (it reads company facts only); decide whether it
  should accept `ext.notInFacts`.

## $LAC: "Convertible debt measured at fair value | 98,859"
- Found: the line (us-gaap:ConvertibleDebtNoncurrent, labels "Convertible debt measured at fair value (Note 9)" and the
  note's "Ending Balance, Fair Value") was never read, before or after 9ee91ce..5abd3be: NOT_DEBT's "fair value" vetoed it.
  The old site figure 2,505,142 did not contain it; it counted the DOE loan twice (112,608 + 2 x 1,196,267). Today's code
  gave 1,308,875; the balance sheet's three lines give 112,608 + 98,859 + 1,196,267 = 1,407,734.
- Done (5187267): xbrl.js `FV_BASIS` - a label's trailing measurement basis is left out before the borrowing tests, never
  the element's name. Across all 2,178 cached extracts it changes 11 filings, all fair-value convertible notes: LAC, ASPI,
  BENF (+1,357 "Convertible debt"), IBRX, MVST, PFSA, SATL.
- Regression found and fixed (985ef3b, debt.js): PFSA's mapped current line took the "only current debt" branch and dropped
  "Promissory notes and other | 399"; now the mapped line stands beside the others, and a line tagged twice at the same
  figure counts once (a company's OtherNotesPayableCurrent 125,341 beside NotesPayableCurrent 125,341 doubled in a test build).
- Left: one rebuild with 985ef3b (was stopped at its start), then check every debt move against the filings: PFSA
  (expected 3,026 at Sep 2026, 2,378 at Dec 2025), RCAT (+350 ShortTermBorrowings at Dec 2025), SEI (+2,684
  NotesPayableCurrent at Jun 2024), STI (must stay 125,341). D, DLR, ORA, OKTA, TE showed no change in the first build.

## $NIO: quarters lost when the 8-quarter window moved
- Why the blanket 12-quarter window (6740586) failed, reproduced on the cache: 56 on the site (57 before), ONON 6/8; NBIS
  refused because its Yandex-era releases print in roubles ("revenue of the year to 2022-12-31 printed in a 6-K
  (521699000000) is 38644 times the annual report's"); GDS refused (2024 quarters before its deconsolidation no longer add
  up); NOK FY2022 revenue 23,761 -> 24,911 (pre-discontinued-operations basis); older balance sheets replaced XBRL cash at
  their dates (BABA, GFS, ...); misread older tables (CSIQ FY2022 revenue 7,468,610 -> 821,525, JD, STNE). In short: older
  releases on an older basis or in another currency voted with, or stood in for, the newer figures.
- Done (5187267): htmlDocs reads the 4 quarters before the 8 as `extra` documents; `verifyExtra` keeps one only when every
  3-month revenue and net income it prints that a newer release also prints agrees (the newer release's year-earlier
  column), and then only FILLS: 3-month figures from the agreeing tables that no newer release prints, and balance sheets
  at dates nothing else covers (overlayBalances: only where no cash and no borrowings). Full foreign run on the cache:
  57 on the site, NBIS on, every golden company n/n (ONON 8/8), reader errors 0; NIO's Q4 2022-Q3 2023 quarters and its
  Mar and Sep 2024 balance sheets back ("Total revenues | 19,066,551 | 17,445,968 | 18,673,528" in its Q3 2024 release).
  Values that moved: only Q4 2022 EPS printed vs computed (BZ -0.2058 -> -0.21, GFS 1.2014 -> 1.21, QFIN 2.688 -> 2.69,
  FUTU Q4 2022 operating income 1,129,543 -> 1,120,663) and NU Q4 2023 EPS 0.07387 -> 0.07348; about 1,900 older empty
  cells filled across 57 companies (spot-checked ASML and NIO against their releases).

## Next step (Sunday)
1. In a clean worktree of this branch merged with origin: `npm test`, then ONE rebuild with the newest `S/build-*/run.sh`
   (D and cd changed), all checks (azizvalue-check, Shariah "No difference", golden 30/30, the foreign golden line,
   reader errors 0).
2. Check the debt moves above against the filings, and list every Aziz Value move over 1% with its reason
   (`<scratchpad>/jobA/azdiff.py <old snapshot> <new snapshot>`; the old one is build-jb's).
3. Seal, merge into claude/tradingview-analysis-indicator-oc7eqv, push, check the workflow, the site (200) and Firestore (403).
