# Earnings watch, every 6 hours (versioned prompt)

2026-12-01, the owner: «اي شركه تعلن كل ربع تسويها اول مايعلنون … تجدول انت كل اعلان لهم تبحث كل ٦ ساعات لين تنزل»;
half-year reporters are analysed half-yearly. A scheduled task sends a pointer to this file every 6 hours: change the
steps here, not in the scheduled task. The weekly refresh (progress/SHARIAH-REFRESH.md) still reloads everything every
Saturday; this run only brings the companies that filed results in between up to date within hours.

What it covers: (a) the dashboard's 519 US stocks (data/shariah/sec-inputs.json), (b) the other US stocks of his lists
(the stocks page's database, `secx`), (c) the companies the funds hold (data/shariah/fund-companies.json). A results
filing: 10-Q, 10-K, 20-F, 40-F, 6-K (and their amendments), and an 8-K with item 2.02. Half-year reporters file their
6-Ks twice a year: they go the same path, nothing special. The rules are in the headers of
`scripts/watch/new-filings.js` (what is found, the state, due and overdue) and `scripts/watch/refresh.js` (the merge).

Nobody is watching: do not ask questions; stop and report when a step fails. Never publish anything after a failed
check. After step 5 has started, a failure at any step first restores what the run changed:
`git checkout -- data/shariah pages/stocks.html`, then stop and report. The state is only settled at step 12, so the
next run finds the same filings again. Never change a rule here (thresholds, the industry table, the 30% rule).
The repository is PUBLIC: W and X below name his stocks; they stay in the scratchpad, never in a commit.
SEC_USER_AGENT is never printed; the scripts pass it to curl on stdin, to sec.gov only, 2 requests a second at most.
No TradingView call in this run.

W = <scratchpad>/earnings-watch (the state lives here: W/state.json; if the scratchpad was cleared, the first run reads
the last 3 days and the weekly refresh covers what is older). X = W/export. A = <scratchpad>/secarchive (the weekly
run's SEC filing documents; create it if missing). D = date and hour in Asia/Riyadh.

1. In /home/user/mdt-signal-dashboard: B=claude/tradingview-analysis-indicator-oc7eqv. Skip this run, with a one-line
   reply, when the weekly refresh is running (`pgrep -f 'scripts/shariah/(sec-load|sec-extra|fund-load|nport)'` finds
   a process, or it is Saturday between 01:00 and 07:00 Riyadh) or another heavy job of this session is running (one
   heavy job at a time). Then `git fetch -q origin $B && git merge -q --no-edit origin/$B`. The tree must be clean for
   `data/shariah`, `pages/stocks.html` and `site/data` (`git status --porcelain -- data/shariah pages/stocks.html
   site/data` prints nothing) and `git rev-list --count origin/$B..HEAD` must print 0; else stop and report.
2. `echo ${SEC_USER_AGENT:+set}` must print "set". If not, stop: the SEC contact variable is missing from the
   environment settings, and the owner must add it back.
3. His lists and the next results dates: when `X/.exported` is missing or more than 24 hours old, `rm -rf X` and export
   the stocks page's database (https://claude.ai/artifact/TUkdHCEyfRfBorus6K5MDa) with ArtifactData `list`, query
   {limit: 1000} and every `next_cursor`, out_dir X, for the collections `lists`, `qsnap` and `azq` (a subagent: the
   listings are long), then `date -u +%FT%TZ > X/.exported`. X/lists must hold at least one document; else stop.
4. `node scripts/watch/new-filings.js scan W/state.json X W/new.json`. It must exit 0 (it stops when SEC refuses for
   about 15 minutes, or when an index it lists is not served). It prints the companies watched, the indexes and feed
   pages read, and how many companies have a new results filing (W/new.json `companies`: each with its tickers, its
   groups `dash` / `own` / `fund`, and each filing's form, accession, date and acceptance time), which are due
   (`due`: results date from 1 day before to 2 days after today, no filing yet) and overdue (`overdue`: the date passed
   more than 2 days ago and SEC's own list of the company's filings, `checked`, shows none since), and the results
   filings (not 8-Ks) of stocks on the site that the site's statements do not hold yet (line "waiting for the site: N
   filings", W/new.json `site`; POST-HOC 2026-12-02, below).
   No company: go to step 11 when "waiting for the site" is above 0, else to step 12 (settle without a refresh file).
5. The refresh. If any company in W/new.json has `own` tickers: `rm -rf X/secx` and list the collection `secx` of the
   same database (query {limit: 1000}, out_dir X); keep the version the listing shows for each document; X/secx must
   hold b0 … b7 (else stop: his stocks' inputs would be lost). Copy data/shariah/sec-inputs.json to
   W/sec-inputs.prev.json. Then `SEC_ARCHIVE_CACHE=A node scripts/watch/refresh.js W/new.json X W` (in the background
   when more than 20 companies; about 2 to 5 seconds a company). It must exit 0 and end with "refreshed N companies …".
   It writes W/refresh.json: `changed` (dash tickers, own tickers, fund CIKs), `newQuarter`, `kept` (a company that had
   numbers and has none now: its old entry is kept everywhere and its filings are retried), `settled`, `retry` (a 10-Q
   or 10-K whose quarter SEC's company facts do not carry yet), `fundsAffected`, `secxDocs` (the secx documents to save,
   written to W/secx/bN.json). More than 5 in `kept`: stop and report (SEC is likely refusing).
6. Funds, only when `fundsAffected` is true: `node scripts/shariah/fund-load.js --reuse-week` must exit 0 (it reuses
   the weekly fetch of the held companies plus this run's refreshed ones, up to 8 days old; older: stop and report, the
   weekly run has not run). Then the quarter averages from the saved bars (no TradingView in this run: holdings the bars
   do not cover wait for the weekly step 4b): `rm -rf W/qp && mkdir -p W/qp && node scripts/shariah/bars-quarter-prices.js
   --all > W/qp/part-bars.jsonl && node scripts/shariah/merge-quarter-prices.js W/qp/part-*.jsonl && node
   scripts/shariah/fund-load.js --reuse-week`, each must exit 0. Keep fund-load's last lines (each fund's state) and
   compare them with data/shariah/funds.json from git (`git show HEAD:data/shariah/funds.json`).
7. Did anything change? `git status --porcelain -- data/shariah` prints something, or `secxDocs` is not empty. Nothing:
   go to step 11 when W/new.json `site` is not empty, else to step 12. Else `node scripts/shariah/diff-inputs.mjs W/sec-inputs.prev.json data/shariah/sec-inputs.json` and
   keep its result for the report (new quarters, now fails, no longer fails, newly stale or unreadable, lost industry
   codes, debt moves, zero-coupon entries to read again: report them, do not edit the list unattended).
8. Only when data/shariah changed: `node scripts/build-stocks-page.js && npm test`, then the browser check at both widths:
   `NODE_PATH=$(npm root -g) node test/pages/stocks-browser-check.cjs`, the same with PHONE=1, and once more with
   TVDOWN=1. Every "CHECK" and "SHARIAH" line must say ok and LOGS must be []. Any failure: restore, do not commit, do not
   publish; report it.
9. Only when data/shariah changed: commit data/shariah/sec-inputs.json, fund-companies.json, funds.json,
   band-needed.json, quarter-prices.json (those that changed) and pages/stocks.html as "Earnings watch D: <tickers of
   the dashboard stocks with a new quarter, or N companies>" with the session's trailers (never a ticker of his list
   that is not a dashboard stock, never W or X), note `PRE=$(git rev-parse HEAD~1)`, then `git push -q -u origin $B`
   without merging first. A refused push: as in progress/SHARIAH-REFRESH.md step 7 (fetch and merge; a conflict:
   `git merge --abort && git reset -q --hard $PRE`, stop and report; a clean merge: step 8 again, commit the rebuilt page
   if it changed, push; a failure: `git reset -q --hard $PRE`, stop and report).
10. His list, only when `secxDocs` is not empty: ArtifactData `batch`, url
    https://claude.ai/artifact/TUkdHCEyfRfBorus6K5MDa, one write {op: "set", collection: "secx", doc_id: "bN",
    file_path: "W/secx/bN.json", if_version: the version step 5 listed} for each N in `secxDocs`. Write ONLY those
    documents of the collection secx. A version conflict (the weekly run wrote in between): list secx again into X,
    run step 5's refresh again, and redo the batch once; a second failure: report it and settle without the refresh
    file in step 12 (the filings stay pending and are refreshed next run).
    Then, when step 9 committed: publish with the Artifact tool: file_path /home/user/mdt-signal-dashboard/pages/stocks.html,
    url https://claude.ai/artifact/TUkdHCEyfRfBorus6K5MDa, label "Earnings watch D". (A change to secx alone needs no
    publish: the page reads secx at load.)
11. The site, when step 7 found a change OR W/new.json `site` is not empty: progress/AZIZVALUE-SITE.md "First data, and every update", steps 2 to 4,
    as one heavy job (no other running): export the whole database to <scratchpad>/sdb (a subagent; the collections
    listed there and in progress/AZIZVALUE-HANDOFF.md, with `azdelist`), then the delisted check:
    `node scripts/site/delisted.js <scratchpad>/sdb <scratchpad>/delisted/cache <scratchpad>/delisted/work` (exit 0; the
    first run of a day reads one submissions record a US stock, a few minutes; later runs that day read its saved extract).
    When it prints an event, one ArtifactData `batch`: set azdelist/rows from <scratchpad>/sdb/azdelist/rows.json and, when
    it printed "list changes", set lists/us from <scratchpad>/delisted/work/us.json, each with the version the export
    listed (a conflict: stop and report; the weekly run retries), then copy that us.json over <scratchpad>/sdb/lists/us.json,
    and name the events in the reply. Then step 3 of AZIZVALUE-SITE.md exactly as written there
    (since 2026-12-01 the SEC statements are the site's default: load-statements.js and foreign-statements.js read each
    company's submissions again when the cached record is over 3 hours old, and its company facts when they lack a
    results filing with XBRL of the last 120 days, so the companies that filed are re-read; validate.js, build-stocks-page.js, `compute.cjs --statements` the folder named in AZIZVALUE-SITE.md step 3 today (its name changes with each foreign round: always copy it from there; foreign-statements.js, validate.js and programmes.js run on it after load-statements.js, as step 3 says, with its reader-error check),
    sector.js, snapshot.js with the azsector rows), the Shariah parity check with the same `--statements` flag
    (must end with "No difference"), `npm test` and `NODE_PATH=$(npm root -g) node test/pages/azizvalue-check.cjs`
    (all pass), then `node scripts/site/seal.js site/data/public-key.pem <scratchpad>/snapshot.json >
    site/data/snapshot.enc.json`, commit it alone ("Earnings watch D: site snapshot"), push (a refused push as in step 9),
    and wait for the "azizvalue" workflow on that commit to succeed (`gh api repos/{owner}/{repo}/commits/<sha>/check-runs`).
    Then `node scripts/watch/new-filings.js site W/state.json <the statements folder of step 3>`: it drops from `site`
    the filings the statements now hold and prints those still WAITING FOR THE SITE (SEC's company facts can lag a 10-Q
    by hours: the next run rebuilds again) and SITE GAVE UP for one still missing after 10 days (report it).
    Any failure: `git checkout -- site/data`, do not push; report it (the stocks page from steps 9-10 stays published).
    The plain files (computed.json, snapshot.json, sdb) stay in the scratchpad.
12. Settle the state, only after every step above passed: `node scripts/watch/new-filings.js settle W/state.json
    W/refresh.json` (no refresh this run, or step 10's second failure: `node scripts/watch/new-filings.js settle
    W/state.json`). It prints what settled, what is still pending, and "GAVE UP" for a 10-Q or 10-K that SEC's company
    facts still lack after 8 runs (two days).
13. Reply in Saudi dialect, short, tickers as `$TICKER`: the companies with a new results filing (form and time; his
    list's are fine to name here, the reply is private), which got a new quarter (from → to), Shariah verdicts that
    changed (now fails / no longer fails), funds that changed state, the companies due in the next day (W/new.json
    `due`), those overdue and checked (date and days late: "the date passed and no filing"), anything kept, retried or
    given up, the filings still waiting for the site (and any SITE GAVE UP), and the links (stocks page; https://azizvalue.web.app when step 11 pushed). If nothing new: one line, with
    the due list if it is not empty.

First runs (dry run 2026-12-01, nothing written to the repository or the database): the scan watched 1356 companies
(68 requests, 37 s); with no state yet, the overdue checks (40 a run) add the recent results filings of companies whose
date had passed, so the first two runs refresh about 60 and 30 companies (about 15 minutes each, mostly foreign
filers' 6-K documents on a cold A), then a handful a run. The dashboard's entries came back identical to the weekly
file of the same morning (no false change); a 10-K filed the evening before was left pending because SEC's company
facts did not carry it yet.

Schedule (for whoever creates it): every 6 hours, at minute 41 of 03, 09, 15 and 21 Riyadh (00:41, 06:41, 12:41,
18:41 UTC): 15:41 catches the US pre-market releases (7:00 ET) about an hour later, 03:41 the after-close ones (16:05
ET). Bind it to the same session as the weekly Shariah refresh, so the two never run at once.

POST-HOC 2026-12-02 (Job A): five 10-Qs and a 10-K of 30 Nov and 1 Dec, and a quarter's 6-K, never reached the site
(the list is in the scratchpad, jobA/). Two causes: step 11 ran only when the Shariah inputs changed (step 7), and the statements loaders
kept every company's SEC submissions and company facts from their first run for ever (scripts/sec/fetch.js had no age
limit), so even a rebuild read the old records. Now: the scan keeps each results filing of a site stock in the state's
`site` until the statements hold it (scripts/watch/new-filings.js header), steps 4, 7 and 11 rebuild the site while it
is not empty, and the loaders re-read records older than 3 hours (scripts/sec/load-statements.js header).
