# What is left, in order (written 2026-12-07)

The owner, 2026-12-07: «ابدا في كل شي ماعدا السوق السعودي خله بعدين لين اقولك، اي شي ثاني ابدا فيه خل نخلصه اكتب الخطه ولا تخلي
فيها ولا غلط». This file is that plan: everything still open in this repository except the Saudi market, in the order to
work it. Work from the first unticked step; tick a step with the date and one line of what happened; never tick a step
whose "done when" was not checked.

How to read it. Every line marked **[checked]** was confirmed on 2026-12-07 by a command run that day against the
code or the data. Every line marked **[from the file]** repeats what a progress file says and was NOT re-checked:
read the cited lines first and correct this plan if they differ. Counts move every day: where a step says "compute",
compute, do not copy a number from here.

## 0. Rules that apply to every step

1. Read `CLAUDE.md` and `progress/AZIZVALUE-HANDOFF.md` first. Reply to the owner in Saudi Arabic, tickers as $TICKER.
2. **Saudi market: postponed until the owner says.** No new work on Saudi stocks, Saudi price series, the Saudi
   list or Tadawul data. The routines that already run (section 2) stay as they are; nothing is switched off.
3. This repository is PUBLIC. The owner's lists, the stocks only on his list, their tickers, CIKs, figures and even
   their count never go into a file, a test, a comment or a commit message. They live in the stocks database
   (https://claude.ai/artifact/TUkdHCEyfRfBorus6K5MDa), in the scratchpad and in the sealed snapshot only. StockCharts
   data is never committed. The owner's email is never written anywhere.
4. Every number comes from a source read that day. Never invent or estimate a price or a figure. `SEC_USER_AGENT` is
   never printed and goes only to sec.gov. Never post, like or reply on X. Never get around bot protection.
5. `PROTOCOL-*.md` files and frozen forward logs (`forward-log/`) are never edited. A fix after results is marked
   POST-HOC with its date, and its test is written first (`npm test`).
6. Charts: the `five-c-charts` skill, loaded before any chart code. Nothing existing is rebuilt without the owner's
   approval; the hand-drawn tweet cards keep their look.
7. One heavy job at a time. Before starting one:
   `pgrep -af '^node .*(compute\.cjs|load-statements|refresh\.js|foreign-statements|azizvalue-check|fund-load|pring\.js|sec-load|sec-extra|fund-history|load-some)'`
   must print nothing.
8. Disk: `df -h /` before every heavy job; the session allowance had 2.1 GB free on 2026-12-07 and filled once that
   day (a loader then wrote cut files). Deleted safely that day: superseded statement builds (`<S>/secstmt/out-*`
   other than `out-6`), daily caches older than three days (`<S>/secstmt/cache-daily/<date>`), merged git worktrees.
   Never delete `<S>/secarchive`, `<S>/secstmt/cache`, `<S>/sdb`, `<S>/a6x`, `<S>/earnings-watch`, `<S>/delisted/cache`.
   After a "no space" error: remove `*.tmp` files in the caches, check that every file written in the last hour
   parses, run the stopped job again from its start.
9. TradingView: 500 calls a day, 50 a minute, reset at 00:00 UTC (`progress/DAILY-QUOTES.md`). One small test call
   first. Stop every TradingView job at the first quota notice ("More than half of your daily tool-call quota has been
   used") or refusal, and continue the next day. Leave 50 calls for the daily update.
10. Commit by explicit path, never `git add -A`; scratchpad files are never committed. Branch
    `claude/tradingview-analysis-indicator-oc7eqv`; push with
    `B=claude/tradingview-analysis-indicator-oc7eqv; git fetch -q origin $B && git merge -q --no-edit origin/$B && git push -q -u origin $B`.
    Commit messages end with the session's own attribution trailers; no model name anywhere else in a file or a message.
11. A push that touches `site/**` or `scripts/site/**` DEPLOYS the site. Before such a push, all of these, in order:
    `npm test` passes; `NODE_PATH=$(npm root -g) node test/pages/azizvalue-check.cjs` passes at both widths; screenshots
    of the changed page on real data were looked at; the Shariah parity prints "No difference"
    (`NODE_PATH=$(npm root -g) node scripts/site/compute.cjs --statements <S>/secstmt/out-6 --shariah-check <S>/sdb <S>/snapshot.json`);
    the snapshot is sealed (`node scripts/site/seal.js site/data/public-key.pem <S>/snapshot.json > site/data/snapshot.enc.json`).
    After the deploy: the commit's check-runs are green (`gh api repos/AzezAlbassam/mdt-signal-dashboard/commits/<sha>/check-runs`),
    https://azizvalue.web.app answers 200, and
    `https://firestore.googleapis.com/v1/projects/azizvalue/databases/(default)/documents/site/snapshot` answers 403.
    The full update chain is `progress/AZIZVALUE-SITE.md`, "First data, and every update".
12. The owner's decisions (section 8) are his. Nothing in that section is applied until he says yes to that item.
13. The stocks database returns a document's keys sorted: compare documents by content with keys sorted, never as text.
14. **Usage limits (the owner, 2026-12-07): «في اي وقت تخلص حدود الاستخدام تجدولها كلها تبدا بعد جدوله البحث والتطوير».**
    When the session's Claude usage limit stops the work, nothing is restarted before Sunday: the weekly R&D run
    (Sunday 04:05 Riyadh) goes first, then section 12 below if it is still open, then this plan from its first
    unticked step, and every one-shot that fired while the limit held is re-armed or done then. A session cannot act
    once the limit has hit, so this is wired in advance: the R&D task's own prompt ends with that resume
    (`progress/RND-WEEKLY.md` step 9). Before stopping near a limit, tick what is done and write where the step stands.
    TradingView's daily quota is not this limit: a TradingView job still continues the next day (rule 9).

`<S>` is the session's scratchpad. In the session that wrote this plan it is
`/tmp/claude-0/-home-user-mdt-signal-dashboard/54968d20-8dbc-546c-8282-8a92848f6362/scratchpad`. If that folder is gone
(a new session), nothing is lost but time: export the database and rebuild as `progress/AZIZVALUE-SITE.md` steps 2-4
say; the SEC caches refill from sec.gov.

## 1. Where things stood on 2026-12-07 [checked]

- HEAD = origin = `bd4623a` before this plan's commit; tree clean. `npm test`: 1369 pass, 0 fail. The site check
  passed 546 of 546 on the build that is live. The live snapshot equals a rebuild made at 13:12 UTC that day.
- Public stocks (`data/shariah/sec-inputs.json`, 519): 255 «مختلط جائز», 233 «غير جائز», 31 «ما ينحكم», read offline as
  the page reads them (`node scripts/shariah/unjudged.mjs`).
- Funds (`data/shariah/funds.json`, 68): 7 «مختلط جائز», 49 «غير جائز», 8 «ما ينحكم», 4 the method does not apply to.
  Holdings dates: 36 funds at 2026-09-30, 15 at 2026-08-31, 13 at 2026-07-31.
- Fund-only companies (`data/shariah/fund-companies.json`, 1,099): 950 have a period; 36 of those have no share count.
- `data/shariah/band-needed.json`: 12 holdings waiting for a quarter-average close.
- The review of 2026-12-07 and what it left knowingly: `progress/REVIEW-2026-12-07.md`.

## 2. Routines that already run (do not duplicate them)

All are scheduled tasks bound to the session that wrote this plan; each reads its own file. If the work moves to
another session, the owner re-creates them there (Routines page): tell him, do not copy them silently.

| Routine | When (Riyadh) | Its file |
|---|---|---|
| Daily market update | 05:13, Mon-Sat | `progress/DAILY-QUOTES.md` |
| Earnings watch | 03:41, 09:41, 15:41, 21:41 | `progress/EARNINGS-WATCH.md` |
| Pring check | 04:17 and 10:17, Tue-Sat | `progress/PRING-DAILY.md` |
| Weekly Shariah refresh | Saturday 01:17 | `progress/SHARIAH-REFRESH.md` |
| Tweets | every two days, 06:39 | `progress/TWEETS-ROUTINE.md` |
| Investor portfolios | daily 23:53 | `progress/INVESTOR-PORTFOLIOS.md` |
| One-shot: TradingView steps | 2026-12-08 03:06 | section 3 of this plan replaces its text |
| One-shot: A8 resume | 2026-12-08 16:47 | section 6, step D1 |
| Weekly R&D | Sunday 04:05 | `progress/RND-WEEKLY.md` |
| One-shot: options page | 2026-12-13 04:06, after the R&D run | section 12 |
| Thesis lab (the Ideas page) | Sunday 04:07, after the R&D run | `progress/THESIS-LAB.md` |

The one-shot of 2026-12-08 03:06 names two scratchpad scripts for its lists; use `scripts/shariah/unjudged.mjs` instead (same
result, and it is in the repository). Its third item (recent-bars refresh) is section 4, for US stocks only.

## 3. Stage A: the waiting quarter averages (first, after 00:00 UTC; about 30 TradingView calls)

Why: a stock or a fund holding with every figure but no average daily close of its quarter stays «ما ينحكم» or sits on
a price band. Steps 4b, 4c and 6-8 of `progress/SHARIAH-REFRESH.md` are the method; this stage runs them outside the
weekly run. Start from a clean tree.

- [x] **A1. No-call averages from the saved bars.** `rm -rf <S>/qp && mkdir -p <S>/qp`, then
      `node scripts/shariah/bars-quarter-prices.js --all > <S>/qp/part-bars.jsonl`.
      [checked] On 2026-12-07 this wrote 260 lines and covered three of the twelve band-needed holdings (PLD, CEG,
      WMB) with no call. An average from the saved bars carries its last bar's date in `source`, which
      `engine/funds.js` reads before `asOf`: nothing to fix there.
- [x] **A2. The lists that need TradingView.** Three lists, each `[{t, start, end}]`:
      (a) the band-needed entries that A1 did not write (compare tickers of `data/shariah/band-needed.json` with
      `<S>/qp/part-bars.jsonl`; nine on 2026-12-07);
      (b) `node scripts/shariah/unjudged.mjs --need > <S>/qp/need-public.json` (11 on 2026-12-07; a ticker also in (a)
      is fetched once);
      (c) the owner's other stocks: export the collections `lists` and `secx` of the stocks database to
      `X = <S>/secx-export` (emptied first; keep each document's version), then
      `node scripts/shariah/unjudged.mjs --need X/secx > <S>/qp/need-private.json`. This file names his stocks: it
      stays in the scratchpad.
      Add the TradingView symbol to each entry as step 4b(2) of `progress/SHARIAH-REFRESH.md` says (SEC's
      `company_tickers_exchange.json`: Nasdaq → NASDAQ, NYSE → NYSE, NYSE American/Arca → AMEX; "-" → ".").
- [x] **A3. Fetch.** Give each list to a background agent with the brief in `progress/SHARIAH-TV-BRIEF.md`, the
      public ones writing `<S>/qp/part-tv-1.jsonl` (and `-2`), the private one writing `<S>/qp/priv-tv.jsonl` (change the output
      path in its copy of the brief; `part-*.jsonl` must not match it). One change to the brief for a window longer than 100 calendar days (two
      half-year windows are in the list): ask for `count 200` instead of 120, so no bar of the window is cut off.
      The merge rejects an average with fewer than 40 days or one that does not reach within 5 days of both ends of
      its window, so a cut answer cannot slip through; a rejected line is fetched again, not edited.
- [x] **A4. Merge.** Public: `node scripts/shariah/merge-quarter-prices.js <S>/qp/part-*.jsonl`; read every
      "rejected" line and explain each in the reply. Private:
      `QP_FILE=X/secx/qp.json node scripts/shariah/merge-quarter-prices.js <S>/qp/priv-tv.jsonl`, then
      `SEC_ARCHIVE_CACHE=<S>/secarchive node scripts/shariah/sec-extra.js X X` (it must exit 0), then ONE ArtifactData
      `batch` that sets `secx/qp` and `secx/b0` … `secx/b7` from X, each with the `if_version` noted at the export. A
      private average never goes through the public merge.
- [x] **A5. Funds.** `node scripts/shariah/fund-load.js --reuse` (exit 0). Then the funds' past verdicts, step 4c of
      the refresh file, with a fresh fetch of the past reports (the review of 2026-12-07 reused that morning's feed):
      `NPORT_LAST=8 python3 -I scripts/shariah/nport.py <S>/mf.json <the funds of step 4> > <S>/nport-history.jsonl`
      (exit 0), then `SEC_ARCHIVE_CACHE=<S>/secarchive node scripts/shariah/fund-history.js <S>/nport-history.jsonl`
      in the background. Each fund's newest history row must equal its card in `funds.json`.
- [x] **A6. Page, checks, commit, publish.** Steps 6 and 7 of `progress/SHARIAH-REFRESH.md` as written (build,
      `npm test`, the browser check three ways, commit the changed data files and `pages/stocks.html` by path, push),
      then only the publish of its step 8 (the `secx` batch was A4). Commit message: "Quarter averages <date>".
- [x] **A7. Site.** The update chain of `progress/AZIZVALUE-SITE.md` from the export on, rule 11 above, deploy,
      the three checks after it.
      Done 2026-12-08: the chain ran with the earnings watch's export and again for A4c (commit 8b9f7b1) and A4d
      (d7651e2); each deploy succeeded, the site answered 200 and Firestore 403 to a visitor not signed in.
- **Run of 2026-12-08 (00:06-01:10 UTC)** [checked]: 2 test calls and the fetch calls, no quota notice. Public:
  19 averages fetched, 13 accepted; `unjudged.mjs` 255/233/31 -> 257/239/23; band-needed 12 -> 5. His other stocks:
  fetched and merged into `secx/qp` (one symbol TradingView did not know; counts in the scratchpad only), `secx/qp`
  and `secx/b0`-`b7` written in one pinned batch. Funds: no state moved; history rebuilt from a fresh fetch of the past reports (newest row = card for
  every fund). Commit 6663d86, stocks page published.
- [x] **A4b. False rejections in `merge-quarter-prices.js` (found 2026-12-08; fix POST-HOC, tests first).** Its check
  "average within 40% of the fund's report price" rejected five sound averages: FICO and LQDA fell hard inside the
  quarter (the report price is the quarter's last close, equal to the window's own min), and JD, HLN, GDS are held by
  the funds as their home-market ordinary share while TradingView's symbol is the US ADS (ratios 2, 2 and 8). Proposed
  fix: accept when the report price lies within the window's own [min, max] closes (1% tolerance), and skip the
  comparison when the fund row is a foreign ordinary share (N-PORT `country` not US, or no CUSIP) unless the ADS ratio
  is known. A split after the quarter still fails both. Then re-run A4 for those five (no new TradingView call: the
  lines are in the scratchpad, `qp/part-tv-1.jsonl`, if it survives; else 5 calls). JMKE stays: its window starts
  before its listing (first bar 2026-07-30), so the quarter has no full average.
  Done 2026-12-08 (commit a8562e9, test first): the window rule as proposed; the foreign-share rule became "only a
  fund line in US dollars" (N-PORT `cur`): home-market ordinaries leave it blank, while US-listed foreign shares
  (with or without a CUSIP) carry USD, so a CUSIP or country rule would have dropped valid checks. Five averages merged
  from the saved fetch, no call; JMKE still refused. FICO went from cannot-be-judged to mixed-permissible (debt 22.5%)
  in six funds; no fund verdict moved. Stocks page published (version 50).
- [x] **A4c. A stale market value against a fresh close (found 2026-12-08 in the daily update; fix POST-HOC, tests
  first).** The stocks page's `shareMismatch`/`fewShares` (pages/stocks.app.js, shared by compute.cjs) compare today's
  close x the filing's share count with the saved quote's `market_cap_basic`, which stays at the price of the day the
  quote was saved. After a daily `azq` close moved two stocks about 8%, the ratio crossed 1/1.5 and both went from
  "not permissible" (debt 47% and 96% on their quarter average) to "cannot be judged"; one other went the other way.
  Proposed fix: scale `market_cap_basic` to the close (cap x close / the saved quote's close) before the test, or use
  TradingView's share count. Check with the parity test and the unjudged listing before and after.
  Done 2026-12-08 (commits 9bdb98e and the site commit after it, tests first: test/page-shariah-a4c-1208.test.js); the
  site rebuilt and deployed with it: 2 verdicts moved to not permissible, no fund moved, parity "No difference". What was found: the saved market value is at `tv.px` (engine freshQuote), which is P/E x EPS
  when the quote has a P/E; with no P/E (232 of the 708 US quotes laid over that day, the loss makers) it fell back to
  the NEW close, so nothing in the row held the old price, and the stocks of 2026-12-08 were all of that kind. The fix:
  (1) the page's `tvCap` (one helper, both callers) reads the saved value x close / tv.px, except when the close is 1.5x
  away from tv.px or more (a split between the save and the close stays flagged); (2) freshQuote gives `tv.px` the saved
  quote's own close when there is no P/E; (3) quotes.js layQuotes keeps that close in the laid row (`saved_close`;
  splitBasis and newerCount know it). (3) and its test line in test/site.test.js are in the working tree,
  UNCOMMITTED: a push under scripts/site/ deploys the site, so they go in with the next site commit; until then a fresh
  checkout fixes only the quotes that have a P/E. Checked on the export of that day with all three: two verdicts back
  from "cannot be judged" to "not permissible" (debt 47% and 96%), ten more blocks changed without a verdict change
  (nine lost a false "fewer shares" flag and show their debt ratio or purification amount again, one took the flag
  back), no model value changed, no fund changed; the parity check ended "No difference"; the unjudged listing is the
  same before and after (it reads no quotes); npm test and the browser check passed. Tick when (3) is committed.
- [ ] **A4e. The same stale price in the model values (found 2026-12-08 while fixing A4c; POST-HOC, tests first; it
  moves values on the site, so the owner hears of it first).** `ratioPrice` (engine/fairvalue.js) answers the NEW
  close for a laid quote with no P/E, so `quoteShares`/`allShares` divide the saved market value by the wrong price: the
  share count is off by the move since the save, and the market value stays at the saved price. Tried on the export of
  2026-12-08 (ratioPrice reading `saved_close` within the same 1.5x window, not committed): the market value of 160
  stocks moved (median 5.9%, most 24.5%), the blended value of 104 (median 6.7%, most 32%), no Saudi stock. Before
  switching: check the largest moves against the filings' share counts, and decide Tadawul's rule (previous close from
  the laid row's `change`) separately, after the Saudi postponement ends.
- [x] **A4d. Size of the site's list document.** `site/snapshot` reached 902,481 bytes on 2026-12-08 (the S&P 500
  panel at full coverage); upload.js's limit was raised to 1e6 (Firestore's is 1 MiB). Details bucket d-b31 is at
  870 KB. Before either nears 1e6: move `pring` and `izones` into their own document as `site/signals` is (site
  template, rules, upload.js, azizvalue-check), and split the details into more buckets.
  Done 2026-12-08 (commit d7651e2, tests first: two in test/site.test.js, one check in azizvalue-check): `pring` and
  `izones` are the document `site/market`, read the first time the Market page opens (the page still reads them from
  the list when they are there); the details are in 64 buckets (`bucketOf`), while the stocks database keeps its 32
  (`dbBucketOf`: qsnap, fvlog, azdebt, aztang; debt.js and tangible.js wrote with the same function and now use it). The
  rules were not changed: `match /site/{doc}` already gives every site document to the owner only. On the build of that
  day: the list 902,917 -> 751,966 bytes, the largest details document 868,967 (d-b31) -> 552,570 (d-b61), site/market
  150,952; the hosted page before and after showed the same on 13 views of the real snapshot; parity "No difference";
  deployed, the site 200, `site/snapshot` and `site/market` 403 without sign-in. Left: a details document is at 55% of
  the limit, so the next split (`% 64` in snapshot.js, the template and build.js; two digits hold up to 100) is far.
- Done when: `node scripts/shariah/unjudged.mjs` shows no `marketValue` row that has a share count (public and
  private), `band-needed.json` holds only entries TradingView refused (each named in the reply with the reason), and
  the reply tells the owner which verdicts and which funds moved.

## 4. Stage B: recent monthly bars, US stocks only (about 250 calls a day until done)

Why [from the file, `progress/DAILY-QUOTES.md` 56-65 and the scheduled text of 2026-12-01]: some saved monthly bars
were stored while their month was still forming (one stock's October stood at 27.32 against TradingView's final
30.13). November was repaired from the daily sessions; June to October 2026 were not.

- [x] **B1. Write the rule first**, as a POST-HOC entry dated that day in `progress/DAILY-QUOTES.md`, before any
      write: "a saved bar of a closed month, June to November 2026, that differs from TradingView's final 1M bar by
      more than 0.1% is replaced by that bar (same source, split-adjusted); the current month is never stored; a
      stock whose every shared month differs by one constant ratio is not patched month by month: the rule of
      `progress/A8-RESUME.md` applies (the ratio must equal a split or stock dividend in the company's own filing,
      then the whole series is replaced; anything else is skipped and listed)".
- [x] **B2. Look before writing.** From a fresh export, count the US series whose last bar is in December 2026 (an
      earlier count on 2026-12-07 found 88, not re-checked; `DAILY-QUOTES.md` 54 and 63-65 say the forming month is
      never saved). Find what wrote them (the stocks page's `loadPx`, or the daily task's `months`) and whether
      they are finished-session closes or forming bars. Report it; change nothing until the cause is known.
- [ ] **B3. The refresh.** For every US stock of the site (not `TADAWUL:`): one `mcp-tv-get-ohlcv` call, interval
      `1M`, `date_from` 2026-06-01, format `columns`. Apply B1. Writes are ArtifactData `batch` updates of the field
      `px` only, each pinned with `if_version` from a fresh `query`, at most 50 a batch, the document re-read before
      writing. Keep a list of every replacement (stock, month, old, new) in the scratchpad.
      Progress 2026-12-08: first 120 of 713 done (alphabetical, AMEX:BATL to NASDAQ:CSIQ); 24 matched, 96 had a
      wrong October 2026 bar (saved while October was still forming) and were replaced; no other month differed,
      no constant ratio. Later the same day: 40 more (to NASDAQ:FORM); 37 replaced, again only October 2026; one
      gone from TradingView (invalid symbol, already known as delisted), kept as saved. 160 of 713 done, 133
      replaced. Next: the remaining 553, about 150-250 calls a day, leaving 50 for the daily update.
- [ ] **B4.** One site rebuild, parity, seal, deploy (rule 11). Tell the owner how many bars were wrong and which
      valuations moved.
- Postponed with the Saudi market: the missing November bar of the Saudi series and the same refresh for them.

## 5. Stage C: Shariah code and data gaps (no TradingView; can run beside Stage B)

Each is tests first and POST-HOC. After any of them changes a verdict: `fund-load.js --reuse`, fund history, page
build, `npm test`, the browser check three ways, then the site chain (as A5-A7).

- [x] **C1. `adsFor` can fall to a ratio of 1 on a failed fetch.** [checked] `scripts/sec/foreign-shariah.js:461-487`:
      when the 20-F's cover (`R1.htm`) and its primary document both fail to load, line 485 returns
      `{ k: 1, src: 'cover: shares, no ADS named' }`, the same answer as a cover that really names no ADS. Fix as the
      6-K reader was fixed in commit `3c4bb2d`: a document that did not load is an error for that company
      (`foreignError`), never a reading. Test beside `test/sec-foreign-round2.test.js:42-53`; callers:
      `foreign-shariah.js:514`, `foreign-statements.js:1202` and `:1215`. Then run both foreign loaders and compare
      every ADS ratio with the one before: none may change except to an error.
      Done 2026-12-08 (commit 397d0ed, tests first; started on the review model, finished on the routine model when
      the former hit its limit): replay of both foreign loaders before against after on the same documents, 106
      statements and 299 Shariah inputs, all identical; no ratio changed, no verdict moved.
- [x] **C2. The larger of two lower bounds.** [checked] `engine/sec-facts.js:576`:
      `illicitFloor: floor?.val ?? cashFloor?.v ?? null` keeps a tagged floor even when the cash minimum is larger.
      Both are minimums of the same income, so the larger one is the floor. The review found no stock it changes
      today; write the test with a made-up company, change the line, and confirm no verdict moves.
      Done 2026-12-08 (commit 397d0ed): the cash minimum replaces a smaller tagged floor, which is kept beside it
      (`illicitFloorUnder`) so a hand read removes only our estimate; the replay above: no verdict moved.
- [ ] **C3. Share counts tagged only by class.** [checked] 36 fund-only companies have a period and no share count
      (`fund-companies.json`), Visa, Hershey, Tyson, Hormel and Ares among them; each stays unjudged inside every
      fund that holds it. Read the count from the cover of the latest 10-Q or 10-K (all classes summed, the date
      within 120 days of the period end) by two independent readers, kept only where both agree, into
      `data/shariah/filing-reads.json` as `shares` (the shape of the reads already there). The foreign ones in the 36
      wait for their own filings' count the same way. Largest fund weights first.
      State when the usage ran out (2026-12-08, on the routine model while the review model was at its limit): the 19
      US companies of the 36 are in `<S>/c3/list.json`, brief `<S>/c3/BRIEF.md`; reader B's reads are in `<S>/c3/B/read.json`,
      reader A's in `<S>/c3/A/read.json` (if it finished). Next: compare the two field by field; keep a company only
      where both agree on every class count, the date and each conversion; a class whose conversion the filing does not
      state keeps the company out (it stays unjudged, named in the reply), as does any disagreement. Count = the sum of
      each class x its conversion into the listed class (a class with no economic rights counts 0). Then the reads into
      `filing-reads.json`, `fund-load.js --reuse`, the Stage C header steps.
      Saved at the owner's stop (2026-12-08 16:25 UTC, usage 99%): both readers agreed on all 19 counts and dates; 11
      kept (every conversion stated by the filing and agreed), 8 left out (a conversion not stated, a disagreement, or two
      listed classes). The 11 are in `filing-reads.json`, applied to `fund-companies.json` with engine `withReads`
      (`<S>/c3/apply.mjs`), `fund-load.js --reuse` run (no fund verdict moved; the unknown weight fell in 20 funds;
      2 new band-needed entries). NOT done yet: `fund-history.js` (was running; rerun it and check each fund's newest
      row equals its card), page build, `npm test`, the browser check three ways, the site chain and deploy. Then tick C3.
- [ ] **C4. Interest taken from the estimate where the filing prints it.** [checked] MSFT, AMD and MU carry
      `illicitEstimated: true` with no published figure. Two readers read the interest income of the screened quarter
      from the 10-Q (the note on other income); both agreeing → a read in `filing-reads.json`. [from the file]
      `progress/SHARIAH-PLAN.md` 383-387.
- [ ] **C5. Hand reads fall away with each new quarter.** [checked] 130 reads, 108 of them for the quarter ended
      2026-09-30. The year-end 10-Ks (from late January) leave them behind; the loaders print "hand reads left behind
      by a newer quarter" and step 3c of the refresh file is the method. [checked] 28 fund-only companies already
      carry `newerFiling`: read those first.
- [ ] **C6. Stale sentences** (wording only, no rule changes): [checked] `data/shariah/zero-coupon.json` `_note` and
      `engine/sec-facts.js:118-119` still say the 0.00% convertibles wait for the owner, while
      `scripts/shariah/sec-lib.js:110` has `ZERO_COUNTS = true` (decided: they count as debt). [checked]
      `data/shariah/sic-activity.json:26-28` says three defense ranges "await Al Rajhi": reword only after decisions
      2 and 4 of section 8. [from the file] `progress/SHARIAH-PLAN.md` has unticked boxes for finished work (0.1-0.6,
      D3, E1-E5): tick each only after confirming it on the page.
- [ ] **C7. The change mark on the stock page.** [checked] `progress/SHARIAH-PLAN.md:93-96` planned a «تحديث جديد»
      mark when a stock's period or verdict changes; the page saves the log but draws no mark. Ask the owner before
      building it (it is new on-page design); the weekly reply already names the changes.
- [ ] **C8. Unjudged for a missing figure, not a price.** [checked] `node scripts/shariah/unjudged.mjs`: of the 31 unjudged
      public stocks, 17 lack only interest income, 4 lack it and an average price, 2 have an interest range that
      straddles the line (one of them also lacks an average), 1 has a debt range that straddles it, 1 is restated
      ($DVLT), and 6 lack only an average price (Stage A). For each: is the figure printed in the filing? Two readers; a read where both agree; otherwise it
      stays «ما ينحكم» with the reason the page already gives. The same for the private rows, results in the
      database document `secx/rules` only.
- [ ] **C9. Dated watch: the 150-day limit.** [checked] `scripts/shariah/fund-load.js:12` (`MAX_AGE_DAYS = 150`,
      the owner's rule A7). The 13 funds whose holdings are dated 2026-07-31 pass it on 2026-12-29 and turn
      «ما ينحكم» unless a newer report is public; two of them pass today (SEMI, IYW). On each weekly run until then,
      say in the reply how many of the 13 got a newer report. Do not change the limit.
- [from the file] Later, not now: the saved daily bars end 2026-10-06 and have no refresh step, so quarters ending
  after that date need TradingView every time (`scripts/shariah/sec-lib.js:290-294`); the euro 3-month rate series
  stopped in January 2026 and the latest value within 400 days is used (`scripts/sec/foreign-shariah.js:84`), so
  the interest estimate of euro filers is lost for quarter ends after about February 2027. Raise both with the owner
  in January.

## 6. Stage D: the site (`progress/AZIZVALUE-PLAN.md`, `AZIZVALUE-SITE.md`, `AZIZVALUE-HANDOFF.md`)

- [ ] **D1. A8, deeper monthly prices, US part.** [checked] `<S>/a6x/A8-remaining.txt` holds 292 stocks: the first
      132 are US, the last 160 Saudi. Method: `progress/A8-RESUME.md`, one round = a fresh agent told to read
      `<S>/a6x/ROUND-BRIEF.md` (replace the attribution line in that brief with the session's own trailers). Run
      it after Stage B is finished for the day or done, never beside it. STOP at the first line that starts with
      `TADAWUL:`. Then the one skipped stock (it moved exchange), one site rebuild, seal, deploy. Open question for
      the owner, do not apply without his answer: cut $RIOT's history at 2017-10 (its business before the rename).
- [ ] **D2. Foreign filers still off the site.** [checked] 73 are on the site (that number must not fall). [from the
      file] 33 of 106 are not; two (Nokia, Webull) were never examined. Each fix is POST-HOC in the header of
      `scripts/sec/foreign-statements.js`, with the golden fixture; `grep -c "reader error" <S>/secstmt/out-6/foreign.json`
      must stay 0. Known not to join [from the file]: Kaspi, BTQ, SK hynix, Klarna, and nine with no capex in their 6-Ks.
- [ ] **D3. Two capex lines by hand.** [checked] `progress/AZIZVALUE-SITE.md:696-698`: Texas Pacific Land's capex for
      2023-2025 is empty because its own element is not read, and Uranium Royalty's line is its own element. An entry
      in the hand list (`azsec/hand` in the database, used by `load-statements.js`) fixes each; two readers on the
      figures from the 10-K.
- [ ] **D4. W6, second half.** [checked] `progress/AZIZVALUE-HANDOFF.md:104-107`: the debt panel hides net debt when
      the filed total differs from the data source by over 10% (17 stocks when written; compute today's list). Read
      five of them by hand in their filings and report which side was right. ($ORCL's market value, the first half,
      is done: commit `b41f697`.)
- [ ] **D5. A value for every US stock.** Compute from `<S>/snapshot.json` how many US stocks have no AzizValue and
      group them by the reason the page gives. Report the groups; fix only a group whose cause is a reader fault.
- [ ] **D6. The Sunday review as the handoff defines it** [from the file, `AZIZVALUE-HANDOFF.md`]: ten picked stocks
      traced from filing to page, W1-W7 marked. The review of 2026-12-07 was a different one (code and reads).
- [ ] **D7. The owner's edits on the site are not copied back.** [checked] `progress/AZIZVALUE-SITE.md:1211-1214`:
      his favourites and deletions made on the hosted site live in one Firestore document that only his browser can
      read, so `lists/us` and `meta/favorites` never learn of them. No design exists. Propose one to him (for
      example: the page shows a "copy my changes" text he pastes into the chat); build nothing before he chooses.
- [from the file] Recurring, already in their files: `sector.js --adopt` monthly; `listing.js`, `change.js`,
  `tangible.js`, `sector-pe.js` after a list change; the S&P 500 contribution upkeep (`AZIZVALUE-SITE.md` 1082-1104).
- [from the file] Small known limits, none blocking: three US symbols answer "Quote data not found"; $DVLT trades over
  the counter since 2026-12-02; logos for 517 of 701; the details document is 853 KB of a 900 KB limit (watch it on
  every build: a build over the limit must not be sealed); each deploy adds about 1 MB to the repository's history.

## 7. Stage E: the studies and the tweets

- [ ] **E1. Study 11: score the frozen projections.** [checked] `forward-log/hcp-2026-10-17.json`: 153 rows, H = 40
      bars after each row's `lastBar` (2026-10-06 for 59 rows, 10-15 for 11, 10-16 for 83). US rows last dated
      10-16 have their 40th bar on 2026-12-14, so run on or after 2026-12-15. One 1D call a symbol (153 calls: its
      own day, after Stages A and B). Write `scripts/study11-score.js` with a test first; it must (a) refuse a
      symbol whose refetched close on `lastBar` differs from the frozen `close` (a split or an adjustment: list it,
      do not score it), (b) refuse a symbol with fewer than 40 later bars, (c) compute exactly the file's own
      `scoring` text: gapModel, gapFlat, mean(gapFlat - gapModel), and the cross-sectional Spearman of
      `impliedReturn` against the realised 40-bar return. The frozen file is never edited; the result goes to
      `reports/study11-forward.txt` and one line in `progress/US-STUDY.md:73`. The log has one Tadawul index row:
      it is part of the frozen study and is scored with the rest; say so to the owner.
- [from the file, `progress/US-STUDY.md` unticked boxes] Waiting for the owner or for a date, not for work:
  Addendum 1 links (line 23; never publish an unverified link), Stage 2 (line 27; about 2,900 calls and new code: ask
  him first), Study 6 (line 42; he exports the chart data, then `node scripts/study6-verify.js <csv> <EXCHANGE:SYMBOL>`),
  the first compile of `pine/hcp.pine` (line 72) and `pine/harmonic.pine` (line 114) on his TradingView, Study 12's
  forward log (`forward-log/harmonic-2026-10-18.json`, daily horizon mid-January 2027), Study 13's page (line 125:
  ask first), Study 15's forward check (`forward-log/study15-2026-10-23.json`; he sends a chart).
- [from the file] Tweets (`AZIZVALUE-PLAN.md:418-427`): company cards showing AzizValue against price "after the site
  is finished", and quadrant scatter charts (five-c-charts, two verifiers). Both wait for his word that the site is
  finished.
- [from the file] `progress/FIVE-C-CHARTS.md`: only the site was rebuilt. The stocks page, the tweets page charts, 23
  older cards, 6 video scenes, the study pages and 13 Pine scripts each need his approval first; his open questions
  there are 3, 6 and 7.
- [from the file] `progress/REDESIGN-PLAN.md` (never built, his decision): tabbed detail panel, weekly calendar grid,
  price move after reports, extra blocks. `progress/AUDIT-PLAN.md`: the big-25 pool rebuild, the ideas feeds, three
  page-side items of phase 2.2, items 5.8 and 5.10.

## 8. The owner's ten decisions (gated: apply only the items he approved)

The text and the recommendation of each are in `progress/REVIEW-2026-12-07.md:109-148`. Decision 1 was given to him
directly. Mechanics for when he answers [checked unless marked]:

- A company ruling is a row in `data/shariah/sic-activity.json` `companies`:
  `"<CIK, ten digits>": ["fail" | "ok" | "review", "<reason> (N1, POST-HOC <date>, our reading, not a fatwa)"]`.
  `test/shariah.test.js:244-272` pins every ruling by CIK and asserts none is on "review": change the test first.
- A figure read from a filing is an entry in `data/shariah/filing-reads.json` `reads`, by CIK, read by two
  independent readers and kept only where both agree.
- **2 (defense-heavy stocks).** If yes: a two-reader read of each company's defense share from its latest 10-K, then
  a "fail" row for each above 5%. All 21 names are public stocks of this repository; none has a row today.
- **6 ($CAT).** The saved read (CIK 0000018230) carries a ceiling. A fail needs a read value or floor above 5% of the
  quarter's revenue, with the insurance arm's revenue read by two readers.
- **7 ($INTU, $PANW, $FIG).** Before applying, run `fund-load.js --reuse` on a copy and tell him which funds change
  state: [from the file] making $PANW unjudged would push three passing funds over the unjudged limit.
- **9 ($MAMA).** Row `0001520358` is "ok" and pinned by the test at line 265; "review" needs the test changed first.
- **10.** Places of the earlier calls: `scripts/shariah/sec-lib.js:110` (0.00% convertibles), `engine/sec-facts.js:478`
  and `:483` (the cash minimum's margins).
- After any of them: Stage A steps A5-A7.

## 9. Waiting for the owner (remind him; do not do them for him)

[from the file] C3, his own checks on his phone (`AZIZVALUE-PLAN.md:365`); B3's top five against a published note;
moving his stocks page onto the SEC statements (`AZIZVALUE-SITE.md` 920-926); Al Rajhi Capital's answer and a second
follow-up; the Shariah panel points (`AZIZVALUE-SITE.md` 384-386); the tweets routine created from his Routines page
(`AUDIT-PLAN.md` 5.3); the first run of the new StockCharts routine on his Mac; the paid X API question (about
2026-12-10).

## 10. Blocked (say so; do not work around)

[from the file] A2 and B6: no source for next-fiscal-year consensus EPS, and the forward line needs 20 readings in
`azfwd` (`AZIZVALUE-PLAN.md:53-70`, `:213-216`). Quarterly chart estimates (TradingView refused). Forward P/E from the
Internet Archive. The backtest of rule L. One fund that is a unit investment trust. $EH's ADR count.

## 11. Postponed: the Saudi market

A8 for the 160 Saudi stocks; the missing November bar of the Saudi series and their recent-bars refresh; any new
work on the Saudi list, its verdicts or its prices. Resume only when the owner says so, and write the steps here first.

## 12. Sunday 2026-12-13, right after the R&D run: the options page (the owner, 2026-12-07)

His words: «الاحد الجاي نعدل صفحه الاوبشن ليش تصميمها مب نفس موقعنا!! ونشيل الرقم السري لانه مخرب كل شي». A one-shot
task fires at 04:06 Riyadh; it waits until the R&D run's turn ends.

Facts [checked 2026-12-07]:
- The page is `options.html` with `options/engine.js` on the branch `main`, and its data (one JSON a ticker, sealed:
  gzip, then AES-256-GCM under a PBKDF2 key from a passphrase) on the branch `options-data`. Both are kept by the
  owner's separate options session. `.github/workflows/azizvalue.yml` (commit `9ffca0a`) copies them into the site at
  deploy, and the site's nav links to `/options.html`. `main`'s `pages.yml` also serves the page on GitHub Pages.
- Why it looks different: it was built in that session with its own design (system fonts, grey `#F2F2EF`), before it
  joined the site; the site is Playpen Sans on paper `#ECE0C2` with the orange accent `#F2762E`
  (`site/azizvalue.template.html` lines 3-38).
- The passphrase exists because the data's licence is for one person (comment at `options.html` line 397), and
  this repository is PUBLIC: unsealed, the data would be readable by anyone in the `options-data` branch and on both
  hosts. So the passphrase box goes, but the seal stays.

Steps:
- [ ] F1. Before touching `main`: `git fetch origin main options-data`; if `main` has a commit from the last 24 hours,
      the options session is working on it: stop and tell the owner instead of editing over it.
- [ ] F2. **No second password.** The site already lets only the owner's Google account read Firestore `site/*`. The
      deploy writes the options passphrase into one owner-only document (`site/optkey`), from a GitHub secret
      `OPTIONS_PASS`; on `azizvalue.web.app` the page uses the site's own Firebase sign-in (same origin, so he is
      already signed in), reads that document and opens the data without asking. The box stays only as the fallback
      where Firestore cannot be reached (the GitHub Pages copy). The passphrase never passes through a Claude session:
      the owner adds the secret himself (repository Settings → Secrets → Actions → `OPTIONS_PASS`). If the secret is
      missing, the deploy writes nothing and the page keeps its box; say so to him. The owner said on 2026-12-07 that he added
      `OPTIONS_PASS`; this session cannot list secrets (the proxy refuses that API), so the first deploy's log is the check. Tests first: the rules template
      still lets nobody else read `site/*`, and the workflow step never prints the secret.
- [ ] F3. **The site's look.** The page takes the site's tokens, font and header (brand, tabs with "Options"
      current), light and dark, phone first. Its tables and figures keep their meaning; a chart on it is rebuilt with
      the five-c-charts skill only after the owner approves (CLAUDE.md). Screenshots of both versions at 1280px and
      390px go to the owner before the deploy (it changes the look of a page he uses: Class B of
      `progress/RND-WEEKLY.md` rule 5).
- From the options session, 2026-12-07 [from that session, not re-checked]: it leaves F1-F4 to this plan and will not
  touch `options.html` or `options/*` on `main` before then; its daily task pushes only to `options-data`; `main`'s
  `pages.yml` dispatches `azizvalue.yml` after every Pages deploy. Its weekly review (Saturday 10:17 Riyadh, read-only)
  runs `options/weekly-check.sh`, which runs `ROOT=<folder with options.html, options/engine.js, data/options/>
  PASS=... node options/check-page.mjs TICKERS` and drives the page through the passphrase box: if the redesign
  renames the box's elements or the selectors it uses, update `options/check-page.mjs` in the same commit so both
  still pass. The GitHub Pages copy keeps the box.
- [ ] F4. Checks: `options`' own browser check on `main`, this site's `npm test` and `azizvalue-check.cjs`, then the
      deploy and its three checks, then `https://azizvalue.web.app/options.html` opened signed in: data shown, no box.
- Done when the owner opens Options from the site with no password and it looks like the rest of the site.
