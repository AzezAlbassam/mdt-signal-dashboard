# Weekly Shariah refresh (versioned prompt)

The scheduled task "تحديث الشرعية الأسبوعي" (every Saturday 01:17 Riyadh, bound to the audit session) sends a pointer to
this file. Change the steps here, not in the scheduled task.
2026-11-21: created (owner: "ابدا في التحديث الاسبوعي"); funds added to step 4 the same day.
2026-11-22: step 4b reads the repo's saved daily bars first (scripts/shariah/bars-quarter-prices.js).
2026-11-22 (external audit, M13): the bars give the exact quarter average for every held company they cover (--all),
not only the near-line ones; the report-price band is an approximation and is no longer the default where bars exist.
2026-11-22 (external audit, rules lens): averages are kept from week to week (merge-quarter-prices.js); the loaders stop
on companies SEC newly gives no numbers for; any failure restores the data and the page; step 7 commits the page; the
TradingView brief is in progress/SHARIAH-TV-BRIEF.md; step 5 reports debt moves.
2026-11-22 (final check): SEC's refusals are waited out for about 15 minutes, then the run stops instead of reading
them as no data (steps 3 and 4: nport.py too); fund-load stops when a fund loses its holdings; step 5 names lost
industry codes; step 7 pushes without merging, so the page that is published is the one step 6 tested.
2026-11-30 (owner: «وسع قائمة SEC ويكون مواكب اي شي نضيفه واحتجت للSEC فيه تضيفه بدون ماترجع»): step 3b loads the US
stocks of his list that data/fq does not hold (184 that day) from his lists in the stocks page's database, and step 8
writes them to its collection `secx`, which the page reads at load. His list is private and the repository public: those
inputs never go into data/shariah, the page file or a commit. Done every week without asking him.
2026-12-01 (owner: «مهمه جدا جدا جدا … لازم تحصل حل تحصل قوائمهم اول باول مع كل ربع»): foreign filers (20-F / 40-F,
quarters on 6-K: TSMC, ASML, ARM, STMicro, UMC, SK hynix ...) get their quarter from their 6-K (scripts/sec/foreign-shariah.js)
inside the same loaders, every week, without asking: steps 3, 3b and 4 run with SEC_ARCHIVE_CACHE (filing documents kept
between weeks), step 5 adds their count, and a foreign filer that had a 6-K quarter last week and has none now counts in
the loaders' stop on more than 5 companies newly without numbers. FRED's exchange or 3-month rate series not loading stops
the run like the corporate yield.

---

Weekly run: refresh the SEC data behind the Shariah section of the stock page and republish it. Nobody is watching:
do not ask questions; stop and report when a step fails. After step 3 has started, a failure at any step first restores
what the run changed: `git checkout -- data/shariah pages/stocks.html`, then stop and report. Never change a rule here (thresholds, leases out, the 30% rule,
the industry table): rules change only with the owner, tests first (progress/SHARIAH-PLAN.md part M).

1. D = today's date in Asia/Riyadh. In /home/user/mdt-signal-dashboard: B=claude/tradingview-analysis-indicator-oc7eqv;
   `git fetch -q origin $B && git merge -q --no-edit origin/$B`. The tree must be clean, and `git rev-list --count
   origin/$B..HEAD` must print 0 (no commit waiting to be pushed: step 7's recovery would drop it); else stop and report.
2. `echo ${SEC_USER_AGENT:+set}` must print "set". If not, stop: the SEC contact variable is missing from the
   environment settings, and the owner must add it back.
2b. Delisted, acquired and renamed companies (2026-12-01, the owner: «تسوي مع اي سهم يصير كذا تكتب وش صارله»; rules in the
   header of scripts/site/delisted.js). Y = <scratchpad>/delisted; empty Y/export first (`rm -rf <scratchpad>/delisted/export`,
   the path written out). ArtifactData `list`, url https://claude.ai/artifact/TUkdHCEyfRfBorus6K5MDa, out_dir Y/export,
   for the collections `lists`, `meta` and `azdelist` (empty the first time); keep the versions of lists/us and
   azdelist/rows. Then `node scripts/site/delisted.js Y/export Y/cache Y/work` (a few minutes: one submissions record a
   US stock, read fresh once a day). It must exit 0. Then ONE ArtifactData `batch`: set azdelist/rows from
   Y/export/azdelist/rows.json (if_version as listed, none when it did not exist) and, only when it printed "list
   changes", set lists/us from Y/work/us.json with the version lists/us had. A version conflict: export again, run it
   again, redo the batch once; a second failure: report it. Its files name his stocks: never in the repository. For the
   reply: each event's line, and Y/work/report.json `review` (still listed, a filing to look at) and `missing` (gone
   from SEC's ticker list with nothing in its record).
3. Copy data/shariah/sec-inputs.json to the scratchpad as sec-inputs.prev.json. A = <scratchpad>/secarchive (keep it
   from week to week when the scratchpad still has it; it only holds SEC filing documents, which never change). Run
   `SEC_ARCHIVE_CACHE=A node scripts/shariah/sec-load.js` in the background (it takes up to an hour, longer when SEC throttles it: it waits a 403 or 429 out for about 15
   minutes, and stops with exit 1 if SEC still refuses) and wait for it. It must exit 0 and end with "wrote N", N ≥ 500. It stops
   with exit 1 and leaves the file alone when more than 5 stocks that had SEC numbers last week have none now, or lost
   their industry code (a fetch SEC refused looks like that): report its list.
3b. The rest of his list. X = <scratchpad>/secx-export, emptied first (`rm -rf X`). Export the stocks page's database
   (https://claude.ai/artifact/TUkdHCEyfRfBorus6K5MDa) with ArtifactData `list`, query {limit: 1000}, out_dir X, for the
   collections `lists` and `secx` (secx may be empty the first time); keep the version the listing shows for each secx
   document. Then, in the background, `SEC_ARCHIVE_CACHE=A node scripts/shariah/sec-extra.js X X` and wait for it (minutes; SEC refusals are
   waited out as in step 3). It must exit 0 and end with "wrote N stocks … in 8 documents"; N is the US stocks of his lists
   that data/fq does not hold (184 on 2026-11-30, more when he adds stocks). It stops with exit 1, writing nothing, like
   step 3 (more than 5 stocks newly without SEC numbers: report its list) and when the export holds no list. Its files
   X/secx/b0.json … b7.json name his stocks: they stay in the scratchpad, never in the repository.
   The export's X/secx/rules.json (plan N1/N3) holds the activity rulings and hand reads of companies only on his list;
   sec-extra.js applies its reads and the page reads its rulings. It is written by hand (never by step 8) and never copied
   into the repository.
   The same for the quarter averages of stocks only on his list (review 2026-12-07, POST-HOC: 52 had been merged into
   data/shariah/quarter-prices.json and were moved out): they are the document secx/qp ({prices}, exported to
   X/secx/qp.json), which sec-extra.js reads beside the public file (a public average wins). A batch of averages for
   his stocks is merged with `QP_FILE=X/secx/qp.json node scripts/shariah/merge-quarter-prices.js <parts>` and
   X/secx/qp.json is then saved as the document secx/qp; it never goes through step 4b's plain merge. A stock of his
   that a fund holds may have its average in the public file: there it is a fund's holding like any other.
3c. Hand reads (plan N3): steps 3 and 3b print "hand reads left behind by a newer quarter" when a company's figures read
   from its filing were for an older quarter. Re-read those companies' new filings the same way (two independent readers,
   only figures both read the same kept: progress/SHARIAH-PLAN.md N3) into data/shariah/filing-reads.json (public
   companies) or X/secx/rules.json `reads` (his list only, then written back to secx/rules), and run step 3 or 3b again.
4. Funds: fetch the latest holdings, then screen them (the fund loader fetches the held companies that are not on the
   dashboard; it takes up to an hour, run it in the background):
   `printf "User-Agent: %s\n" "$SEC_USER_AGENT" | curl -s -f -o <scratchpad>/mf.json -H @- https://www.sec.gov/files/company_tickers_mf.json` (the contact on stdin, never on the command line)
   (it must exit 0; if SEC refuses, wait 15 minutes and try once more, else stop)
   `python3 -I scripts/shariah/nport.py <scratchpad>/mf.json $(python3 -I -c "import json;print(' '.join(f['sym'] for f in json.load(open('data/shariah/funds-list.json'))['funds'] if f.get('kind')!='none'))") > <scratchpad>/nport.jsonl`
   nport.py must exit 0: it waits SEC's refusals out like the loaders and stops with exit 1 when they last (a fund it
   cannot fetch otherwise gets a "fetch failed" line). Only then `mv <scratchpad>/nport.jsonl data/shariah/nport-latest.jsonl`
   (a stopped run leaves the file cut short).
   `SEC_ARCHIVE_CACHE=A node scripts/shariah/fund-load.js`: it must exit 0 (it stops without writing funds.json on holdings that do not add
   up, too few funds, or a fund that had holdings last week and has none now, and before anything is written on more than
   5 held companies newly without SEC numbers).
   Keep its last lines (each fund's state) and compare them with the previous data/shariah/funds.json from git.
4c. Each fund's past verdicts (plan N4): `NPORT_LAST=8 python3 -I scripts/shariah/nport.py <scratchpad>/mf.json <the same funds>
   > <scratchpad>/nport-history.jsonl` (exit 0, as step 4), then `SEC_ARCHIVE_CACHE=A node scripts/shariah/fund-history.js
   <scratchpad>/nport-history.jsonl` in the background (it reads about 1,600 companies' facts; it must exit 0 and write
   data/shariah/fund-history.json). Each fund's newest row must be the card's own verdict in funds.json.
4b. Holdings the report-price band could not decide, or passed near the 30% debt line (data/shariah/band-needed.json,
   written by the loader, most important first), get the quarter-average close that Al Rajhi's rule uses, in this order, starting from an empty `<scratchpad>/qp` (`rm -rf <scratchpad>/qp && mkdir -p
   <scratchpad>/qp`: last week's averages are already kept in quarter-prices.json):
   (1) `node scripts/shariah/bars-quarter-prices.js --all > <scratchpad>/qp/part-bars.jsonl`: every held company whose
       quarter the repo's saved daily bars (data/us/bars) already cover, near the line or not, no call needed.
   (2) Only for the band-needed tickers that (1) did not write: build TradingView symbols from
       https://www.sec.gov/files/company_tickers_exchange.json (Nasdaq → NASDAQ, NYSE → NYSE, NYSE American/Arca → AMEX;
       "-" → "."), keep band-needed's order and deal its entries alternately into <scratchpad>/qp/need-tv-1.json and
       need-tv-2.json (so both start with the most important), and give each to a
       background agent with the brief in progress/SHARIAH-TV-BRIEF.md (its <scratchpad> and K filled in).
       FMP's plan refuses most symbols, so it is not used. TradingView and FMP gave the identical DIS average (102.2937
       over 68 days) on 2026-11-22.
   (3) `node scripts/shariah/merge-quarter-prices.js <scratchpad>/qp/part-*.jsonl` (it keeps the saved averages, adds the
       new ones and rejects short, out-of-window or split-distorted ones), then `node scripts/shariah/fund-load.js --reuse`,
       which must exit 0.
5. `node scripts/shariah/diff-inputs.mjs <scratchpad>/sec-inputs.prev.json data/shariah/sec-inputs.json`: keep the
   result for the reply (new quarters, sure fails, stale or unreadable companies, lost industry codes, debt that moved
   more than 10%, and zeroCouponStale: companies of data/shariah/zero-coupon.json with a newer quarter, whose filing
   must be read again for its 0.00% convertible notes; report them, do not edit the list unattended).
   Foreign filers: `node -e` over data/shariah/sec-inputs.json and fund-companies.json (and X/secx/*.json): how many
   entries have `fx` (a quarter read from a 6-K) and how many have `foreignError` (a foreign filer still without one,
   with the reason). Report both counts and the well-known names among the second; nothing to fix unattended.
6. `node scripts/build-stocks-page.js && npm test`, then the browser check at both widths:
   `NODE_PATH=$(npm root -g) node test/pages/stocks-browser-check.cjs` and the same with PHONE=1. Every "CHECK" and
   "SHARIAH" line must say ok and LOGS must be []. Then once more with `TVDOWN=1` (TradingView refusing the daily bars:
   the verdict must still show from the averages the page carries). Any failure: do not commit, do not publish; report it.
7. Commit data/shariah/sec-inputs.json, nport-latest.jsonl, funds.json, fund-companies.json, band-needed.json,
   quarter-prices.json, fund-history.json, filing-reads.json (when step 3c changed it) and pages/stocks.html (the page carries the data's dates, so it always changes, and next week's
   step 1 needs a clean tree) as "Weekly SEC refresh D" with the session's trailers, then `git push -q -u origin $B`
   without merging first: git refuses the push when the branch moved during the run, and merging now would publish a
   page step 6 never built or tested. Right after the commit, note `PRE=$(git rev-parse HEAD~1)` (the commit before
   this week's). If the push is refused: `git fetch -q origin $B && git merge -q --no-edit origin/$B`. On a conflict,
   `git merge --abort && git reset -q --hard $PRE` (only this week's commit is dropped, so next week starts clean), then
   stop and report. On a clean merge, run step 6 again on the merged tree; if it passes, commit pages/stocks.html if it
   changed ("Weekly SEC refresh D, rebuilt after merging") and push; if it fails, `git reset -q --hard $PRE`, then stop
   and report.
8. Write step 3b's documents to the page's database, then publish. ArtifactData `batch`, url
   https://claude.ai/artifact/TUkdHCEyfRfBorus6K5MDa, 8 writes {op: "set", collection: "secx", doc_id: "bN", file_path:
   "X/secx/bN.json"} for N = 0 … 7, each with if_version = the version step 3b's listing showed for that document (none
   for a document that does not exist yet). Write ONLY the collection secx. A version conflict: list secx again and redo
   the batch once with the new versions; a second failure: report it (the page keeps last week's secx).
   Then publish with the Artifact tool: file_path /home/user/mdt-signal-dashboard/pages/stocks.html,
   url https://claude.ai/artifact/TUkdHCEyfRfBorus6K5MDa, label "Weekly Shariah refresh D".
9. Reply in Saudi dialect, short: how many companies have a new quarter (name the well-known ones), which stocks now
   fail for sure and which no longer do, any newly stale or unreadable, big debt moves of well-known companies, funds
   that changed state, how many stocks of his list outside data/fq were loaded (step 3b) and any it reported newly
   without SEC numbers, how many foreign filers were judged from their 6-K (step 5), the delisted, acquired or renamed stocks of step 2b (what
   happened, and the swap made in his list), and the page link.
   If nothing changed, say so in one line.
